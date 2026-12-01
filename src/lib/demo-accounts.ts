import type { Role } from "./nav";

export type DemoAccount = {
  roleKey: Role;
  role: string;
  actionLabel: string;
  persona: string;
  email: string;
  summary: string;
  highlights: string;
};

export const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || "Demo@12345!";

export const DEMO_ACCOUNTS: readonly DemoAccount[] = [
  {
    roleKey: "CANDIDATE",
    role: "Candidate",
    actionLabel: "Candidate",
    persona: "Asha Verma",
    email: "asha@students.example",
    summary:
      "View verified offers, upload external PDFs for risk analysis, and control HR consent.",
    highlights: "Holds genuine Acme letter + Globex offer",
  },
  {
    roleKey: "HR",
    role: "HR",
    actionLabel: "HR",
    persona: "Rita Menon",
    email: "hr@acme.example",
    summary: "Issue Ed25519-signed offers, review uploaded letters, and request candidate consent.",
    highlights: "Acme Technologies · Pending review & consent",
  },
  {
    roleKey: "COMPANY_ADMIN",
    role: "Company Admin",
    actionLabel: "Company Admin",
    persona: "Anil Kapoor",
    email: "companyadmin@acme.example",
    summary: "Approve or revoke HR team memberships and oversee all company-issued offers.",
    highlights: "Pending HR request from newhr@acme.example",
  },
  {
    roleKey: "PLACEMENT_COORDINATOR",
    role: "Placement Coordinator",
    actionLabel: "Coordinator",
    persona: "Priya Nair",
    email: "coordinator@demo-institute.example",
    summary: "Monitor k-anonymous placement outcomes scoped strictly to Demo Institute.",
    highlights: "Campus-scoped aggregate statistics only",
  },
  {
    roleKey: "PLATFORM_ADMIN",
    role: "Platform Admin",
    actionLabel: "Platform Admin",
    persona: "Platform Admin",
    email: "admin@offertrust.demo",
    summary:
      "Verify organizations, investigate fraud reports & appeals, and check audit integrity.",
    highlights: "Audit hash chain + checkpoint verification",
  },
];
