"use client";

import { useState, type ReactNode } from "react";
import { adminNav, ActionError } from "@/components/domain/portal";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Modal } from "@/components/ui/modal";
import { Button, TextAreaField } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";

export function AdminPage({
  title,
  children,
}: {
  title: string;
  children: (accessToken: string) => ReactNode;
}) {
  return (
    <DashboardShell title={title} nav={adminNav}>
      {children}
    </DashboardShell>
  );
}

export function StatusTabs<S extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: readonly { value: S | ""; label: string }[];
  value: S | "";
  onChange: (value: S | "") => void;
  label: string;
}) {
  return (
    <div className="tabs" role="tablist" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value || "all"}
          type="button"
          role="tab"
          className="tab"
          aria-selected={option.value === value}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export interface DecisionOption<D extends string> {
  decision: D;
  label: string;
  variant: "primary" | "secondary" | "danger";
  noteRequired: boolean;
}

/**
 * Review dialog shared by operator and route-application review: details on top, an
 * optional note, and one button per decision that is valid for the current status.
 */
export function DecisionModal<D extends string>({
  title,
  options,
  onDecide,
  onDone,
  onClose,
  children,
}: {
  title: string;
  options: DecisionOption<D>[];
  onDecide: (decision: D, note: string) => Promise<unknown>;
  onDone: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const [note, setNote] = useState("");
  const [noteError, setNoteError] = useState<string | null>(null);
  const decide = useAction((decision: D) => onDecide(decision, note), onDone);
  const choose = (option: DecisionOption<D>) => {
    if (option.noteRequired && !note.trim()) {
      setNoteError(t.admin.noteRequired);
      return;
    }
    setNoteError(null);
    void decide.run(option.decision);
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={decide.pending}>
            {t.close}
          </Button>
          {options.map((option) => (
            <Button
              key={option.decision}
              variant={option.variant}
              disabled={decide.pending}
              onClick={() => choose(option)}
            >
              {decide.pending ? t.common.working : option.label}
            </Button>
          ))}
        </>
      }
    >
      <div className="stack">
        {children}
        {options.length > 0 && (
          <TextAreaField
            label={t.admin.note}
            hint={t.admin.noteHint}
            maxLength={2000}
            value={note}
            error={noteError}
            onChange={(event) => setNote(event.target.value)}
          />
        )}
        <ActionError error={decide.error} />
      </div>
    </Modal>
  );
}
