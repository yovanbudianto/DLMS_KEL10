package syncs

import (
	"context"
	"testing"
	"time"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
	"github.com/dlms-project/dlms/backend/internal/concepts/review"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
)

type fixture struct {
	svc      *Services
	resStore *reservation.MemoryStore
	staff    identity.User
	alice    identity.User
	bob      identity.User
	carol    identity.User
	book     catalog.Book
}

func newFixture(t *testing.T, copies int) fixture {
	t.Helper()
	ctx := context.Background()
	resStore := reservation.NewMemoryStore()
	svc := &Services{
		Identity:    identity.New(identity.NewMemoryStore()),
		Session:     session.New(session.NewMemoryStore(), time.Hour),
		Catalog:     catalog.New(catalog.NewMemoryStore()),
		Circulation: circulation.New(circulation.NewMemoryStore()),
		Reservation: reservation.New(resStore),
		Review:      review.New(review.NewMemoryStore()),
		ReadingList: readinglist.New(readinglist.NewMemoryStore()),
	}
	mk := func(email string, role identity.Role) identity.User {
		u, err := svc.Identity.Register(ctx, email, "Test "+email[:3], "Password123!", role)
		if err != nil {
			t.Fatalf("register %s: %v", email, err)
		}
		return u
	}
	book, err := svc.Catalog.CreateBook(ctx, catalog.CreateBookInput{
		ISBN: "9781234567890", Title: "Test Book", Author: "Tester", PublishedYear: 2020, TotalCopies: copies,
	})
	if err != nil {
		t.Fatalf("create book: %v", err)
	}
	return fixture{
		svc: svc, resStore: resStore, book: book,
		staff: mk("staff@test.local", identity.RoleLibrarian),
		alice: mk("alice@test.local", identity.RoleMember),
		bob:   mk("bob@test.local", identity.RoleMember),
		carol: mk("carol@test.local", identity.RoleMember),
	}
}

func (f fixture) checkout(t *testing.T, u identity.User) EnrichedLoan {
	t.Helper()
	ctx := context.Background()
	loan, err := f.svc.BorrowBook(ctx, u.ID, f.book.ID)
	if err != nil {
		t.Fatalf("borrow: %v", err)
	}
	if _, err := f.svc.ConfirmHandover(ctx, f.staff, loan.ID); err != nil {
		t.Fatalf("handover: %v", err)
	}
	return loan
}

func (f fixture) stock(t *testing.T) (int, int) {
	t.Helper()
	b, err := f.svc.Catalog.GetBook(context.Background(), f.book.ID)
	if err != nil {
		t.Fatalf("get book: %v", err)
	}
	return b.AvailableCopies, b.TotalCopies
}

func TestReadyHoldCopyCannotBeTakenByOthers(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	loan := f.checkout(t, f.alice)
	hold, err := f.svc.PlaceReservation(ctx, f.bob.ID, f.book.ID)
	if err != nil {
		t.Fatalf("reserve: %v", err)
	}
	if _, promoted, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err != nil || promoted == nil {
		t.Fatalf("return: promoted=%v err=%v", promoted, err)
	}
	if avail, _ := f.stock(t); avail != 0 {
		t.Fatalf("copy should be set aside for the hold, available=%d", avail)
	}
	if _, err := f.svc.BorrowBook(ctx, f.carol.ID, f.book.ID); err == nil {
		t.Fatal("another member was able to borrow the held copy")
	}
	if _, err := f.svc.BorrowBook(ctx, f.bob.ID, f.book.ID); err != ErrClaimYourHold {
		t.Fatalf("hold owner borrowing directly: want ErrClaimYourHold, got %v", err)
	}
	if _, err := f.svc.ClaimReservation(ctx, f.bob, hold.ID); err != nil {
		t.Fatalf("claim: %v", err)
	}
}

