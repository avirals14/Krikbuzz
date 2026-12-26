CREATE TABLE push_subscriptions (
 endpoint text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users,
 match_id uuid NOT NULL REFERENCES matches, keys jsonb NOT NULL
);
