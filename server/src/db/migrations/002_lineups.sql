CREATE DOMAIN batting_slot AS smallint CHECK (VALUE BETWEEN 1 AND 11);
CREATE DOMAIN player_rating AS smallint CHECK (VALUE BETWEEN 1 AND 100);

ALTER TABLE players
  ADD COLUMN default_batting_position batting_slot,
  ADD COLUMN batting_power player_rating,
  ADD COLUMN batting_technique player_rating,
  ADD COLUMN aggression player_rating,
  ADD COLUMN strike_rotation player_rating,
  ADD COLUMN bowling_accuracy player_rating,
  ADD COLUMN wicket_taking player_rating,
  ADD COLUMN bowling_economy player_rating;

-- Stable per-player variation around role-specific baselines.
CREATE FUNCTION initial_ratings(player uuid, role_name text)
RETURNS TABLE (batting_power integer, batting_technique integer, aggression integer, strike_rotation integer, bowling_accuracy integer, wicket_taking integer, bowling_economy integer)
LANGUAGE sql IMMUTABLE AS $$
  WITH base AS (
    SELECT uuid_send(player) AS b,
      CASE role_name WHEN 'bowler' THEN 31 WHEN 'allrounder' THEN 62 ELSE 74 END AS bat,
      CASE role_name WHEN 'bowler' THEN 74 WHEN 'allrounder' THEN 60 ELSE 18 END AS bowl
  )
  SELECT bat + get_byte(b,0)%21, bat + get_byte(b,1)%21, 42 + get_byte(b,2)%54,
         bat + get_byte(b,3)%21, bowl + get_byte(b,4)%21,
         bowl + get_byte(b,5)%21, bowl + get_byte(b,6)%21 FROM base
$$;

WITH ranked AS (
  SELECT p.id, p.playing_role,
    row_number() OVER (PARTITION BY p.team_id ORDER BY slot.n, p.id) AS n
  FROM players p JOIN teams t ON t.id = p.team_id
  LEFT JOIN generate_series(1,11) slot(n)
    ON p.id = md5('krikbuzz-player-' || t.code || '-' || slot.n)::uuid
)
UPDATE players p SET default_batting_position = 1 + (ranked.n-1)%11,
  batting_power = r.batting_power,
  batting_technique = r.batting_technique,
  aggression = r.aggression,
  strike_rotation = r.strike_rotation,
  bowling_accuracy = r.bowling_accuracy,
  wicket_taking = r.wicket_taking,
  bowling_economy = r.bowling_economy
FROM ranked CROSS JOIN LATERAL initial_ratings(ranked.id, ranked.playing_role) r
WHERE ranked.id = p.id;

ALTER TABLE players
  ALTER COLUMN default_batting_position SET NOT NULL,
  ALTER COLUMN batting_power SET NOT NULL,
  ALTER COLUMN batting_technique SET NOT NULL,
  ALTER COLUMN aggression SET NOT NULL,
  ALTER COLUMN strike_rotation SET NOT NULL,
  ALTER COLUMN bowling_accuracy SET NOT NULL,
  ALTER COLUMN wicket_taking SET NOT NULL,
  ALTER COLUMN bowling_economy SET NOT NULL;

ALTER TABLE match_players ADD COLUMN batting_order batting_slot,
  ADD COLUMN home_team_id uuid, ADD COLUMN away_team_id uuid;
WITH ordered AS (
  SELECT m.cycle_id, m.player_id, c.home_team_id, c.away_team_id,
    row_number() OVER (PARTITION BY m.cycle_id, m.team_id
                       ORDER BY p.default_batting_position, p.id) AS n
  FROM match_players m JOIN players p ON p.id = m.player_id
  JOIN match_cycles c ON c.id = m.cycle_id
)
UPDATE match_players m SET batting_order = o.n,
  home_team_id = o.home_team_id, away_team_id = o.away_team_id
FROM ordered o WHERE m.cycle_id = o.cycle_id AND m.player_id = o.player_id;

-- The FK keeps the copied pair synchronized even across concurrent writes.
ALTER TABLE match_cycles ADD UNIQUE (id, home_team_id, away_team_id);
ALTER TABLE match_players
  ALTER COLUMN batting_order SET NOT NULL,
  ALTER COLUMN home_team_id SET NOT NULL,
  ALTER COLUMN away_team_id SET NOT NULL,
  ADD UNIQUE (cycle_id, team_id, batting_order),
  ADD CHECK (team_id IN (home_team_id, away_team_id)),
  ADD FOREIGN KEY (cycle_id, home_team_id, away_team_id)
    REFERENCES match_cycles(id, home_team_id, away_team_id) ON UPDATE CASCADE;

CREATE FUNCTION copy_fixture_teams() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  SELECT home_team_id, away_team_id INTO NEW.home_team_id, NEW.away_team_id
  FROM match_cycles WHERE id = NEW.cycle_id;
  RETURN NEW;
END
$$;
CREATE TRIGGER fill_fixture_teams BEFORE INSERT OR UPDATE OF cycle_id ON match_players
FOR EACH ROW EXECUTE FUNCTION copy_fixture_teams();
