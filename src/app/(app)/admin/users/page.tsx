import { ActionButton, ApiForm } from "@/components/roles/forms";
import { PAGE_SIZE, load } from "@/components/roles/lib";
import {
  Alert,
  Button,
  Card,
  DataTable,
  Field,
  PageHeader,
  Pagination,
  StatusBadge,
  pageParams,
} from "@/components/ui";
import { getDb } from "@/server/db/client";
import { institutions } from "@/server/db/schema/identity";
import { requireRole } from "@/server/http/current-user";
import { searchUsers } from "@/server/services/user-admin";
import type { UserRole } from "@/server/services/session";

export const metadata = { title: "Users" };

export const dynamic = "force-dynamic";

const ROLES: UserRole[] = [
  "CANDIDATE",
  "COMPANY_ADMIN",
  "HR",
  "PLACEMENT_COORDINATOR",
  "PLATFORM_ADMIN",
];

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; role?: string; page?: string }>;
}) {
  const user = await requireRole(["PLATFORM_ADMIN"]);
  const sp = await searchParams;
  const q = (sp.q ?? "").slice(0, 100);
  const role = ROLES.find((r) => r === sp.role);
  const { page, offset } = pageParams(sp.page, PAGE_SIZE);
  const res = await load(async () => {
    const db = getDb();
    const [users, insts] = await Promise.all([
      searchUsers(db, { q: q || undefined, role, limit: PAGE_SIZE + 1, offset }),
      db
        .select({ id: institutions.id, name: institutions.name })
        .from(institutions)
        .orderBy(institutions.name),
    ]);
    return { users, insts };
  });
  return (
    <>
      <PageHeader
        title="Users"
        description="Search accounts, suspend or reactivate them, and create placement coordinators."
      />
      <form
        method="get"
        className="mb-6 grid max-w-3xl gap-3 sm:grid-cols-[2fr_1fr_auto] sm:items-end"
      >
        <Field label="Name or email" name="q" defaultValue={q} maxLength={100} />
        <Field as="select" label="Role" name="role" defaultValue={role ?? ""}>
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {r.replace(/_/g, " ").toLowerCase()}
            </option>
          ))}
        </Field>
        <div className="mb-4">
          <Button type="submit">Search</Button>
        </div>
      </form>
      {res.error !== undefined ? (
        <Alert tone="danger" title="Could not load users">
          {res.error}
        </Alert>
      ) : (
        <>
          <DataTable
            caption="Users"
            empty="No users match."
            rows={res.data.users.slice(0, PAGE_SIZE)}
            rowKey={(u) => u.id}
            columns={[
              { header: "Name", rowHeader: true, render: (u) => u.fullName },
              { header: "Email", render: (u) => u.email },
              { header: "Role", render: (u) => u.role.replace(/_/g, " ").toLowerCase() },
              { header: "Status", render: (u) => <StatusBadge status={u.status} /> },
              {
                header: "Action",
                render: (u) =>
                  u.id === user.id ? (
                    <span className="text-text-muted">This is you</span>
                  ) : u.status === "SUSPENDED" ? (
                    <ActionButton
                      action={`/api/admin/users/${u.id}/reactivate`}
                      label="Reactivate"
                      target={`for ${u.fullName}`}
                      success={`${u.fullName} reactivated.`}
                    />
                  ) : (
                    <details>
                      <summary className="min-h-11 cursor-pointer font-semibold">
                        Suspend<span className="sr-only"> {u.fullName}</span>
                      </summary>
                      <ApiForm
                        idSuffix={`-${u.id}`}
                        action={`/api/admin/users/${u.id}/suspend`}
                        submit="Suspend account"
                        target={`for ${u.fullName}`}
                        danger
                        success={`${u.fullName} suspended.`}
                        fields={[
                          {
                            name: "reason",
                            label: "Reason",
                            kind: "textarea",
                            required: true,
                            minLength: 10,
                            maxLength: 1000,
                            hint: "At least 10 characters.",
                          },
                        ]}
                      />
                    </details>
                  ),
              },
            ]}
          />
          <Pagination
            basePath="/admin/users"
            page={page}
            hasNext={res.data.users.length > PAGE_SIZE}
            params={{ ...(q ? { q } : {}), ...(role ? { role } : {}) }}
          />
          <Card className="mt-8 max-w-2xl" aria-labelledby="coord-h">
            <h2 id="coord-h" className="mb-3 text-xl font-bold">
              Create a placement coordinator
            </h2>
            <ApiForm
              action="/api/admin/coordinators"
              submit="Create coordinator"
              success="Coordinator created."
              fields={[
                { name: "fullName", label: "Full name", required: true, maxLength: 200 },
                { name: "email", label: "Email", kind: "email", required: true, maxLength: 254 },
                {
                  name: "password",
                  label: "Temporary password",
                  kind: "password",
                  required: true,
                  maxLength: 128,
                  hint: "The coordinator should change it after signing in.",
                },
                {
                  name: "institutionId",
                  label: "Institution",
                  kind: "select",
                  required: true,
                  options: res.data.insts.map((i) => ({ value: i.id, label: i.name })),
                },
              ]}
            />
          </Card>
        </>
      )}
    </>
  );
}
