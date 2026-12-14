package readinglist

import (
	"context"
	"sort"
	"strings"
	"sync"

	"github.com/google/uuid"
)

type MemoryStore struct {
	mu    sync.RWMutex
	lists map[uuid.UUID]ReadingList
	items map[uuid.UUID]map[uuid.UUID]ListItem
}

func NewMemoryStore() *MemoryStore {
	return &MemoryStore{
		lists: make(map[uuid.UUID]ReadingList),
		items: make(map[uuid.UUID]map[uuid.UUID]ListItem),
	}
}

func (s *MemoryStore) Create(_ context.Context, rl ReadingList) (ReadingList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, existing := range s.lists {
		if existing.UserID == rl.UserID &&
			strings.EqualFold(existing.Title, rl.Title) &&
			rl.CreatedAt.Sub(existing.CreatedAt) < DuplicateWindow {
			return ReadingList{}, ErrDuplicate
		}
	}
	s.lists[rl.ID] = rl
	s.items[rl.ID] = make(map[uuid.UUID]ListItem)
	return rl, nil
}

func (s *MemoryStore) GetByID(_ context.Context, id uuid.UUID) (ReadingList, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	rl, ok := s.lists[id]
	if !ok {
		return ReadingList{}, ErrNotFound
	}
	rl.ItemCount = len(s.items[id])
	return rl, nil
}

func (s *MemoryStore) Update(_ context.Context, rl ReadingList) (ReadingList, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.lists[rl.ID]; !ok {
		return ReadingList{}, ErrNotFound
	}
	rl.ItemCount = len(s.items[rl.ID])
	s.lists[rl.ID] = rl
	return rl, nil
}

func (s *MemoryStore) Delete(_ context.Context, id uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.lists[id]; !ok {
		return ErrNotFound
	}
	delete(s.lists, id)
	delete(s.items, id)
	return nil
}

func (s *MemoryStore) ListAccessible(_ context.Context, userID uuid.UUID) ([]ReadingList, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	out := make([]ReadingList, 0)
	for _, rl := range s.lists {
		if rl.UserID == userID || rl.IsPublic {
			rl.ItemCount = len(s.items[rl.ID])
			out = append(out, rl)
		}
	}
	sort.Slice(out, func(i, j int) bool { return out[i].UpdatedAt.After(out[j].UpdatedAt) })
	return out, nil
}

func (s *MemoryStore) AddItem(_ context.Context, item ListItem) (ListItem, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if _, ok := s.lists[item.ListID]; !ok {
		return ListItem{}, ErrNotFound
	}
	if s.items[item.ListID] == nil {
		s.items[item.ListID] = make(map[uuid.UUID]ListItem)
	}
	s.items[item.ListID][item.BookID] = item
	return item, nil
}

func (s *MemoryStore) RemoveItem(_ context.Context, listID, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	m, ok := s.items[listID]
	if !ok {
		return ErrNotFound
	}
	if _, exists := m[bookID]; !exists {
		return ErrItemNotFound
	}
	delete(m, bookID)
	return nil
}

func (s *MemoryStore) ListItems(_ context.Context, listID uuid.UUID) ([]ListItem, error) {
	s.mu.RLock()
	defer s.mu.RUnlock()
	if _, ok := s.lists[listID]; !ok {
		return nil, ErrNotFound
	}
	out := make([]ListItem, 0, len(s.items[listID]))
	for _, it := range s.items[listID] {
		out = append(out, it)
	}
	sort.Slice(out, func(i, j int) bool { return out[i].AddedAt.After(out[j].AddedAt) })
	return out, nil
}

func (s *MemoryStore) RemoveItemEverywhere(_ context.Context, bookID uuid.UUID) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, m := range s.items {
		delete(m, bookID)
	}
	return nil
}
