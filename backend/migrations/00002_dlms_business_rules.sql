-- +goose Up
-- +goose StatementBegin

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_status_check;
ALTER TABLE loans ADD CONSTRAINT loans_status_check
    CHECK (status IN ('pending', 'active', 'returned', 'overdue', 'rejected'));

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_renew_count_check;
ALTER TABLE loans ADD CONSTRAINT loans_renew_count_check
    CHECK (renew_count >= 0 AND renew_count <= 1);

ALTER TABLE loans
    ADD COLUMN IF NOT EXISTS requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ADD COLUMN IF NOT EXISTS late_days INT NOT NULL DEFAULT 0 CHECK (late_days >= 0),
    ADD COLUMN IF NOT EXISTS fine_amount INT NOT NULL DEFAULT 0 CHECK (fine_amount >= 0),
    ADD COLUMN IF NOT EXISTS incident_type TEXT NOT NULL DEFAULT '' CHECK (incident_type IN ('', 'damaged', 'lost')),
    ADD COLUMN IF NOT EXISTS incident_note TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS recommended_compensation INT NOT NULL DEFAULT 0 CHECK (recommended_compensation >= 0),
    ADD COLUMN IF NOT EXISTS final_compensation INT NOT NULL DEFAULT 0 CHECK (final_compensation >= 0),
    ADD COLUMN IF NOT EXISTS compensation_status TEXT NOT NULL DEFAULT 'none' CHECK (compensation_status IN ('none', 'pending', 'settled'));

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

ALTER TABLE loans
    DROP COLUMN IF EXISTS compensation_status,
    DROP COLUMN IF EXISTS final_compensation,
    DROP COLUMN IF EXISTS recommended_compensation,
    DROP COLUMN IF EXISTS incident_note,
    DROP COLUMN IF EXISTS incident_type,
    DROP COLUMN IF EXISTS fine_amount,
    DROP COLUMN IF EXISTS late_days,
    DROP COLUMN IF EXISTS requested_at;

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_renew_count_check;
ALTER TABLE loans ADD CONSTRAINT loans_renew_count_check
    CHECK (renew_count >= 0 AND renew_count <= 2);

ALTER TABLE loans DROP CONSTRAINT IF EXISTS loans_status_check;
ALTER TABLE loans ADD CONSTRAINT loans_status_check
    CHECK (status IN ('active', 'returned', 'overdue'));

-- +goose StatementEnd
