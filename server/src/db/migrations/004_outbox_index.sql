CREATE INDEX pending_by_match ON outbox_events(match_id,position) WHERE published_at IS NULL;
