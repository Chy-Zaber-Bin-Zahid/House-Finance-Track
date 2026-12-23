import Link from "next/link";
import type { ComponentProps } from "react";
import type {
  ButtonHTMLAttributes,
  HTMLAttributes,
  InputHTMLAttributes,
  ReactNode,
  SelectHTMLAttributes,
  TextareaHTMLAttributes,
} from "react";
import { cn } from "@/lib/cn";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2";

export function Card({ className, ...props }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "rounded-card border border-line-5 bg-surface shadow-card",
        className,
      )}
      {...props}
    />
  );
}

export type ButtonVariant = "primary" | "secondary";

export type ButtonSize = "md" | "sm";

/*
 * Size is a prop, not a class passed in. `cn` only joins, so a `px-3 py-1.5`
 * handed to a button sat beside the base padding and lost to it — the "small"
 * buttons in table rows were rendering full size.
 */
function buttonClasses(variant: ButtonVariant, size: ButtonSize, className?: string) {
  return cn(
    "inline-flex cursor-pointer items-center gap-[7px] rounded-field border font-medium whitespace-nowrap transition-colors",
    size === "sm" ? "min-h-9 px-3 py-1.5 text-[13px]" : "px-[15px] py-[9px] text-sm",
    focusRing,
    "disabled:cursor-not-allowed disabled:opacity-40",
    variant === "primary"
      ? "border-transparent bg-ink text-white hover:bg-ink-hover"
      : "border-line-13 bg-white text-ink hover:border-line-20 hover:bg-surface-hover",
    className,
  );
}

export function Button({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <button className={buttonClasses(variant, size, className)} {...props} />;
}

/**
 * A link inside a sentence.
 *
 * Preflight strips the underline and the colour from every anchor, which leaves
 * a link in running text looking exactly like the words around it. Nav links
 * have position and hover to give them away; a link in a paragraph has neither,
 * so it says so itself.
 */
export function TextLink({ className, ...props }: ComponentProps<typeof Link>) {
  return (
    <Link
      className={cn(
        "font-medium text-brand underline decoration-brand/40 underline-offset-[3px] transition-colors hover:text-brand-hover hover:decoration-brand-hover",
        className,
      )}
      {...props}
    />
  );
}

/** A link that carries a button's weight — real navigation, same shape. */
export function ButtonLink({
  variant = "secondary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant; size?: ButtonSize }) {
  return <Link className={buttonClasses(variant, size, className)} {...props} />;
}

/*
 * Every control, without a width or a size. Those are added by each control
 * from its own props rather than passed in `className`: `cn` only joins, so a
 * `w-auto` passed in sat beside the base `w-full` and lost to it, and dropdowns
 * meant to hug "2026" stretched across the header instead.
 *
 * The vertical padding makes a field 40px tall, the same as a button, so a
 * dropdown sitting beside "Export to Excel" or an "Assign" button lines up.
 */
const fieldShape =
  "rounded-field border border-line-12 bg-white text-ink outline-none transition-colors hover:border-line-22 focus-visible:border-brand focus-visible:shadow-[0_0_0_3px_rgb(23_131_92_/_0.14)] placeholder:text-muted-2 disabled:cursor-not-allowed disabled:bg-surface disabled:text-muted";
const fieldSize = "px-[11px] py-[9px] text-sm";
const fieldBase = cn(fieldShape, fieldSize, "w-full");

export function Field({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(fieldBase, className)} {...props} />;
}

/**
 * A dropdown. `ui-select` (app/globals.css) draws the arrow and, where the
 * browser allows it, styles the opened list to match the app.
 *
 * `fit` sizes it to its content instead of filling its column — for a picker
 * sitting in a row of buttons, like the year or the month. Where the styled
 * list is in use the content is the *chosen* option, so a picker whose options
 * differ in length should also get a `min-w-*` that fits the longest, or the
 * buttons beside it shift each time the choice changes.
 */
export function Select({
  className,
  fit = false,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { fit?: boolean }) {
  return (
    <select
      className={cn("ui-select cursor-pointer", fieldShape, "py-[9px] pl-[11px] text-sm", fit ? "w-auto" : "w-full", className)}
      {...props}
    />
  );
}

export function TextArea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(fieldBase, "resize-y", className)} {...props} />;
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-[5px] block text-[11.5px] font-medium text-muted">
      {children}
    </label>
  );
}

export function Pill({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-[5px] rounded-full px-[9px] py-[3px] text-xs font-medium",
        className,
      )}
      {...props}
    />
  );
}

/** The small amber dot that marks an upcoming cell. */
export function UpcomingDot({ className }: { className?: string }) {
  return (
    <i
      aria-hidden="true"
      className={cn("block size-[9px] shrink-0 rounded-full bg-amber", className)}
    />
  );
}

/**
 * The rose ring that marks a pending cell. A hollow shape beside the filled
 * upcoming dot, so the two read apart without telling amber from rose.
 */
export function PendingRing({ className }: { className?: string }) {
  return (
    <i
      aria-hidden="true"
      className={cn("block size-[9px] shrink-0 rounded-full border-2 border-rose", className)}
    />
  );
}

export function PageHeading({
  title,
  subtitle,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="mb-[26px] flex flex-wrap items-end gap-5">
      <div>
        <h1 className="mb-[5px] text-[24px] font-semibold tracking-[-0.022em] sm:text-[30px]">{title}</h1>
        {subtitle ? <p className="text-[14px] text-muted sm:text-[15px]">{subtitle}</p> : null}
      </div>
      {actions ? (
        /* `sm:ml-auto`, not `ml-auto`: once the row wraps on a phone the
         * actions start at the left edge under the title rather than being
         * shoved against the right. */
        <div className="flex w-full flex-wrap items-center gap-[9px] sm:ml-auto sm:w-auto">{actions}</div>
      ) : null}
    </div>
  );
}

/**
 * The app can now fail, which it never could when everything lived in the
 * browser. One shape for saying so, so eight screens do not each invent their
 * own.
 */
export function Notice({
  tone,
  children,
}: {
  tone: "error" | "success" | "info";
  children: ReactNode;
}) {
  const palette = {
    error: "border-amber/45 bg-amber-tint text-amber-ink",
    success: "border-brand/30 bg-brand-tint text-brand-deep",
    info: "border-line-13 bg-surface text-muted",
  }[tone];

  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={cn("rounded-field border px-[13px] py-2.5 text-[13px]", palette)}
    >
      {children}
    </p>
  );
}

/** What a screen shows while it waits for the server. */
export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <p role="status" className="py-8 text-center text-[13px] text-muted">
      {label}
    </p>
  );
}

/** What a list shows when there is genuinely nothing in it yet. */
export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-5 py-6 text-center text-[13px] text-muted">{children}</p>;
}
