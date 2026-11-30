export type Role =
  "CANDIDATE" | "HR" | "COMPANY_ADMIN" | "PLACEMENT_COORDINATOR" | "PLATFORM_ADMIN";
export type NavItem = { href: string; label: string };

/** Landing page of each role (`/home` redirects here). */
export const ROLE_HOME: Record<Role, string> = {
  CANDIDATE: "/candidate",
  HR: "/hr",
  COMPANY_ADMIN: "/company",
  PLACEMENT_COORDINATOR: "/coordinator",
  PLATFORM_ADMIN: "/admin",
};

/** Notifications are in the header (bell), not in these lists. */
export const ROLE_NAV: Record<Role, NavItem[]> = {
  CANDIDATE: [
    { href: "/candidate", label: "My offers" },
    { href: "/candidate/upload", label: "Upload letter" },
    { href: "/candidate/compare", label: "Compare" },
    { href: "/candidate/consent", label: "Consent" },
    { href: "/candidate/appeals", label: "Appeals" },
    { href: "/report", label: "Report fraud" },
  ],
  HR: [
    { href: "/hr/issue", label: "Issue offer" },
    { href: "/hr/offers", label: "Org offers" },
    { href: "/hr/review", label: "Review queue" },
    { href: "/hr/check", label: "Candidate check" },
    { href: "/hr/consent", label: "Consent requests" },
  ],
  COMPANY_ADMIN: [
    { href: "/company/members", label: "Members" },
    { href: "/company/offers", label: "Org offers" },
    { href: "/company/review", label: "Review queue" },
  ],
  PLACEMENT_COORDINATOR: [{ href: "/coordinator", label: "Dashboard" }],
  PLATFORM_ADMIN: [
    { href: "/admin", label: "Dashboard" },
    { href: "/admin/orgs", label: "Organizations" },
    { href: "/admin/users", label: "Users" },
    { href: "/admin/review", label: "Review queue" },
    { href: "/admin/reports", label: "Reports" },
    { href: "/admin/appeals", label: "Appeals" },
    { href: "/admin/audit", label: "Audit" },
  ],
};

export const PUBLIC_NAV: NavItem[] = [
  { href: "/verify", label: "Verify" },
  { href: "/transparency", label: "Transparency" },
  { href: "/blacklist", label: "Blacklist" },
  { href: "/login", label: "Login" },
  { href: "/register", label: "Register" },
];
