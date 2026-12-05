"use client";

import { useState } from "react";
import { DemoBadge, OperatorStatusBadge } from "@/components/domain/badges";
import { operatorNav } from "@/components/domain/portal";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { BuildingIcon, ClockIcon, ShieldCheckIcon } from "@/components/ui/icons";
import {
  ButtonLink,
  Card,
  CardHeader,
  SearchField,
  StatCard,
  Table,
} from "@/components/ui/primitives";
import { DashboardSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

export default function OperatorPage() {
  return (
    <DashboardShell title={t.operator.title} nav={operatorNav()}>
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
                  <div className="row">
                    <SearchField
                      label={t.operator.filterLabel}
                      placeholder={t.operator.filterPlaceholder}
                      value={filter}
                      onChange={(event) => setFilter(event.target.value)}
                    />
                    <ButtonLink href="/operator/register/">{t.operator.register}</ButtonLink>
                  </div>
                }
              />
              {me.memberships.length === 0 ? (
                <EmptyState
                  title={t.operator.emptyTitle}
                  body={t.operator.emptyBody}
                  action={<ButtonLink href="/operator/register/">{t.operator.register}</ButtonLink>}
                />
              ) : rows.length === 0 ? (
                <EmptyState title={t.operator.noMatch} />
              ) : (
                <Table caption={t.operator.tableTitle}>
                  <thead>
                    <tr>
                      <th scope="col">{t.operator.colName}</th>
                      <th scope="col">{t.operator.colRole}</th>
                      <th scope="col">{t.operator.colStatus}</th>
                      <th scope="col">
                        <span className="sr-only">{t.members.colActions}</span>
                      </th>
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
                        <td>
                          <div className="table__actions">
                            {m.status === "ACTIVE" ? (
                              <ButtonLink
                                href={`/operator/org/?id=${m.operator_id}`}
                                variant="secondary"
                                className="btn--sm"
                              >
                                {t.operator.manage}
                              </ButtonLink>
                            ) : (
                              <ButtonLink href="/account/" variant="secondary" className="btn--sm">
                                {t.memberStatus[m.status]}
                              </ButtonLink>
                            )}
                          </div>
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
