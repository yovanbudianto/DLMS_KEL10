package syncs

import (
	"context"
	"errors"
	"sort"
	"strings"
	"time"
	_ "time/tzdata" // embed zone data so report dates work in minimal containers

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/circulation"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
	"github.com/dlms-project/dlms/backend/internal/concepts/reservation"
)

var (
	ErrStaffCannotBorrow = errors.New("syncs: librarian and admin accounts manage circulation and cannot borrow or reserve books; use a member account")
	ErrInvalidReportDate = errors.New("syncs: report dates must use the YYYY-MM-DD format")
	ErrInvalidReportSpan = errors.New("syncs: report start date must be on or before the end date, and the range may span at most 366 days")
)

// ReportLocation is the time zone used to turn report dates into day boundaries.
var ReportLocation = mustLoadLocation("Asia/Jakarta")

func mustLoadLocation(name string) *time.Location {
	loc, err := time.LoadLocation(name)
	if err != nil {
		return time.UTC
	}
	return loc
}

const (
	pageSize     = 100
	maxScanPages = 500 // safety cap: 50,000 records per scan
	dueSoonSpan  = 48 * time.Hour
)

// ensureMemberBorrower enforces that only member accounts take part in circulation as borrowers.
func (s *Services) ensureMemberBorrower(ctx context.Context, userID uuid.UUID) error {
	u, err := s.Identity.GetByID(ctx, userID)
	if err != nil {
		return err
	}
	if u.Role != identity.RoleMember {
		return ErrStaffCannotBorrow
	}
	// Sync: Verification gates Circulation/Reservation for members.
	if s.Verification != nil {
		ok, err := s.Verification.IsVerified(ctx, userID)
		if err != nil {
			return err
		}
		if !ok {
			return ErrVerificationRequired
		}
	}
	return nil
}

// ApplyLoanSearch resolves a free-text query (member name/email or book title/author/ISBN)
// into the ID sets the circulation concept can filter on.
func (s *Services) ApplyLoanSearch(ctx context.Context, filter *circulation.ListFilter, query string) error {
	query = strings.TrimSpace(query)
	if query == "" {
		return nil
	}
	filter.Search = true
	for page := 1; page <= maxScanPages; page++ {
		res, err := s.Identity.ListUsers(ctx, identity.ListFilter{Query: query, Page: page, Limit: 100})
		if err != nil {
			return err
		}
		for _, u := range res.Items {
			filter.MatchUserIDs = append(filter.MatchUserIDs, u.ID)
		}
		if page*100 >= res.Total {
			break
		}
	}
	for page := 1; page <= maxScanPages; page++ {
		res, err := s.Catalog.ListBooks(ctx, catalog.ListFilter{Query: query, Page: page, Limit: 50})
		if err != nil {
			return err
		}
		for _, b := range res.Items {
			filter.MatchBookIDs = append(filter.MatchBookIDs, b.ID)
		}
		if page*50 >= res.Total {
			break
		}
	}
	return nil
}

// scanLoans pages through every loan matching the filter.
func (s *Services) scanLoans(ctx context.Context, filter circulation.ListFilter) ([]circulation.Loan, error) {
	out := make([]circulation.Loan, 0)
	filter.Limit = pageSize
	for page := 1; page <= maxScanPages; page++ {
		filter.Page = page
		res, err := s.Circulation.ListLoans(ctx, filter)
		if err != nil {
			return nil, err
		}
		out = append(out, res.Items...)
		if page*pageSize >= res.Total || len(res.Items) == 0 {
			break
		}
	}
	return out, nil
}

func (s *Services) countLoans(ctx context.Context, filter circulation.ListFilter) (int, error) {
	filter.Page, filter.Limit = 1, 1
	res, err := s.Circulation.ListLoans(ctx, filter)
	if err != nil {
		return 0, err
	}
	return res.Total, nil
}

// ---------- Staff overview (librarian & admin dashboards) ----------

type UserCounts struct {
	Members    int `json:"members"`
	Librarians int `json:"librarians"`
	Admins     int `json:"admins"`
	Inactive   int `json:"inactive"`
	Total      int `json:"total"`
}

