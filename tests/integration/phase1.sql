-- Stable identifiers make reruns safe, including after the demo has advanced.
INSERT INTO teams (id, code, name)
SELECT md5('krikbuzz-team-' || code)::uuid, code, name
FROM (VALUES
  ('IND','India'), ('AUS','Australia'), ('ENG','England'), ('RSA','South Africa'),
  ('NZ','New Zealand'), ('PAK','Pakistan'), ('WI','West Indies'), ('SL','Sri Lanka')
) AS t(code, name)
ON CONFLICT (code) DO NOTHING;

-- Illustrative fictional lineups, eleven per team.
INSERT INTO players (id, team_id, name, playing_role)
SELECT md5('krikbuzz-player-' || t.code || '-' || p.n)::uuid, t.id,
       (ARRAY['Arun Vale','Dev Stone','Ishan Reed','Kiran Lake','Milan West',
              'Noah Brook','Owen Field','Ravi Hill','Sam Rivers','Tariq Wood','Vik Dale'])[p.n],
       (ARRAY['batter','batter','keeper','batter','allrounder','allrounder',
              'bowler','bowler','bowler','bowler','allrounder'])[p.n]
FROM teams t CROSS JOIN generate_series(1,11) AS p(n)
WHERE t.code IN ('IND','AUS','ENG','RSA','NZ','PAK','WI','SL')
ON CONFLICT (team_id, name) DO NOTHING;

INSERT INTO matches (id, slug) VALUES ('00000000-0000-4000-8000-000000000001','demo')
ON CONFLICT (slug) DO NOTHING;
INSERT INTO match_cycles (id, match_id, home_team_id, away_team_id)
SELECT '00000000-0000-4000-8000-000000000002', m.id, h.id, a.id
FROM matches m, teams h, teams a
WHERE m.slug = 'demo' AND h.code = 'IND' AND a.code = 'AUS'
ON CONFLICT (id) DO NOTHING;
INSERT INTO match_players (cycle_id, team_id, player_id)
SELECT c.id, p.team_id, p.id FROM match_cycles c
JOIN players p ON p.team_id IN (c.home_team_id, c.away_team_id)
WHERE c.id = '00000000-0000-4000-8000-000000000002'
ON CONFLICT (cycle_id, player_id) DO NOTHING;
UPDATE matches SET current_cycle_id = '00000000-0000-4000-8000-000000000002'
WHERE slug = 'demo' AND current_cycle_id IS NULL;
