-- +goose Up
-- Concept independence (design rule B7/C2): a concept stores references to
-- entities owned by another concept as plain IDs, without a database foreign
-- key. Foreign keys stay only inside one concept:
--   Identity/Session: sessions.user_id -> users
--   Catalog:          book_tags.book_id -> books, book_tags.tag_id -> tags
--   ReadingList:      reading_list_items.list_id -> reading_lists
-- Cleaning up references when a book is deleted is done by a sync
-- (syncs.DeleteBook) instead of ON DELETE CASCADE.
ALTER TABLE loans              DROP CONSTRAINT IF EXISTS loans_book_id_fkey;
ALTER TABLE loans              DROP CONSTRAINT IF EXISTS loans_user_id_fkey;
ALTER TABLE reservations       DROP CONSTRAINT IF EXISTS reservations_book_id_fkey;
ALTER TABLE reservations       DROP CONSTRAINT IF EXISTS reservations_user_id_fkey;
ALTER TABLE reviews            DROP CONSTRAINT IF EXISTS reviews_book_id_fkey;
ALTER TABLE reviews            DROP CONSTRAINT IF EXISTS reviews_user_id_fkey;
ALTER TABLE reading_lists      DROP CONSTRAINT IF EXISTS reading_lists_user_id_fkey;
ALTER TABLE reading_list_items DROP CONSTRAINT IF EXISTS reading_list_items_book_id_fkey;

-- +goose Down
-- NOT VALID: rows written while the constraints were absent are not re-checked.
ALTER TABLE loans              ADD CONSTRAINT loans_book_id_fkey FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE loans              ADD CONSTRAINT loans_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reservations       ADD CONSTRAINT reservations_book_id_fkey FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reservations       ADD CONSTRAINT reservations_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reviews            ADD CONSTRAINT reviews_book_id_fkey FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reviews            ADD CONSTRAINT reviews_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reading_lists      ADD CONSTRAINT reading_lists_user_id_fkey FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE NOT VALID;
ALTER TABLE reading_list_items ADD CONSTRAINT reading_list_items_book_id_fkey FOREIGN KEY (book_id) REFERENCES books(id) ON DELETE CASCADE NOT VALID;
