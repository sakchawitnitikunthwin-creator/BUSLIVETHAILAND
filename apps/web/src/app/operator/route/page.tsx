"use client";

import {
  DirectionType,
  MAX_STOPS_PER_DIRECTION,
  provinceName,
  THAI_PROVINCES,
  Uuid,
  type OperatorDirection,
  type OperatorRouteDetailResponse,
  type OperatorStop,
} from "@blt/shared";
import { useSearchParams } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { DemoBadge, RouteStatusBadge } from "@/components/domain/badges";
import { ActionError, ConfirmModal, FormSkeleton, OperatorPage } from "@/components/domain/portal";
import { CoordinatesLink, StopFormModal } from "@/components/domain/stop-form";
import { ChevronDownIcon, ChevronUpIcon, CloseIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  SelectField,
  TextAreaField,
  TextField,
} from "@/components/ui/primitives";
import { CardSkeleton, ListSkeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { formatDateTime, t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

type Route = OperatorRouteDetailResponse["route"];
interface Scope {
  accessToken: string;
  operatorId: string;
}

export default function OperatorRoutePage() {
  return (
    <OperatorPage title={t.routeEditor.title}>{(scope) => <RouteEditor {...scope} />}</OperatorPage>
  );
}

function RouteEditor({ accessToken, operatorId }: Scope) {
  const raw = useSearchParams().get("route") ?? "";
  const routeId = Uuid.safeParse(raw).success ? raw : null;
  const back = `/operator/applications/?id=${operatorId}`;

  const { state, retry } = useAsync(
    async (signal) => {
      if (!routeId) return null;
      const [operator, detail, stops] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.getOperatorRoute(accessToken, operatorId, routeId, signal),
        api.listStops(accessToken, operatorId, signal),
      ]);
      return { role: operator.my_role, detail, library: stops.stops };
    },
    [accessToken, operatorId, routeId],
  );

  if (!routeId) {
    return (
      <div className="card">
        <EmptyState
          title={t.routeEditor.missingRoute}
          body={t.routeEditor.missingRouteBody}
          action={<ButtonLink href={back}>{t.routeEditor.back}</ButtonLink>}
        />
      </div>
    );
  }

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <CardSkeleton lines={3} />
          <FormSkeleton fields={4} />
          <div className="card card--flush">
            <ListSkeleton rows={4} />
          </div>
        </div>
      }
    >
      {(data) => {
        if (!data) return null;
        const { detail, library, role } = data;
        const canManage = role === "OWNER" || role === "ADMIN";
        const editable = canManage && detail.route.status === "DRAFT";
        const scope = { accessToken, operatorId };
        return (
          <div className="stack-lg appear">
            <div className="row-between">
              <h2 className="row" style={{ flexWrap: "nowrap" }}>
                <span className="route-code">{detail.route.code}</span>
                {detail.route.name}
              </h2>
              <div className="row">
                {detail.route.is_demo && <DemoBadge />}
                {detail.route.publish_requested_at && detail.route.status === "DRAFT" && (
                  <Badge tone="primary" dot>
                    {t.applications.waitingPublish}
                  </Badge>
                )}
                <RouteStatusBadge status={detail.route.status} />
              </div>
            </div>
            {!canManage && <p className="notice notice--info">{t.routeEditor.readOnly}</p>}
            <PublicationCard {...scope} detail={detail} canManage={canManage} onChanged={retry} />
            <DetailsCard
              key={`${detail.route.id}-${detail.route.status}`}
              {...scope}
              route={detail.route}
              editable={editable}
              onChanged={retry}
            />
            <Directions
              {...scope}
              detail={detail}
              library={library}
              editable={editable}
              onChanged={retry}
            />
            <div>
              <ButtonLink variant="secondary" href={back}>
                {t.routeEditor.back}
              </ButtonLink>
            </div>
          </div>
        );
      }}
    </AsyncView>
  );
}

