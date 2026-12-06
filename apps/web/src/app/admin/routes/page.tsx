"use client";

import { provinceName, type AdminRoute } from "@blt/shared";
import { useState } from "react";
import {
  AdminPage,
  DecisionModal,
  StatusTabs,
  type DecisionOption,
} from "@/components/domain/admin";
import { DemoBadge, OperatorStatusBadge, RouteStatusBadge } from "@/components/domain/badges";
import { DefinitionList } from "@/components/domain/portal";
import { CoordinatesLink } from "@/components/domain/stop-form";
import { Badge, Button, Card, CardHeader, Table } from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

type View = "REQUESTED" | "PUBLISHED" | "SUSPENDED" | "DRAFT";
type Decision = "PUBLISH" | "RETURN" | "SUSPEND";

const tabs: { value: View; label: string }[] = [
  { value: "REQUESTED", label: t.adminRoutes.tabRequested },
  { value: "PUBLISHED", label: t.routeStatus.PUBLISHED },
  { value: "SUSPENDED", label: t.routeStatus.SUSPENDED },
  { value: "DRAFT", label: t.routeStatus.DRAFT },
];

const isRequested = (route: AdminRoute) =>
  route.status === "DRAFT" && route.publish_requested_at !== null;

function decisionsFor(route: AdminRoute): DecisionOption<Decision>[] {
  if (isRequested(route)) {
    return [
      {
        decision: "RETURN",
        label: t.adminRoutes.returnToOperator,
        variant: "secondary",
        noteRequired: true,
      },
      {
        decision: "PUBLISH",
        label: t.adminRoutes.publish,
        variant: "primary",
        noteRequired: false,
      },
    ];
  }
  if (route.status === "PUBLISHED") {
    return [{ decision: "SUSPEND", label: t.admin.suspend, variant: "danger", noteRequired: true }];
  }
  if (route.status === "SUSPENDED") {
    return [
      { decision: "PUBLISH", label: t.admin.reinstate, variant: "primary", noteRequired: false },
    ];
  }
  return [];
}

export default function AdminRoutesPage() {
  return (
    <AdminPage title={t.adminRoutes.title}>
      {(accessToken) => <Routes accessToken={accessToken} />}
    </AdminPage>
  );
}

function Routes({ accessToken }: { accessToken: string }) {
  const [view, setView] = useState<View>("REQUESTED");
  const [reviewing, setReviewing] = useState<AdminRoute | null>(null);
  const { state, retry } = useAsync(
    (signal) => api.adminListRoutes(accessToken, view, signal),
    [accessToken, view],
  );

  return (
    <div className="stack-lg">
      <StatusTabs
        options={tabs}
        value={view}
        onChange={(value) => setView(value || "REQUESTED")}
        label={t.admin.filter}
      />
      <Card flush>
        <CardHeader title={t.adminRoutes.title} />
        <AsyncView
          state={state}
          onRetry={retry}
          skeleton={<TableSkeleton rows={4} columns={5} />}
          isEmpty={(data) => data.routes.length === 0}
          empty={<EmptyState title={t.adminRoutes.empty} />}
        >
          {(data) => (
            <Table caption={t.adminRoutes.title}>
              <thead>
                <tr>
                  <th scope="col">{t.applications.colRoute}</th>
                  <th scope="col">{t.admin.colOperator}</th>
                  <th scope="col">{t.applications.colStatus}</th>
                  <th scope="col">{t.adminRoutes.colRequested}</th>
                  <th scope="col">
                    <span className="sr-only">{t.members.colActions}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.routes.map((route) => (
                  <tr key={route.id}>
                    <th scope="row">
                      <span className="row" style={{ flexWrap: "nowrap" }}>
                        <span className="route-code">{route.code}</span>
                        {route.name}
                      </span>
                    </th>
                    <td>{route.operator.display_name}</td>
                    <td>
                      <RouteStatusBadge status={route.status} />
                    </td>
                    <td>{formatDateTime(route.publish_requested_at)}</td>
                    <td>
                      <div className="table__actions">
                        <Button
                          variant="secondary"
                          className="btn--sm"
                          onClick={() => setReviewing(route)}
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
          title={t.adminRoutes.review}
          options={decisionsFor(reviewing)}
          onDecide={(decision, note) =>
            api.adminDecideRoute(accessToken, reviewing.id, { decision, note })
          }
          onDone={() => {
            setReviewing(null);
            retry();
          }}
          onClose={() => setReviewing(null)}
        >
          <RouteDetail route={reviewing} />
        </DecisionModal>
      )}
    </div>
  );
}

function RouteDetail({ route }: { route: AdminRoute }) {
  return (
    <>
      <div className="row-between">
        <h3 className="row" style={{ flexWrap: "nowrap" }}>
          <span className="route-code">{route.code}</span>
          {route.name}
        </h3>
        <div className="row">
          {route.is_demo && <DemoBadge />}
          {isRequested(route) && (
            <Badge tone="primary" dot>
              {t.applications.waitingPublish}
            </Badge>
          )}
          <RouteStatusBadge status={route.status} />
        </div>
      </div>
      <DefinitionList
        items={[
          [
            t.admin.colOperator,
            <span className="row" key="operator">
              {route.operator.display_name}
              <OperatorStatusBadge status={route.operator.status} />
            </span>,
          ],
          [t.applications.mode, t.mode[route.transport_mode]],
          [t.applications.province, route.province_codes.map(provinceName).join(", ")],
          [t.applications.origin, route.origin_name],
          [t.applications.destination, route.destination_name],
          [t.routeEditor.platformNote, route.publication_note],
        ]}
      />
      {isRequested(route) && <p className="notice notice--warning">{t.adminRoutes.checkNote}</p>}
      {route.directions.length === 0 ? (
        <p className="notice notice--warning">{t.admin.noDirections}</p>
      ) : (
        route.directions.map((direction) => (
          <div className="card card--flush" key={direction.id}>
            <div className="card__header">
              <h3>
                {t.direction[direction.direction_type]}: {direction.name}
              </h3>
              <span className="card__count">
                {direction.stops.length} {t.applications.stopsCount}
              </span>
            </div>
            {direction.stops.length === 0 ? (
              <div className="card__body">
                <p className="notice notice--warning">{t.adminRoutes.noStops}</p>
              </div>
            ) : (
              <ol className="list stop-editor">
                {direction.stops.map((stop, position) => (
                  <li key={position}>
                    <span className="stop-marker" aria-hidden="true">
                      {position + 1}
                    </span>
                    <div className="list__body">
                      <span className="stop-editor__name">{stop.name}</span>
                      <CoordinatesLink latitude={stop.latitude} longitude={stop.longitude} />
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        ))
      )}
    </>
  );
}
