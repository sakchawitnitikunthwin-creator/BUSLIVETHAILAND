"use client";

import { provinceName, type OperatorStop } from "@blt/shared";
import { useState } from "react";
import { DemoBadge } from "@/components/domain/badges";
import { ConfirmModal, OperatorPage } from "@/components/domain/portal";
import { CoordinatesLink, StopFormModal } from "@/components/domain/stop-form";
import { Button, Card, CardHeader, Table } from "@/components/ui/primitives";
import { CardSkeleton, TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

export default function OperatorStopsPage() {
  return <OperatorPage title={t.stops.title}>{(scope) => <Stops {...scope} />}</OperatorPage>;
}

function Stops({ accessToken, operatorId }: { accessToken: string; operatorId: string }) {
  const [editing, setEditing] = useState<OperatorStop | "new" | null>(null);
  const [deleting, setDeleting] = useState<OperatorStop | null>(null);
  const { state, retry } = useAsync(
    async (signal) => {
      const [operator, stops] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.listStops(accessToken, operatorId, signal),
      ]);
      return { role: operator.my_role, stops: stops.stops };
    },
    [accessToken, operatorId],
  );
  const remove = useAction(
    () => api.deleteStop(accessToken, operatorId, deleting!.id),
    () => {
      setDeleting(null);
      retry();
    },
  );

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <CardSkeleton lines={2} />
          <div className="card card--flush">
            <TableSkeleton rows={5} columns={4} />
          </div>
        </div>
      }
    >
      {({ role, stops }) => {
        const canManage = role === "OWNER" || role === "ADMIN";
        return (
          <div className="stack-lg appear">
            <p className="notice notice--info">{t.stops.intro}</p>
            {!canManage && <p className="notice notice--info">{t.stops.noPermission}</p>}
            <Card flush>
              <CardHeader
                title={t.stops.title}
                actions={
                  canManage && <Button onClick={() => setEditing("new")}>{t.stops.add}</Button>
                }
              />
              {stops.length === 0 ? (
                <EmptyState
                  title={t.stops.empty}
                  body={canManage ? t.stops.emptyBody : undefined}
                />
              ) : (
                <Table caption={t.stops.title}>
                  <thead>
                    <tr>
                      <th scope="col">{t.stops.name}</th>
                      <th scope="col">{t.stops.colCoordinates}</th>
                      <th scope="col">{t.stops.province}</th>
                      <th scope="col">{t.stops.colUsed}</th>
                      {canManage && (
                        <th scope="col">
                          <span className="sr-only">{t.members.colActions}</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {stops.map((stop) => (
                      <tr key={stop.id}>
                        <th scope="row">
                          <div className="stack" style={{ gap: 0 }}>
                            <span className="row" style={{ flexWrap: "nowrap" }}>
                              {stop.name}
                              {stop.is_demo && <DemoBadge />}
                            </span>
                            {stop.name_en && <span className="muted text-sm">{stop.name_en}</span>}
                          </div>
                        </th>
                        <td>
                          <CoordinatesLink latitude={stop.latitude} longitude={stop.longitude} />
                        </td>
                        <td>
                          {stop.province_code ? provinceName(stop.province_code) : t.common.none}
                        </td>
                        <td>{stop.used_by_directions}</td>
                        {canManage && (
                          <td>
                            <div className="table__actions">
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setEditing(stop)}
                              >
                                {t.common.edit}
                              </Button>
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setDeleting(stop)}
                              >
                                {t.common.delete}
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>
            {editing && (
              <StopFormModal
                key={editing === "new" ? "new" : editing.id}
                accessToken={accessToken}
                operatorId={operatorId}
                stop={editing === "new" ? null : editing}
                onSaved={() => {
                  setEditing(null);
                  retry();
                }}
                onClose={() => setEditing(null)}
              />
            )}
            <ConfirmModal
              open={deleting !== null}
              title={t.stops.deleteTitle}
              body={`${deleting?.name ?? ""} — ${t.stops.deleteBody}`}
              confirmLabel={t.common.delete}
              pending={remove.pending}
              error={remove.error}
              onConfirm={() => void remove.run()}
              onClose={() => {
                setDeleting(null);
                remove.reset();
              }}
            />
          </div>
        );
      }}
    </AsyncView>
  );
}
