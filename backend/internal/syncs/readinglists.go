package syncs

import (
	"context"
	"errors"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
)

// ErrPublicListStaffOnly: only librarians and admins publish reading lists for
// everyone; a member's lists stay private (Identity × ReadingList).
var ErrPublicListStaffOnly = errors.New("only librarians and admins can make a reading list public")

// ReadingListView adds who owns the list, so the page can split "mine" from staff picks.
type ReadingListView struct {
	readinglist.ReadingList
	OwnerName string `json:"owner_name"`
	IsMine    bool   `json:"is_mine"`
}

func (s *Services) ownerIsStaff(ctx context.Context, userID uuid.UUID) bool {
	u, err := s.Identity.GetByID(ctx, userID)
	return err == nil && isStaff(u)
}

func (s *Services) CreateReadingList(ctx context.Context, actor identity.User, title, description string, isPublic bool) (readinglist.ReadingList, error) {
	if isPublic && !isStaff(actor) {
		return readinglist.ReadingList{}, ErrPublicListStaffOnly
	}
	return s.ReadingList.CreateList(ctx, actor.ID, title, description, isPublic)
}

func (s *Services) UpdateReadingList(ctx context.Context, actor identity.User, listID uuid.UUID, in readinglist.UpdateInput) (readinglist.ReadingList, error) {
	if in.IsPublic != nil && *in.IsPublic && !isStaff(actor) {
		return readinglist.ReadingList{}, ErrPublicListStaffOnly
	}
	return s.ReadingList.UpdateList(ctx, actor.ID, listID, in)
}

// ListReadingLists returns the actor's own lists plus public lists published by
// staff. A public list whose owner is no longer staff is treated as private.
func (s *Services) ListReadingLists(ctx context.Context, actor identity.User) ([]ReadingListView, error) {
	lists, err := s.ReadingList.ListAccessible(ctx, actor.ID)
	if err != nil {
		return nil, err
	}
	names := map[uuid.UUID]string{}
	staff := map[uuid.UUID]bool{}
	out := make([]ReadingListView, 0, len(lists))
	for _, rl := range lists {
		mine := rl.UserID == actor.ID
		if _, seen := names[rl.UserID]; !seen {
			if u, err := s.Identity.GetByID(ctx, rl.UserID); err == nil {
				names[rl.UserID], staff[rl.UserID] = u.FullName, isStaff(u)
			} else {
				names[rl.UserID] = ""
			}
		}
		if !mine && !(rl.IsPublic && staff[rl.UserID]) {
			continue
		}
		out = append(out, ReadingListView{ReadingList: rl, OwnerName: names[rl.UserID], IsMine: mine})
	}
	return out, nil
}
