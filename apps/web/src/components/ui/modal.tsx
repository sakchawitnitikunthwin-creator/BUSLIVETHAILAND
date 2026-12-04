"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { t } from "@/lib/i18n";
import { CloseIcon } from "./icons";
import { Button } from "./primitives";

/**
 * Modal built on the native <dialog>: focus trap, Escape to close and inert background
 * come from the platform. Put an <AsyncView> inside `children` for dialogs that load data.
 */
export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="modal"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        if (event.target === ref.current) onClose(); // click on the backdrop
      }}
    >
      <div className="modal__header">
        <h2 id={titleId}>{title}</h2>
        <Button variant="ghost" iconOnly aria-label={t.close} onClick={onClose}>
          <CloseIcon />
        </Button>
      </div>
      <div className="modal__body">{children}</div>
      {footer && <div className="modal__footer">{footer}</div>}
    </dialog>
  );
}
