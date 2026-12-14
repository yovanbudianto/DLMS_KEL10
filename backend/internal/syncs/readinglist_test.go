package syncs

import (
	"context"
	"errors"
	"testing"

	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
)

func TestOnlyStaffPublishReadingLists(t *testing.T) {
	f := newFixture(t, 1)
	ctx := context.Background()
	// A member cannot create or switch a list to public.
	if _, err := f.svc.CreateReadingList(ctx, f.alice, "Publik", "", true); !errors.Is(err, ErrPublicListStaffOnly) {
		t.Fatalf("member published a list: %v", err)
	}
	mine, err := f.svc.CreateReadingList(ctx, f.alice, "Pribadi", "", false)
	if err != nil {
		t.Fatal(err)
	}
	yes := true
	if _, err := f.svc.UpdateReadingList(ctx, f.alice, mine.ID, readinglist.UpdateInput{IsPublic: &yes}); !errors.Is(err, ErrPublicListStaffOnly) {
		t.Fatalf("member made list public: %v", err)
	}
	// Staff can, and members see it as a staff pick but not each other's lists.
	pick, err := f.svc.CreateReadingList(ctx, f.staff, "Rekomendasi", "", true)
	if err != nil {
		t.Fatalf("staff publish: %v", err)
	}
	bobView, _ := f.svc.ListReadingLists(ctx, f.bob)
	if len(bobView) != 1 || bobView[0].ID != pick.ID || bobView[0].IsMine || bobView[0].OwnerName == "" {
		t.Fatalf("bob should see only the staff pick: %+v", bobView)
	}
	if _, err := f.svc.GetReadingListDetail(ctx, &f.bob, mine.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("bob opened alice's private list: %v", err)
	}
	// A public list made by a member before the rule (old data) stays hidden from others.
	old, _ := f.svc.ReadingList.CreateList(ctx, f.carol.ID, "Lama", "", true)
	if _, err := f.svc.GetReadingListDetail(ctx, &f.bob, old.ID); !errors.Is(err, ErrForbidden) {
		t.Fatalf("member's old public list visible: %v", err)
	}
	if v, _ := f.svc.ListReadingLists(ctx, f.bob); len(v) != 1 {
		t.Fatalf("old member public list listed: %+v", v)
	}
	_ = identity.RoleMember
}
