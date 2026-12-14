package review

import (
	"context"
	"sort"
	"sync"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu   sync.RWMutex
	rows map[uuid.UUID]Review
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{rows: make(map[uuid.UUID]Review)}
}

func (s *MemoryStore) Upsert(_ context.Context, r Review) (Review, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, existing := range s.rows {
		if existing.BookID == r.BookID && existing.UserID == r.UserID {
			existing.Rating = r.Rating
			existing.Comment = r.Comment
			existing.UpdatedAt = r.UpdatedAt
			s.rows[id] = existing
			return existing, nil
		}
	}
	s.rows[r.ID] = r
	return r, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (Review, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	r, ok := s.rows[id]
	if !ok {
		return Review{}, ErrNotFound
	}
	return r, nil
}

func (s *MemoryStore) Delete(_ context.Context, id uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.rows[id]; !ok {
		return ErrNotFound
	}
	delete(s.rows, id)
	return nil
}

func (s *MemoryStore) ListByBook(_ context.Context, bookID uuid.UUID) ([]Review, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]Review, 0)
	for _, r := range s.rows {
		if r.BookID == bookID {
			out = append(out, r)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func (s *MemoryStore) DeleteByBook(_ context.Context, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for id, r := range s.rows {
		if r.BookID == bookID {
			delete(s.rows, id)
		}
	}
	return nil
}
