BEGIN;

ALTER TABLE reports ADD COLUMN fingerprint TEXT UNIQUE
    CHECK (fingerprint ~ '^[0-9a-f]{64}$');

COMMIT;
