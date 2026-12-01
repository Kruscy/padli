CREATE TABLE IF NOT EXISTS content_trash (
  id text PRIMARY KEY, user_id integer, username text, kind text NOT NULL, title text NOT NULL,
  status text NOT NULL, files integer NOT NULL DEFAULT 0, bytes bigint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(), expires_at timestamptz NOT NULL,
  restored_at timestamptz, restored_by text
);
CREATE INDEX IF NOT EXISTS content_trash_user_idx ON content_trash (user_id, created_at DESC);
ALTER TABLE content_trash OWNER TO padli;
