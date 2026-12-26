CREATE TABLE fan_votes (
 cycle_id uuid REFERENCES match_cycles, user_id uuid REFERENCES users,
 choice text NOT NULL CHECK(choice IN ('home','away','tie')),
 PRIMARY KEY(cycle_id,user_id)
);
CREATE TABLE reactions (
 cycle_id uuid NOT NULL REFERENCES match_cycles, user_id uuid NOT NULL REFERENCES users,
 emoji text NOT NULL CHECK(emoji IN ('🔥','👏','😮','💔')),
 sent_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX reaction_limit ON reactions(user_id,sent_at);
CREATE INDEX reaction_live ON reactions(cycle_id,sent_at);
