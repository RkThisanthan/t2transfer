"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, MaskIcon } from "@/components/ui/icon";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import type { SessionUser } from "@/server/auth/session";

export type NavItem = { href: string; label: string; icon: string; group: string };

const EXPANDED = 248;
const COLLAPSED = 76;

type Props = { user: SessionUser; items: NavItem[]; logoutAction: () => Promise<void>; initialCollapsed: boolean; children: React.ReactNode };

/**
 * App frame with side navigation grouped by module (P1-UI-01).
 * Desktop: fixed on the left; the toggle collapses it to icons only (remembered in a cookie, so
 * the server renders the right width on the next visit). Phones and tablets: a top bar whose menu
 * button slides the full navigation in from the left. (Replaces the Figma top navigation.)
 */
export function AppShell({ user, items, logoutAction, initialCollapsed, children }: Props) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(initialCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    document.cookie = `${SIDEBAR_COOKIE}=${next ? "collapsed" : "expanded"}; path=/; max-age=31536000; samesite=lax`;
  };

  // Close the drawer after navigating, and with Esc.
  useEffect(() => setDrawerOpen(false), [pathname]);
  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawerOpen(false);
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [drawerOpen]);

  return (
    <div style={{ "--sidebar-w": `${collapsed ? COLLAPSED : EXPANDED}px` } as React.CSSProperties}>
      {/* Desktop */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-(--sidebar-w) bg-navy-900 transition-[width] duration-200 ease-out motion-reduce:transition-none lg:block">
        <Panel user={user} items={items} logoutAction={logoutAction} pathname={pathname} compact={collapsed} />
        {/* Expand / collapse handle on the sidebar edge */}
        <button
          type="button"
          onClick={toggle}
          aria-label={collapsed ? "Expand menu" : "Collapse menu"}
          aria-expanded={!collapsed}
          title={collapsed ? "Expand menu" : "Collapse menu"}
          className="absolute top-[30px] -right-3.5 flex size-7 items-center justify-center rounded-full border border-line bg-white text-muted shadow-sm hover:bg-brand-soft hover:text-brand-dark focus-visible:outline-2 focus-visible:outline-brand"
        >
          <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className={`transition-transform duration-200 ${collapsed ? "rotate-180" : ""}`}>
            <path d="m15 18-6-6 6-6" />
          </svg>
        </button>
      </aside>

      {/* Phones and tablets: top bar + drawer (always the full menu) */}
      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-line bg-white px-4 lg:hidden">
        <Link href="/reservations" aria-label="T2Transfer Admin home">
          <Image src="/images/t2transfer-logo.png" alt="T2Transfer" width={160} height={58} priority className="h-10 w-28 object-contain" />
        </Link>
        <button type="button" onClick={() => setDrawerOpen(true)} aria-label="Open menu" aria-expanded={drawerOpen} className="flex size-10 items-center justify-center rounded-lg text-ink hover:bg-canvas">
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        </button>
      </header>
      <div className={`fixed inset-0 z-50 lg:hidden ${drawerOpen ? "" : "pointer-events-none"}`} aria-hidden={!drawerOpen}>
        <div onClick={() => setDrawerOpen(false)} className={`absolute inset-0 bg-navy-900/40 transition-opacity duration-200 ${drawerOpen ? "opacity-100" : "opacity-0"}`} />
        <aside
          inert={!drawerOpen}
          className={`absolute inset-y-0 left-0 w-[248px] max-w-[85vw] bg-navy-900 shadow-xl transition-transform duration-200 ease-out motion-reduce:transition-none ${drawerOpen ? "translate-x-0" : "-translate-x-full"}`}
        >
          <Panel user={user} items={items} logoutAction={logoutAction} pathname={pathname} compact={false} onClose={() => setDrawerOpen(false)} />
        </aside>
      </div>

      <main className="px-4 pt-6 pb-6 transition-[padding] duration-200 ease-out motion-reduce:transition-none lg:pt-8 lg:pr-10 lg:pl-[calc(var(--sidebar-w)+40px)]">{children}</main>
    </div>
  );
}

