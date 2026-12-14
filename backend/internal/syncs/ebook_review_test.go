package syncs

import (
	"context"
	"errors"
	"testing"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
)

func TestReviewRequiresBorrowedBook(t *testing.T) {
	f := newFixture(t, 2)
	ctx := context.Background()
	// Never borrowed: refused.
	if _, err := f.svc.SubmitReview(ctx, f.alice, f.book.ID, 5, "Bagus"); !errors.Is(err, ErrReviewRequiresLoan) {
		t.Fatalf("review without loan accepted: %v", err)
	}
	// Staff never borrow, so they cannot rate either.
	if _, err := f.svc.SubmitReview(ctx, f.staff, f.book.ID, 4, ""); !errors.Is(err, ErrReviewRequiresLoan) {
		t.Fatalf("staff review accepted: %v", err)
	}
	// A pending request (not handed over yet) is not enough.
	loan, err := f.svc.BorrowBook(ctx, f.alice.ID, f.book.ID)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.SubmitReview(ctx, f.alice, f.book.ID, 5, ""); !errors.Is(err, ErrReviewRequiresLoan) {
		t.Fatalf("review on pending loan accepted: %v", err)
	}
	detail, _ := f.svc.GetBookDetail(ctx, f.book.ID, &f.alice.ID)
	if detail.CanReview {
		t.Fatal("can_review true before handover")
	}
	// After handover (and after return) the reader may rate.
	if _, err := f.svc.ConfirmHandover(ctx, f.staff, loan.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.SubmitReview(ctx, f.alice, f.book.ID, 5, "Sangat membantu"); err != nil {
		t.Fatalf("review after handover refused: %v", err)
	}
	if _, _, err := f.svc.ReturnBook(ctx, f.staff, loan.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := f.svc.SubmitReview(ctx, f.alice, f.book.ID, 4, "Edit setelah kembali"); err != nil {
		t.Fatalf("editing review after return refused: %v", err)
	}
	detail, _ = f.svc.GetBookDetail(ctx, f.book.ID, &f.alice.ID)
	if !detail.CanReview || detail.Book.ReviewCount != 1 {
		t.Fatalf("detail after review: can=%v count=%d", detail.CanReview, detail.Book.ReviewCount)
	}
}

func TestEbookAccessListingAndCleanup(t *testing.T) {
	f := withVerification(t)
	f.svc.Ebook = ebook.New(ebook.NewMemoryStore())
	ctx := context.Background()
	pdf := demoPDF("Test Book", "Tester", []string{"Catatan singkat untuk pengujian e-book DLMS.", "Paragraf kedua berisi teks tambahan supaya ukuran file realistis untuk dibaca.", "Paragraf ketiga."})
	if !ebook.ValidPDF(pdf) {
		t.Fatal("demo PDF is not a valid PDF")
	}
	if _, err := f.svc.UploadEbook(ctx, f.alice, f.book.ID, "x.pdf", pdf); !errors.Is(err, ErrForbidden) {
		t.Fatalf("member uploaded e-book: %v", err)
	}
	if _, err := f.svc.UploadEbook(ctx, f.staff, f.book.ID, "x.pdf", []byte("bukan pdf sama sekali, hanya teks biasa yang cukup panjang")); !errors.Is(err, ebook.ErrInvalidFile) {
		t.Fatalf("non-PDF accepted: %v", err)
	}
	info, err := f.svc.UploadEbook(ctx, f.staff, f.book.ID, `..\..\rahasia`, pdf)
	if err != nil {
		t.Fatalf("upload: %v", err)
	}
	if info.FileName != "rahasia.pdf" {
		t.Fatalf("file name not cleaned: %q", info.FileName)
	}
	// Unverified member: blocked; verified member and staff: allowed.
	if _, err := f.svc.OpenEbook(ctx, f.alice, f.book.ID); !errors.Is(err, ErrVerificationRequired) {
		t.Fatalf("unverified member read e-book: %v", err)
	}
	v, _ := f.svc.Verification.Submit(ctx, f.alice.ID, ktp("3578014507020003"))
	if _, err := f.svc.Verification.Approve(ctx, v.ID, f.staff.ID); err != nil {
		t.Fatal(err)
	}
	if e, err := f.svc.OpenEbook(ctx, f.alice, f.book.ID); err != nil || len(e.Content) != len(pdf) {
		t.Fatalf("verified member cannot read: %v", err)
	}
	if _, err := f.svc.OpenEbook(ctx, f.staff, f.book.ID); err != nil {
		t.Fatalf("staff cannot read: %v", err)
	}
	// Listing: badge and e-book-only filter.
	other, err := f.svc.Catalog.CreateBook(ctx, catalog.CreateBookInput{ISBN: "9780306406157", Title: "Tanpa E-book", Author: "Penulis Uji", PublishedYear: 2020, TotalCopies: 1})
	if err != nil {
		t.Fatalf("create book: %v", err)
	}
	all, _ := f.svc.ListBooks(ctx, catalog.ListFilter{Page: 1, Limit: 10}, false)
	only, _ := f.svc.ListBooks(ctx, catalog.ListFilter{Page: 1, Limit: 10}, true)
	if all.Total != 2 || only.Total != 1 || !only.Items[0].HasEbook || only.Items[0].ID != f.book.ID {
		t.Fatalf("listing: all=%d only=%d", all.Total, only.Total)
	}
	// Deleting the book removes its e-book (sync DeleteBook).
	if err := f.svc.DeleteBook(ctx, f.book.ID); err != nil {
		t.Fatal(err)
	}
	if info, _ := f.svc.Ebook.Find(ctx, f.book.ID); info != nil {
		t.Fatal("e-book survived book deletion")
	}
	_ = other
	_ = verification.StatusVerified
}
