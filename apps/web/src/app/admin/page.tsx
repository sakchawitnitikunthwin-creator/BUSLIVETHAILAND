"use client";

import { OperatorStatus, type AdminOperator } from "@blt/shared";
import { useState } from "react";
import {
  AdminPage,
  DecisionModal,
  StatusTabs,
  type DecisionOption,
} from "@/components/domain/admin";
import { DemoBadge, OperatorStatusBadge } from "@/components/domain/badges";
import { DefinitionList } from "@/components/domain/portal";
import { Button, Card, CardHeader, Table } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

type Decision = "APPROVE" | "REJECT" | "SUSPEND";
const decisionsByStatus: Record<OperatorStatus, DecisionOption<Decision>[]> = {
  PENDING: [
    { decision: "REJECT", label: t.admin.reject, variant: "danger", noteRequired: true },
    { decision: "APPROVE", label: t.admin.approve, variant: "primary", noteRequired: false },
  ],
  APPROVED: [
    { decision: "SUSPEND", label: t.admin.suspend, variant: "danger", noteRequired: true },
  ],
  REJECTED: [
    { decision: "APPROVE", label: t.admin.approve, variant: "primary", noteRequired: false },
  ],
  SUSPENDED: [
    { decision: "APPROVE", label: t.admin.reinstate, variant: "primary", noteRequired: false },
  ],
};
const tabs = [
  ...OperatorStatus.options.map((status) => ({ value: status, label: t.operatorStatus[status] })),
  { value: "" as const, label: t.common.all },
];

export default function AdminOperatorsPage() {
  return (
    <AdminPage title={t.admin.title}>
      {(accessToken) => <Operators accessToken={accessToken} />}
    </AdminPage>
  );
}

function Operators({ accessToken }: { accessToken: string }) {
  const [status, setStatus] = useState<OperatorStatus | "">("PENDING");
  const [reviewing, setReviewing] = useState<AdminOperator | null>(null);
  const { state, retry } = useAsync(
    (signal) => api.adminListOperators(accessToken, status || undefined, signal),
    [accessToken, status],
  );

  return (
    <div className="stack-lg">
      <StatusTabs options={tabs} value={status} onChange={setStatus} label={t.admin.filter} />
      <Card flush>
        <CardHeader title={t.admin.operatorsTitle} />
        <AsyncView
          state={state}
          onRetry={retry}
          skeleton={<TableSkeleton rows={4} columns={4} />}
          isEmpty={(data) => data.operators.length === 0}
          empty={<EmptyState title={t.admin.operatorsEmpty} />}
        >
          {(data) => (
            <Table caption={t.admin.operatorsTitle}>
              <thead>
                <tr>
                  <th scope="col">{t.admin.colOperator}</th>
                  <th scope="col">{t.operator.colStatus}</th>
                  <th scope="col">{t.admin.colRegistered}</th>
                  <th scope="col">
                    <span className="sr-only">{t.members.colActions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.operators.map((operator) => (
                  <tr key={operator.id}>
                    <th scope="row">
                      <div className="stack" style={{ gap: 0 }}>
                        <span className="row" style={{ flexWrap: "nowrap" }}>
                          {operator.display_name}
                          {operator.is_demo && <DemoBadge />}
                        </span>
                        {operator.private?.legal_name && (
                          <span className="muted text-sm">{operator.private.legal_name}</span>
                        )}
                      </div>
                    </th>
                    <td>
                      <OperatorStatusBadge status={operator.status} />
                    </td>
                    <td>{formatDateTime(operator.created_at)}</td>
                    <td>
                      <div className="table__actions">
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          onClick={() => setReviewing(operator)}
                        >
                          {t.common.review}
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
        </AsyncView>
      </Card>

      {reviewing && (
        <DecisionModal
          key={reviewing.id}
          title={t.admin.reviewOperator}
          options={decisionsByStatus[reviewing.status]}
          onDecide={(decision, note) =>
            api.adminDecideOperator(accessToken, reviewing.id, { decision, note })
          }
          onDone={() => {
            setReviewing(null);
            retry();
          }}
          onClose={() => setReviewing(null)}
        >
          <div className="row-between">
            <h3>{reviewing.display_name}</h3>
            <OperatorStatusBadge status={reviewing.status} />
          </div>
          <DefinitionList
            items={[
              [t.register.description, reviewing.description],
              [t.register.legalName, reviewing.private?.legal_name],
              [t.register.registrationNumber, reviewing.private?.business_registration_number],
              [t.register.contactName, reviewing.private?.contact_name],
              [t.register.contactEmail, reviewing.private?.contact_email],
              [t.register.contactPhone, reviewing.private?.contact_phone],
              [t.register.address, reviewing.private?.address],
              [t.admin.colRegistered, formatDateTime(reviewing.created_at)],
              [t.org.reviewNote, reviewing.private?.review_note],
            ]}
          />
        </DecisionModal>
      )}
    </div>
  );
}
