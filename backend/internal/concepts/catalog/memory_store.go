package catalog

import (
	"context"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu       sync.RWMutex
	books    map[uuid.UUID]Book
	tags     map[uuid.UUID]Tag
	bookTags map[uuid.UUID][]uuid.UUID
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		books:    make(map[uuid.UUID]Book),
		tags:     make(map[uuid.UUID]Tag),
		bookTags: make(map[uuid.UUID][]uuid.UUID),
	}
}

func (s *MemoryStore) CreateBook(_ context.Context, b Book) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.books {
		if strings.EqualFold(existing.ISBN, b.ISBN) {
			return Book{}, ErrISBNExists
		}
	}
	s.books[b.ID] = b
	return b, nil
}

func (s *MemoryStore) GetBook(_ context.Context, id uuid.UUID) (Book, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	b, ok := s.books[id]
	if !ok {
		return Book{}, ErrNotFound
	}
	return b, nil
}

func (s *MemoryStore) UpdateBook(_ context.Context, b Book) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.books[b.ID]; !ok {
		return Book{}, ErrNotFound
	}
	s.books[b.ID] = b
	return b, nil
}

func (s *MemoryStore) DeleteBook(_ context.Context, id uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.books[id]
	if !ok {
		return ErrNotFound
	}
	if b.AvailableCopies < b.TotalCopies {
		return ErrBookHasCopiesOut
	}
	delete(s.books, id)
	delete(s.bookTags, id)
	return nil
}

func (s *MemoryStore) ListBooks(_ context.Context, filter ListFilter) (ListResult, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	q := strings.ToLower(strings.TrimSpace(filter.Query))
	slug := strings.TrimSpace(filter.TagSlug)

	filtered := make([]Book, 0)
	for _, b := range s.books {
		if filter.AvailableOnly && b.AvailableCopies <= 0 {
			continue
		}
		if filter.RestrictIDs && !containsID(filter.OnlyIDs, b.ID) {
			continue
		}
		tags := s.tagsForBookLocked(b.ID)
		if slug != "" {
			matched := false
			for _, t := range tags {
				if t.Slug == slug {
					matched = true
					break
				}
			}
			if !matched {
				continue
			}
		}
		if q != "" {
			if !strings.Contains(strings.ToLower(b.Title), q) &&
				!strings.Contains(strings.ToLower(b.Author), q) &&
				!strings.Contains(strings.ToLower(b.ISBN), q) &&
				!strings.Contains(strings.ToLower(b.CallNumber), q) {
				continue
			}
		}
		b.Tags = tags
		filtered = append(filtered, b)
	}

	switch filter.Sort {
	case "title":
		sort.Slice(filtered, func(i, j int) bool { return strings.ToLower(filtered[i].Title) < strings.ToLower(filtered[j].Title) })
	case "rating":
		sort.Slice(filtered, func(i, j int) bool {
			if filtered[i].AvgRating == filtered[j].AvgRating {
				return filtered[i].ReviewCount > filtered[j].ReviewCount
			}
			return filtered[i].AvgRating > filtered[j].AvgRating
		})
	case "year":
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].PublishedYear > filtered[j].PublishedYear })
	default:
		sort.Slice(filtered, func(i, j int) bool { return filtered[i].CreatedAt.After(filtered[j].CreatedAt) })
	}

	total := len(filtered)
	start := (filter.Page - 1) * filter.Limit
	if start >= total {
		return ListResult{Items: []Book{}, Total: total, Page: filter.Page, Limit: filter.Limit}, nil
	}
	end := start + filter.Limit
	if end > total {
		end = total
	}
	return ListResult{Items: filtered[start:end], Total: total, Page: filter.Page, Limit: filter.Limit}, nil
}

func (s *MemoryStore) DecrementAvailable(_ context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.books[id]
	if !ok {
		return Book{}, ErrNotFound
	}
	if b.AvailableCopies <= 0 {
		return Book{}, ErrNoAvailableCopies
	}
	b.AvailableCopies--
	b.UpdatedAt = updatedAt
	s.books[id] = b
	return b, nil
}

func (s *MemoryStore) IncrementAvailable(_ context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.books[id]
	if !ok {
		return Book{}, ErrNotFound
	}
	if b.AvailableCopies >= b.TotalCopies {
		return Book{}, ErrCopiesFull
	}
	b.AvailableCopies++
	b.UpdatedAt = updatedAt
	s.books[id] = b
	return b, nil
}

func (s *MemoryStore) RemoveCopy(_ context.Context, id uuid.UUID, updatedAt time.Time) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.books[id]
	if !ok {
		return Book{}, ErrNotFound
	}
	if b.TotalCopies <= b.AvailableCopies {
		return Book{}, ErrNoCopyToRemove
	}
	b.TotalCopies--
	b.UpdatedAt = updatedAt
	s.books[id] = b
	return b, nil
}

func (s *MemoryStore) UpdateRatingSummary(_ context.Context, id uuid.UUID, avg float64, count int, updatedAt time.Time) (Book, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	b, ok := s.books[id]
	if !ok {
		return Book{}, ErrNotFound
	}
	b.AvgRating = avg
	b.ReviewCount = count
	b.UpdatedAt = updatedAt
	s.books[id] = b
	return b, nil
}

func (s *MemoryStore) CreateTag(_ context.Context, t Tag) (Tag, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.tags {
		if existing.Slug == t.Slug || strings.EqualFold(existing.Name, t.Name) {
			return Tag{}, ErrTagExists
		}
	}
	s.tags[t.ID] = t
	return t, nil
}

func (s *MemoryStore) ListTags(_ context.Context) ([]Tag, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Tag, 0, len(s.tags))
	for _, t := range s.tags {
		out = append(out, t)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out, nil
}

func (s *MemoryStore) SetBookTags(_ context.Context, bookID uuid.UUID, tagIDs []uuid.UUID) ([]Tag, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.books[bookID]; !ok {
		return nil, ErrNotFound
	}
	seen := make(map[uuid.UUID]struct{})
	unique := make([]uuid.UUID, 0, len(tagIDs))
	for _, tid := range tagIDs {
		if _, ok := s.tags[tid]; !ok {
			return nil, ErrTagNotFound
		}
		if _, dup := seen[tid]; !dup {
			seen[tid] = struct{}{}
			unique = append(unique, tid)
		}
	}
	s.bookTags[bookID] = unique
	return s.tagsForBookLocked(bookID), nil
}

func (s *MemoryStore) GetBookTags(_ context.Context, bookID uuid.UUID) ([]Tag, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	return s.tagsForBookLocked(bookID), nil
}

func (s *MemoryStore) tagsForBookLocked(bookID uuid.UUID) []Tag {
	ids := s.bookTags[bookID]
	out := make([]Tag, 0, len(ids))
	for _, tid := range ids {
		if t, ok := s.tags[tid]; ok {
			out = append(out, t)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].Name < out[j].Name })
	return out
}

func containsID(ids []uuid.UUID, id uuid.UUID) bool {
	for _, x := range ids {
		if x == id {
			return true
		}
	}
	return false
}
