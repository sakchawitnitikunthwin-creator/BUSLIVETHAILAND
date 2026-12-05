"use client";

import {
  provinceName,
  RouteApplicationStatus,
  RouteProposal,
  type AdminRouteApplication,
} from "@blt/shared";
import { useState } from "react";
import {
  AdminPage,
  DecisionModal,
  StatusTabs,
  type DecisionOption,
} from "@/components/domain/admin";
import { ApplicationStatusBadge, OperatorStatusBadge } from "@/components/domain/badges";
import { DefinitionList } from "@/components/domain/portal";
import { Button, Card, CardHeader, Table } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

type Decision = "APPROVE" | "REJECT" | "REQUEST_CHANGES";
const decisions: DecisionOption<Decision>[] = [
  { decision: "REJECT", label: t.admin.reject, variant: "danger", noteRequired: true },
  {
    decision: "REQUEST_CHANGES",
    label: t.admin.requestChanges,
    variant: "secondary",
    noteRequired: true,
  },
  { decision: "APPROVE", label: t.admin.approve, variant: "primary", noteRequired: false },
];
// Drafts never reach the admin list, so there is no DRAFT tab.
const tabs = [
  ...RouteApplicationStatus.options
    .filter((status) => status !== "DRAFT")
    .map((status) => ({ value: status, label: t.applicationStatus[status] })),
  { value: "" as const, label: t.common.all },
];

export default function AdminRouteApplicationsPage() {
  return (
    <AdminPage title={t.admin.applicationsTitle}>
      {(accessToken) => <RouteApplications accessToken={accessToken} />}
    </AdminPage>
  );
}

function RouteApplications({ accessToken }: { accessToken: string }) {
  const [status, setStatus] = useState<RouteApplicationStatus | "">("SUBMITTED");
  const [reviewing, setReviewing] = useState<AdminRouteApplication | null>(null);
  const { state, retry } = useAsync(
    (signal) => api.adminListRouteApplications(accessToken, status || undefined, signal),
    [accessToken, status],
  );

  return (
    <div className="stack-lg">
      <StatusTabs options={tabs} value={status} onChange={setStatus} label={t.admin.filter} />
      <Card flush>
        <CardHeader title={t.admin.applicationsTitle} />
        <AsyncView
          state={state}
          onRetry={retry}
          skeleton={<TableSkeleton rows={4} columns={5} />}
          isEmpty={(data) => data.applications.length === 0}
          empty={<EmptyState title={t.admin.applicationsEmpty} />}
        >
          {(data) => (
            <Table caption={t.admin.applicationsTitle}>
              <thead>
                <tr>
                  <th scope="col">{t.applications.colRoute}</th>
                  <th scope="col">{t.admin.colOperator}</th>
                  <th scope="col">{t.applications.colStatus}</th>
                  <th scope="col">{t.admin.colSubmitted}</th>
                  <th scope="col">
                    <span className="sr-only">{t.members.colActions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.applications.map((application) => (
                  <tr key={application.id}>
                    <th scope="row">
                      <span className="row" style={{ flexWrap: "nowrap" }}>
                        <span className="route-code">{application.route_code}</span>
                        {application.route_name}
                      </span>
                    </th>
                    <td>{application.operator.display_name}</td>
                    <td>
                      <ApplicationStatusBadge status={application.status} />
                    </td>
                    <td>{formatDateTime(application.submitted_at)}</td>
                    <td>
                      <div className="table__actions">
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          onClick={() => setReviewing(application)}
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
          title={t.admin.reviewApplication}
          options={reviewing.status === "SUBMITTED" ? decisions : []}
          onDecide={(decision, note) =>
            api.adminDecideRouteApplication(accessToken, reviewing.id, { decision, note })
          }
          onDone={() => {
            setReviewing(null);
            retry();
          }}
          onClose={() => setReviewing(null)}
        >
          <ApplicationDetail application={reviewing} />
        </DecisionModal>
      )}
    </div>
  );
}

function ApplicationDetail({ application }: { application: AdminRouteApplication }) {
  const parsed = RouteProposal.safeParse(application.proposal);
  const proposal = parsed.success ? parsed.data : null;
  return (
    <>
      <div className="row-between">
        <h3 className="row" style={{ flexWrap: "nowrap" }}>
          <span className="route-code">{application.route_code}</span>
          {application.route_name}
        </h3>
        <ApplicationStatusBadge status={application.status} />
      </div>
      <DefinitionList
        items={[
          [
            t.admin.colOperator,
            <span className="row" key="operator">
              {application.operator.display_name}
              <OperatorStatusBadge status={application.operator.status} />
            </span>,
          ],
          [t.applications.mode, t.mode[application.transport_mode]],
          [t.applications.province, application.province_codes.map(provinceName).join(", ")],
          [t.applications.origin, proposal?.origin_name],
          [t.applications.destination, proposal?.destination_name],
          [t.applications.description, proposal?.description],
          [t.applications.evidence, application.evidence_notes],
          [t.org.reviewNote, application.review_note],
        ]}
      />
      {proposal && proposal.directions.length > 0 ? (
        proposal.directions.map((direction, index) => (
          <div className="card card--flush" key={index}>
            <div className="card__header">
              <h3>
                {t.direction[direction.direction_type]}: {direction.name}
              </h3>
              <span className="card__count">
                {direction.stops.length} {t.applications.stopsCount}
              </span>
            </div>
            {direction.stops.length > 0 && (
              <ol className="list timeline">
                {direction.stops.map((stop, position) => (
                  <li key={position}>
                    <span className="stop-marker" aria-hidden="true">
                      {position + 1}
                    </span>
                    <div className="list__body">{stop.name}</div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))
      ) : (
        <p className="notice notice--warning">{t.admin.noDirections}</p>
      )}
      {application.status === "SUBMITTED" && (
        <p className="notice notice--info">{t.admin.approveRouteNote}</p>
      )}
    </>
  );
}
