-- Real fixtures deliberately have no foreign key into simulator matches.
CREATE TABLE sport_frames (
  fixture text NOT NULL, stamp bigint NOT NULL, snapshot jsonb NOT NULL,
  PRIMARY KEY(fixture,stamp)
);
CREATE TABLE sport_picks (
  fixture text NOT NULL, stamp bigint NOT NULL, user_id uuid NOT NULL REFERENCES users,
  bucket text NOT NULL CHECK(bucket IN ('0-5','6-10','11+')),
  points smallint CHECK(points IN (0,3,10)), actual int,
  PRIMARY KEY(fixture,stamp,user_id),
  FOREIGN KEY(fixture,stamp) REFERENCES sport_frames
);
CREATE TABLE sport_chat (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  fixture text NOT NULL, user_id uuid NOT NULL REFERENCES users,
  sent_at timestamptz NOT NULL DEFAULT clock_timestamp(), body text
);
CREATE INDEX sport_chat_rate ON sport_chat(user_id,sent_at);
CREATE INDEX sport_chat_feed ON sport_chat(fixture,id DESC) WHERE body IS NOT NULL;