// ------------------------------------------------------------------ publication
function PublicationCard({
  accessToken,
  operatorId,
  detail,
  canManage,
  onChanged,
}: Scope & { detail: OperatorRouteDetailResponse; canManage: boolean; onChanged: () => void }) {
  const { route, issues } = detail;
  const [confirming, setConfirming] = useState(false);
  const request = useAction(
    () => api.routePublication(accessToken, operatorId, route.id, "request-publication"),
    onChanged,
  );
  const unpublish = useAction(
    () => api.routePublication(accessToken, operatorId, route.id, "unpublish"),
    () => {
      setConfirming(false);
      onChanged();
    },
  );
  const requested = route.status === "DRAFT" && route.publish_requested_at !== null;

  let title: string;
  let body: string | null = null;
  if (route.status === "PUBLISHED") {
    title = t.routeEditor.publishedTitle;
    body = t.routeEditor.publishedBody;
  } else if (route.status === "SUSPENDED") {
    title = t.routeEditor.suspendedTitle;
  } else if (requested) {
    title = t.routeEditor.requestedTitle;
    body = `${t.routeEditor.requestedBody} (${formatDateTime(route.publish_requested_at)})`;
  } else if (issues.length === 0) {
    title = t.routeEditor.readyTitle;
    body = t.routeEditor.readyBody;
  } else {
    title = t.routeEditor.notReadyTitle;
  }

  return (
    <Card as="section">
      <div className="stack">
        <div>
          <p className="eyebrow">{t.routeEditor.publication}</p>
          <h3>{title}</h3>
        </div>
        {body && <p className="muted">{body}</p>}
        {route.status === "DRAFT" && !requested && issues.length > 0 && (
          <ul className="checklist">
            {issues.map((issue) => (
              <li key={issue}>{t.publicationIssue[issue]}</li>
            ))}
          </ul>
        )}
        {route.publication_note && (
          <p className="notice notice--warning">
            <strong>{t.routeEditor.platformNote}:</strong> {route.publication_note}
          </p>
        )}
        <ActionError error={request.error} />
        {canManage && route.status !== "SUSPENDED" && route.status !== "ARCHIVED" && (
          <div className="row">
            {route.status === "DRAFT" && !requested && (
              <Button
                disabled={issues.length > 0 || request.pending}
                onClick={() => void request.run()}
              >
                {request.pending ? t.common.working : t.routeEditor.requestPublish}
              </Button>
            )}
            {requested && (
              <Button
                variant="secondary"
                disabled={unpublish.pending}
                onClick={() => void unpublish.run()}
              >
                {unpublish.pending ? t.common.working : t.routeEditor.cancelRequest}
              </Button>
            )}
            {route.status === "PUBLISHED" && (
              <Button variant="secondary" onClick={() => setConfirming(true)}>
                {t.routeEditor.unpublish}
              </Button>
            )}
          </div>
        )}
        {requested && <ActionError error={unpublish.error} />}
      </div>
      <ConfirmModal
        open={confirming}
        title={t.routeEditor.unpublishTitle}
        body={t.routeEditor.unpublishBody}
        confirmLabel={t.routeEditor.unpublish}
        pending={unpublish.pending}
        error={unpublish.error}
        onConfirm={() => void unpublish.run()}
        onClose={() => {
          setConfirming(false);
          unpublish.reset();
        }}
      />
    </Card>
  );
}

