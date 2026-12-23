import type { SVGProps } from "react";

type IconProps = SVGProps<SVGSVGElement>;

/** Shared stroke geometry for the line icons. */
function Line({ className = "size-4", ...props }: IconProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
      {...props}
    />
  );
}

export function HouseIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M3 11l9-7 9 7" />
      <path d="M5 10v10h14V10" />
    </Line>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M12 5v14M5 12h14" />
    </Line>
  );
}

export function ChevronRightIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M9 5l7 7-7 7" />
    </Line>
  );
}

export function ChevronLeftIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M15 5l-7 7 7 7" />
    </Line>
  );
}

export function UploadIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M12 16V4M8 8l4-4 4 4" />
      <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
    </Line>
  );
}

export function ImageFileIcon(props: IconProps) {
  return (
    <Line {...props}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="11" r="1.6" />
      <path d="M3 17l5-4 4 3 3-2 6 5" />
    </Line>
  );
}

export function DocFileIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 3v5h5" />
    </Line>
  );
}

/** The filled green tick that marks a paid cell. */
export function PaidTickIcon({ className = "size-3.5", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className} {...props}>
      <circle cx="8" cy="8" r="8" fill="#e3f3ea" />
      <path
        d="M4.6 8.3l2.1 2.1 4.7-4.7"
        stroke="#17835c"
        strokeWidth={1.8}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The bare check used inside the "Paid" pill, which supplies its own tint. */
export function CheckIcon({ className = "size-3", ...props }: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" className={className} {...props}>
      <path
        d="M3.4 8.4l2.6 2.6 6-6"
        stroke="#17835c"
        strokeWidth={2}
        fill="none"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function EyeIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12Z" />
      <circle cx="12" cy="12" r="2.75" />
    </Line>
  );
}

export function EyeOffIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M10.6 6.2A9.9 9.9 0 0 1 12 5.5c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.3 4.05" />
      <path d="M6.4 7.9A16.7 16.7 0 0 0 2 12s3.6 6.5 10 6.5a10 10 0 0 0 3.9-.75" />
      <path d="m9.9 9.9a3 3 0 0 0 4.2 4.2" />
      <path d="m3 3 18 18" />
    </Line>
  );
}

export function MenuIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M4 7h16M4 12h16M4 17h16" />
    </Line>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M6 6l12 12M18 6L6 18" />
    </Line>
  );
}

/* ------------------------------ navigation ------------------------------ */

/** A sheet of rows: the overview is a table now, and the bars went to Analytics. */
export function OverviewIcon(props: IconProps) {
  return (
    <Line {...props}>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.5" />
      <path d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
    </Line>
  );
}

export function ChartIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />
    </Line>
  );
}

export function CalendarIcon(props: IconProps) {
  return (
    <Line {...props}>
      <rect x="3.5" y="5" width="17" height="15" rx="2.5" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </Line>
  );
}

export function UsersIcon(props: IconProps) {
  return (
    <Line {...props}>
      <circle cx="9" cy="8" r="3.5" />
      <path d="M2.5 20c.6-3.4 3.2-5.5 6.5-5.5s5.900 2.100 6.500 5.500" />
      <path d="M16 4.800a3.500 3.500 0 0 1 0 6.400M18.500 14.900c1.600.800 2.700 2.500 3 5.100" />
    </Line>
  );
}

export function ReceiptIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M6 3h12v18l-3-2-3 2-3-2-3 2z" />
      <path d="M9.500 8.500h5M9.500 12.500h5" />
    </Line>
  );
}

export function ShieldIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M12 3l7.500 3v5.500c0 4.500-3 8-7.500 9.500-4.500-1.500-7.500-5-7.500-9.500V6z" />
      <path d="M9 12l2.200 2.200L15.200 10" />
    </Line>
  );
}

export function HistoryIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M3.500 12a8.500 8.500 0 1 0 2.600-6.100L3.500 8.500" />
      <path d="M3.500 4v4.500H8M12 7.500V12l3 2" />
    </Line>
  );
}

export function KeyIcon(props: IconProps) {
  return (
    <Line {...props}>
      <circle cx="8" cy="15" r="4.500" />
      <path d="M11.300 11.700 20 3M16.500 6.500l3 3M14 9l2 2" />
    </Line>
  );
}

export function SignOutIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
      <path d="M10 8l-4 4 4 4M6 12h10" />
    </Line>
  );
}

export function ChevronDownIcon(props: IconProps) {
  return (
    <Line {...props}>
      <path d="M5 9l7 7 7-7" />
    </Line>
  );
}
