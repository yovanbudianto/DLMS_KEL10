export type Role = "member" | "librarian" | "admin";

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: Role;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface AuthResult {
  user: User;
  csrf_token: string;
}

export interface Tag {
  id: string;
  name: string;
  slug: string;
  created_at: string;
}

export interface Book {
  id: string;
  isbn: string;
  title: string;
  author: string;
  publisher: string;
  published_year: number;
  call_number: string;
  description: string;
  cover_color: string;
  total_copies: number;
  available_copies: number;
  avg_rating: number;
  review_count: number;
  tags: Tag[];
  created_at: string;
  updated_at: string;
  /** Set on catalog listings: the title also has an e-book. */
  has_ebook?: boolean;
}

export interface EbookInfo {
  book_id: string;
  file_name: string;
  size_bytes: number;
  uploaded_at: string;
}

export interface Paginated<T> {
  items: T[];
  total: number;
  page: number;
  limit: number;
}

export interface ReviewWithAuthor {
  id: string;
  book_id: string;
  rating: number;
  comment: string;
  author_name: string;
  is_mine: boolean;
  created_at: string;
  updated_at: string;
}

export type LoanStatus = "pending" | "active" | "returned" | "overdue" | "rejected";
export type IncidentType = "" | "damaged" | "lost";
export type CompensationStatus = "none" | "pending" | "settled";

export interface Loan {
  id: string;
  book_id: string;
  user_id: string;
  status: LoanStatus;
  requested_at: string;
  borrowed_at: string;
  due_at: string;
  returned_at?: string;
  renew_count: number;
  late_days: number;
  fine_amount: number;
  incident_type?: IncidentType;
  incident_note?: string;
  recommended_compensation: number;
  final_compensation: number;
  compensation_status: CompensationStatus;
  book_title?: string;
  book_author?: string;
  book_isbn?: string;
  user_name?: string;
  user_email?: string;
}

export interface Reservation {
  id: string;
  book_id: string;
  user_id: string;
  status: "waiting" | "ready" | "claimed" | "cancelled";
  queue_position: number;
  created_at: string;
  ready_at?: string;
  expires_at?: string;
  book_title?: string;
  book_author?: string;
  call_number?: string;
  user_name?: string;
  user_email?: string;
}

export interface BookDetail {
  book: Book;
  reviews: ReviewWithAuthor[];
  waitlist_count: number;
  user_active_loan?: Loan;
  user_reservation?: Reservation;
  /** True when the viewer has borrowed this book before, so they may rate it. */
  can_review: boolean;
  ebook?: EbookInfo;
}

export interface ReadingList {
  id: string;
  user_id: string;
  title: string;
  description: string;
  is_public: boolean;
  item_count: number;
  created_at: string;
  updated_at: string;
  /** Set by GET /lists: owner's display name and whether the viewer owns it. */
  owner_name?: string;
  is_mine?: boolean;
}

export interface ReadingListEntry {
  list_id: string;
  book_id: string;
  note: string;
  added_at: string;
  book?: Book;
}

export interface ReadingListDetail {
  list: ReadingList;
  owner_name: string;
  items: ReadingListEntry[];
}

export interface DashboardSummary {
  active_loans_count: number;
  pending_loans_count: number;
  ready_holds_count: number;
  waiting_holds_count: number;
  reading_lists_count: number;
  total_books_count: number;
  recent_loans: Loan[];
  active_holds: Reservation[];
  featured_books: Book[];
}

export interface UserCounts {
  members: number;
  librarians: number;
  admins: number;
  inactive: number;
  total: number;
}

export interface StaffSnapshot {
  pending_approvals: number;
  pending_verifications?: number;
  checked_out: number;
  overdue: number;
  due_soon: number;
  unsettled_compensation: number;
  unsettled_compensation_amount: number;
  outstanding_fines: number;
  waiting_holds: number;
  ready_holds: number;
  title_count: number;
  total_copies: number;
  available_copies: number;
  users?: UserCounts;
}

export interface StaffOverview {
  snapshot: StaffSnapshot;
  pending_loans: Loan[];
  overdue_loans: Loan[];
  due_soon_loans: Loan[];
  recent_returns: Loan[];
}

export interface LoanStats {
  requested: number;
  handed_over: number;
  rejected: number;
  still_pending: number;
  returned: number;
  returned_late: number;
  still_out: number;
  overdue: number;
  fines_total: number;
  damaged_count: number;
  lost_count: number;
  compensation_total: number;
  compensation_settled: number;
  compensation_pending: number;
  unique_borrowers: number;
  unique_titles_borrowed: number;
}

export interface ReportSummary {
  from: string;
  to: string;
  generated_at: string;
  loans: LoanStats;
  daily: { date: string; loans: number }[];
  top_books: { book_id: string; title: string; author: string; loans: number }[];
  top_members: { user_id: string; name: string; email: string; loans: number; fines: number }[];
  new_members: number;
  snapshot: StaffSnapshot;
}

export type DocumentType = "ktp" | "ktm";
export type VerificationStatus = "pending" | "verified" | "rejected";

export interface Verification {
  id: string;
  user_id: string;
  document_type: DocumentType;
  document_number: string;
  institution?: string;
  status: VerificationStatus;
  reject_reason?: string;
  reviewed_by?: string;
  submitted_at: string;
  reviewed_at?: string;
}

export interface MyVerification {
  status: VerificationStatus | "none" | "not_required";
  verification?: Verification;
}

export interface VerificationWithUser extends Verification {
  user_name: string;
  user_email: string;
  reviewer_name?: string;
}
