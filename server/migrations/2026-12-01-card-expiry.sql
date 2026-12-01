CREATE TABLE IF NOT EXISTS card_expiry_notices (user_id integer NOT NULL, card_key text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (user_id, card_key));
ALTER TABLE card_expiry_notices OWNER TO padli;