type StaffSnapshot struct {
	PendingApprovals            int         `json:"pending_approvals"`
	PendingVerifications        int         `json:"pending_verifications"`
	CheckedOut                  int         `json:"checked_out"`
	Overdue                     int         `json:"overdue"`
	DueSoon                     int         `json:"due_soon"`
	UnsettledCompensation       int         `json:"unsettled_compensation"`
	UnsettledCompensationAmount int         `json:"unsettled_compensation_amount"`
	OutstandingFines            int         `json:"outstanding_fines"`
	WaitingHolds                int         `json:"waiting_holds"`
	ReadyHolds                  int         `json:"ready_holds"`
	TitleCount                  int         `json:"title_count"`
	TotalCopies                 int         `json:"total_copies"`
	AvailableCopies             int         `json:"available_copies"`
	Users                       *UserCounts `json:"users,omitempty"`
}

type StaffOverview struct {
	Snapshot      StaffSnapshot  `json:"snapshot"`
	PendingLoans  []EnrichedLoan `json:"pending_loans"`
	OverdueLoans  []EnrichedLoan `json:"overdue_loans"`
	DueSoonLoans  []EnrichedLoan `json:"due_soon_loans"`
	RecentReturns []EnrichedLoan `json:"recent_returns"`
}

func (s *Services) buildSnapshot(ctx context.Context, includeUsers bool) (StaffSnapshot, []circulation.Loan, []circulation.Loan, error) {
	var snap StaffSnapshot
	var err error
	if snap.PendingApprovals, err = s.countLoans(ctx, circulation.ListFilter{Status: circulation.StatusPending}); err != nil {
		return snap, nil, nil, err
	}
	if s.Verification != nil {
		if snap.PendingVerifications, err = s.Verification.CountPending(ctx); err != nil {
			return snap, nil, nil, err
		}
	}
	open, err := s.scanLoans(ctx, circulation.ListFilter{Status: circulation.StatusActive})
	if err != nil {
		return snap, nil, nil, err
	}
	now := time.Now()
	overdue := make([]circulation.Loan, 0)
	dueSoon := make([]circulation.Loan, 0)
	for _, l := range open {
		snap.CheckedOut++
		if l.Status == circulation.StatusOverdue || now.After(l.DueAt) {
			snap.Overdue++
			snap.OutstandingFines += l.FineAmount
			overdue = append(overdue, l)
		} else if l.DueAt.Sub(now) <= dueSoonSpan {
			snap.DueSoon++
			dueSoon = append(dueSoon, l)
		}
	}
	// Overdue rows can also be stored with status "overdue".
	storedOverdue, err := s.scanLoans(ctx, circulation.ListFilter{Status: circulation.StatusOverdue})
	if err != nil {
		return snap, nil, nil, err
	}
	seen := map[uuid.UUID]bool{}
	for _, l := range overdue {
		seen[l.ID] = true
	}
	for _, l := range storedOverdue {
		if !seen[l.ID] {
			seen[l.ID] = true
			snap.CheckedOut++
			snap.Overdue++
			snap.OutstandingFines += l.FineAmount
			overdue = append(overdue, l)
		}
	}
	sort.Slice(overdue, func(i, j int) bool { return overdue[i].DueAt.Before(overdue[j].DueAt) })
	sort.Slice(dueSoon, func(i, j int) bool { return dueSoon[i].DueAt.Before(dueSoon[j].DueAt) })

	comp, err := s.scanLoans(ctx, circulation.ListFilter{CompensationStatus: circulation.CompPending})
	if err != nil {
		return snap, nil, nil, err
	}
	for _, l := range comp {
		snap.UnsettledCompensation++
		snap.UnsettledCompensationAmount += l.FinalCompensation
	}

	waiting, err := s.Reservation.List(ctx, reservation.ListFilter{Status: reservation.StatusWaiting})
	if err != nil {
		return snap, nil, nil, err
	}
	ready, err := s.Reservation.List(ctx, reservation.ListFilter{Status: reservation.StatusReady})
	if err != nil {
		return snap, nil, nil, err
	}
	snap.WaitingHolds, snap.ReadyHolds = len(waiting), len(ready)

	for page := 1; page <= maxScanPages; page++ {
		res, err := s.Catalog.ListBooks(ctx, catalog.ListFilter{Page: page, Limit: 50, Sort: "title"})
		if err != nil {
			return snap, nil, nil, err
		}
		snap.TitleCount = res.Total
		for _, b := range res.Items {
			snap.TotalCopies += b.TotalCopies
			snap.AvailableCopies += b.AvailableCopies
		}
		if page*50 >= res.Total || len(res.Items) == 0 {
			break
		}
	}

	if includeUsers {
		users, err := s.scanUsers(ctx)
		if err != nil {
			return snap, nil, nil, err
		}
		uc := UserCounts{Total: len(users)}
		for _, u := range users {
			switch u.Role {
			case identity.RoleAdmin:
				uc.Admins++
			case identity.RoleLibrarian:
				uc.Librarians++
			default:
				uc.Members++
			}
			if !u.IsActive {
				uc.Inactive++
			}
		}
		snap.Users = &uc
	}
	return snap, overdue, dueSoon, nil
}

