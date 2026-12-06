"use client";

import {
  isInThailandBounds,
  parseLatLng,
  THAI_PROVINCES,
  type OperatorStop,
  type StopInput,
} from "@blt/shared";
import { useState, type FormEvent } from "react";
import { ActionError } from "@/components/domain/portal";
import { PinIcon } from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Button, SelectField, TextField } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";

/** Link a human can use to check a coordinate against a real map before trusting it. */
export const mapUrl = (latitude: number, longitude: number) =>
  `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

export const formatCoordinates = (latitude: number, longitude: number) =>
  `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;

export function CoordinatesLink({ latitude, longitude }: { latitude: number; longitude: number }) {
  return (
    <a
      className="coords"
      href={mapUrl(latitude, longitude)}
      target="_blank"
      rel="noopener noreferrer"
      title={t.stops.viewOnMap}
    >
      <PinIcon width={14} height={14} />
      {formatCoordinates(latitude, longitude)}
      <span className="sr-only"> ({t.stops.viewOnMap})</span>
    </a>
  );
}

type LocateState =
  | { status: "idle" }
  | { status: "locating" }
  | { status: "failed" }
  | { status: "done"; accuracy: number };

/**
 * Create or edit one stop. Coordinates only ever come from the person filling this in:
 * typed, pasted from a map app, or read from this device's own location on request.
 * Nothing is pre-filled, geocoded or estimated.
 */
export function StopFormModal({
  accessToken,
  operatorId,
  stop,
  onSaved,
  onClose,
}: {
  accessToken: string;
  operatorId: string;
  stop: OperatorStop | null;
  onSaved: (stop: OperatorStop) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState(stop?.name ?? "");
  const [nameEn, setNameEn] = useState(stop?.name_en ?? "");
  const [latitude, setLatitude] = useState(stop ? String(stop.latitude) : "");
  const [longitude, setLongitude] = useState(stop ? String(stop.longitude) : "");
  const [province, setProvince] = useState(stop?.province_code ?? "");
  const [pasted, setPasted] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [locate, setLocate] = useState<LocateState>({ status: "idle" });

  const save = useAction(async (input: StopInput) => {
    const result = await api.saveStop(accessToken, operatorId, stop?.id ?? null, input);
    onSaved(result.stop);
  });

  const applyPasted = (value: string) => {
    setPasted(value);
    if (!value.trim()) {
      setErrors((current) => ({ ...current, pasted: "" }));
      return;
    }
    const parsed = parseLatLng(value);
    if (!parsed) {
      setErrors((current) => ({ ...current, pasted: t.stops.pasteInvalid }));
      return;
    }
    setLatitude(String(parsed.latitude));
    setLongitude(String(parsed.longitude));
    setErrors((current) => ({ ...current, pasted: "", latitude: "", longitude: "" }));
  };

  const useDeviceLocation = () => {
    if (!("geolocation" in navigator)) {
      setLocate({ status: "failed" });
      return;
    }
    setLocate({ status: "locating" });
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLatitude(position.coords.latitude.toFixed(6));
        setLongitude(position.coords.longitude.toFixed(6));
        setPasted("");
        setLocate({ status: "done", accuracy: Math.round(position.coords.accuracy) });
      },
      () => setLocate({ status: "failed" }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 },
    );
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next: Record<string, string> = {};
    const lat = Number(latitude);
    const lng = Number(longitude);
    if (!name.trim()) next.name = t.common.required;
    if (!latitude.trim() || !Number.isFinite(lat)) next.latitude = t.stops.invalidNumber;
    if (!longitude.trim() || !Number.isFinite(lng)) next.longitude = t.stops.invalidNumber;
    if (!next.latitude && !next.longitude && !isInThailandBounds(lat, lng)) {
      next.latitude = t.stops.outOfBounds;
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;
    void save.run({
      name,
      name_en: nameEn,
      latitude: lat,
      longitude: lng,
      province_code: province || null,
    });
  };

  const formId = "stop-form";
  return (
    <Modal
      open
      onClose={onClose}
      title={stop ? t.stops.edit : t.stops.add}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={save.pending}>
            {t.common.cancel}
          </Button>
          <Button type="submit" form={formId} disabled={save.pending}>
            {save.pending ? t.common.saving : t.common.save}
          </Button>
        </>
      }
    >
      <form id={formId} className="form" onSubmit={submit} noValidate>
        <div className="form__grid">
          <TextField
            label={t.stops.name}
            required
            maxLength={200}
            value={name}
            error={errors.name || null}
            onChange={(event) => setName(event.target.value)}
          />
          <TextField
            label={`${t.stops.nameEn} (${t.common.optional})`}
            maxLength={200}
            value={nameEn}
            onChange={(event) => setNameEn(event.target.value)}
          />
          <div className="span-2">
            <TextField
              label={t.stops.paste}
              hint={t.stops.pasteHint}
              inputMode="text"
              autoComplete="off"
              value={pasted}
              error={errors.pasted || null}
              onChange={(event) => applyPasted(event.target.value)}
            />
          </div>
          <TextField
            label={t.stops.latitude}
            required
            inputMode="decimal"
            autoComplete="off"
            value={latitude}
            error={errors.latitude || null}
            onChange={(event) => setLatitude(event.target.value)}
          />
          <TextField
            label={t.stops.longitude}
            required
            inputMode="decimal"
            autoComplete="off"
            value={longitude}
            error={errors.longitude || null}
            onChange={(event) => setLongitude(event.target.value)}
          />
          <div className="span-2 stack" style={{ gap: "var(--space-2)" }}>
            <div className="row">
              <Button
                variant="secondary"
                className="btn--sm"
                onClick={useDeviceLocation}
                disabled={locate.status === "locating"}
              >
                <PinIcon width={16} height={16} />
                {locate.status === "locating" ? t.stops.locating : t.stops.useDevice}
              </Button>
              <span className="muted text-sm">{t.stops.useDeviceHint}</span>
            </div>
            <div aria-live="polite">
              {locate.status === "failed" && (
                <p className="notice notice--warning">{t.stops.locateFailed}</p>
              )}
              {locate.status === "done" && (
                <p className="notice notice--info">
                  {t.stops.accuracy} {locate.accuracy} {t.stops.meters}
                </p>
              )}
            </div>
          </div>
          <SelectField
            label={`${t.stops.province} (${t.common.optional})`}
            value={province}
            onChange={(event) => setProvince(event.target.value)}
          >
            <option value="">{t.applications.provinceNone}</option>
            {THAI_PROVINCES.map((item) => (
              <option key={item.code} value={item.code}>
                {item.name}
              </option>
            ))}
          </SelectField>
        </div>
        <ActionError error={save.error} />
      </form>
    </Modal>
  );
}
