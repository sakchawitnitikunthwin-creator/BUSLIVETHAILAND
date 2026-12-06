"use client";

import { Uuid } from "@blt/shared";
import { useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { DashboardShell, type ShellNavItem } from "@/components/layout/dashboard-shell";
import {
  BuildingIcon,
  BusIcon,
  ClockIcon,
  GridIcon,
  PinIcon,
  ShieldCheckIcon,
  SignalIcon,
  UserIcon,
} from "@/components/ui/icons";
import { Modal } from "@/components/ui/modal";
import { Button, ButtonLink } from "@/components/ui/primitives";
import { DashboardSkeleton, Skeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { EmptyState } from "@/components/ui/states";
import { describeError, t } from "@/lib/i18n";

export const operatorNav = (operatorId?: string | null): ShellNavItem[] => [
  { href: "/operator/", label: t.nav.overview, icon: <GridIcon /> },
  ...(operatorId
    ? [
        { href: `/operator/org/?id=${operatorId}`, label: t.nav.org, icon: <BuildingIcon /> },
        { href: `/operator/members/?id=${operatorId}`, label: t.nav.members, icon: <UserIcon /> },
        {
          href: `/operator/applications/?id=${operatorId}`,
          label: t.nav.applications,
          icon: <SignalIcon />,
        },
        { href: `/operator/stops/?id=${operatorId}`, label: t.nav.stops, icon: <PinIcon /> },
        { href: `/operator/fleet/?id=${operatorId}`, label: t.nav.fleet, icon: <BusIcon /> },
        { href: `/operator/trips/?id=${operatorId}`, label: t.nav.trips, icon: <ClockIcon /> },
      ]
    : []),
  { href: "/account/", label: t.nav.account, icon: <UserIcon /> },
];

export const adminNav: ShellNavItem[] = [
  { href: "/admin/", label: t.nav.adminOperators, icon: <ShieldCheckIcon /> },
  { href: "/admin/route-applications/", label: t.nav.adminApplications, icon: <SignalIcon /> },
  { href: "/admin/routes/", label: t.nav.adminRoutes, icon: <PinIcon /> },
  { href: "/admin/audit/", label: t.nav.adminAudit, icon: <ClockIcon /> },
  { href: "/account/", label: t.nav.account, icon: <UserIcon /> },
];

/**
 * Shell for pages that work on one operator, chosen by `?id=`. The id only selects which
 * tenant to ask the API about — access is decided by the API and database, not by this.
 */
export function OperatorPage({
  title,
  children,
}: {
  title: string;
  children: (context: { accessToken: string; operatorId: string }) => ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <DashboardShell title={title} nav={operatorNav()}>
          {() => (
            <SkeletonRegion>
              <DashboardSkeleton />
            </SkeletonRegion>
          )}
        </DashboardShell>
      }
    >
      <OperatorPageInner title={title}>{children}</OperatorPageInner>
    </Suspense>
  );
}

function OperatorPageInner({
  title,
  children,
}: {
  title: string;
  children: (context: { accessToken: string; operatorId: string }) => ReactNode;
}) {
  const raw = useSearchParams().get("id") ?? "";
  const operatorId = Uuid.safeParse(raw).success ? raw : null;
  return (
    <DashboardShell title={title} nav={operatorNav(operatorId)}>
      {(accessToken) =>
        operatorId ? (
          children({ accessToken, operatorId })
        ) : (
          <div className="card">
            <EmptyState
              title={t.operator.missingId}
              body={t.operator.missingIdBody}
              action={<ButtonLink href="/operator/">{t.nav.overview}</ButtonLink>}
            />
          </div>
        )
      }
    </DashboardShell>
  );
}

/** Inline failure of a user action (never a toast that disappears before it is read). */
export function ActionError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p className="notice notice--error" role="alert">
      {describeError(error)}
    </p>
  );
}

export function ConfirmModal({
  open,
  title,
  body,
  confirmLabel,
  pending,
  error,
  onConfirm,
  onClose,
}: {
  open: boolean;
  title: string;
  body: string;
  confirmLabel: string;
  pending: boolean;
  error: unknown;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={pending}>
            {t.common.cancel}
          </Button>
          <Button variant="danger" onClick={onConfirm} disabled={pending}>
            {pending ? t.common.working : confirmLabel}
          </Button>
        </>
      }
    >
      <div className="stack">
        <p>{body}</p>
        <ActionError error={error} />
      </div>
    </Modal>
  );
}

/** Stands in for a form card: label + control pairs in the same grid as the real form. */
export function FormSkeleton({ fields = 6 }: { fields?: number }) {
  return (
    <div className="card">
      <div className="form">
        <Skeleton variant="text" width="12rem" style={{ fontSize: "var(--text-lg)" }} />
        <div className="form__grid">
          {Array.from({ length: fields }, (_, i) => (
            <div className="field" key={i}>
              <Skeleton variant="text" width="8rem" style={{ fontSize: "var(--text-sm)" }} />
              <Skeleton
                height="var(--control-height)"
                style={{ borderRadius: "var(--radius-md)" }}
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DefinitionList({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="dl">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value || t.common.none}</dd>
        </div>
      ))}
    </dl>
  );
}