func TestExpiredHoldPassesCopyToNextMember(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	loan := f.checkout(t, f.alice)
	first, _ := f.svc.PlaceReservation(ctx, f.bob.ID, f.book.ID)
	second, _ := f.svc.PlaceReservation(ctx, f.carol.ID, f.book.ID)
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err != nil {
		t.Fatalf("return: %v", err)
	}

	// Push the first hold's claim window into the past.
	r, _ := f.resStore.GetByID(ctx, first.ID)
	past := time.Now().Add(-time.Hour)
	r.ExpiresAt = &past
	if _, err := f.resStore.Update(ctx, r); err != nil {
		t.Fatalf("update: %v", err)
	}

	n, err := f.svc.ExpireStaleHolds(ctx)
	if err != nil || n != 1 {
		t.Fatalf("expire: n=%d err=%v", n, err)
	}
	if got, _ := f.svc.Reservation.Get(ctx, first.ID); got.Status != reservation.StatusCancelled {
		t.Fatalf("expired hold status = %s", got.Status)
	}
	if got, _ := f.svc.Reservation.Get(ctx, second.ID); got.Status != reservation.StatusReady {
		t.Fatalf("next hold status = %s, want ready", got.Status)
	}
	if avail, _ := f.stock(t); avail != 0 {
		t.Fatalf("copy should stay set aside for the next hold, available=%d", avail)
	}

	// Expire the second hold as well: nobody is left, so the copy returns to the shelf.
	r2, _ := f.resStore.GetByID(ctx, second.ID)
	r2.ExpiresAt = &past
	_, _ = f.resStore.Update(ctx, r2)
	if _, err := f.svc.ExpireStaleHolds(ctx); err != nil {
		t.Fatalf("expire 2: %v", err)
	}
	if avail, total := f.stock(t); avail != 1 || total != 1 {
		t.Fatalf("stock = %d/%d, want 1/1", avail, total)
	}
}

func TestLostIncidentClosesLoanAndRemovesCopy(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 2)
	loan := f.checkout(t, f.alice)
	updated, err := f.svc.RecordLoanIncident(ctx, f.staff, loan.ID, circulation.IncidentLost, "lost on bus", nil)
	if err != nil {
		t.Fatalf("incident: %v", err)
	}
	if updated.Status != circulation.StatusReturned || updated.CompensationStatus != circulation.CompPending {
		t.Fatalf("loan after lost: status=%s comp=%s", updated.Status, updated.CompensationStatus)
	}
	if avail, total := f.stock(t); avail != 1 || total != 1 {
		t.Fatalf("stock = %d/%d, want 1/1", avail, total)
	}
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err == nil {
		t.Fatal("a lost (closed) loan must not be returnable")
	}
}

func TestRestockPromotesWaitingHold(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	f.checkout(t, f.alice)
	hold, _ := f.svc.PlaceReservation(ctx, f.bob.ID, f.book.ID)
	two := 2
	if _, err := f.svc.UpdateBook(ctx, f.book.ID, catalog.UpdateBookInput{TotalCopies: &two}); err != nil {
		t.Fatalf("update: %v", err)
	}
	if got, _ := f.svc.Reservation.Get(ctx, hold.ID); got.Status != reservation.StatusReady {
		t.Fatalf("hold status = %s, want ready", got.Status)
	}
	if avail, total := f.stock(t); avail != 0 || total != 2 {
		t.Fatalf("stock = %d/%d, want 0/2", avail, total)
	}
}

func TestDeleteBookBlockedWhileCopyOut(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	loan := f.checkout(t, f.alice)
	if err := f.svc.Catalog.DeleteBook(ctx, f.book.ID); err != catalog.ErrBookHasCopiesOut {
		t.Fatalf("delete with copy out: %v", err)
	}
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err != nil {
		t.Fatalf("return: %v", err)
	}
	if err := f.svc.Catalog.DeleteBook(ctx, f.book.ID); err != nil {
		t.Fatalf("delete after return: %v", err)
	}
}

func TestStaffCannotBorrowOrReserve(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	if _, err := f.svc.BorrowBook(ctx, f.staff.ID, f.book.ID); err != ErrStaffCannotBorrow {
		t.Fatalf("librarian borrow: want ErrStaffCannotBorrow, got %v", err)
	}
	f.checkout(t, f.alice)
	if _, err := f.svc.PlaceReservation(ctx, f.staff.ID, f.book.ID); err != ErrStaffCannotBorrow {
		t.Fatalf("librarian reserve: want ErrStaffCannotBorrow, got %v", err)
	}
	if avail, _ := f.stock(t); avail != 0 {
		t.Fatalf("stock changed by a refused borrow: available=%d", avail)
	}
}

