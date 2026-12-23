import type { BillMonths } from "@/lib/bill-months";

/** The shapes the server sends. One definition, shared by every screen. */

/**
 * Where a figure stands, in the three words the owner's sheet uses.
 *
 * Paid is settled. Pending is billed and waiting to be paid — the amount is
 * known and owed now. Upcoming is not due yet, so its amount may still be zero.
 */
export const ENTRY_STATUSES = ["paid", "pending", "upcoming"] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const STATUS_LABEL: Record<EntryStatus, string> = {
  paid: "Paid",
  pending: "Pending",
  upcoming: "Upcoming",
};

export function isEntryStatus(value: unknown): value is EntryStatus {
  return typeof value === "string" && (ENTRY_STATUSES as readonly string[]).includes(value);
}

export type Role = "owner" | "super_admin" | "viewer";

export type Cell = {
  amount: number;
  status: EntryStatus;
  /** A month this bill is not for, with nothing recorded: not owed, not missing. */
  untracked?: true;
};
export type RentCell = Cell & {
  tenantName: string | null;
  /** The tenancy a figure is recorded against, and its agreed rent; absent when nobody was renting. */
  tenancyId?: number;
  expectedRent?: number;
};

export type BillType = { id: number; name: string; active: boolean };
/** A bill on the Bills page, with the months it is for. */
export type ManagedBill = BillType & { months: BillMonths };
export type Unit = { id: number; label: string; floor: string };
export type Tenant = { id: number; name: string; phone: string; notes: string };

export type MonthRow = {
  month: number;
  bills: Record<number, Cell>;
  rent: Record<number, RentCell>;
};

export type Sheet = {
  year: number;
  billTypes: BillType[];
  units: Unit[];
  months: MonthRow[];
  handovers: { unitId: number; tenancies: { tenantName: string }[] }[];
};

export type Totals = { rent: number; bills: number; kept: number };

export type SheetResponse = {
  sheet: Sheet;
  totals: Totals;
  years: number[];
  /** Decided by the server's clock, not the browser's. */
  currentYear: number;
  /** Every year with figures, oldest first, each beside the one before. */
  history: YearOnYear[];
};

export type YearOnYear = {
  year: number;
  /** The year still running: its figures and comparison stop at `throughMonth`. */
  partial: boolean;
  throughMonth: number;
  totals: Totals;
  /** The year before over the same months, or null when it holds nothing. */
  previous: Totals | null;
};

export type MonthRef = { year: number; month: number };

export type Tenancy = {
  id: number;
  unitId: number;
  unitLabel: string;
  tenantId: number;
  tenantName: string;
  expectedRent: number;
  start: MonthRef;
  end: MonthRef | null;
};

export type AuditEvent = {
  id: number;
  actorEmail: string;
  /** False once the account behind the email is gone; the line still stands. */
  stillAnAccount: boolean;
  /** Written by a script such as the sheet import, which never had an account. */
  byScript: boolean;
  action: string;
  label: string;
  subject: string;
  detail: string;
  createdAt: string;
};

export type AuditPage = { events: AuditEvent[]; more: boolean; actors: string[] };

export type StoredDocument = {
  id: number;
  tenantId: number;
  kind: "photo" | "document";
  name: string;
  contentType: string;
  size: number;
  createdAt: string;
};

/** A refusal the server meant, as opposed to a connection that failed. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly reason?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers:
        init?.body instanceof FormData
          ? init.headers
          : { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, "Could not reach the server. Check your connection.");
  }

  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; reason?: string };
    throw new ApiError(response.status, body.error ?? "Something went wrong.", body.reason);
  }

  return (await response.json()) as T;
}
