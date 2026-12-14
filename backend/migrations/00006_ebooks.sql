-- +goose Up
-- Concept: ebook (owns ebooks). One PDF per catalog book, read online by
-- verified members. book_id refers to Catalog's books by ID only (no
-- cross-concept FK, see 00004); the DeleteBook sync removes the e-book.
CREATE TABLE ebooks (
    book_id     UUID PRIMARY KEY,
    file_name   TEXT NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 124),
    size_bytes  INT NOT NULL CHECK (size_bytes > 0 AND size_bytes <= 15728640),
    content     BYTEA NOT NULL CHECK (octet_length(content) = size_bytes),
    uploaded_by UUID NOT NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- +goose Down
DROP TABLE IF EXISTS ebooks;
