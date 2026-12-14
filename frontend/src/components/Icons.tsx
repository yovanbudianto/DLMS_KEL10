import React from "react";

interface IconProps {
  className?: string;
}

const base = "inline-block flex-none shrink-0 select-none";

export function HomeIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M3 9.2L10 3.5l7 5.7" />
      <path d="M5.2 8v8.5h9.6V8" />
      <path d="M8.5 16.5v-4.5h3v4.5" />
    </svg>
  );
}

export function OverviewIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <rect x="2.5" y="2.5" width="6.5" height="6.5" rx="1.2" />
      <rect x="11" y="2.5" width="6.5" height="4.5" rx="1.2" />
      <rect x="11" y="9" width="6.5" height="8.5" rx="1.2" />
      <rect x="2.5" y="11" width="6.5" height="6.5" rx="1.2" />
    </svg>
  );
}

export function BookIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M4.5 3.2h9.3A2.2 2.2 0 0 1 16 5.4v11.1H5.5a2 2 0 0 0-2 1.5V5.2a2 2 0 0 1 2-2z" />
      <path d="M3.5 15.2H16" />
      <path d="M7 6.8h5.5" />
    </svg>
  );
}

export function LoansIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <rect x="3" y="4" width="14" height="13" rx="1.6" />
      <path d="M3 8h14" />
      <path d="M6.5 2.5v3M13.5 2.5v3" />
      <path d="M6.5 11.5h4.5" />
    </svg>
  );
}

export function HoldIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M5 3.2h10v13.8l-5-3.2-5 3.2V3.2z" />
    </svg>
  );
}

export function ListIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M4 5.5h12M4 10h12M4 14.5h8" />
    </svg>
  );
}

export function ProfileIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="10" cy="6.5" r="3" />
      <path d="M4 16.5c1.1-2.8 3.2-4 6-4s4.9 1.2 6 4" />
    </svg>
  );
}

export function DeskIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <rect x="2.8" y="4.5" width="14.4" height="11" rx="1.4" />
      <path d="M2.8 8.8h14.4M9 8.8v6.7" />
    </svg>
  );
}

export function UsersIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="7.5" cy="7" r="2.5" />
      <path d="M3 16c.8-2.3 2.4-3.3 4.5-3.3s3.7 1 4.5 3.3" />
      <circle cx="14" cy="7.5" r="2" />
      <path d="M13 12.8c1.7.2 3 1.2 3.8 3.2" />
    </svg>
  );
}

export function SearchIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="8.8" cy="8.8" r="5.3" />
      <path d="M12.9 12.9L16.8 16.8" />
    </svg>
  );
}

export function SunIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="10" cy="10" r="3.4" />
      <path d="M10 2.4v2M10 15.6v2M2.4 10h2M15.6 10h2M4.6 4.6l1.4 1.4M14 14l1.4 1.4M15.4 4.6L14 6M6 14l-1.4 1.4" />
    </svg>
  );
}

export function MoonIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M15.8 12.5A6.2 6.2 0 0 1 7.5 4.2a6.5 6.5 0 1 0 8.3 8.3z" />
    </svg>
  );
}

export function MenuIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className={`${base} ${className}`}>
      <path d="M3 5.5h14M3 10h14M3 14.5h14" />
    </svg>
  );
}

export function CloseIcon({ className = "h-5 w-5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" className={`${base} ${className}`}>
      <path d="M4.5 4.5l11 11M15.5 4.5l-11 11" />
    </svg>
  );
}

export function ChevronDownIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M5.5 7.8L10 12.3l4.5-4.5" />
    </svg>
  );
}

export function ArrowRightIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={`${base} arrow-step ${className}`}>
      <path d="M4 10h11.5" />
      <path d="M11.2 5.5L15.8 10l-4.6 4.5" />
    </svg>
  );
}

export function PauseIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`${base} ${className}`}>
      <rect x="5.2" y="4.5" width="3.2" height="11" rx="0.9" />
      <rect x="11.6" y="4.5" width="3.2" height="11" rx="0.9" />
    </svg>
  );
}

export function PlayIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`${base} ${className}`}>
      <path d="M6.2 4.6l9.6 5.4-9.6 5.4V4.6z" />
    </svg>
  );
}

export function LogoutIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M7.5 3.5H4.8A1.3 1.3 0 0 0 3.5 4.8v10.4a1.3 1.3 0 0 0 1.3 1.3h2.7" />
      <path d="M12.5 6.2L16.5 10l-4 3.8" />
      <path d="M8 10h8.2" />
    </svg>
  );
}

export function CheckCircleIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M6.8 10.2l2.1 2.2 4.4-4.6" />
    </svg>
  );
}

export function ClockIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 6v4.2l2.8 1.6" />
    </svg>
  );
}

export function AlertIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M10 3L2.5 16.5h15L10 3z" />
      <path d="M10 8v4M10 14.2v.3" />
    </svg>
  );
}

export function InfoIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="10" cy="10" r="7.5" />
      <path d="M10 9v4.5M10 6.2v.3" />
    </svg>
  );
}

export function StarIcon({ className = "h-3.5 w-3.5" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="currentColor" className={`${base} ${className}`}>
      <path d="M10 2.5l2.3 4.7 5.2.7-3.8 3.6.9 5.2L10 14.2l-4.6 2.5.9-5.2-3.8-3.6 5.2-.7L10 2.5z" />
    </svg>
  );
}

export function HistoryIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M3.5 10a6.5 6.5 0 1 0 1.9-4.6" />
      <path d="M3 3.5v3.2h3.2" />
      <path d="M10 6.5V10l2.5 1.8" />
    </svg>
  );
}

export function ReportIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M3.5 16.5h13" />
      <rect x="4.5" y="9.5" width="2.5" height="5" rx="0.6" />
      <rect x="8.75" y="5.5" width="2.5" height="9" rx="0.6" />
      <rect x="13" y="7.5" width="2.5" height="7" rx="0.6" />
    </svg>
  );
}

export function DownloadIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M10 3.5v9" />
      <path d="M6.5 9.5L10 13l3.5-3.5" />
      <path d="M4 16.5h12" />
    </svg>
  );
}

export function IdCardIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <rect x="2.5" y="4.5" width="15" height="11" rx="1.6" />
      <circle cx="7" cy="9.3" r="1.6" />
      <path d="M4.8 13c.5-1.2 1.3-1.8 2.2-1.8s1.7.6 2.2 1.8" />
      <path d="M11.5 8.5h3.5M11.5 11.5h2.5" />
    </svg>
  );
}

export function KeyIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <circle cx="6.5" cy="13.5" r="3" />
      <path d="M8.6 11.4L16 4M13.5 6.5l2 2M11.5 8.5l1.5 1.5" />
    </svg>
  );
}

export function EbookIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <rect x="4.5" y="2.5" width="11" height="15" rx="1.6" />
      <path d="M7.5 6.5h5M7.5 9.5h5M7.5 12.5h3" />
      <path d="M9 15.2h2" />
    </svg>
  );
}

export function ChevronLeftIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M12 4.5L6.5 10l5.5 5.5" />
    </svg>
  );
}

export function ChevronRightIcon({ className = "h-4 w-4" }: IconProps) {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" className={`${base} ${className}`}>
      <path d="M8 4.5l5.5 5.5L8 15.5" />
    </svg>
  );
}
