"use client";

import { useState } from "react";
import { DemoBadge, OperatorStatusBadge } from "@/components/domain/badges";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import {
  BuildingIcon,
  ClockIcon,
  GridIcon,
  ShieldCheckIcon,
  UserIcon,
} from "@/components/ui/icons";
import { Card, CardHeader, SearchField, StatCard, Table } from "@/components/ui/primitives";
import { DashboardSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

const nav = [
  { href: "/operator/", label: t.nav.overview, icon: <GridIcon /> },
  { href: "/account/", label: t.nav.account, icon: <UserIcon /> },
];

export default function OperatorPage() {
  return (
    <DashboardShell title={t.operator.title} nav={nav}>
      {(accessToken) => <OperatorOverview accessToken={accessToken} />}
    </DashboardShell>
  );
}

function OperatorOverview({ accessToken }: { accessToken: string }) {
  const { state, retry } = useAsync((signal) => api.getMe(accessToken, signal), [accessToken]);
  const [filter, setFilter] = useState("");

  return (
    <AsyncView state={state} onRetry={retry} skeleton={<DashboardSkeleton />}>
      {(me) => {
        const needle = filter.trim().toLowerCase();
        const rows = me.memberships.filter((m) =>
          m.operator.display_name.toLowerCase().includes(needle),
        );
        const count = (status: string) =>
          me.memberships.filter((m) => m.operator.status === status).length;
        return (
          <div className="stack-lg appear">
            <div className="grid grid--3">
              <StatCard
                label={t.operator.statOperators}
                value={me.memberships.length}
                icon={<BuildingIcon />}
              />
              <StatCard
                label={t.operator.statApproved}
                value={count("APPROVED")}
                icon={<ShieldCheckIcon />}
              />
              <StatCard
                label={t.operator.statPending}
                value={count("PENDING")}
                icon={<ClockIcon />}
              />
            </div>
            <Card flush>
              <CardHeader
                title={t.operator.tableTitle}
                actions={
                  <SearchField
                    label={t.operator.filterLabel}
                    placeholder={t.operator.filterPlaceholder}
                    value={filter}
                    onChange={(event) => setFilter(event.target.value)}
                  />
                }
              />
              {me.memberships.length === 0 ? (
                <EmptyState title={t.operator.emptyTitle} body={t.operator.emptyBody} />
              ) : rows.length === 0 ? (
                <EmptyState title={t.operator.noMatch} />
              ) : (
                <Table caption={t.operator.tableTitle}>
                  <thead>
                    <tr>
                      <th scope="col">{t.operator.colName}</th>
                      <th scope="col">{t.operator.colRole}</th>
                      <th scope="col">{t.operator.colStatus}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((m) => (
                      <tr key={m.operator_id}>
                        <th scope="row">
                          <span className="row" style={{ flexWrap: "nowrap" }}>
                            {m.operator.display_name}
                            {m.operator.is_demo && <DemoBadge />}
                          </span>
                        </th>
                        <td>{t.role[m.role]}</td>
                        <td>
                          <OperatorStatusBadge status={m.operator.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
          </div>
        );
      }}
    </AsyncView>
  );
}
