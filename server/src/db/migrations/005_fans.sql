CREATE TABLE predictions (
 user_id uuid REFERENCES users, over_id uuid REFERENCES overs,
 bucket text NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
 points smallint CHECK(points IN (0,3,10)), PRIMARY KEY(user_id,over_id)
);
CREATE INDEX prediction_over ON predictions(over_id);
CREATE TABLE chat_messages (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 user_id uuid NOT NULL REFERENCES users, match_id uuid NOT NULL REFERENCES matches,
 sent_at timestamptz NOT NULL DEFAULT clock_timestamp(), body text, approved boolean DEFAULT false
);
CREATE INDEX chat_rate ON chat_messages(user_id,sent_at);
CREATE INDEX chat_feed ON chat_messages(match_id,id DESC) WHERE approved;
CREATE TABLE commentaries (
 match_id uuid, seq bigint, line text NOT NULL, fallback boolean NOT NULL,
 PRIMARY KEY(match_id,seq), FOREIGN KEY(match_id,seq) REFERENCES balls
);
CREATE TABLE innings_summaries (
 innings_id uuid PRIMARY KEY REFERENCES innings, summary text NOT NULL, highlights jsonb NOT NULL,
 fallback boolean NOT NULL
);
CREATE TABLE ai_usage_logs (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, created_at timestamptz DEFAULT now(),
 task text, model text, latency_ms integer, tokens integer, fallback boolean
);
