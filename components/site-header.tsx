"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/hooks";
import {
  CalendarIcon,
  ChartIcon,
  ChevronDownIcon,
  HistoryIcon,
  HouseIcon,
  KeyIcon,
  OverviewIcon,
  ReceiptIcon,
  ShieldIcon,
  SignOutIcon,
  UsersIcon,
} from "@/components/icons";
import { LogoMark } from "@/components/logo";
import { cn } from "@/lib/cn";
import { HOUSE_CONFIG } from "@/lib/config";
import { api } from "@/lib/api";

const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  super_admin: "Can edit",
  viewer: "View only",
};

/**
 * The way around the app.
 *
 * The six places people go are always one tap away: a row in the
 * header on a wide screen, a tab bar under the thumb on a phone. Each carries
 * an icon as well as its name, so it can be found by shape. "This month" is
 * there because recording this month's figures is the commonest job, and it
 * used to be reachable only by picking a month out of the year's sheet.
 *
 * Everything about *you* — approving family accounts, the audit log, your
 * password, signing out — sits behind your own address in one menu.
 */
export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { data } = useMe();
  const actor = data?.actor ?? null;
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  /* Navigating is the end of the menu's job. */
  useEffect(() => setMenuOpen(false), [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setMenuOpen(false);
    const onPointer = (event: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [menuOpen]);

  const links = [
    { href: "/", label: "Overview", Icon: OverviewIcon, active: pathname === "/" || pathname.startsWith("/fill") },
    { href: "/month", label: "This month", short: "Month", Icon: CalendarIcon, active: pathname.startsWith("/month") },
    { href: "/analytics", label: "Analytics", Icon: ChartIcon, active: pathname.startsWith("/analytics") },
    { href: "/units", label: "Units", Icon: HouseIcon, active: pathname.startsWith("/units") },
    { href: "/tenants", label: "Tenants", Icon: UsersIcon, active: pathname.startsWith("/tenants") },
    { href: "/bills", label: "Bills", Icon: ReceiptIcon, active: pathname.startsWith("/bills") },
  ];

  const accountLinks = [
    ...(actor?.role === "owner"
      ? [
          { href: "/accounts", label: "Family accounts", hint: "Approve people and set what they can do", Icon: ShieldIcon },
          { href: "/audit", label: "Audit log", hint: "Who changed what, and when", Icon: HistoryIcon },
        ]
      : []),
    { href: "/password", label: "Change password", hint: "For your own account", Icon: KeyIcon },
  ];
  const inAccountArea = ["/accounts", "/audit", "/password"].some((p) => pathname.startsWith(p));

  async function signOut() {
    await api("/api/auth/sign-out", { method: "POST" }).catch(() => {});
    router.push("/sign-in");
    router.refresh();
  }

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line-7 bg-white/90 backdrop-blur-[10px]">
        <div className="mx-auto flex h-[58px] max-w-[1340px] items-center gap-6 px-4 sm:px-[30px] lg:h-[62px]">
          <Link href="/" className="flex shrink-0 items-center gap-2.5">
            <LogoMark className="size-8" />
            <span className="font-wordmark text-[15px] font-bold tracking-[0.1em] whitespace-nowrap text-logo uppercase">
              {HOUSE_CONFIG.houseName}
            </span>
          </Link>

          <nav aria-label="Main" className="hidden gap-[3px] lg:flex">
            {links.map(({ href, label, Icon, active }) => (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-[7px] rounded-nav px-[12px] py-[7px] text-sm font-medium whitespace-nowrap transition-colors",
                  active ? "bg-brand-tint text-brand-deep" : "text-muted hover:bg-nav-active hover:text-ink",
                )}
              >
                <Icon className="size-[17px]" />
                {label}
              </Link>
            ))}
          </nav>

          {actor ? (
            <div ref={menuRef} className="relative ml-auto">
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-controls="account-menu"
                aria-label={`Account menu for ${actor.email}`}
                className={cn(
                  "flex min-h-11 cursor-pointer items-center gap-2 rounded-full border py-1 pr-2.5 pl-1 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-brand focus-visible:outline-offset-2",
                  menuOpen || inAccountArea
                    ? "border-brand/30 bg-brand-tint text-brand-deep"
                    : "border-line-12 bg-white text-ink hover:border-line-22",
                )}
              >
                <span
                  aria-hidden="true"
                  className="grid size-8 place-items-center rounded-full bg-avatar text-[12.5px] font-semibold text-slate uppercase"
                >
                  {actor.email[0]}
                </span>
                <span className="hidden max-w-[190px] truncate xl:inline">{actor.email}</span>
                <span className="hidden sm:inline xl:hidden">Account</span>
                <ChevronDownIcon className={cn("size-3.5 transition-transform", menuOpen && "rotate-180")} />
              </button>

              {menuOpen ? (
                <div
                  id="account-menu"
                  role="menu"
                  className="absolute top-[calc(100%+8px)] right-0 w-[292px] rounded-tile border border-line-12 bg-canvas p-1.5 shadow-[0_14px_34px_rgb(16_24_40/0.13),0_2px_6px_rgb(16_24_40/0.06)]"
                >
                  <div className="px-3 pt-2 pb-2.5">
                    <div className="truncate text-[13.5px] font-semibold text-ink">{actor.email}</div>
                    <div className="text-[12px] text-muted-2">{ROLE_LABEL[actor.role ?? ""] ?? "Signed in"}</div>
                  </div>
                  <div className="border-t border-line-7 pt-1.5">
                    {accountLinks.map(({ href, label, hint, Icon }) => (
                      <Link
                        key={href}
                        href={href}
                        role="menuitem"
                        aria-current={pathname.startsWith(href) ? "page" : undefined}
                        className={cn(
                          "flex min-h-11 items-center gap-3 rounded-[8px] px-3 py-2 transition-colors",
                          pathname.startsWith(href) ? "bg-brand-tint" : "hover:bg-surface-hover",
                        )}
                      >
                        <Icon className="size-[18px] shrink-0 text-slate" />
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink">{label}</span>
                          <span className="block truncate text-[12px] text-muted-2">{hint}</span>
                        </span>
                      </Link>
                    ))}
                  </div>
                  <div className="mt-1.5 border-t border-line-7 pt-1.5">
                    <button
                      type="button"
                      role="menuitem"
                      onClick={signOut}
                      className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-[8px] px-3 py-2 text-left text-sm font-medium text-ink transition-colors hover:bg-surface-hover"
                    >
                      <SignOutIcon className="size-[18px] shrink-0 text-slate" />
                      Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      </header>

      {/* On a phone the sections sit under the thumb instead of behind a menu. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line-9 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-[10px] lg:hidden"
      >
        <div className="mx-auto flex max-w-[560px]">
          {links.map(({ href, label, short, Icon, active }) => (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "flex min-h-[56px] min-w-0 flex-1 flex-col items-center justify-center gap-[3px] text-[11px] font-medium transition-colors",
                active ? "text-brand-deep" : "text-muted",
              )}
            >
              <span className={cn("grid h-7 w-12 place-items-center rounded-full", active && "bg-brand-tint")}>
                <Icon className="size-[20px]" />
              </span>
              {short ?? label}
            </Link>
          ))}
        </div>
      </nav>
    </>
  );
}
