"use client";

import { OperatorStatusBadge } from "@/components/domain/badges";
import { SiteLayout } from "@/components/layout/site-header";
import { Badge, Button, ButtonLink, Card, CardHeader } from "@/components/ui/primitives";
import { ListSkeleton, ProfileSkeleton, Skeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { AsyncView, EmptyState, ErrorState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useAsync } from "@/lib/use-async";

const AccountSkeleton = () => (
  <div className="stack">
    <ProfileSkeleton />
    <div className="card card--flush">
      <div className="card__header">
        <Skeleton variant="text" width="8rem" style={{ fontSize: "var(--text-lg)" }} />
      </div>
      <ListSkeleton rows={2} marker="square" />
    </div>
  </div>
);

export default function AccountPage() {
  const { auth, supabase } = useAuth();
  return (
    <SiteLayout>
      <div className="page-header">
        <h1>{t.account.title}</h1>
      </div>
      {auth.status === "loading" && (
        <SkeletonRegion>
          <AccountSkeleton />
        </SkeletonRegion>
      )}
      {auth.status === "unconfigured" && (
        <div className="card">
          <ErrorState error={{ kind: "config" }} />
        </div>
      )}
      {auth.status === "signed_out" && (
        <div className="card">
          <EmptyState
            title={t.auth.required}
            action={<ButtonLink href="/auth/sign-in/">{t.nav.signIn}</ButtonLink>}
          />
        </div>
      )}
      {auth.status === "signed_in" && (
        <AccountContent
          accessToken={auth.session.access_token}
          email={auth.session.user.email ?? ""}
          onSignOut={() => void supabase?.auth.signOut()}
        />
      )}
    </SiteLayout>
  );
}

function AccountContent({
  accessToken,
  email,
  onSignOut,
}: {
  accessToken: string;
  email: string;
  onSignOut: () => void;
}) {
  const { state, retry } = useAsync((signal) => api.getMe(accessToken, signal), [accessToken]);
  return (
    <AsyncView state={state} onRetry={retry} skeleton={<AccountSkeleton />}>
      {(me) => (
        <div className="stack appear">
          <Card as="div">
            <div className="row-between">
              <div
                className="row"
                style={{ gap: "var(--space-4)", flexWrap: "nowrap", minWidth: 0 }}
              >
                <span className="avatar" aria-hidden="true">
                  {(me.user.display_name ?? email).trim().charAt(0).toUpperCase() || "?"}
                </span>
                <div style={{ minWidth: 0 }}>
                  <h2>{me.user.display_name ?? t.account.noName}</h2>
                  <p className="muted text-sm">{email}</p>
                </div>
              </div>
              <div className="row">
                {me.is_platform_admin && <Badge tone="primary">{t.account.platformAdmin}</Badge>}
                <Button variant="secondary" onClick={onSignOut}>
                  {t.nav.signOut}
                </Button>
              </div>
            </div>
          </Card>
          <Card flush>
            <CardHeader
              title={t.account.memberships}
              actions={
                me.memberships.length > 0 && (
                  <ButtonLink href="/operator/" variant="secondary">
                    {t.nav.operator}
                  </ButtonLink>
                )
              }
            />
            {me.memberships.length === 0 ? (
              <EmptyState title={t.operator.emptyTitle} body={t.operator.emptyBody} />
            ) : (
              <ul className="list">
                {me.memberships.map((m) => (
                  <li key={m.operator_id}>
                    <div className="list__body">
                      {m.operator.display_name}
                      <span className="muted text-sm"> · {t.role[m.role]}</span>
                    </div>
                    <OperatorStatusBadge status={m.operator.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
    </AsyncView>
  );
}