func TestReportAndSearch(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 3)
	admin, err := f.svc.Identity.Register(ctx, "boss@test.local", "Boss", "Password123!", identity.RoleAdmin)
	if err != nil {
		t.Fatal(err)
	}
	first := f.checkout(t, f.alice)
	f.checkout(t, f.bob)
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, first.ID); err != nil {
		t.Fatal(err)
	}

	period, err := ParseReportPeriod("", "")
	if err != nil {
		t.Fatal(err)
	}
	rep, err := f.svc.BuildReport(ctx, admin, period)
	if err != nil {
		t.Fatalf("report: %v", err)
	}
	if rep.Loans.Requested != 2 || rep.Loans.Returned != 1 || rep.Loans.StillOut != 1 {
		t.Fatalf("loan stats = %+v", rep.Loans)
	}
	if len(rep.TopBooks) != 1 || rep.TopBooks[0].Loans != 2 || rep.Snapshot.Users == nil {
		t.Fatalf("top books = %+v users=%v", rep.TopBooks, rep.Snapshot.Users)
	}
	if len(rep.Daily) != 30 {
		t.Fatalf("daily buckets = %d, want 30", len(rep.Daily))
	}
	if _, err := f.svc.BuildReport(ctx, f.staff, period); err != ErrForbidden {
		t.Fatalf("librarian report: want ErrForbidden, got %v", err)
	}

	filter := circulation.ListFilter{}
	if err := f.svc.ApplyLoanSearch(ctx, &filter, "bob@test"); err != nil {
		t.Fatal(err)
	}
	page, err := f.svc.ListLoansEnriched(ctx, filter)
	if err != nil {
		t.Fatal(err)
	}
	if page.Total != 1 || page.Items[0].UserID != f.bob.ID {
		t.Fatalf("search by member email: total=%d", page.Total)
	}
	filter = circulation.ListFilter{}
	_ = f.svc.ApplyLoanSearch(ctx, &filter, "no such thing")
	if page, _ := f.svc.ListLoansEnriched(ctx, filter); page.Total != 0 {
		t.Fatalf("unmatched search returned %d loans", page.Total)
	}

	if _, err := ParseReportPeriod("2026-02-01", "2026-01-01"); err != ErrInvalidReportSpan {
		t.Fatalf("reversed range: %v", err)
	}
	if _, err := ParseReportPeriod("01-01-2026", ""); err != ErrInvalidReportDate {
		t.Fatalf("bad date: %v", err)
	}
}

func TestDeleteBookCleansReferencesButKeepsLoanHistory(t *testing.T) {
	ctx := context.Background()
	f := newFixture(t, 1)
	loan := f.checkout(t, f.alice)
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.Review.UpsertReview(ctx, f.alice.ID, f.book.ID, 5, "great"); err != nil {
		t.Fatalf("review: %v", err)
	}
	list, err := f.svc.ReadingList.CreateList(ctx, f.bob.ID, "Shelf", "", false)
	if err != nil {
		t.Fatalf("list: %v", err)
	}
	if _, err := f.svc.ReadingList.AddItem(ctx, f.bob.ID, list.ID, f.book.ID, ""); err != nil {
		t.Fatalf("add item: %v", err)
	}

	if err := f.svc.DeleteBook(ctx, f.book.ID); err != nil {
		t.Fatalf("delete: %v", err)
	}
	if revs, _ := f.svc.Review.ListByBook(ctx, f.book.ID); len(revs) != 0 {
		t.Fatalf("reviews left behind: %d", len(revs))
	}
	if items, _ := f.svc.ReadingList.ListItems(ctx, list.ID); len(items) != 0 {
		t.Fatalf("list items left behind: %d", len(items))
	}
	hist, err := f.svc.ListLoansEnriched(ctx, circulation.ListFilter{})
	if err != nil || hist.Total != 1 || hist.Items[0].BookTitle != DeletedBookTitle {
		t.Fatalf("loan history after delete: total=%d err=%v", hist.Total, err)
	}
}
