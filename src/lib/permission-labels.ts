// Human labels for the permission keys seeded in scripts/seed.ts, grouped by module for the Roles screen.
// `planned` marks permissions whose screens are not built yet: they stay seeded but are hidden on the Roles screen.
type PermissionGroup = { module: string; label: string; items: Array<{ key: string; label: string; planned?: true }> };

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    module: "reservations",
    label: "Reservations",
    items: [
      { key: "reservations.view", label: "View reservations" },
      { key: "reservations.create", label: "Create reservations" },
      { key: "reservations.edit", label: "Edit reservations" },
      { key: "reservations.delete", label: "Delete and restore reservations" },
    ],
  },
  {
    module: "locations",
    label: "Locations",
    items: [
      { key: "locations.view", label: "View locations" },
      { key: "locations.manage", label: "Manage locations and types" },
    ],
  },
  {
    module: "rates",
    label: "Rates",
    items: [
      { key: "rates.view", label: "View rates" },
      { key: "rates.manage", label: "Manage rates and night charge" },
    ],
  },
  {
    module: "vouchers",
    label: "Vouchers",
    items: [
      { key: "vouchers.view", label: "View vouchers", planned: true },
      { key: "vouchers.manage", label: "Manage vouchers", planned: true },
    ],
  },
  {
    module: "testimonials",
    label: "Testimonials",
    items: [
      { key: "testimonials.view", label: "View testimonials", planned: true },
      { key: "testimonials.manage", label: "Manage testimonials", planned: true },
    ],
  },
  { module: "dashboard", label: "Dashboard", items: [{ key: "dashboard.daily_chart", label: "See the daily chart", planned: true }] },
  {
    module: "cs",
    label: "Customer Service",
    items: [
      { key: "cs.own_records", label: "Keep own CS records", planned: true },
      { key: "cs.view_all", label: "See everyone's CS records", planned: true },
    ],
  },
  {
    module: "admin",
    label: "Administration",
    items: [
      { key: "users.view", label: "View users" },
      { key: "users.manage", label: "Create, edit and disable users" },
      { key: "roles.manage", label: "Manage roles and permissions" },
      { key: "audit.view", label: "View the audit log", planned: true },
      { key: "api_clients.manage", label: "Manage website API keys", planned: true },
    ],
  },
];

/** Only the permissions of modules that are built; groups with none left are dropped. */
export const AVAILABLE_PERMISSION_GROUPS = PERMISSION_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !i.planned) })).filter((g) => g.items.length);
export const AVAILABLE_PERMISSION_KEYS = new Set(AVAILABLE_PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => i.key)));

export const PERMISSION_LABELS = new Map(PERMISSION_GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label] as const)));
