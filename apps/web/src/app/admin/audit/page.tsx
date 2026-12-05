"use client";

import { AdminPage } from "@/components/domain/admin";
import { Card, CardHeader, Table } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

export default function AdminAuditPage() {
  return (
    <AdminPage title={t.nav.adminAudit}>
      {(accessToken) => <Audit accessToken={accessToken} />}
    </AdminPage>
  );
}

function Audit({ accessToken }: { accessToken: string }) {
  const { state, retry } = useAsync(
    (signal) => api.adminListAuditLogs(accessToken, signal),
    [accessToken],
  );
  return (
    <Card flush>
      <CardHeader title={t.admin.auditTitle} />
      <AsyncView
        state={state}
        onRetry={retry}
        skeleton={<TableSkeleton rows={8} columns={4} />}
        isEmpty={(data) => data.entries.length === 0}
        empty={<EmptyState title={t.admin.auditEmpty} />}
      >
        {(data) => (
          <Table caption={t.admin.auditTitle}>
            <thead>
              <tr>
                <th scope="col">{t.admin.colWhen}</th>
                <th scope="col">{t.admin.colAction}</th>
                <th scope="col">{t.admin.colEntity}</th>
                <th scope="col">{t.admin.colDetail}</th>
              </tr>
            </thead>
            <tbody>
              {data.entries.map((entry) => (
                <tr key={entry.id}>
                  <td style={{ whiteSpace: "nowrap" }}>{formatDateTime(entry.created_at)}</td>
                  <th scope="row">
                    <span className="code-text">{entry.action}</span>
                  </th>
                  <td>
                    <span className="code-text">
                      {entry.entity_type}
                      {entry.entity_id ? ` ${entry.entity_id.slice(0, 8)}` : ""}
                    </span>
                  </td>
                  <td>
                    <span className="code-text">
                      {Object.entries(entry.metadata)
                        .map(([key, value]) => `${key}=${String(value)}`)
                        .join(" ")}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </AsyncView>
    </Card>
  );
}
