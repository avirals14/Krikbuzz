-- Stable identifiers make reruns safe, including after the demo has advanced.
INSERT INTO teams (id, code, name)
SELECT md5('krikbuzz-team-' || code)::uuid, code, name
FROM (VALUES
  ('IND','India'), ('AUS','Australia'), ('ENG','England'), ('RSA','South Africa'),
  ('NZ','New Zealand'), ('PAK','Pakistan'), ('WI','West Indies'), ('SL','Sri Lanka')
) AS t(code, name)
ON CONFLICT (code) DO NOTHING;


WITH squads(code, names) AS (VALUES
  ('IND', 'Aarav Kulkarni,Vihaan Reddy,Neil Batra,Rohan Pillai,Kabir Desai,Arjun Sethi,Aditya Menon,Samar Joshi,Pranav Gill,Varun Patil,Dhruv Saxena'),
  ('AUS', 'Lachlan Fraser,Cooper Walsh,Ethan McBride,Flynn Barrett,Lucas Keating,Oscar Bennett,Blake Dawson,Heath Sullivan,Mitchell Greer,Angus Foley,Harrison Tate'),
  ('ENG', 'Oliver Whitby,Arthur Fenwick,Harry Cresswell,Edward Sutton,George Ashford,Thomas Pritchard,Isaac Hales,Ben Langford,Henry Finch,Jack Radcliffe,Alfie Mercer'),
  ('RSA', 'Thabo Dlamini,Pieter Nel,Sipho Maseko,Andre Bothma,Kabelo Nkosi,Liam Jacobs,Johan Visser,Ayanda Mokoena,Riaan Venter,Lungi Khumalo,Farid Essop'),
  ('NZ', 'Finn Rangi,Caleb Morrison,Tama Walker,Arlo Bennett,Hamish Cole,Josh Te Aho,Riley Fraser,Kieran Bell,Wiremu Mason,Logan Reid,Benji Clarke'),
  ('PAK', 'Hamza Siddiqui,Saad Farooq,Adeel Mirza,Faizan Ali,Zain Qureshi,Omar Nawaz,Daniyal Shah,Hasan Tariq,Talha Javed,Bilal Akram,Usman Iqbal'),
  ('WI', 'Kadeem Lewis,Andre Baptiste,Dario Hinds,Malik Joseph,Jaden Griffith,Devon Pierre,Shamar Clarke,Keon Browne,Tyrone Charles,Ravi Persaud,Leon Campbell'),
  ('SL', 'Nuwan Jayasinghe,Dilan Perera,Kavindu Fernando,Isuru Silva,Tharindu Dias,Chamika Ratnayake,Akila Senanayake,Lahiru Rodrigo,Sahan Kumara,Roshan Gunasekara,Kasun Madushan')
), roster AS (
  SELECT md5('krikbuzz-player-' || t.code || '-' || p.n)::uuid AS id,
         t.id AS team_id, p.name, p.n,
         (ARRAY['batter','batter','keeper','batter','allrounder','allrounder',
                'bowler','bowler','bowler','bowler','allrounder'])[p.n] AS role
  FROM squads s JOIN teams t USING (code)
  CROSS JOIN LATERAL unnest(string_to_array(s.names, ',')) WITH ORDINALITY p(name,n)
)
INSERT INTO players (id, team_id, name, playing_role, default_batting_position,
  batting_power, batting_technique, aggression, strike_rotation, bowling_accuracy, wicket_taking, bowling_economy)
SELECT p.id, p.team_id, p.name, p.role, p.n, r.*
FROM roster p CROSS JOIN LATERAL initial_ratings(p.id,p.role) r
ON CONFLICT (id) DO UPDATE SET name = excluded.name
WHERE players.name IS DISTINCT FROM excluded.name;

-- Only create a lineup and set the pointer when first creating demo.
WITH demo AS (
  INSERT INTO matches (id, slug, current_cycle_id)
  VALUES ('00000000-0000-4000-8000-000000000001','demo','00000000-0000-4000-8000-000000000002')
  ON CONFLICT (slug) DO NOTHING RETURNING *
), fixture AS (
  INSERT INTO match_cycles (id, match_id, home_team_id, away_team_id)
  SELECT d.current_cycle_id, d.id, h.id, a.id FROM demo d, teams h, teams a
  WHERE h.code = 'IND' AND a.code = 'AUS' RETURNING *
)
INSERT INTO match_players (cycle_id, team_id, player_id, batting_order)
SELECT c.id, p.team_id, p.id, p.default_batting_position FROM fixture c
JOIN players p ON p.team_id IN (c.home_team_id, c.away_team_id);