func (s *Services) scanUsers(ctx context.Context) ([]identity.User, error) {
	out := make([]identity.User, 0)
	for page := 1; page <= maxScanPages; page++ {
		res, err := s.Identity.ListUsers(ctx, identity.ListFilter{Page: page, Limit: 100})
		if err != nil {
			return nil, err
		}
		out = append(out, res.Items...)
		if page*100 >= res.Total || len(res.Items) == 0 {
			break
		}
	}
	return out, nil
}

func (s *Services) enrichFirst(ctx context.Context, loans []circulation.Loan, n int) []EnrichedLoan {
	out := make([]EnrichedLoan, 0, n)
	for i, l := range loans {
		if i >= n {
			break
		}
		out = append(out, s.enrichLoan(ctx, l, nil))
	}
	return out
}

// StaffOverview powers the librarian and admin dashboards.
func (s *Services) StaffOverview(ctx context.Context, actor identity.User) (StaffOverview, error) {
	if actor.Role != identity.RoleLibrarian && actor.Role != identity.RoleAdmin {
		return StaffOverview{}, ErrForbidden
	}
	_, _ = s.ExpireStaleHolds(ctx)
	snap, overdue, dueSoon, err := s.buildSnapshot(ctx, actor.Role == identity.RoleAdmin)
	if err != nil {
		return StaffOverview{}, err
	}
	pending, err := s.Circulation.ListLoans(ctx, circulation.ListFilter{Status: circulation.StatusPending, Page: 1, Limit: 8})
	if err != nil {
		return StaffOverview{}, err
	}
	returned, err := s.Circulation.ListLoans(ctx, circulation.ListFilter{Status: circulation.StatusReturned, Page: 1, Limit: 5})
	if err != nil {
		return StaffOverview{}, err
	}
	return StaffOverview{
		Snapshot:      snap,
		PendingLoans:  s.enrichFirst(ctx, pending.Items, 8),
		OverdueLoans:  s.enrichFirst(ctx, overdue, 8),
		DueSoonLoans:  s.enrichFirst(ctx, dueSoon, 8),
		RecentReturns: s.enrichFirst(ctx, returned.Items, 5),
	}, nil
}

// ---------- Admin reports ----------

type ReportPeriod struct {
	From time.Time // inclusive, start of the first day
	To   time.Time // exclusive, start of the day after the last day
	// FromDate / ToDate are the inclusive calendar dates as given (YYYY-MM-DD).
	FromDate string
	ToDate   string
}

