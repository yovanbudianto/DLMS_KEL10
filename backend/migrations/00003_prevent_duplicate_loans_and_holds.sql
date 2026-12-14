-- +goose Up
-- +goose StatementBegin

CREATE UNIQUE INDEX IF NOT EXISTS idx_loans_unique_open_user_book
    ON loans (user_id, book_id)
    WHERE status IN ('pending', 'active', 'overdue');

CREATE UNIQUE INDEX IF NOT EXISTS idx_reservations_unique_open_user_book
    ON reservations (user_id, book_id)
    WHERE status IN ('waiting', 'ready');

-- +goose StatementEnd

-- +goose Down
-- +goose StatementBegin

DROP INDEX IF EXISTS idx_reservations_unique_open_user_book;
DROP INDEX IF EXISTS idx_loans_unique_open_user_book;

-- +goose StatementEnd
