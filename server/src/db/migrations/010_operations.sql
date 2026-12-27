CREATE TABLE admin_actions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid REFERENCES users ON DELETE SET NULL,
 action text NOT NULL, match_id uuid NOT NULL REFERENCES matches,
 seq bigint NOT NULL, performed_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE hub_samples (
 instance uuid PRIMARY KEY, sampled_at timestamptz NOT NULL DEFAULT now(),
 clients integer NOT NULL, fanout_ms integer
);
