CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE CHECK (email = lower(btrim(email)) AND length(email) <= 254),
  name text NOT NULL CHECK (length(btrim(name)) BETWEEN 1 AND 80),
  password_hash text NOT NULL,
  role text NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE teams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL
);
CREATE TABLE players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id uuid NOT NULL REFERENCES teams(id),
  name text NOT NULL,
  playing_role text NOT NULL CHECK (playing_role IN ('batter', 'keeper', 'allrounder', 'bowler')),
  UNIQUE (team_id, name),
  UNIQUE (team_id, id)
);
CREATE TABLE matches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  last_seq bigint NOT NULL DEFAULT 0 CHECK (last_seq >= 0),
  current_cycle_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE match_cycles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id uuid NOT NULL REFERENCES matches(id),
  home_team_id uuid NOT NULL REFERENCES teams(id),
  away_team_id uuid NOT NULL REFERENCES teams(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (home_team_id <> away_team_id),
  UNIQUE (match_id, id)
);
-- A current cycle must belong to the same match. Defer the circular reference.
ALTER TABLE matches ADD CONSTRAINT matches_current_cycle_fk
  FOREIGN KEY (id, current_cycle_id) REFERENCES match_cycles(match_id, id)
  DEFERRABLE INITIALLY DEFERRED;
CREATE TABLE match_players (
  cycle_id uuid NOT NULL REFERENCES match_cycles(id),
  team_id uuid NOT NULL REFERENCES teams(id),
  player_id uuid NOT NULL,
  PRIMARY KEY (cycle_id, player_id),
  FOREIGN KEY (team_id, player_id) REFERENCES players(team_id, id)
);
