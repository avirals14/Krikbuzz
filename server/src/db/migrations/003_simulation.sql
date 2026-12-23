ALTER TABLE matches ADD COLUMN next_delivery_at timestamptz(3);
ALTER TABLE match_cycles
  ADD COLUMN status text NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled','live','completed')),
  ADD COLUMN result jsonb, ADD COLUMN completed_at timestamptz;
CREATE INDEX cycle_history ON match_cycles(match_id,completed_at DESC,id DESC);

CREATE TABLE innings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  cycle_id uuid NOT NULL REFERENCES match_cycles,
  number smallint NOT NULL CHECK(number IN (1,2)),
  batting_team uuid NOT NULL REFERENCES teams,
  state jsonb NOT NULL,
  completed_at timestamptz,
  UNIQUE(cycle_id,number), UNIQUE(cycle_id,id)
);
CREATE UNIQUE INDEX active_innings ON innings(cycle_id) WHERE completed_at IS NULL;

CREATE TABLE overs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  innings_id uuid NOT NULL REFERENCES innings,
  number smallint NOT NULL CHECK(number BETWEEN 1 AND 20),
  status text NOT NULL CHECK(status IN ('scheduled','open','locked','completed','cancelled')),
  deliveries int NOT NULL DEFAULT 0, runs int NOT NULL DEFAULT 0,
  locked_seq bigint, UNIQUE(innings_id,number), UNIQUE(innings_id,id)
);

CREATE TABLE balls (
  match_id uuid NOT NULL REFERENCES matches,
  seq bigint NOT NULL CHECK(seq > 0),
  cycle_id uuid NOT NULL, innings_id uuid NOT NULL, over_id uuid NOT NULL,
  delivery_index int NOT NULL CHECK(delivery_index > 0),
  striker uuid NOT NULL, partner uuid NOT NULL, bowler uuid NOT NULL,
  dismissed uuid, fielder uuid, shot jsonb,
  legal_before int NOT NULL CHECK(legal_before BETWEEN 0 AND 119),
  legal_after int NOT NULL CHECK(legal_after IN (legal_before,legal_before+1)),
  batter_runs int NOT NULL CHECK(batter_runs IN (0,1,2,3,4,6)),
  extras int NOT NULL CHECK(extras IN (0,1)), extra_type text CHECK(extra_type IN ('WD','NB')),
  total_runs int GENERATED ALWAYS AS (batter_runs+extras) STORED,
  free_hit boolean NOT NULL, score_after int NOT NULL CHECK(score_after>=0),
  wickets_after int NOT NULL CHECK(wickets_after BETWEEN 0 AND 10),
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  PRIMARY KEY(match_id,seq), UNIQUE(over_id,delivery_index),
  CHECK((extras=1)=(extra_type IS NOT NULL) AND legal_after=legal_before+1-extras),
  CHECK(striker<>partner AND (dismissed IS NULL OR (dismissed=striker AND NOT free_hit AND extras=0))),
  FOREIGN KEY(match_id,cycle_id) REFERENCES match_cycles(match_id,id),
  FOREIGN KEY(cycle_id,innings_id) REFERENCES innings(cycle_id,id),
  FOREIGN KEY(innings_id,over_id) REFERENCES overs(innings_id,id),
  FOREIGN KEY(cycle_id,striker) REFERENCES match_players(cycle_id,player_id),
  FOREIGN KEY(cycle_id,partner) REFERENCES match_players(cycle_id,player_id),
  FOREIGN KEY(cycle_id,bowler) REFERENCES match_players(cycle_id,player_id),
  FOREIGN KEY(cycle_id,fielder) REFERENCES match_players(cycle_id,player_id)
);
CREATE INDEX innings_replay ON balls(innings_id,seq);
CREATE FUNCTION reject_ball_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Deliveries are immutable'; END $$;
CREATE TRIGGER immutable_ball BEFORE UPDATE OR DELETE ON balls
FOR EACH ROW EXECUTE FUNCTION reject_ball_change();

CREATE TABLE batting_stats (
  innings_id uuid REFERENCES innings, player_id uuid REFERENCES players,
  runs int NOT NULL, balls int NOT NULL, fours int NOT NULL, sixes int NOT NULL,
  dismissed boolean NOT NULL, PRIMARY KEY(innings_id,player_id)
);
CREATE TABLE bowling_stats (
  innings_id uuid REFERENCES innings, player_id uuid REFERENCES players,
  runs int NOT NULL, balls int NOT NULL, wickets int NOT NULL,
  wides int NOT NULL, no_balls int NOT NULL, maidens int NOT NULL,
  PRIMARY KEY(innings_id,player_id)
);
CREATE TABLE outbox_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  position bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  match_id uuid NOT NULL REFERENCES matches, seq bigint,
  cycle_id uuid NOT NULL, type text NOT NULL, payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  published_at timestamptz, attempts int NOT NULL DEFAULT 0, retry_at timestamptz,
  FOREIGN KEY(match_id,cycle_id) REFERENCES match_cycles(match_id,id),
  FOREIGN KEY(match_id,seq) REFERENCES balls(match_id,seq)
);
CREATE INDEX pending_events ON outbox_events(position) WHERE published_at IS NULL;
