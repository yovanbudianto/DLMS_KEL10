-- +goose Up
-- Concept: verification (owns identity_verifications).
-- A member registers with an identity document (KTP or KTM). Staff check the
-- photo against the number and approve it before the member may borrow.
-- user_id refers to Identity's users by ID only (no cross-concept FK, see 00004).
CREATE TABLE identity_verifications (
    id              UUID PRIMARY KEY,
    user_id         UUID NOT NULL UNIQUE,
    document_type   TEXT NOT NULL CHECK (document_type IN ('ktp', 'ktm')),
    document_number TEXT NOT NULL CHECK (char_length(document_number) BETWEEN 5 AND 20),
    institution     TEXT NOT NULL DEFAULT '',
    image_mime      TEXT NOT NULL CHECK (image_mime IN ('image/jpeg', 'image/png')),
    image           BYTEA NOT NULL CHECK (octet_length(image) <= 2097152),
    status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'verified', 'rejected')),
    reject_reason   TEXT NOT NULL DEFAULT '',
    reviewed_by     UUID,
    submitted_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    reviewed_at     TIMESTAMPTZ,
    CONSTRAINT identity_verifications_document_unique UNIQUE (document_type, document_number)
);

CREATE INDEX idx_identity_verifications_status ON identity_verifications(status, submitted_at);

-- +goose Down
DROP TABLE IF EXISTS identity_verifications;
