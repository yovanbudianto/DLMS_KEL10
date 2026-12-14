-- +goose Up
-- Only librarians and admins may publish reading lists. Lists that members
-- made public earlier become private (the sync ListReadingLists also hides a
-- member's public list from others, so this is a data clean-up).
UPDATE reading_lists SET is_public = FALSE, updated_at = NOW()
WHERE is_public AND user_id IN (SELECT id FROM users WHERE role = 'member');

-- +goose Down
-- Visibility that was changed cannot be restored automatically.
SELECT 1;
