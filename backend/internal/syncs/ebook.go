package syncs

import (
	"context"
	"fmt"
	"strings"

	"github.com/google/uuid"

	"github.com/dlms-project/dlms/backend/internal/concepts/catalog"
	"github.com/dlms-project/dlms/backend/internal/concepts/ebook"
	"github.com/dlms-project/dlms/backend/internal/concepts/identity"
)

// BookListItem is a catalog book plus whether it has an e-book (Catalog + Ebook).
type BookListItem struct {
	catalog.Book
	HasEbook bool `json:"has_ebook"`
}

type BookListPage struct {
	Items []BookListItem `json:"items"`
	Total int            `json:"total"`
	Page  int            `json:"page"`
	Limit int            `json:"limit"`
}

// ListBooks: Catalog.ListBooks annotated with Ebook; ebookOnly keeps titles with an e-book.
func (s *Services) ListBooks(ctx context.Context, filter catalog.ListFilter, ebookOnly bool) (BookListPage, error) {
	have := map[uuid.UUID]bool{}
	if s.Ebook != nil {
		ids, err := s.Ebook.BookIDs(ctx)
		if err != nil {
			return BookListPage{}, err
		}
		for _, id := range ids {
			have[id] = true
		}
		if ebookOnly {
			filter.RestrictIDs, filter.OnlyIDs = true, ids
		}
	}
	res, err := s.Catalog.ListBooks(ctx, filter)
	if err != nil {
		return BookListPage{}, err
	}
	out := BookListPage{Items: make([]BookListItem, 0, len(res.Items)), Total: res.Total, Page: res.Page, Limit: res.Limit}
	for _, b := range res.Items {
		out.Items = append(out.Items, BookListItem{Book: b, HasEbook: have[b.ID]})
	}
	return out, nil
}

// UploadEbook: staff attach or replace the PDF of an existing catalog book.
func (s *Services) UploadEbook(ctx context.Context, actor identity.User, bookID uuid.UUID, fileName string, content []byte) (ebook.Info, error) {
	if !isStaff(actor) {
		return ebook.Info{}, ErrForbidden
	}
	if _, err := s.Catalog.GetBook(ctx, bookID); err != nil {
		return ebook.Info{}, err
	}
	return s.Ebook.Upload(ctx, bookID, actor.ID, fileName, content)
}

func (s *Services) RemoveEbook(ctx context.Context, actor identity.User, bookID uuid.UUID) error {
	if !isStaff(actor) {
		return ErrForbidden
	}
	return s.Ebook.Remove(ctx, bookID)
}

// OpenEbook: anyone signed in may read, except members whose KTP/KTM is not
// verified yet (same rule as borrowing). Reading needs no loan.
func (s *Services) OpenEbook(ctx context.Context, actor identity.User, bookID uuid.UUID) (ebook.Ebook, error) {
	if actor.Role == identity.RoleMember && s.Verification != nil {
		ok, err := s.Verification.IsVerified(ctx, actor.ID)
		if err != nil {
			return ebook.Ebook{}, err
		}
		if !ok {
			return ebook.Ebook{}, ErrVerificationRequired
		}
	}
	return s.Ebook.Open(ctx, bookID)
}

// demoPDF builds a small multi-page PDF (Helvetica text) for seeded demo e-books.
// The text is a short original study note, not the book itself.
func demoPDF(title, author string, paragraphs []string) []byte {
	esc := strings.NewReplacer(`\`, `\\`, "(", `\(`, ")", `\)`)
	wrap := func(s string, width int) []string {
		var lines []string
		line := ""
		for _, w := range strings.Fields(s) {
			if len(line)+len(w)+1 > width && line != "" {
				lines = append(lines, line)
				line = w
			} else if line == "" {
				line = w
			} else {
				line += " " + w
			}
		}
		return append(lines, line)
	}
	type ln struct {
		text string
		size int
	}
	var all []ln
	all = append(all, ln{title, 22}, ln{"oleh " + author, 13}, ln{"", 12},
		ln{"Contoh e-book demo DLMS - ringkasan belajar, bukan isi buku asli.", 10}, ln{"", 12})
	for _, p := range paragraphs {
		for _, l := range wrap(p, 88) {
			all = append(all, ln{l, 12})
		}
		all = append(all, ln{"", 12})
	}
	const perPage = 40
	var pages [][]ln
	for i := 0; i < len(all); i += perPage {
		pages = append(pages, all[i:min(i+perPage, len(all))])
	}
	var objs []string // object bodies, numbered from 1
	add := func(body string) int { objs = append(objs, body); return len(objs) }
	catalogID := add("") // placeholder
	pagesID := add("")
	fontID := add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>")
	var kids []string
	for i, pg := range pages {
		var sb strings.Builder
		sb.WriteString("BT\n")
		y := 780
		for _, l := range pg {
			fmt.Fprintf(&sb, "/F1 %d Tf 1 0 0 1 60 %d Tm (%s) Tj\n", l.size, y, esc.Replace(l.text))
			y -= l.size + 6
		}
		fmt.Fprintf(&sb, "/F1 9 Tf 1 0 0 1 280 40 Tm (%d / %d) Tj\nET\n", i+1, len(pages))
		stream := sb.String()
		contentID := add(fmt.Sprintf("<< /Length %d >>\nstream\n%sendstream", len(stream), stream))
		pageID := add(fmt.Sprintf("<< /Type /Page /Parent %d 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 %d 0 R >> >> /Contents %d 0 R >>", pagesID, fontID, contentID))
		kids = append(kids, fmt.Sprintf("%d 0 R", pageID))
	}
	objs[catalogID-1] = fmt.Sprintf("<< /Type /Catalog /Pages %d 0 R >>", pagesID)
	objs[pagesID-1] = fmt.Sprintf("<< /Type /Pages /Kids [%s] /Count %d >>", strings.Join(kids, " "), len(kids))
	var b strings.Builder
	b.WriteString("%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
	offsets := make([]int, len(objs))
	for i, body := range objs {
		offsets[i] = b.Len()
		fmt.Fprintf(&b, "%d 0 obj\n%s\nendobj\n", i+1, body)
	}
	xref := b.Len()
	fmt.Fprintf(&b, "xref\n0 %d\n0000000000 65535 f \n", len(objs)+1)
	for _, off := range offsets {
		fmt.Fprintf(&b, "%010d 00000 n \n", off)
	}
	fmt.Fprintf(&b, "trailer\n<< /Size %d /Root %d 0 R >>\nstartxref\n%d\n%%%%EOF\n", len(objs)+1, catalogID, xref)
	return []byte(b.String())
}