function Panel({
  user,
  items,
  logoutAction,
  pathname,
  compact,
  onClose,
}: {
  user: SessionUser;
  items: NavItem[];
  logoutAction: () => Promise<void>;
  pathname: string;
  compact: boolean;
  onClose?: () => void;
}) {
  const groups = [...new Set(items.map((i) => i.group))];
  // In the compact (icons only) state, labels are visually hidden but kept for screen readers, with a tooltip.
  const label = compact ? "sr-only" : "truncate";

  return (
    <div className="flex h-full flex-col overflow-hidden">
      <div className={`flex h-[72px] shrink-0 items-center lg:h-[88px] ${compact ? "justify-center px-2" : "justify-between px-5"}`}>
        {/* Light logo (white lettering, transparent background) for the navy sidebar; collapsed shows only the "T2" mark. */}
        <Link href="/reservations" aria-label="T2Transfer Admin home" className="block shrink-0">
          {compact ? (
            <Image src="/images/t2transfer-mark.png" alt="T2Transfer" width={379} height={429} priority className="h-10 w-auto" />
          ) : (
            <Image src="/images/t2transfer-logo-light.png" alt="T2Transfer" width={1200} height={432} priority className="h-[46px] w-auto" />
          )}
        </Link>
        {onClose ? (
          <button type="button" onClick={onClose} aria-label="Close menu" className="flex size-10 items-center justify-center rounded-lg text-mist hover:bg-white/10">
            <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><path d="M18 6 6 18M6 6l12 12" /></svg>
          </button>
        ) : null}
      </div>

      <nav aria-label="Main" className="flex-1 overflow-x-hidden overflow-y-auto px-3 pb-4">
        {groups.map((g) => (
          <div key={g} className="mt-4 first:mt-1">
            {compact ? (
              <div aria-hidden="true" className="mx-2 mb-2 h-px bg-white/10" />
            ) : (
              <p className="truncate px-3 pb-2 text-[11px] font-semibold tracking-wide text-mist/55 uppercase">{g}</p>
            )}
            <ul className="flex flex-col gap-0.5">
              {items
                .filter((i) => i.group === g)
                .map((item) => {
                  const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        title={compact ? item.label : undefined}
                        className={`relative flex h-10 items-center gap-3 rounded-lg text-[12.5px] transition-colors ${compact ? "justify-center px-0" : "px-3"} ${
                          active ? "bg-white/12 font-semibold text-white" : "font-medium text-mist/80 hover:bg-white/8 hover:text-white"
                        }`}
                      >
                        {active ? <span aria-hidden="true" className="absolute top-2 bottom-2 left-0 w-1 rounded-full bg-brand" /> : null}
                        <MaskIcon src={item.icon} size={compact ? 18 : 16} className={active ? "text-brand" : ""} />
                        <span className={label}>{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
            </ul>
          </div>
        ))}
      </nav>

      {/* Signed-in user: opens My profile (P1-USR-06), plus Log Out (P1-AUTH-03). */}
      <div className={`shrink-0 border-t border-white/10 ${compact ? "px-2 py-3" : "p-3"}`}>
        <Link
          href="/profile"
          aria-current={pathname === "/profile" ? "page" : undefined}
          title={compact ? `${user.name} · My profile` : undefined}
          className={`flex items-center gap-3 rounded-lg p-2 hover:bg-white/8 ${compact ? "justify-center" : ""} ${pathname === "/profile" ? "bg-white/10" : ""}`}
        >
          <span aria-hidden="true" className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-brand text-[11.5px] font-semibold text-white">
            {user.name.charAt(0).toUpperCase()}
          </span>
          <span className={compact ? "sr-only" : "min-w-0"}>
            <span className="block truncate text-[12.5px] font-semibold text-white">{user.name}</span>
            <span className="block truncate text-[11px] text-mist/65">@{user.username} · My profile</span>
          </span>
        </Link>
        <form action={logoutAction} className="mt-2">
          <button
            type="submit"
            title={compact ? "Log Out" : undefined}
            className={`flex h-10 w-full items-center gap-2 rounded-lg text-[12.5px] font-semibold text-mist hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:outline-brand ${compact ? "justify-center" : "px-3"}`}
          >
            <Icon name="log-out" size={18} />
            <span className={compact ? "sr-only" : ""}>Log Out</span>
          </button>
        </form>
      </div>
    </div>
  );
}
