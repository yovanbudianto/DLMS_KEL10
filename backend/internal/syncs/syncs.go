package syncs

import (
	"context"
	"errors"
	"sync"
	"time"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/readinglist"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
	"github.com/dlms-project/dlms/backend/internal/concepts/review"
	"github.com/dlms-project/dlms/backend/internal/concepts/session"
	"github.com/dlms-project/dlms/backend/internal/concepts/verification"
	"github.com/dlms-project/dlms/backend/internal/integrations"
)

var (
	ErrForbidden            = errors.New("syncs: forbidden action")
	ErrBookCurrentlyInStock = errors.New("syncs: book currently has copies available; borrow directly instead of reserving")
	ErrCannotReserveOwnLoan = errors.New("syncs: cannot reserve a book you already have on loan")
	ErrRenewBlockedByHold   = errors.New("syncs: cannot renew loan while other members are waiting in the reservation queue")
	ErrClaimYourHold        = errors.New("syncs: a copy is already set aside for your reservation; claim it from the Reservations page")
)

// holdSweepMu serialises expiry sweeps so a stale hold is never released twice.
var holdSweepMu sync.Mutex

type Services struct {
	Identity     *identity.Concept
	Session      *session.Concept
	Catalog      *catalog.Concept
	Circulation  *circulation.Concept
	Reservation  *reservation.Concept
	Review       *review.Concept
	ReadingList  *readinglist.Concept
	Verification *verification.Concept
	Ebook        *ebook.Concept
	Notifier     integrations.Notifier
}

type AuthResult struct {
	User      identity.User `json:"user"`
	CSRFToken string        `json:"csrf_token"`
	RawToken  string        `json:"-"`
}

type AuthenticatedActor struct {
	User     identity.User
	Session  session.Session
	RawToken string
}

