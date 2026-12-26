ALTER TABLE push_subscriptions ADD COLUMN milestones boolean NOT NULL DEFAULT false,
 ADD COLUMN team_id uuid REFERENCES teams;