// ParseReportPeriod turns "YYYY-MM-DD" bounds into a period; empty means the last 30 days.
func ParseReportPeriod(from, to string) (ReportPeriod, error) {
	now := time.Now().In(ReportLocation)
	today := time.Date(now.Year(), now.Month(), now.Day(), 0, 0, 0, 0, ReportLocation)
	end := today
	start := today.AddDate(0, 0, -29)
	var err error
	if strings.TrimSpace(to) != "" {
		if end, err = time.ParseInLocation("2006-01-02", strings.TrimSpace(to), ReportLocation); err != nil {
			return ReportPeriod{}, ErrInvalidReportDate
		}
		if strings.TrimSpace(from) == "" {
			start = end.AddDate(0, 0, -29)
		}
	}
	if strings.TrimSpace(from) != "" {
		if start, err = time.ParseInLocation("2006-01-02", strings.TrimSpace(from), ReportLocation); err != nil {
			return ReportPeriod{}, ErrInvalidReportDate
		}
	}
	if start.After(end) || end.Sub(start) > 366*24*time.Hour {
		return ReportPeriod{}, ErrInvalidReportSpan
	}
	return ReportPeriod{
		From:     start,
		To:       end.AddDate(0, 0, 1),
		FromDate: start.Format("2006-01-02"),
		ToDate:   end.Format("2006-01-02"),
	}, nil
}

type LoanStats struct {
	Requested            int `json:"requested"`
	HandedOver           int `json:"handed_over"`
	Rejected             int `json:"rejected"`
	StillPending         int `json:"still_pending"`
	Returned             int `json:"returned"`
	ReturnedLate         int `json:"returned_late"`
	StillOut             int `json:"still_out"`
	Overdue              int `json:"overdue"`
	FinesTotal           int `json:"fines_total"`
	DamagedCount         int `json:"damaged_count"`
	LostCount            int `json:"lost_count"`
	CompensationTotal    int `json:"compensation_total"`
	CompensationSettled  int `json:"compensation_settled"`
	CompensationPending  int `json:"compensation_pending"`
	UniqueBorrowers      int `json:"unique_borrowers"`
	UniqueTitlesBorrowed int `json:"unique_titles_borrowed"`
}

type DailyCount struct {
	Date  string `json:"date"`
	Loans int    `json:"loans"`
}

type RankedBook struct {
	BookID uuid.UUID `json:"book_id"`
	Title  string    `json:"title"`
	Author string    `json:"author"`
	Loans  int       `json:"loans"`
}

type RankedMember struct {
	UserID uuid.UUID `json:"user_id"`
	Name   string    `json:"name"`
	Email  string    `json:"email"`
	Loans  int       `json:"loans"`
	Fines  int       `json:"fines"`
}

type ReportSummary struct {
	From        string         `json:"from"`
	To          string         `json:"to"`
	GeneratedAt time.Time      `json:"generated_at"`
	Loans       LoanStats      `json:"loans"`
	Daily       []DailyCount   `json:"daily"`
	TopBooks    []RankedBook   `json:"top_books"`
	TopMembers  []RankedMember `json:"top_members"`
	NewMembers  int            `json:"new_members"`
	Snapshot    StaffSnapshot  `json:"snapshot"`
}

// LoansInPeriod returns every loan requested inside the period, newest first, enriched for display/export.
func (s *Services) LoansInPeriod(ctx context.Context, p ReportPeriod) ([]EnrichedLoan, error) {
	from, to := p.From, p.To
	loans, err := s.scanLoans(ctx, circulation.ListFilter{RequestedFrom: &from, RequestedTo: &to})
	if err != nil {
		return nil, err
	}
	out := make([]EnrichedLoan, 0, len(loans))
	for _, l := range loans {
		out = append(out, s.enrichLoan(ctx, l, nil))
	}
	return out, nil
}

