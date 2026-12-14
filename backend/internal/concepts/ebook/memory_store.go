package ebook

import (
	"context"
	"sync"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu    sync.RWMutex
	items map[uuid.UUID]Ebook
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{items: make(map[uuid.UUID]Ebook)}
}

func (s *MemoryStore) Put(_ context.Context, e Ebook) (Info, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	e.Content = append([]byte(nil), e.Content...)
	s.items[e.BookID] = e
	return e.Info, nil
}

func (s *MemoryStore) Get(_ context.Context, bookID uuid.UUID) (Ebook, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	e, ok := s.items[bookID]
	if !ok {
		return Ebook{}, ErrNotFound
	}
	return e, nil
}

func (s *MemoryStore) GetInfo(ctx context.Context, bookID uuid.UUID) (Info, error) {
	e, err := s.Get(ctx, bookID)
	return e.Info, err
}

func (s *MemoryStore) Delete(_ context.Context, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.items[bookID]; !ok {
		return ErrNotFound
	}
	delete(s.items, bookID)
	return nil
}

func (s *MemoryStore) ListBookIDs(_ context.Context) ([]uuid.UUID, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	ids := make([]uuid.UUID, 0, len(s.items))
	for id := range s.items {
		ids = append(ids, id)
	}
	return ids, nil
}