// ------------------------------------------------------------------ details
function DetailsCard({
  accessToken,
  operatorId,
  route,
  editable,
  onChanged,
}: Scope & { route: Route; editable: boolean; onChanged: () => void }) {
  const [name, setName] = useState(route.name);
  const [origin, setOrigin] = useState(route.origin_name ?? "");
  const [destination, setDestination] = useState(route.destination_name ?? "");
  const [description, setDescription] = useState(route.description ?? "");
  const [province, setProvince] = useState(route.province_codes[0] ?? "");
  const [province2, setProvince2] = useState(route.province_codes[1] ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const save = useAction(
    () =>
      api.updateRoute(accessToken, operatorId, route.id, {
        name,
        origin_name: origin,
        destination_name: destination,
        description,
        province_codes: [...new Set([province, province2].filter(Boolean))],
      }),
    () => {
      setSaved(true);
      onChanged();
    },
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setSaved(false);
    if (!name.trim()) {
      setNameError(t.common.required);
      return;
    }
    setNameError(null);
    void save.run();
  };
  const locked = !editable || save.pending;

  return (
    <Card as="section">
      <form className="form" onSubmit={submit} noValidate>
        <h3>{t.routeEditor.details}</h3>
        <div className="form__grid">
          <TextField label={t.applications.code} value={route.code} disabled readOnly />
          <TextField
            label={t.applications.mode}
            value={t.mode[route.transport_mode]}
            hint={t.routeEditor.codeLocked}
            disabled
            readOnly
          />
          <div className="span-2">
            <TextField
              label={t.applications.name}
              required
              maxLength={200}
              value={name}
              error={nameError}
              disabled={locked}
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <TextField
            label={t.applications.origin}
            maxLength={200}
            value={origin}
            disabled={locked}
            onChange={(event) => setOrigin(event.target.value)}
          />
          <TextField
            label={t.applications.destination}
            maxLength={200}
            value={destination}
            disabled={locked}
            onChange={(event) => setDestination(event.target.value)}
          />
          <ProvinceSelect
            label={t.applications.province}
            value={province}
            disabled={locked}
            onChange={setProvince}
          />
          <ProvinceSelect
            label={t.applications.province2}
            value={province2}
            disabled={locked}
            onChange={setProvince2}
          />
          <div className="span-2">
            <TextAreaField
              label={t.applications.description}
              maxLength={2000}
              rows={3}
              value={description}
              disabled={locked}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
        </div>
        <ActionError error={save.error} />
        {saved && (
          <p className="notice notice--info" role="status">
            {t.routeEditor.saved}
          </p>
        )}
        {editable && (
          <div className="form__actions">
            <Button type="submit" disabled={save.pending}>
              {save.pending ? t.common.saving : t.common.save}
            </Button>
          </div>
        )}
      </form>
    </Card>
  );
}

function ProvinceSelect({
  label,
  value,
  disabled,
  onChange,
}: {
  label: string;
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <SelectField
      label={label}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
    >
      <option value="">{t.applications.provinceNone}</option>
      {THAI_PROVINCES.map((item) => (
        <option key={item.code} value={item.code}>
          {item.name}
        </option>
      ))}
    </SelectField>
  );
}

// ------------------------------------------------------------------ directions
function Directions({
  accessToken,
  operatorId,
  detail,
  library,
  editable,
  onChanged,
}: Scope & {
  detail: OperatorRouteDetailResponse;
  library: OperatorStop[];
  editable: boolean;
  onChanged: () => void;
}) {
  const [adding, setAdding] = useState(false);
  return (
    <section className="stack">
      <div className="row-between">
        <h3>{t.routeEditor.directions}</h3>
        {editable && detail.directions.length < 4 && (
          <Button variant="secondary" onClick={() => setAdding(true)}>
            {t.routeEditor.addDirection}
          </Button>
        )}
      </div>
      {detail.directions.length === 0 ? (
        <div className="card">
          <EmptyState
            title={t.routeEditor.noDirections}
            body={editable ? t.routeEditor.noDirectionsBody : undefined}
          />
        </div>
      ) : (
        detail.directions.map((direction) => (
          <DirectionCard
            key={direction.id}
            accessToken={accessToken}
            operatorId={operatorId}
            direction={direction}
            library={library}
            editable={editable}
            onChanged={onChanged}
          />
        ))
      )}
      {adding && (
        <DirectionFormModal
          accessToken={accessToken}
          operatorId={operatorId}
          target={{ routeId: detail.route.id }}
          direction={null}
          onSaved={() => {
            setAdding(false);
            onChanged();
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </section>
  );
}

function DirectionFormModal({
  accessToken,
  operatorId,
  target,
  direction,
  onSaved,
  onClose,
}: Scope & {
  target: { routeId: string } | { directionId: string };
  direction: OperatorDirection | null;
  onSaved: () => void;
  onClose: () => void;
}) {
  const [type, setType] = useState<DirectionType>(direction?.direction_type ?? "OUTBOUND");
  const [name, setName] = useState(direction?.name ?? "");
  const [origin, setOrigin] = useState(direction?.origin_name ?? "");
  const [destination, setDestination] = useState(direction?.destination_name ?? "");
  const [nameError, setNameError] = useState<string | null>(null);
  const save = useAction(
    () =>
      api.saveDirection(accessToken, operatorId, target, {
        direction_type: type,
        name,
        origin_name: origin,
        destination_name: destination,
      }),
    onSaved,
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) {
      setNameError(t.common.required);
      return;
    }
    setNameError(null);
    void save.run();
  };
  return (
    <Modal
      open
      onClose={onClose}
      title={direction ? t.routeEditor.editDirection : t.routeEditor.addDirection}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.pending}>
            {t.common.cancel}
          </Button>
          <Button type="submit" form="direction-form" disabled={save.pending}>
            {save.pending ? t.common.saving : t.common.save}
          </Button>
        </>
      }
    >
      <form id="direction-form" className="form" onSubmit={submit} noValidate>
        <div className="form__grid">
          <SelectField
            label={t.applications.directionType}
            value={type}
            onChange={(event) => setType(event.target.value as DirectionType)}
          >
            {DirectionType.options.map((option) => (
              <option key={option} value={option}>
                {t.direction[option]}
              </option>
            ))}
          </SelectField>
          <TextField
            label={t.routeEditor.directionName}
            required
            maxLength={200}
            value={name}
            error={nameError}
            onChange={(event) => setName(event.target.value)}
          />
          <TextField
            label={t.applications.origin}
            maxLength={200}
            value={origin}
            onChange={(event) => setOrigin(event.target.value)}
          />
          <TextField
            label={t.applications.destination}
            maxLength={200}
            value={destination}
            onChange={(event) => setDestination(event.target.value)}
          />
        </div>
        <ActionError error={save.error} />
      </form>
    </Modal>
  );
}

const sameOrder = (a: OperatorStop[], b: OperatorStop[]) =>
  a.length === b.length && a.every((stop, index) => stop.id === b[index]!.id);

function DirectionCard({
  accessToken,
  operatorId,
  direction,
  library,
  editable,
  onChanged,
}: Scope & {
  direction: OperatorDirection;
  library: OperatorStop[];
  editable: boolean;
  onChanged: () => void;
}) {
  const savedStops = direction.stops.map((item) => item.stop);
  const savedKey = savedStops.map((stop) => stop.id).join(",");
  const [stops, setStops] = useState(savedStops);
  // Stops created from this card before the library is reloaded.
  const [created, setCreated] = useState<OperatorStop[]>([]);
  const [picked, setPicked] = useState("");
  const [modal, setModal] = useState<"edit" | "delete" | "stop" | null>(null);
  // Adopt the server's order whenever it changes (after a save or a reload).
  useEffect(() => {
    setStops(savedStops);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey]);

  const dirty = !sameOrder(stops, savedStops);
  const save = useAction(
    () =>
      api.setDirectionStops(
        accessToken,
        operatorId,
        direction.id,
        stops.map((stop) => stop.id),
      ),
    onChanged,
  );
  const remove = useAction(
    () => api.deleteDirection(accessToken, operatorId, direction.id),
    () => {
      setModal(null);
      onChanged();
    },
  );

  const options = [...library, ...created.filter((c) => !library.some((l) => l.id === c.id))];
  const full = stops.length >= MAX_STOPS_PER_DIRECTION;
  const move = (index: number, delta: -1 | 1) =>
    setStops((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(index + delta, 0, item!);
      return next;
    });
  const addPicked = () => {
    const stop = options.find((option) => option.id === picked);
    if (!stop) return;
    setStops((current) => [...current, stop]);
    setPicked("");
  };

  return (
    <Card flush>
      <CardHeader
        title={
          <>
            {t.direction[direction.direction_type]}: {direction.name}
          </>
        }
        actions={
          <div className="row">
            <span className="card__count">
              {stops.length} {t.routeEditor.stopsCount}
            </span>
            {editable && (
              <>
                <Button variant="secondary" className="btn--sm" onClick={() => setModal("edit")}>
                  {t.common.edit}
                </Button>
                <Button variant="secondary" className="btn--sm" onClick={() => setModal("delete")}>
                  {t.common.delete}
                </Button>
              </>
            )}
          </div>
        }
      />
      {stops.length === 0 ? (
        <EmptyState title={t.routeEditor.noStops} />
      ) : (
        <ol className="list stop-editor">
          {stops.map((stop, index) => (
            <li key={`${stop.id}-${index}`}>
              <span className="stop-marker" aria-hidden="true">
                {index + 1}
              </span>
              <div className="list__body">
                <span className="stop-editor__name">{stop.name}</span>
                <CoordinatesLink latitude={stop.latitude} longitude={stop.longitude} />
              </div>
              {editable && (
                <div className="stop-editor__actions">
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label={`${t.routeEditor.moveUp}: ${stop.name}`}
                    disabled={index === 0 || save.pending}
                    onClick={() => move(index, -1)}
                  >
                    <ChevronUpIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label={`${t.routeEditor.moveDown}: ${stop.name}`}
                    disabled={index === stops.length - 1 || save.pending}
                    onClick={() => move(index, 1)}
                  >
                    <ChevronDownIcon />
                  </Button>
                  <Button
                    variant="ghost"
                    iconOnly
                    aria-label={`${t.routeEditor.remove}: ${stop.name}`}
                    disabled={save.pending}
                    onClick={() => setStops((current) => current.filter((_, i) => i !== index))}
                  >
                    <CloseIcon />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      {editable && (
        <div className="card__body stack">
          <div className="stop-adder">
            <SelectField
              label={t.routeEditor.addFromLibrary}
              value={picked}
              disabled={full || save.pending}
              onChange={(event) => setPicked(event.target.value)}
            >
              <option value="">{t.routeEditor.chooseStop}</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.name}
                  {option.province_code ? ` (${provinceName(option.province_code)})` : ""}
                </option>
              ))}
            </SelectField>
            <Button variant="secondary" disabled={!picked || full} onClick={addPicked}>
              {t.routeEditor.add}
            </Button>
            <Button variant="secondary" disabled={full} onClick={() => setModal("stop")}>
              {t.routeEditor.newStop}
            </Button>
          </div>
          <ActionError error={save.error} />
          <div className="row" aria-live="polite">
            <Button disabled={!dirty || save.pending} onClick={() => void save.run()}>
              {save.pending ? t.common.saving : t.routeEditor.saveOrder}
            </Button>
            {dirty && <span className="muted text-sm">{t.routeEditor.unsaved}</span>}
          </div>
        </div>
      )}

      {modal === "edit" && (
        <DirectionFormModal
          accessToken={accessToken}
          operatorId={operatorId}
          target={{ directionId: direction.id }}
          direction={direction}
          onSaved={() => {
            setModal(null);
            onChanged();
          }}
          onClose={() => setModal(null)}
        />
      )}
      {modal === "stop" && (
        <StopFormModal
          accessToken={accessToken}
          operatorId={operatorId}
          stop={null}
          onSaved={(stop) => {
            setCreated((current) => [...current, stop]);
            setStops((current) => [...current, stop]);
            setModal(null);
          }}
          onClose={() => setModal(null)}
        />
      )}
      <ConfirmModal
        open={modal === "delete"}
        title={t.routeEditor.deleteDirectionTitle}
        body={t.routeEditor.deleteDirectionBody}
        confirmLabel={t.common.delete}
        pending={remove.pending}
        error={remove.error}
        onConfirm={() => void remove.run()}
        onClose={() => {
          setModal(null);
          remove.reset();
        }}
      />
    </Card>
  );
}
