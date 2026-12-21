import { cookies } from "next/headers";
import { AppShell, type NavItem } from "@/components/shell/sidebar";
import { SIDEBAR_COOKIE } from "@/lib/sidebar";
import { requireUser } from "@/server/auth/guard";
import { getPermissions, type PermissionKey } from "@/server/auth/permissions";
import { logoutAction } from "./actions";

const NAV: Array<NavItem & { permission?: PermissionKey }> = [
  { group: "Operations", href: "/reservations", label: "Reservations", icon: "/icons/nav-calendar-days.svg", permission: "reservations.view" },
  { group: "Operations", href: "/locations", label: "Locations", icon: "/icons/map-pin.svg", permission: "locations.view" },
  { group: "Operations", href: "/rates", label: "Rates", icon: "/icons/nav-badge-dollar-sign.svg", permission: "rates.view" },
  // { group: "Operations", href: "/vouchers", label: "Voucher Codes", icon: "/icons/nav-ticket.svg", permission: "vouchers.view" },
  // { group: "Content", href: "/testimonials", label: "Testimonials", icon: "/icons/nav-message-square.svg", permission: "testimonials.view" },
  // { group: "Operations", href: "/driver-assign", label: "Driver Assign", icon: "/icons/nav-car-front.svg" },
  { group: "Administration", href: "/users", label: "Users", icon: "/icons/user-round.svg", permission: "users.view" },
  { group: "Administration", href: "/roles", label: "Roles", icon: "/icons/shield-check.svg", permission: "roles.manage" },
];

// Every page under (app) requires a valid session; the menu only shows what the user may open (P1-USR-04).
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await requireUser();
  const perms = await getPermissions(user.id);
  const nav = NAV.filter((n) => !n.permission || perms.has(n.permission)).map(({ permission: _p, ...n }) => n);
  // Collapsed or expanded sidebar, as the user left it (read here so the first paint already has the right width).
  const collapsed = (await cookies()).get(SIDEBAR_COOKIE)?.value === "collapsed";

  return (
    <div className="min-h-dvh bg-canvas leading-[normal]">
      <AppShell user={user} items={nav} logoutAction={logoutAction} initialCollapsed={collapsed}>
        {children}
      </AppShell>
    </div>
  );
}
