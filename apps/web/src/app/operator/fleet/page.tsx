"use client";

import {
  DeviceStatus,
  DeviceType,
  TransportMode,
  VehicleStatus,
  type Device,
  type Vehicle,
} from "@blt/shared";
import { useState, type FormEvent } from "react";
import { DemoBadge, DeviceStatusBadge, VehicleStatusBadge } from "@/components/domain/badges";
import { ActionError, ConfirmModal, OperatorPage } from "@/components/domain/portal";
import { Modal } from "@/components/ui/modal";
import {
  Button,
  Card,
  CardHeader,
  SelectField,
  Table,
  TextField,
} from "@/components/ui/primitives";
import { TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

interface Scope {
  accessToken: string;
  operatorId: string;
}

export default function OperatorFleetPage() {
  return <OperatorPage title={t.fleet.title}>{(scope) => <Fleet {...scope} />}</OperatorPage>;
}

function Fleet({ accessToken, operatorId }: Scope) {
  const [vehicleForm, setVehicleForm] = useState<Vehicle | "new" | null>(null);
  const [deviceForm, setDeviceForm] = useState<Device | "new" | null>(null);
  const [deleting, setDeleting] = useState<
    { kind: "vehicles"; item: Vehicle } | { kind: "devices"; item: Device } | null
  >(null);
  const { state, retry } = useAsync(
    async (signal) => {
      const [operator, vehicles, devices] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.listVehicles(accessToken, operatorId, signal),
        api.listDevices(accessToken, operatorId, signal),
      ]);
      return { role: operator.my_role, vehicles: vehicles.vehicles, devices: devices.devices };
    },
    [accessToken, operatorId],
  );
  const remove = useAction(
    () => api.deleteFleetItem(accessToken, operatorId, deleting!.kind, deleting!.item.id),
    () => {
      setDeleting(null);
      retry();
    },
  );
  const closeAndReload = () => {
    setVehicleForm(null);
    setDeviceForm(null);
    retry();
  };

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <div className="card card--flush">
            <TableSkeleton rows={4} columns={5} />
          </div>
          <div className="card card--flush">
            <TableSkeleton rows={3} columns={4} />
          </div>
        </div>
      }
    >
      {({ role, vehicles, devices }) => {
        const manageVehicles = role !== "VIEWER";
        const manageDevices = role === "OWNER" || role === "ADMIN";
        const vehicleName = (id: string | null) => {
          const vehicle = vehicles.find((item) => item.id === id);
          return vehicle ? vehicle.fleet_number : t.fleet.unassigned;
        };
        return (
          <div className="stack-lg appear">
            {!manageVehicles && <p className="notice notice--info">{t.fleet.readOnly}</p>}
            <Card flush>
              <CardHeader
                title={t.fleet.vehicles}
                actions={
                  manageVehicles && (
                    <Button onClick={() => setVehicleForm("new")}>{t.fleet.addVehicle}</Button>
                  )
                }
              />
              {vehicles.length === 0 ? (
                <EmptyState
                  title={t.fleet.vehiclesEmpty}
                  body={manageVehicles ? t.fleet.vehiclesEmptyBody : undefined}
                />
              ) : (
                <Table caption={t.fleet.vehicles}>
                  <thead>
                    <tr>
                      <th scope="col">{t.fleet.fleetNumber}</th>
                      <th scope="col">{t.fleet.publicLabel}</th>
                      <th scope="col">{t.fleet.registration}</th>
                      <th scope="col">{t.fleet.type}</th>
                      <th scope="col">{t.fleet.status}</th>
                      {manageVehicles && (
                        <th scope="col">
                          <span className="sr-only">{t.members.colActions}</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {vehicles.map((vehicle) => (
                      <tr key={vehicle.id}>
                        <th scope="row">
                          <span className="row" style={{ flexWrap: "nowrap" }}>
                            {vehicle.fleet_number}
                            {vehicle.is_demo && <DemoBadge />}
                          </span>
                        </th>
                        <td>{vehicle.public_label ?? t.common.none}</td>
                        <td>{vehicle.registration_number ?? t.common.none}</td>
                        <td>
                          {t.mode[vehicle.vehicle_type]}
                          {vehicle.capacity ? ` · ${vehicle.capacity}` : ""}
                        </td>
                        <td>
                          <VehicleStatusBadge status={vehicle.status} />
                        </td>
                        {manageVehicles && (
                          <td>
                            <div className="table__actions">
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setVehicleForm(vehicle)}
                              >
                                {t.common.edit}
                              </Button>
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setDeleting({ kind: "vehicles", item: vehicle })}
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

            <Card flush>
              <CardHeader
                title={t.fleet.devices}
                actions={
                  manageDevices && (
                    <Button onClick={() => setDeviceForm("new")}>{t.fleet.addDevice}</Button>
                  )
                }
              />
              <div className="card__body stack">
                <p className="notice notice--info">{t.fleet.devicesNote}</p>
                {!manageDevices && <p className="muted text-sm">{t.fleet.devicesOwnerOnly}</p>}
              </div>
              {devices.length === 0 ? (
                <EmptyState
                  title={t.fleet.devicesEmpty}
                  body={manageDevices ? t.fleet.devicesEmptyBody : undefined}
                />
              ) : (
                <Table caption={t.fleet.devices}>
                  <thead>
                    <tr>
                      <th scope="col">{t.fleet.deviceLabel}</th>
                      <th scope="col">{t.fleet.assignedVehicle}</th>
                      <th scope="col">{t.fleet.status}</th>
                      <th scope="col">{t.fleet.lastSeen}</th>
                      {manageDevices && (
                        <th scope="col">
                          <span className="sr-only">{t.members.colActions}</span>
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {devices.map((device) => (
                      <tr key={device.id}>
                        <th scope="row">
                          <div className="stack" style={{ gap: 0 }}>
                            {device.label}
                            <span className="muted text-sm">
                              {t.deviceType[device.device_type]}
                            </span>
                          </div>
                        </th>
                        <td>{vehicleName(device.vehicle_id)}</td>
                        <td>
                          <DeviceStatusBadge status={device.status} />
                        </td>
                        <td>
                          {device.last_seen_at
                            ? formatDateTime(device.last_seen_at)
                            : t.fleet.neverSeen}
                        </td>
                        {manageDevices && (
                          <td>
                            <div className="table__actions">
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setDeviceForm(device)}
                              >
                                {t.common.edit}
                              </Button>
                              <Button
                                variant="secondary"
                                className="btn--sm"
                                onClick={() => setDeleting({ kind: "devices", item: device })}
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

            {vehicleForm && (
              <VehicleFormModal
                accessToken={accessToken}
                operatorId={operatorId}
                vehicle={vehicleForm === "new" ? null : vehicleForm}
                onSaved={closeAndReload}
                onClose={() => setVehicleForm(null)}
              />
            )}
            {deviceForm && (
              <DeviceFormModal
                accessToken={accessToken}
                operatorId={operatorId}
                device={deviceForm === "new" ? null : deviceForm}
                vehicles={vehicles}
                onSaved={closeAndReload}
                onClose={() => setDeviceForm(null)}
              />
            )}
            <ConfirmModal
              open={deleting !== null}
              title={
                deleting?.kind === "devices"
                  ? t.fleet.deleteDeviceTitle
                  : t.fleet.deleteVehicleTitle
              }
              body={
                deleting?.kind === "devices" ? t.fleet.deleteDeviceBody : t.fleet.deleteVehicleBody
              }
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

function FormModal({
  title,
  formId,
  pending,
  onClose,
  onSubmit,
  error,
  children,
}: {
  title: string;
  formId: string;
  pending: boolean;
  onClose: () => void;
  onSubmit: (event: FormEvent) => void;
  error: unknown;
  children: React.ReactNode;
}) {
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t.common.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={pending}>
            {pending ? t.common.saving : t.common.save}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={onSubmit} noValidate>
        <div className="form__grid">{children}</div>
        <ActionError error={error} />
      </form>
    </Modal>
  );
}

function VehicleFormModal({
  accessToken,
  operatorId,
  vehicle,
  onSaved,
  onClose,
}: Scope & { vehicle: Vehicle | null; onSaved: () => void; onClose: () => void }) {
  const [fleetNumber, setFleetNumber] = useState(vehicle?.fleet_number ?? "");
  const [publicLabel, setPublicLabel] = useState(vehicle?.public_label ?? "");
  const [registration, setRegistration] = useState(vehicle?.registration_number ?? "");
  const [type, setType] = useState<TransportMode>(vehicle?.vehicle_type ?? "BUS");
  const [capacity, setCapacity] = useState(vehicle?.capacity ? String(vehicle.capacity) : "");
  const [status, setStatus] = useState<VehicleStatus>(vehicle?.status ?? "ACTIVE");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const save = useAction(
    () =>
      api.saveFleetItem(accessToken, operatorId, "vehicles", vehicle?.id ?? null, {
        fleet_number: fleetNumber,
        public_label: publicLabel,
        registration_number: registration,
        vehicle_type: type,
        capacity: capacity.trim() ? Number(capacity) : null,
        status,
      }),
    onSaved,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    if (!fleetNumber.trim()) next.fleetNumber = t.common.required;
    const seats = Number(capacity);
    if (capacity.trim() && !(Number.isInteger(seats) && seats >= 1 && seats <= 500)) {
      next.capacity = t.fleet.capacityInvalid;
    }
    setErrors(next);
    if (Object.keys(next).length === 0) void save.run();
  };
  return (
    <FormModal
      title={vehicle ? t.fleet.editVehicle : t.fleet.addVehicle}
      formId="vehicle-form"
      pending={save.pending}
      onClose={onClose}
      onSubmit={submit}
      error={save.error}
    >
      <TextField
        label={t.fleet.fleetNumber}
        required
        maxLength={40}
        value={fleetNumber}
        error={errors.fleetNumber || null}
        onChange={(event) => setFleetNumber(event.target.value)}
      />
      <TextField
        label={`${t.fleet.publicLabel} (${t.common.optional})`}
        hint={t.fleet.publicLabelHint}
        maxLength={60}
        value={publicLabel}
        onChange={(event) => setPublicLabel(event.target.value)}
      />
      <TextField
        label={`${t.fleet.registration} (${t.common.optional})`}
        hint={t.fleet.registrationHint}
        maxLength={40}
        value={registration}
        onChange={(event) => setRegistration(event.target.value)}
      />
      <TextField
        label={`${t.fleet.capacity} (${t.common.optional})`}
        inputMode="numeric"
        value={capacity}
        error={errors.capacity || null}
        onChange={(event) => setCapacity(event.target.value)}
      />
      <SelectField
        label={t.fleet.type}
        value={type}
        onChange={(event) => setType(event.target.value as TransportMode)}
      >
        {TransportMode.options.map((option) => (
          <option key={option} value={option}>
            {t.mode[option]}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={t.fleet.status}
        value={status}
        onChange={(event) => setStatus(event.target.value as VehicleStatus)}
      >
        {VehicleStatus.options.map((option) => (
          <option key={option} value={option}>
            {t.vehicleStatus[option]}
          </option>
        ))}
      </SelectField>
    </FormModal>
  );
}

function DeviceFormModal({
  accessToken,
  operatorId,
  device,
  vehicles,
  onSaved,
  onClose,
}: Scope & {
  device: Device | null;
  vehicles: Vehicle[];
  onSaved: () => void;
  onClose: () => void;
}) {
  const [label, setLabel] = useState(device?.label ?? "");
  const [type, setType] = useState<DeviceType>(device?.device_type ?? "DRIVER_PHONE");
  const [vehicleId, setVehicleId] = useState(device?.vehicle_id ?? "");
  const [status, setStatus] = useState<DeviceStatus>(device?.status ?? "ACTIVE");
  const [labelError, setLabelError] = useState<string | null>(null);
  const save = useAction(
    () =>
      api.saveFleetItem(accessToken, operatorId, "devices", device?.id ?? null, {
        label,
        device_type: type,
        vehicle_id: vehicleId || null,
        status,
      }),
    onSaved,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!label.trim()) {
      setLabelError(t.common.required);
      return;
    }
    setLabelError(null);
    void save.run();
  };
  return (
    <FormModal
      title={device ? t.fleet.editDevice : t.fleet.addDevice}
      formId="device-form"
      pending={save.pending}
      onClose={onClose}
      onSubmit={submit}
      error={save.error}
    >
      <TextField
        label={t.fleet.deviceLabel}
        required
        maxLength={120}
        value={label}
        error={labelError}
        onChange={(event) => setLabel(event.target.value)}
      />
      <SelectField
        label={t.fleet.deviceType}
        value={type}
        onChange={(event) => setType(event.target.value as DeviceType)}
      >
        {DeviceType.options.map((option) => (
          <option key={option} value={option}>
            {t.deviceType[option]}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={t.fleet.assignedVehicle}
        value={vehicleId}
        onChange={(event) => setVehicleId(event.target.value)}
      >
        <option value="">{t.fleet.unassigned}</option>
        {vehicles.map((vehicle) => (
          <option key={vehicle.id} value={vehicle.id}>
            {vehicle.fleet_number}
            {vehicle.public_label ? ` (${vehicle.public_label})` : ""}
          </option>
        ))}
      </SelectField>
      <SelectField
        label={t.fleet.status}
        value={status}
        onChange={(event) => setStatus(event.target.value as DeviceStatus)}
      >
        {DeviceStatus.options.map((option) => (
          <option key={option} value={option}>
            {t.deviceStatus[option]}
          </option>
        ))}
      </SelectField>
    </FormModal>
  );
}
