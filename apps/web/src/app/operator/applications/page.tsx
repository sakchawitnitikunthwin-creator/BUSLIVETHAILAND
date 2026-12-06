"use client";

import {
  RouteProposal,
  THAI_PROVINCES,
  TransportMode,
  type RouteApplication,
  type RouteApplicationInput,
} from "@blt/shared";
import { useState, type FormEvent } from "react";
import { ApplicationStatusBadge, RouteStatusBadge } from "@/components/domain/badges";
import { ActionError, ConfirmModal, OperatorPage } from "@/components/domain/portal";
import { Modal } from "@/components/ui/modal";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  SelectField,
  Table,
  TextAreaField,
  TextField,
} from "@/components/ui/primitives";
import { Skeleton, TableSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

export default function OperatorApplicationsPage() {
  return (
    <OperatorPage title={t.applications.title}>
      {(context) => <Applications {...context} />}
    </OperatorPage>
  );
}

const TableCardSkeleton = ({ columns }: { columns: number }) => (
  <div className="card card--flush">
    <div className="card__header">
      <Skeleton variant="text" width="10rem" style={{ fontSize: "var(--text-lg)" }} />
    </div>
    <TableSkeleton rows={3} columns={columns} />
  </div>
);

function Applications({ accessToken, operatorId }: { accessToken: string; operatorId: string }) {
  const { state, retry } = useAsync(
    async (signal) => {
      const [operator, routes, applications] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.listOperatorRoutes(accessToken, operatorId, signal),
        api.listRouteApplications(accessToken, operatorId, signal),
      ]);
      return { operator, routes: routes.routes, applications: applications.applications };
    },
    [accessToken, operatorId],
  );
  // `null` = closed, "new" = create, otherwise the application being edited.
  const [editing, setEditing] = useState<RouteApplication | "new" | null>(null);

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <TableCardSkeleton columns={4} />
          <TableCardSkeleton columns={3} />
        </div>
      }
    >
      {({ operator, routes, applications }) => {
        const canWrite = operator.my_role === "OWNER" || operator.my_role === "ADMIN";
        const approved = operator.operator.status === "APPROVED";
        return (
          <div className="stack-lg appear">
            <Card flush>
              <CardHeader
                title={t.applications.listTitle}
                actions={
                  canWrite &&
                  approved && (
                    <Button onClick={() => setEditing("new")}>{t.applications.create}</Button>
                  )
                }
              />
              {!approved ? (
                <div className="card__body">
                  <p className="notice notice--warning">{t.applications.notApproved}</p>
                </div>
              ) : !canWrite && applications.length === 0 ? (
                <div className="card__body">
                  <p className="notice notice--info">{t.applications.noPermission}</p>
                </div>
              ) : applications.length === 0 ? (
                <EmptyState title={t.applications.listEmpty} body={t.applications.listEmptyBody} />
              ) : (
                <Table caption={t.applications.listTitle}>
                  <thead>
                    <tr>
                      <th scope="col">{t.applications.colRoute}</th>
                      <th scope="col">{t.applications.colStatus}</th>
                      <th scope="col">{t.applications.colUpdated}</th>
                      <th scope="col">
                        <span className="sr-only">{t.members.colActions}</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {applications.map((application) => (
                      <ApplicationRow
                        key={application.id}
                        application={application}
                        canWrite={canWrite}
                        accessToken={accessToken}
                        onEdit={() => setEditing(application)}
                        onChanged={retry}
                      />
                    ))}
                  </tbody>
                </Table>
              )}
            </Card>

            <Card flush>
              <CardHeader title={t.applications.routesTitle} />
              {routes.length === 0 ? (
                <EmptyState
                  title={t.applications.routesEmpty}
                  body={t.applications.routesEmptyBody}
                />
              ) : (
                <>
                  <Table caption={t.applications.routesTitle}>
                    <thead>
                      <tr>
                        <th scope="col">{t.applications.code}</th>
                        <th scope="col">{t.applications.name}</th>
                        <th scope="col">{t.applications.colStatus}</th>
                        <th scope="col">
                          <span className="sr-only">{t.members.colActions}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {routes.map((route) => (
                        <tr key={route.id}>
                          <th scope="row">
                            <span className="route-code">{route.code}</span>
                          </th>
                          <td>{route.name}</td>
                          <td>
                            <span className="row">
                              <RouteStatusBadge status={route.status} />
                              {route.status === "DRAFT" && route.publish_requested_at && (
                                <Badge tone="primary" dot>
                                  {t.applications.waitingPublish}
                                </Badge>
                              )}
                            </span>
                          </td>
                          <td>
                            <div className="table__actions">
                              <ButtonLink
                                variant="secondary"
                                className="btn--sm"
                                href={`/operator/route/?id=${operatorId}&route=${route.id}`}
                              >
                                {t.applications.manageRoute}
                              </ButtonLink>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </Table>
                  {routes.some((route) => route.status === "DRAFT") && (
                    <div className="card__body">
                      <p className="notice notice--info">{t.applications.draftRouteNote}</p>
                    </div>
                  )}
                </>
              )}
            </Card>

            {editing && (
              <ApplicationFormModal
                key={editing === "new" ? "new" : editing.id}
                application={editing === "new" ? null : editing}
                accessToken={accessToken}
                operatorId={operatorId}
                onClose={() => setEditing(null)}
                onSaved={() => {
                  setEditing(null);
                  retry();
                }}
              />
            )}
          </div>
        );
      }}
    </AsyncView>
  );
}

function ApplicationRow({
  application,
  canWrite,
  accessToken,
  onEdit,
  onChanged,
}: {
  application: RouteApplication;
  canWrite: boolean;
  accessToken: string;
  onEdit: () => void;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const submit = useAction(
    () => api.submitRouteApplication(accessToken, application.operator_id, application.id),
    onChanged,
  );
  const remove = useAction(
    () => api.deleteRouteApplication(accessToken, application.operator_id, application.id),
    () => {
      setConfirming(false);
      onChanged();
    },
  );
  const editable =
    canWrite && (application.status === "DRAFT" || application.status === "NEEDS_CHANGES");

  return (
    <tr>
      <th scope="row">
        <div className="stack" style={{ gap: "var(--space-1)" }}>
          <span className="row" style={{ flexWrap: "nowrap" }}>
            <span className="route-code">{application.route_code}</span>
            {application.route_name}
          </span>
          {application.review_note && (
            <span className="muted text-sm">
              {t.org.reviewNote}: {application.review_note}
            </span>
          )}
          <ActionError error={submit.error} />
        </div>
      </th>
      <td>
        <ApplicationStatusBadge status={application.status} />
      </td>
      <td>{formatDateTime(application.updated_at)}</td>
      <td>
        {editable && (
          <div className="table__actions">
            <Button variant="secondary" className="btn--sm" onClick={onEdit}>
              {t.common.edit}
            </Button>
            <Button className="btn--sm" disabled={submit.pending} onClick={() => void submit.run()}>
              {submit.pending ? t.common.working : t.applications.submit}
            </Button>
            {application.status === "DRAFT" && (
              <Button variant="ghost" className="btn--sm" onClick={() => setConfirming(true)}>
                {t.common.delete}
              </Button>
            )}
          </div>
        )}
        <ConfirmModal
          open={confirming}
          title={t.applications.deleteTitle}
          body={t.applications.deleteBody}
          confirmLabel={t.common.delete}
          pending={remove.pending}
          error={remove.error}
          onConfirm={() => void remove.run()}
          onClose={() => {
            setConfirming(false);
            remove.reset();
          }}
        />
      </td>
    </tr>
  );
}

const lines = (value: string) =>
  value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((name) => ({ name }));

function initialValues(application: RouteApplication | null) {
  const parsed = RouteProposal.safeParse(application?.proposal ?? {});
  const proposal = parsed.success ? parsed.data : RouteProposal.parse({});
  const first = proposal.directions[0];
  const second = proposal.directions[1];
  const stopsText = (direction: typeof first) =>
    (direction?.stops ?? []).map((stop) => stop.name).join("\n");
  return {
    route_code: application?.route_code ?? "",
    route_name: application?.route_name ?? "",
    transport_mode: application?.transport_mode ?? ("BUS" as TransportMode),
    province1: application?.province_codes[0] ?? "",
    province2: application?.province_codes[1] ?? "",
    origin_name: proposal.origin_name ?? "",
    destination_name: proposal.destination_name ?? "",
    description: proposal.description ?? "",
    firstType: first?.direction_type === "LOOP" ? ("LOOP" as const) : ("OUTBOUND" as const),
    firstName: first?.name ?? "",
    firstStops: stopsText(first),
    hasInbound: Boolean(second),
    secondName: second?.name ?? "",
    secondStops: stopsText(second),
    evidence_notes: application?.evidence_notes ?? "",
  };
}

function ApplicationFormModal({
  application,
  accessToken,
  operatorId,
  onClose,
  onSaved,
}: {
  application: RouteApplication | null;
  accessToken: string;
  operatorId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [values, setValues] = useState(() => initialValues(application));
  const [errors, setErrors] = useState<Partial<Record<keyof typeof values, string>>>({});
  const set = <K extends keyof typeof values>(key: K, value: (typeof values)[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));
  const text = (
    key:
      "route_code" | "route_name" | "origin_name" | "destination_name" | "firstName" | "secondName",
  ) => ({
    value: values[key],
    error: errors[key],
    onChange: (event: { target: { value: string } }) => set(key, event.target.value),
  });

  const save = useAction(async (alsoSubmit: boolean) => {
    const loop = values.firstType === "LOOP";
    const body: RouteApplicationInput = {
      route_code: values.route_code,
      route_name: values.route_name,
      transport_mode: values.transport_mode,
      province_codes: [...new Set([values.province1, values.province2].filter(Boolean))],
      evidence_notes: values.evidence_notes,
      proposal: {
        origin_name: values.origin_name,
        destination_name: values.destination_name,
        description: values.description,
        directions: [
          {
            direction_type: values.firstType,
            name: values.firstName,
            stops: lines(values.firstStops),
          },
          ...(values.hasInbound && !loop
            ? [
                {
                  direction_type: "INBOUND" as const,
                  name: values.secondName,
                  stops: lines(values.secondStops),
                },
              ]
            : []),
        ],
      },
    };
    const saved = await api.saveRouteApplication(
      accessToken,
      operatorId,
      application?.id ?? null,
      body,
    );
    if (alsoSubmit) {
      await api.submitRouteApplication(accessToken, operatorId, saved.application.id);
    }
  }, onSaved);

  const validate = () => {
    const found: typeof errors = {};
    for (const key of ["route_code", "route_name", "firstName"] as const) {
      if (!values[key].trim()) found[key] = t.common.required;
    }
    if (values.hasInbound && values.firstType !== "LOOP" && !values.secondName.trim()) {
      found.secondName = t.common.required;
    }
    setErrors(found);
    return Object.keys(found).length === 0;
  };
  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (validate()) void save.run(false);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={application ? t.applications.formEdit : t.applications.formCreate}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.pending}>
            {t.common.cancel}
          </Button>
          <Button
            variant="secondary"
            type="submit"
            form="route-application-form"
            disabled={save.pending}
          >
            {save.pending ? t.common.saving : t.applications.saveDraft}
          </Button>
          <Button disabled={save.pending} onClick={() => validate() && void save.run(true)}>
            {t.applications.submit}
          </Button>
        </>
      }
    >
      <form id="route-application-form" className="form" onSubmit={onSubmit} noValidate>
        <div className="form__grid">
          <TextField label={t.applications.code} required maxLength={30} {...text("route_code")} />
          <SelectField
            label={t.applications.mode}
            value={values.transport_mode}
            onChange={(event) => set("transport_mode", event.target.value as TransportMode)}
          >
            {TransportMode.options.map((mode) => (
              <option key={mode} value={mode}>
                {t.mode[mode]}
              </option>
            ))}
          </SelectField>
          <div className="span-2">
            <TextField
              label={t.applications.name}
              required
              maxLength={200}
              {...text("route_name")}
            />
          </div>
          <TextField label={t.applications.origin} maxLength={200} {...text("origin_name")} />
          <TextField
            label={t.applications.destination}
            maxLength={200}
            {...text("destination_name")}
          />
          {(["province1", "province2"] as const).map((key) => (
            <SelectField
              key={key}
              label={key === "province1" ? t.applications.province : t.applications.province2}
              value={values[key]}
              onChange={(event) => set(key, event.target.value)}
            >
              <option value="">{t.applications.provinceNone}</option>
              {THAI_PROVINCES.map((province) => (
                <option key={province.code} value={province.code}>
                  {province.name}
                </option>
              ))}
            </SelectField>
          ))}
          <div className="span-2">
            <TextAreaField
              label={`${t.applications.description} (${t.common.optional})`}
              maxLength={2000}
              value={values.description}
              onChange={(event) => set("description", event.target.value)}
            />
          </div>
        </div>

        <div className="form__section">
          <div className="form__grid">
            <SelectField
              label={t.applications.directionType}
              value={values.firstType}
              onChange={(event) => set("firstType", event.target.value as "OUTBOUND" | "LOOP")}
            >
              <option value="OUTBOUND">{t.direction.OUTBOUND}</option>
              <option value="LOOP">{t.direction.LOOP}</option>
            </SelectField>
            <TextField
              label={t.applications.outboundName}
              required
              maxLength={200}
              {...text("firstName")}
            />
            <div className="span-2">
              <TextAreaField
                label={t.applications.outboundStops}
                hint={t.applications.stopsHint}
                rows={5}
                value={values.firstStops}
                onChange={(event) => set("firstStops", event.target.value)}
              />
            </div>
          </div>
          {values.firstType !== "LOOP" && (
            <>
              <label className="checkbox">
                <input
                  type="checkbox"
                  checked={values.hasInbound}
                  onChange={(event) => set("hasInbound", event.target.checked)}
                />
                {t.applications.hasInbound}
              </label>
              {values.hasInbound && (
                <div className="form__grid">
                  <div className="span-2">
                    <TextField
                      label={t.applications.inboundName}
                      required
                      maxLength={200}
                      {...text("secondName")}
                    />
                  </div>
                  <div className="span-2">
                    <TextAreaField
                      label={t.applications.inboundStops}
                      hint={t.applications.stopsHint}
                      rows={5}
                      value={values.secondStops}
                      onChange={(event) => set("secondStops", event.target.value)}
                    />
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        <div className="form__section">
          <TextAreaField
            label={`${t.applications.evidence} (${t.common.optional})`}
            hint={t.applications.evidenceHint}
            maxLength={5000}
            value={values.evidence_notes}
            onChange={(event) => set("evidence_notes", event.target.value)}
          />
          <ActionError error={save.error} />
        </div>
      </form>
    </Modal>
  );
}