// ReviewWithAuthor exposes only public review fields plus caller-relative ownership (F6 allowlist).
type ReviewWithAuthor struct {
	ID         uuid.UUID `json:"id"`
	BookID     uuid.UUID `json:"book_id"`
	Rating     int       `json:"rating"`
	Comment    string    `json:"comment"`
	AuthorName string    `json:"author_name"`
	IsMine     bool      `json:"is_mine"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

type BookDetail struct {
	Book catalog.Book `json:"book"`
	// CanReview: the viewer has borrowed this book before (Sync SubmitReview rule).
	CanReview bool `json:"can_review"`
	// Ebook: the digital edition, if staff uploaded one.
	Ebook           *ebook.Info              `json:"ebook,omitempty"`
	Reviews         []ReviewWithAuthor       `json:"reviews"`
	WaitlistCount   int                      `json:"waitlist_count"`
	UserActiveLoan  *circulation.Loan        `json:"user_active_loan,omitempty"`
	UserReservation *reservation.Reservation `json:"user_reservation,omitempty"`
}

type EnrichedLoan struct {
	circulation.Loan
	BookTitle  string `json:"book_title"`
	BookAuthor string `json:"book_author"`
	BookISBN   string `json:"book_isbn"`
	UserName   string `json:"user_name"`
	UserEmail  string `json:"user_email"`
}

type EnrichedLoansPage struct {
	Items []EnrichedLoan `json:"items"`
	Total int            `json:"total"`
	Page  int            `json:"page"`
	Limit int            `json:"limit"`
}

type EnrichedReservation struct {
	reservation.Reservation
	BookTitle  string `json:"book_title"`
	BookAuthor string `json:"book_author"`
	CallNumber string `json:"call_number,omitempty"`
	UserName   string `json:"user_name"`
	UserEmail  string `json:"user_email,omitempty"`
}

type ReadingListEntry struct {
	readinglist.ListItem
	Book *catalog.Book `json:"book,omitempty"`
}

type ReadingListDetail struct {
	List      readinglist.ReadingList `json:"list"`
	OwnerName string                  `json:"owner_name"`
	Items     []ReadingListEntry      `json:"items"`
}

type DashboardSummary struct {
	ActiveLoansCount  int                   `json:"active_loans_count"`
	PendingLoansCount int                   `json:"pending_loans_count"`
	ReadyHoldsCount   int                   `json:"ready_holds_count"`
	WaitingHoldsCount int                   `json:"waiting_holds_count"`
	ReadingListsCount int                   `json:"reading_lists_count"`
	TotalBooksCount   int                   `json:"total_books_count"`
	RecentLoans       []EnrichedLoan        `json:"recent_loans"`
	ActiveHolds       []EnrichedReservation `json:"active_holds"`
	FeaturedBooks     []catalog.Book        `json:"featured_books"`
}

// Sync 1: RegisterUser (identity.Register + session.Create)
// Sync 2: LoginUser (identity.Authenticate + session.Create)
func (s *Services) LoginUser(ctx context.Context, email, password string) (AuthResult, error) {
	u, err := s.Identity.Authenticate(ctx, email, password)
	if err != nil {
		return AuthResult{}, err
	}
	sess, err := s.Session.Create(ctx, u.ID)
	if err != nil {
		return AuthResult{}, err
	}
	return AuthResult{User: u, CSRFToken: sess.Session.CSRFToken, RawToken: sess.RawToken}, nil
}

// Sync 3: LogoutUser (session.Revoke)
func (s *Services) LogoutUser(ctx context.Context, rawToken string) error {
	return s.Session.Revoke(ctx, rawToken)
}

// RequestPasswordReset issues a single-use reset token for an active email address.
func (s *Services) RequestPasswordReset(ctx context.Context, email string) (string, time.Time, bool, error) {
	return s.Identity.RequestPasswordReset(ctx, email)
}

// ResetPassword validates the token, updates the password, and revokes all active sessions for that user.
func (s *Services) ResetPassword(ctx context.Context, rawToken, newPassword string) error {
	userID, err := s.Identity.ResetPassword(ctx, rawToken, newPassword)
	if err != nil {
		return err
	}
	return s.Session.RevokeAllForUser(ctx, userID)
}

// Sync 4: AuthenticateSession (session.Validate + identity.GetByID)
func (s *Services) AuthenticateSession(ctx context.Context, rawToken string) (AuthenticatedActor, error) {
	sess, err := s.Session.Validate(ctx, rawToken)
	if err != nil {
		return AuthenticatedActor{}, err
	}
	u, err := s.Identity.GetByID(ctx, sess.UserID)
	if err != nil {
		return AuthenticatedActor{}, err
	}
	if !u.IsActive {
		return AuthenticatedActor{}, identity.ErrAccountInactive
	}
	return AuthenticatedActor{User: u, Session: sess, RawToken: rawToken}, nil
}

// Sync 5: SetUserStatus (identity.SetActive + session.RevokeAllForUser when deactivated)
func (s *Services) SetUserStatus(ctx context.Context, actorID, targetID uuid.UUID, active bool) (identity.User, error) {
	u, err := s.Identity.SetActive(ctx, actorID, targetID, active)
	if err != nil {
		return identity.User{}, err
	}
	if !active {
		if err := s.Session.RevokeAllForUser(ctx, targetID); err != nil {
			return identity.User{}, err
		}
	}
	return u, nil
}

// Sync 6: GetBookDetail (catalog.GetBook + review.ListByBook + identity.GetByID + reservation.CountWaitingForBook + circulation.GetActiveLoanForBook)
func (s *Services) GetBookDetail(ctx context.Context, bookID uuid.UUID, viewerID *uuid.UUID) (BookDetail, error) {
	_, _ = s.ExpireStaleHolds(ctx)
	book, err := s.Catalog.GetBook(ctx, bookID)
	if err != nil {
		return BookDetail{}, err
	}
	revs, err := s.Review.ListByBook(ctx, bookID)
	if err != nil {
		return BookDetail{}, err
	}
	enrichedRevs := make([]ReviewWithAuthor, 0, len(revs))
	for _, r := range revs {
		authorName := "Library Member"
		if u, err := s.Identity.GetByID(ctx, r.UserID); err == nil {
			authorName = u.FullName
		}
		isMine := viewerID != nil && *viewerID == r.UserID
		enrichedRevs = append(enrichedRevs, ReviewWithAuthor{
			ID:         r.ID,
			BookID:     r.BookID,
			Rating:     r.Rating,
			Comment:    r.Comment,
			AuthorName: authorName,
			IsMine:     isMine,
			CreatedAt:  r.CreatedAt,
			UpdatedAt:  r.UpdatedAt,
		})
	}
	waitCount, err := s.Reservation.CountWaitingForBook(ctx, bookID)
	if err != nil {
		return BookDetail{}, err
	}
	var activeLoan *circulation.Loan
	var myHold *reservation.Reservation
	if viewerID != nil && *viewerID != uuid.Nil {
		activeLoan, err = s.Circulation.GetActiveLoanForBook(ctx, *viewerID, bookID)
		if err != nil {
			return BookDetail{}, err
		}
		myHold, err = s.Reservation.GetOpenForUserAndBook(ctx, *viewerID, bookID)
		if err != nil {
			return BookDetail{}, err
		}
	}
	canReview := false
	if viewerID != nil && *viewerID != uuid.Nil {
		canReview, err = s.Circulation.HasBorrowed(ctx, *viewerID, bookID)
		if err != nil {
			return BookDetail{}, err
		}
	}
	var ebookInfo *ebook.Info
	if s.Ebook != nil {
		if ebookInfo, err = s.Ebook.Find(ctx, bookID); err != nil {
			return BookDetail{}, err
		}
	}
	return BookDetail{
		Book:            book,
		CanReview:       canReview,
		Ebook:           ebookInfo,
		Reviews:         enrichedRevs,
		WaitlistCount:   waitCount,
		UserActiveLoan:  activeLoan,
		UserReservation: myHold,
	}, nil
}

// Sync 7: BorrowBook (catalog.DecrementAvailable + circulation.RequestLoan awaiting librarian handover)
// Copies set aside for ready reservations are not part of available stock, so a
// direct borrow can never take a copy that is being held for someone else.
func (s *Services) BorrowBook(ctx context.Context, userID, bookID uuid.UUID) (EnrichedLoan, error) {
	if err := s.ensureMemberBorrower(ctx, userID); err != nil {
		return EnrichedLoan{}, err
	}
	myHold, err := s.Reservation.GetOpenForUserAndBook(ctx, userID, bookID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	if myHold != nil && myHold.Status == reservation.StatusReady {
		return EnrichedLoan{}, ErrClaimYourHold
	}
	book, err := s.Catalog.DecrementAvailable(ctx, bookID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	loan, err := s.Circulation.RequestLoan(ctx, userID, bookID)
	if err != nil {
		_, _ = s.Catalog.IncrementAvailable(ctx, bookID)
		return EnrichedLoan{}, err
	}
	// A waiting hold for a book the member now borrows directly is no longer needed.
	if myHold != nil && myHold.Status == reservation.StatusWaiting {
		_, _ = s.Reservation.Cancel(ctx, myHold.ID)
	}
	return s.enrichLoan(ctx, loan, &book), nil
}

// Sync 7b: ConfirmHandover (librarian confirms physical handover, starting 7-day loan clock)
func (s *Services) ConfirmHandover(ctx context.Context, actor identity.User, loanID uuid.UUID) (EnrichedLoan, error) {
	if actor.Role == identity.RoleMember {
		return EnrichedLoan{}, ErrForbidden
	}
	loan, err := s.Circulation.ConfirmHandover(ctx, loanID, circulation.DefaultLoanDays)
	if err != nil {
		return EnrichedLoan{}, err
	}
	return s.enrichLoan(ctx, loan, nil), nil
}

// Sync 7c: RejectLoan (librarian rejects pending loan request and returns copy to catalog)
func (s *Services) RejectLoan(ctx context.Context, actor identity.User, loanID uuid.UUID) (EnrichedLoan, error) {
	if actor.Role == identity.RoleMember {
		return EnrichedLoan{}, ErrForbidden
	}
	rejected, err := s.Circulation.RejectLoan(ctx, loanID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	book, _, err := s.releaseCopy(ctx, rejected.BookID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	return s.enrichLoan(ctx, rejected, &book), nil
}

// Sync 8: ReturnBook (librarian confirms return + fine calculation + catalog.IncrementAvailable + reservation.PromoteNextInQueue)
func (s *Services) ReturnBook(ctx context.Context, actor identity.User, loanID uuid.UUID) (EnrichedLoan, *reservation.Reservation, error) {
	if actor.Role == identity.RoleMember {
		return EnrichedLoan{}, nil, ErrForbidden
	}
	returned, err := s.Circulation.MarkReturned(ctx, loanID)
	if err != nil {
		return EnrichedLoan{}, nil, err
	}
	book, promoted, err := s.releaseCopy(ctx, returned.BookID)
	if err != nil {
		return EnrichedLoan{}, nil, err
	}
	return s.enrichLoan(ctx, returned, &book), promoted, nil
}

// Sync 8b: RecordLoanIncident (librarian records damaged/lost book & compensation)
func (s *Services) RecordLoanIncident(ctx context.Context, actor identity.User, loanID uuid.UUID, kind circulation.IncidentType, note string, overrideAmount *int) (EnrichedLoan, error) {
	if actor.Role == identity.RoleMember {
		return EnrichedLoan{}, ErrForbidden
	}
	updated, err := s.Circulation.RecordIncident(ctx, loanID, kind, note, overrideAmount)
	if err != nil {
		return EnrichedLoan{}, err
	}
	if kind == circulation.IncidentLost {
		// The copy is gone for good: drop it from inventory instead of returning it to stock.
		if _, err := s.Catalog.RemoveLostCopy(ctx, updated.BookID); err != nil && !errors.Is(err, catalog.ErrNoCopyToRemove) {
			return EnrichedLoan{}, err
		}
	}
	return s.enrichLoan(ctx, updated, nil), nil
}

// Sync 8c: SettleLoanCompensation (librarian marks compensation settled)
func (s *Services) SettleLoanCompensation(ctx context.Context, actor identity.User, loanID uuid.UUID) (EnrichedLoan, error) {
	if actor.Role == identity.RoleMember {
		return EnrichedLoan{}, ErrForbidden
	}
	updated, err := s.Circulation.SettleCompensation(ctx, loanID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	return s.enrichLoan(ctx, updated, nil), nil
}

// Sync 9: RenewLoan (circulation.GetLoan + ownership check + reservation.CountWaitingForBook + circulation.RenewLoan)
func (s *Services) RenewLoan(ctx context.Context, actor identity.User, loanID uuid.UUID) (EnrichedLoan, error) {
	existing, err := s.Circulation.GetLoan(ctx, loanID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	// Finding F7: only the member who placed the hold may claim it and incur a loan.
	if existing.UserID != actor.ID {
		return EnrichedLoan{}, ErrForbidden
	}
	waitCount, err := s.Reservation.CountWaitingForBook(ctx, existing.BookID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	if waitCount > 0 {
		return EnrichedLoan{}, ErrRenewBlockedByHold
	}
	renewed, err := s.Circulation.RenewLoan(ctx, loanID, 7)
	if err != nil {
		return EnrichedLoan{}, err
	}
	return s.enrichLoan(ctx, renewed, nil), nil
}

// Sync 10: PlaceReservation (catalog.GetBook [must have 0 available] + circulation.GetActiveLoanForBook + reservation.Create)
func (s *Services) PlaceReservation(ctx context.Context, userID, bookID uuid.UUID) (EnrichedReservation, error) {
	if err := s.ensureMemberBorrower(ctx, userID); err != nil {
		return EnrichedReservation{}, err
	}
	book, err := s.Catalog.GetBook(ctx, bookID)
	if err != nil {
		return EnrichedReservation{}, err
	}
	if book.AvailableCopies > 0 {
		return EnrichedReservation{}, ErrBookCurrentlyInStock
	}
	activeLoan, err := s.Circulation.GetActiveLoanForBook(ctx, userID, bookID)
	if err != nil {
		return EnrichedReservation{}, err
	}
	if activeLoan != nil {
		return EnrichedReservation{}, ErrCannotReserveOwnLoan
	}
	res, err := s.Reservation.Create(ctx, userID, bookID)
	if err != nil {
		return EnrichedReservation{}, err
	}
	return s.enrichReservation(ctx, res, &book), nil
}

// Sync 11: CancelReservation (reservation.Get + ownership check + reservation.Cancel + promote next if was ready)
func (s *Services) CancelReservation(ctx context.Context, actor identity.User, resID uuid.UUID) (EnrichedReservation, error) {
	existing, err := s.Reservation.Get(ctx, resID)
	if err != nil {
		return EnrichedReservation{}, err
	}
	if existing.UserID != actor.ID && actor.Role == identity.RoleMember {
		return EnrichedReservation{}, ErrForbidden
	}
	wasReady := existing.Status == reservation.StatusReady
	cancelled, err := s.Reservation.Cancel(ctx, resID)
	if err != nil {
		return EnrichedReservation{}, err
	}
	if wasReady {
		// The copy that was set aside goes to the next member, or back to stock.
		if _, _, err := s.releaseCopy(ctx, existing.BookID); err != nil {
			return EnrichedReservation{}, err
		}
	}
	return s.enrichReservation(ctx, cancelled, nil), nil
}

// Sync 12: ClaimReservation (reservation.Get + ownership + catalog.DecrementAvailable + circulation.CreateLoan + reservation.Claim)
func (s *Services) ClaimReservation(ctx context.Context, actor identity.User, resID uuid.UUID) (EnrichedLoan, error) {
	existing, err := s.Reservation.Get(ctx, resID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	// Finding F7: only the member who placed the hold may claim it and incur a loan.
	if existing.UserID != actor.ID {
		return EnrichedLoan{}, ErrForbidden
	}
	if actor.Role != identity.RoleMember {
		return EnrichedLoan{}, ErrStaffCannotBorrow
	}
	if _, err := s.ExpireStaleHolds(ctx); err != nil {
		return EnrichedLoan{}, err
	}
	if existing, err = s.Reservation.Get(ctx, resID); err != nil {
		return EnrichedLoan{}, err
	}
	if existing.Status != reservation.StatusReady {
		return EnrichedLoan{}, reservation.ErrNotClaimable
	}
	// The copy was already taken out of available stock when the hold became ready.
	loan, err := s.Circulation.RequestLoan(ctx, existing.UserID, existing.BookID)
	if err != nil {
		return EnrichedLoan{}, err
	}
	if _, err := s.Reservation.Claim(ctx, resID); err != nil {
		_, _ = s.Circulation.RejectLoan(ctx, loan.ID)
		return EnrichedLoan{}, err
	}
	return s.enrichLoan(ctx, loan, nil), nil
}

// Sync 13: SubmitReview (catalog.GetBook + review.UpsertReview + review.GetBookRatingStats + catalog.UpdateRatingSummary)
func (s *Services) SubmitReview(ctx context.Context, actor identity.User, bookID uuid.UUID, rating int, comment string) (ReviewWithAuthor, error) {
	if _, err := s.Catalog.GetBook(ctx, bookID); err != nil {
		return ReviewWithAuthor{}, err
	}
	// Only readers who actually borrowed the book (handed over at the desk) may rate it.
	borrowed, err := s.Circulation.HasBorrowed(ctx, actor.ID, bookID)
	if err != nil {
		return ReviewWithAuthor{}, err
	}
	if !borrowed {
		return ReviewWithAuthor{}, ErrReviewRequiresLoan
	}
	rev, err := s.Review.UpsertReview(ctx, actor.ID, bookID, rating, comment)
	if err != nil {
		return ReviewWithAuthor{}, err
	}
	stats, err := s.Review.GetBookRatingStats(ctx, bookID)
	if err != nil {
		return ReviewWithAuthor{}, err
	}
	if _, err := s.Catalog.UpdateRatingSummary(ctx, bookID, stats.Average, stats.Count); err != nil {
		return ReviewWithAuthor{}, err
	}
	return ReviewWithAuthor{
		ID:         rev.ID,
		BookID:     rev.BookID,
		Rating:     rev.Rating,
		Comment:    rev.Comment,
		AuthorName: actor.FullName,
		IsMine:     true,
		CreatedAt:  rev.CreatedAt,
		UpdatedAt:  rev.UpdatedAt,
	}, nil
}

// Sync 14: DeleteReview (review.GetReview + ownership check + review.DeleteReview + catalog.UpdateRatingSummary)
func (s *Services) DeleteReview(ctx context.Context, actor identity.User, reviewID uuid.UUID) error {
	existing, err := s.Review.GetReview(ctx, reviewID)
	if err != nil {
		return err
	}
	if existing.UserID != actor.ID && actor.Role == identity.RoleMember {
		return ErrForbidden
	}
	if err := s.Review.DeleteReview(ctx, reviewID); err != nil {
		return err
	}
	stats, err := s.Review.GetBookRatingStats(ctx, existing.BookID)
	if err != nil {
		return err
	}
	_, err = s.Catalog.UpdateRatingSummary(ctx, existing.BookID, stats.Average, stats.Count)
	return err
}

// Sync 15: AddBookToReadingList (catalog.GetBook + readinglist.AddItem)
func (s *Services) AddBookToReadingList(ctx context.Context, actorID, listID, bookID uuid.UUID, note string) (ReadingListEntry, error) {
	book, err := s.Catalog.GetBook(ctx, bookID)
	if err != nil {
		return ReadingListEntry{}, err
	}
	item, err := s.ReadingList.AddItem(ctx, actorID, listID, bookID, note)
	if err != nil {
		return ReadingListEntry{}, err
	}
	return ReadingListEntry{ListItem: item, Book: &book}, nil
}

// Sync 16: GetReadingListDetail (readinglist.GetList + visibility check + readinglist.ListItems + catalog.GetBook + identity.GetByID)
func (s *Services) GetReadingListDetail(ctx context.Context, actor *identity.User, listID uuid.UUID) (ReadingListDetail, error) {
	rl, err := s.ReadingList.GetList(ctx, listID)
	if err != nil {
		return ReadingListDetail{}, err
	}
	// Visible to others only when it is public AND its owner is staff.
	published := rl.IsPublic && s.ownerIsStaff(ctx, rl.UserID)
	if !published {
		if actor == nil || (rl.UserID != actor.ID && actor.Role == identity.RoleMember) {
			return ReadingListDetail{}, ErrForbidden
		}
	}
	items, err := s.ReadingList.ListItems(ctx, listID)
	if err != nil {
		return ReadingListDetail{}, err
	}
	ownerName := "Library Member"
	if owner, err := s.Identity.GetByID(ctx, rl.UserID); err == nil {
		ownerName = owner.FullName
	}
	entries := make([]ReadingListEntry, 0, len(items))
	for _, it := range items {
		entry := ReadingListEntry{ListItem: it}
		if b, err := s.Catalog.GetBook(ctx, it.BookID); err == nil {
			bc := b
			entry.Book = &bc
		}
		entries = append(entries, entry)
	}
	return ReadingListDetail{List: rl, OwnerName: ownerName, Items: entries}, nil
}

// Sync 17: GetDashboard (circulation + reservation + readinglist + catalog)
func (s *Services) GetDashboard(ctx context.Context, actor identity.User) (DashboardSummary, error) {
	_, _ = s.ExpireStaleHolds(ctx)
	uid := actor.ID
	loansRes, err := s.Circulation.ListLoans(ctx, circulation.ListFilter{UserID: &uid, Page: 1, Limit: 100})
	if err != nil {
		return DashboardSummary{}, err
	}
	activeCount := 0
	pendingCount := 0
	recentLoans := make([]EnrichedLoan, 0, len(loansRes.Items))
	for _, l := range loansRes.Items {
		if l.Status == circulation.StatusPending {
			pendingCount++
		} else if l.Status == circulation.StatusActive || l.Status == circulation.StatusOverdue {
			activeCount++
		}
		if len(recentLoans) < 5 {
			recentLoans = append(recentLoans, s.enrichLoan(ctx, l, nil))
		}
	}

	holds, err := s.Reservation.List(ctx, reservation.ListFilter{UserID: &uid})
	if err != nil {
		return DashboardSummary{}, err
	}
	readyCount := 0
	waitingCount := 0
	activeHolds := make([]EnrichedReservation, 0)
	for _, h := range holds {
		if h.Status == reservation.StatusReady {
			readyCount++
			activeHolds = append(activeHolds, s.enrichReservation(ctx, h, nil))
		} else if h.Status == reservation.StatusWaiting {
			waitingCount++
			activeHolds = append(activeHolds, s.enrichReservation(ctx, h, nil))
		}
	}

	lists, err := s.ReadingList.ListAccessible(ctx, actor.ID)
	if err != nil {
		return DashboardSummary{}, err
	}
	ownLists := 0
	for _, rl := range lists {
		if rl.UserID == actor.ID {
			ownLists++
		}
	}

	booksRes, err := s.Catalog.ListBooks(ctx, catalog.ListFilter{Sort: "rating", Page: 1, Limit: 4})
	if err != nil {
		return DashboardSummary{}, err
	}

	return DashboardSummary{
		ActiveLoansCount:  activeCount,
		PendingLoansCount: pendingCount,
		ReadyHoldsCount:   readyCount,
		WaitingHoldsCount: waitingCount,
		ReadingListsCount: ownLists,
		TotalBooksCount:   booksRes.Total,
		RecentLoans:       recentLoans,
		ActiveHolds:       activeHolds,
		FeaturedBooks:     booksRes.Items,
	}, nil
}

// ListLoansForActor enforces the privacy rule in the business layer (F6):
// members can only ever see their own loans, fines, and compensation records.
func (s *Services) ListLoansForActor(ctx context.Context, actor identity.User, scopeAll bool, filter circulation.ListFilter) (EnrichedLoansPage, error) {
	if actor.Role == identity.RoleMember || !scopeAll {
		uid := actor.ID
		filter.UserID = &uid
	}
	return s.ListLoansEnriched(ctx, filter)
}

func (s *Services) ListLoansEnriched(ctx context.Context, filter circulation.ListFilter) (EnrichedLoansPage, error) {
	res, err := s.Circulation.ListLoans(ctx, filter)
	if err != nil {
		return EnrichedLoansPage{}, err
	}
	items := make([]EnrichedLoan, 0, len(res.Items))
	for _, l := range res.Items {
		items = append(items, s.enrichLoan(ctx, l, nil))
	}
	return EnrichedLoansPage{Items: items, Total: res.Total, Page: res.Page, Limit: res.Limit}, nil
}

// ListReservationsForActor enforces that members see only their own holds (F6).
func (s *Services) ListReservationsForActor(ctx context.Context, actor identity.User, scopeAll bool, filter reservation.ListFilter) ([]EnrichedReservation, error) {
	if _, err := s.ExpireStaleHolds(ctx); err != nil {
		return nil, err
	}
	if actor.Role == identity.RoleMember || !scopeAll {
		uid := actor.ID
		filter.UserID = &uid
	}
	return s.ListReservationsEnriched(ctx, filter)
}

func (s *Services) ListReservationsEnriched(ctx context.Context, filter reservation.ListFilter) ([]EnrichedReservation, error) {
	res, err := s.Reservation.List(ctx, filter)
	if err != nil {
		return nil, err
	}
	items := make([]EnrichedReservation, 0, len(res))
	for _, r := range res {
		items = append(items, s.enrichReservation(ctx, r, nil))
	}
	return items, nil
}

func (s *Services) enrichLoan(ctx context.Context, l circulation.Loan, book *catalog.Book) EnrichedLoan {
	out := EnrichedLoan{Loan: l}
	if book != nil {
		out.BookTitle = book.Title
		out.BookAuthor = book.Author
		out.BookISBN = book.ISBN
	} else if b, err := s.Catalog.GetBook(ctx, l.BookID); err == nil {
		out.BookTitle = b.Title
		out.BookAuthor = b.Author
		out.BookISBN = b.ISBN
	} else {
		// Loan history keeps the book's ID after the book leaves the catalog.
		out.BookTitle = DeletedBookTitle
	}
	if u, err := s.Identity.GetByID(ctx, l.UserID); err == nil {
		out.UserName = u.FullName
		out.UserEmail = u.Email
	}
	return out
}

func (s *Services) enrichReservation(ctx context.Context, r reservation.Reservation, book *catalog.Book) EnrichedReservation {
	out := EnrichedReservation{Reservation: r}
	if book != nil {
		out.BookTitle, out.BookAuthor, out.CallNumber = book.Title, book.Author, book.CallNumber
	} else if b, err := s.Catalog.GetBook(ctx, r.BookID); err == nil {
		out.BookTitle, out.BookAuthor, out.CallNumber = b.Title, b.Author, b.CallNumber
	}
	if u, err := s.Identity.GetByID(ctx, r.UserID); err == nil {
		out.UserName, out.UserEmail = u.FullName, u.Email
	}
	return out
}

// UpdateBook (catalog.UpdateBook + hand any newly added copies to waiting holds)
func (s *Services) UpdateBook(ctx context.Context, bookID uuid.UUID, in catalog.UpdateBookInput) (catalog.Book, error) {
	book, err := s.Catalog.UpdateBook(ctx, bookID, in)
	if err != nil {
		return catalog.Book{}, err
	}
	book, _, err = s.fillHoldsFromStock(ctx, book)
	if err != nil {
		return catalog.Book{}, err
	}
	if tags, tErr := s.Catalog.GetBook(ctx, bookID); tErr == nil {
		book.Tags = tags.Tags
	}
	return book, nil
}

// ExpireStaleHolds cancels ready holds whose 48-hour claim window passed and passes
// each set-aside copy on to the next member in line (or back to stock).
func (s *Services) ExpireStaleHolds(ctx context.Context) (int, error) {
	holdSweepMu.Lock()
	defer holdSweepMu.Unlock()
	expired, err := s.Reservation.ListExpiredReady(ctx)
	if err != nil {
		return 0, err
	}
	n := 0
	for _, h := range expired {
		if _, err := s.Reservation.Cancel(ctx, h.ID); err != nil {
			if errors.Is(err, reservation.ErrNotCancellable) {
				continue
			}
			return n, err
		}
		if _, _, err := s.releaseCopy(ctx, h.BookID); err != nil {
			return n, err
		}
		n++
	}
	return n, nil
}

// releaseCopy puts a copy that has come back (return, rejected request, cancelled or
// expired hold) on the shelf, then immediately sets it aside for the next waiting hold.
// It returns the first reservation that became ready, if any.
func (s *Services) releaseCopy(ctx context.Context, bookID uuid.UUID) (catalog.Book, *reservation.Reservation, error) {
	book, err := s.Catalog.IncrementAvailable(ctx, bookID)
	if err != nil {
		return catalog.Book{}, nil, err
	}
	book, promoted, err := s.fillHoldsFromStock(ctx, book)
	if err != nil {
		return book, nil, err
	}
	if len(promoted) > 0 {
		return book, &promoted[0], nil
	}
	return book, nil, nil
}

// fillHoldsFromStock moves available copies to waiting holds, oldest first. Each
// promoted hold gets one copy taken out of available stock, so nobody else can
// borrow it during the 48-hour claim window.
func (s *Services) fillHoldsFromStock(ctx context.Context, book catalog.Book) (catalog.Book, []reservation.Reservation, error) {
	promoted := make([]reservation.Reservation, 0)
	for book.AvailableCopies > 0 {
		waiting, err := s.Reservation.CountWaitingForBook(ctx, book.ID)
		if err != nil {
			return book, promoted, err
		}
		if waiting == 0 {
			break
		}
		reserved, err := s.Catalog.DecrementAvailable(ctx, book.ID)
		if errors.Is(err, catalog.ErrNoAvailableCopies) {
			break
		}
		if err != nil {
			return book, promoted, err
		}
		next, err := s.Reservation.PromoteNextInQueue(ctx, book.ID)
		if err != nil || next == nil {
			// Nobody actually waiting (only ready holds counted): put the copy back.
			restored, rErr := s.Catalog.IncrementAvailable(ctx, book.ID)
			if rErr == nil {
				book = restored
			}
			if err != nil {
				return book, promoted, err
			}
			break
		}
		book = reserved
		promoted = append(promoted, *next)
		if s.Notifier != nil {
			_ = s.Notifier.NotifyHoldReady(ctx, integrations.HoldReadyEvent{
				UserID:    next.UserID,
				BookID:    book.ID,
				BookTitle: book.Title,
			})
		}
	}
	return book, promoted, nil
}

// DeletedBookTitle is shown in loan history for a book removed from the catalog.
const DeletedBookTitle = "(buku sudah dihapus dari katalog)"

// sync DeleteBook
// when   Catalog.DeleteBook(book)
// then   Review.RemoveAllForItem(book)
//
//	Reservation.RemoveAllForItem(book)
//	ReadingList.RemoveItemEverywhere(book)
//
// Cross-concept references are stored by ID without database foreign keys, so
// this sync replaces ON DELETE CASCADE. Loans are kept as circulation history.
func (s *Services) DeleteBook(ctx context.Context, bookID uuid.UUID) error {
	if err := s.Catalog.DeleteBook(ctx, bookID); err != nil {
		return err
	}
	if err := s.Review.RemoveAllForItem(ctx, bookID); err != nil {
		return err
	}
	if err := s.Reservation.RemoveAllForItem(ctx, bookID); err != nil {
		return err
	}
	if s.Ebook != nil {
		if err := s.Ebook.RemoveIfAny(ctx, bookID); err != nil {
			return err
		}
	}
	return s.ReadingList.RemoveItemEverywhere(ctx, bookID)
}
