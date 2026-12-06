"use client";

import type { OperatorDirectionOptionsResponse, Trip, TripAction, Vehicle } from "@blt/shared";
import { useState, type FormEvent } from "react";
import { TripStatusBadge } from "@/components/domain/badges";
import { ActionError, ConfirmModal, OperatorPage } from "@/components/domain/portal";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  SelectField,
  Table,
  TextField,
} from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { FormSkeleton } from "@/components/domain/portal";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

type DirectionOption = OperatorDirectionOptionsResponse["directions"][number];
interface Scope {
  accessToken: string;
  operatorId: string;
}

export default function OperatorTripsPage() {
  return <OperatorPage title={t.trips.title}>{(scope) => <Trips {...scope} />}</OperatorPage>;
}

function Trips({ accessToken, operatorId }: Scope) {
  const { state, retry } = useAsync(
    async (signal) => {
      const [operator, trips, vehicles, directions] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.listTrips(accessToken, operatorId, signal),
        api.listVehicles(accessToken, operatorId, signal),
        api.listDirections(accessToken, operatorId, signal),
      ]);
      return {
        role: operator.my_role,
        trips: trips.trips,
        vehicles: vehicles.vehicles.filter((vehicle) => vehicle.status === "ACTIVE"),
        directions: directions.directions,
      };
    },
    [accessToken, operatorId],
  );

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <FormSkeleton fields={3} />
          <div className="card card--flush">
            <TableSkeleton rows={5} columns={5} />
          </div>
        </div>
      }
    >
      {({ role, trips, vehicles, directions }) => {
        const canManage = role !== "VIEWER";
        return (
          <div className="stack-lg appear">
            <p className="notice notice--info">{t.trips.note}</p>
            {canManage ? (
              <CreateTrip
                accessToken={accessToken}
                operatorId={operatorId}
                vehicles={vehicles}
                directions={directions}
                onCreated={retry}
              />
            ) : (
              <p className="notice notice--info">{t.trips.readOnly}</p>
            )}
            <Card flush>
              <CardHeader title={t.trips.list} />
              {trips.length === 0 ? (
                <EmptyState
                  title={t.trips.empty}
                  body={canManage ? t.trips.emptyBody : undefined}
                />
              ) : (
                <Table caption={t.trips.list}>
                  <thead>
                    <tr>
                      <th scope="col">{t.trips.colTrip}</th>
                      <th scope="col">{t.trips.vehicle}</th>
                      <th scope="col">{t.fleet.status}</th>
                      <th scope="col">{t.trips.colTimes}</th>
                      {canManage && (
                        <th scope="col">
                          <span className="sr-only">{t.members.colActions}</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {trips.map((trip) => (
                      <TripRow
                        key={trip.id}
                        trip={trip}
                        canManage={canManage}
                        accessToken={accessToken}
                        operatorId={operatorId}
                        onChanged={retry}
                      />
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

function CreateTrip({
  accessToken,
  operatorId,
  vehicles,
  directions,
  onCreated,
}: Scope & { vehicles: Vehicle[]; directions: DirectionOption[]; onCreated: () => void }) {
  const [vehicleId, setVehicleId] = useState("");
  const [directionId, setDirectionId] = useState("");
  const [scheduled, setScheduled] = useState("");
  const [publicTracking, setPublicTracking] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);
  const create = useAction(
    () => {
      const when = scheduled ? new Date(scheduled) : null;
      return api.createTrip(accessToken, operatorId, {
        vehicle_id: vehicleId,
        direction_id: directionId,
        scheduled_start_at: when && !Number.isNaN(when.getTime()) ? when.toISOString() : null,
        public_tracking: publicTracking,
      });
    },
    () => {
      setVehicleId("");
      setScheduled("");
      onCreated();
    },
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!vehicleId || !directionId) {
      setFormError(t.trips.chooseBoth);
      return;
    }
    setFormError(null);
    void create.run();
  };
  const blocked = vehicles.length === 0 || directions.length === 0;

  return (
    <Card as="section">
      <form className="form" onSubmit={submit} noValidate>
        <h2>{t.trips.create}</h2>
        {vehicles.length === 0 && <p className="notice notice--warning">{t.trips.needVehicle}</p>}
        {directions.length === 0 && (
          <p className="notice notice--warning">{t.trips.needDirection}</p>
        )}
        <div className="form__grid">
          <SelectField
            label={t.trips.vehicle}
            value={vehicleId}
            disabled={blocked || create.pending}
            onChange={(event) => setVehicleId(event.target.value)}
          >
            <option value="">{t.trips.chooseVehicle}</option>
            {vehicles.map((vehicle) => (
              <option key={vehicle.id} value={vehicle.id}>
                {vehicle.fleet_number}
                {vehicle.public_label ? ` (${vehicle.public_label})` : ""}
              </option>
            ))}
          </SelectField>
          <SelectField
            label={t.trips.direction}
            value={directionId}
            disabled={blocked || create.pending}
            onChange={(event) => setDirectionId(event.target.value)}
          >
            <option value="">{t.trips.chooseDirection}</option>
            {directions.map((direction) => (
              <option key={direction.id} value={direction.id}>
                {direction.route.code} · {direction.name}
                {direction.route.status === "PUBLISHED" ? "" : ` (${t.trips.notPublished})`}
              </option>
            ))}
          </SelectField>
          <TextField
            label={`${t.trips.scheduled} (${t.common.optional})`}
            type="datetime-local"
            value={scheduled}
            disabled={blocked || create.pending}
            onChange={(event) => setScheduled(event.target.value)}
          />
          <label className="checkbox">
            <input
              type="checkbox"
              checked={publicTracking}
              disabled={blocked || create.pending}
              onChange={(event) => setPublicTracking(event.target.checked)}
            />
            {t.trips.publicTracking}
          </label>
        </div>
        {formError && (
          <p className="notice notice--error" role="alert">
            {formError}
          </p>
        )}
        <ActionError error={create.error} />
        <div className="form__actions">
          <Button type="submit" disabled={blocked || create.pending}>
            {create.pending ? t.common.working : t.trips.create}
          </Button>
        </div>
      </form>
    </Card>
  );
}

function TripRow({
  trip,
  canManage,
  accessToken,
  operatorId,
  onChanged,
}: Scope & { trip: Trip; canManage: boolean; onChanged: () => void }) {
  const [confirming, setConfirming] = useState<"cancel" | "delete" | null>(null);
  const act = useAction(
    (action: TripAction | "delete") =>
      action === "delete"
        ? api.deleteTrip(accessToken, operatorId, trip.id)
        : api.tripAction(accessToken, operatorId, trip.id, action),
    () => {
      setConfirming(null);
      onChanged();
    },
  );
  const times: [string, string | null][] = [
    [t.trips.planned, trip.scheduled_start_at],
    [t.trips.started, trip.actual_start_at],
    [t.trips.ended, trip.actual_end_at],
  ];

  return (
    <tr>
      <th scope="row">
        <div className="stack" style={{ gap: 0 }}>
          <span className="row" style={{ flexWrap: "nowrap" }}>
            <span className="route-code">{trip.route.code}</span>
            {trip.direction.name}
          </span>
          {trip.route.status !== "PUBLISHED" && (
            <span>
              <Badge>{t.trips.notPublished}</Badge>
            </span>
          )}
        </div>
      </th>
      <td>
        {trip.vehicle.fleet_number}
        {trip.vehicle.public_label ? ` (${trip.vehicle.public_label})` : ""}
      </td>
      <td>
        <TripStatusBadge status={trip.status} />
      </td>
      <td>
        <div className="stack text-sm" style={{ gap: 0 }}>
          {times
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <span key={label}>
                <span className="muted">{label}</span> {formatDateTime(value)}
              </span>
            ))}
          {times.every(([, value]) => !value) && t.common.none}
        </div>
      </td>
      {canManage && (
        <td>
          <div className="table__actions">
            {trip.status === "SCHEDULED" && (
              <Button
                className="btn--sm"
                disabled={act.pending}
                onClick={() => void act.run("start")}
              >
                {t.trips.start}
              </Button>
            )}
            {trip.status === "ACTIVE" && (
              <Button
                className="btn--sm"
                disabled={act.pending}
                onClick={() => void act.run("complete")}
              >
                {t.trips.complete}
              </Button>
            )}
            {(trip.status === "SCHEDULED" || trip.status === "ACTIVE") && (
              <Button
                variant="secondary"
                className="btn--sm"
                disabled={act.pending}
                onClick={() => setConfirming("cancel")}
              >
                {t.trips.cancel}
              </Button>
            )}
          </div>
          {!confirming && <ActionError error={act.error} />}
          <ConfirmModal
            open={confirming !== null}
            title={t.trips.cancelTitle}
            body={t.trips.cancelBody}
            confirmLabel={t.trips.cancel}
            pending={act.pending}
            error={act.error}
            onConfirm={() => void act.run("cancel")}
            onClose={() => {
              setConfirming(null);
              act.reset();
            }}
          />
        </td>
      )}
    </tr>
  );
}