// BuildReport summarises circulation activity for the admin report page.
func (s *Services) BuildReport(ctx context.Context, actor identity.User, p ReportPeriod) (ReportSummary, error) {
	if actor.Role != identity.RoleAdmin {
		return ReportSummary{}, ErrForbidden
	}
	loans, err := s.LoansInPeriod(ctx, p)
	if err != nil {
		return ReportSummary{}, err
	}

	var stats LoanStats
	daily := map[string]int{}
	bookCounts := map[uuid.UUID]*RankedBook{}
	memberCounts := map[uuid.UUID]*RankedMember{}
	now := time.Now()
	for _, l := range loans {
		stats.Requested++
		daily[l.RequestedAt.In(ReportLocation).Format("2006-01-02")]++
		switch l.Status {
		case circulation.StatusPending:
			stats.StillPending++
		case circulation.StatusRejected:
			stats.Rejected++
		case circulation.StatusReturned:
			stats.HandedOver++
			stats.Returned++
			if l.LateDays > 0 {
				stats.ReturnedLate++
			}
		case circulation.StatusActive, circulation.StatusOverdue:
			stats.HandedOver++
			stats.StillOut++
			if l.Status == circulation.StatusOverdue || now.After(l.DueAt) {
				stats.Overdue++
			}
		}
		stats.FinesTotal += l.FineAmount
		switch l.IncidentType {
		case circulation.IncidentDamaged:
			stats.DamagedCount++
		case circulation.IncidentLost:
			stats.LostCount++
		}
		if l.CompensationStatus == circulation.CompPending || l.CompensationStatus == circulation.CompSettled {
			stats.CompensationTotal += l.FinalCompensation
			if l.CompensationStatus == circulation.CompSettled {
				stats.CompensationSettled += l.FinalCompensation
			} else {
				stats.CompensationPending += l.FinalCompensation
			}
		}
		if l.Status == circulation.StatusRejected {
			continue // rejected requests are not real circulation
		}
		if b, ok := bookCounts[l.BookID]; ok {
			b.Loans++
		} else {
			bookCounts[l.BookID] = &RankedBook{BookID: l.BookID, Title: l.BookTitle, Author: l.BookAuthor, Loans: 1}
		}
		if m, ok := memberCounts[l.UserID]; ok {
			m.Loans++
			m.Fines += l.FineAmount
		} else {
			memberCounts[l.UserID] = &RankedMember{UserID: l.UserID, Name: l.UserName, Email: l.UserEmail, Loans: 1, Fines: l.FineAmount}
		}
	}
	stats.UniqueBorrowers = len(memberCounts)
	stats.UniqueTitlesBorrowed = len(bookCounts)

	days := make([]DailyCount, 0)
	for d := p.From; d.Before(p.To); d = d.AddDate(0, 0, 1) {
		key := d.Format("2006-01-02")
		days = append(days, DailyCount{Date: key, Loans: daily[key]})
	}

	topBooks := make([]RankedBook, 0, len(bookCounts))
	for _, b := range bookCounts {
		topBooks = append(topBooks, *b)
	}
	sort.Slice(topBooks, func(i, j int) bool {
		if topBooks[i].Loans != topBooks[j].Loans {
			return topBooks[i].Loans > topBooks[j].Loans
		}
		return topBooks[i].Title < topBooks[j].Title
	})
	if len(topBooks) > 10 {
		topBooks = topBooks[:10]
	}
	topMembers := make([]RankedMember, 0, len(memberCounts))
	for _, m := range memberCounts {
		topMembers = append(topMembers, *m)
	}
	sort.Slice(topMembers, func(i, j int) bool {
		if topMembers[i].Loans != topMembers[j].Loans {
			return topMembers[i].Loans > topMembers[j].Loans
		}
		return topMembers[i].Name < topMembers[j].Name
	})
	if len(topMembers) > 10 {
		topMembers = topMembers[:10]
	}

	users, err := s.scanUsers(ctx)
	if err != nil {
		return ReportSummary{}, err
	}
	newMembers := 0
	for _, u := range users {
		if u.Role == identity.RoleMember && !u.CreatedAt.Before(p.From) && u.CreatedAt.Before(p.To) {
			newMembers++
		}
	}

	snap, _, _, err := s.buildSnapshot(ctx, true)
	if err != nil {
		return ReportSummary{}, err
	}

	return ReportSummary{
		From:        p.FromDate,
		To:          p.ToDate,
		GeneratedAt: time.Now(),
		Loans:       stats,
		Daily:       days,
		TopBooks:    topBooks,
		TopMembers:  topMembers,
		NewMembers:  newMembers,
		Snapshot:    snap,
	}, nil
}
