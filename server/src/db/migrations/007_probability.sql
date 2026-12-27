CREATE TABLE win_estimates (
  match_id uuid NOT NULL,
  seq bigint NOT NULL,
  PRIMARY KEY(match_id,seq),
  FOREIGN KEY(match_id,seq) REFERENCES balls,
  trials int NOT NULL CHECK(trials BETWEEN 1 AND 5000),
  seed bigint NOT NULL,
  home_wins int NOT NULL CHECK(home_wins>=0),
  ties int NOT NULL CHECK(ties>=0),
  CHECK(home_wins+ties<=trials),
  computed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX balls_cycle_sequence ON balls(cycle_id,seq);