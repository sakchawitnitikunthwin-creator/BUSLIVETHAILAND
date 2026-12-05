"use client";

import { useState } from "react";
import { OperatorStatusBadge } from "@/components/domain/badges";
import { ActionError } from "@/components/domain/portal";
import { SiteLayout } from "@/components/layout/site-header";
import { Badge, Button, ButtonLink, Card, CardHeader, TextField } from "@/components/ui/primitives";
import { ListSkeleton, ProfileSkeleton, Skeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { AsyncView, EmptyState, ErrorState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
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
      {(me) => {
        const invitations = me.memberships.filter((m) => m.status === "INVITED");
        const active = me.memberships.filter((m) => m.status === "ACTIVE");
        return (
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
                  {me.is_platform_admin && (
                    <ButtonLink href="/admin/" variant="secondary">
                      {t.account.adminArea}
                    </ButtonLink>
                  )}
                  <Button variant="secondary" onClick={onSignOut}>
                    {t.nav.signOut}
                  </Button>
                </div>
              </div>
              <DisplayNameForm
                key={me.user.display_name ?? ""}
                accessToken={accessToken}
                initial={me.user.display_name ?? ""}
                onSaved={retry}
              />
            </Card>
            {invitations.length > 0 && (
              <Card flush>
                <CardHeader title={t.account.invitations} />
                <ul className="list">
                  {invitations.map((m) => (
                    <InvitationItem
                      key={m.operator_id}
                      accessToken={accessToken}
                      operatorId={m.operator_id}
                      operatorName={m.operator.display_name}
                      role={t.role[m.role]}
                      onAnswered={retry}
                    />
                  ))}
                </ul>
              </Card>
            )}
            <Card flush>
              <CardHeader
                title={t.account.memberships}
                actions={
                  <ButtonLink href="/operator/" variant="secondary">
                    {t.nav.operator}
                  </ButtonLink>
                }
              />
              {active.length === 0 ? (
                <EmptyState
                  title={t.operator.emptyTitle}
                  body={t.operator.emptyBody}
                  action={<ButtonLink href="/operator/register/">{t.operator.register}</ButtonLink>}
                />
              ) : (
                <ul className="list">
                  {active.map((m) => (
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
        );
      }}
    </AsyncView>
  );
}

function DisplayNameForm({
  accessToken,
  initial,
  onSaved,
}: {
  accessToken: string;
  initial: string;
  onSaved: () => void;
}) {
  const [name, setName] = useState(initial);
  const save = useAction(() => api.updateProfile(accessToken, name), onSaved);
  const unchanged = name.trim() === initial || !name.trim();
  return (
    <form
      className="form form__section"
      style={{ marginTop: "var(--space-4)" }}
      onSubmit={(event) => {
        event.preventDefault();
        if (!unchanged) void save.run();
      }}
    >
      <TextField
        label={t.account.displayName}
        hint={t.account.displayNameHint}
        autoComplete="name"
        maxLength={120}
        value={name}
        disabled={save.pending}
        onChange={(event) => setName(event.target.value)}
      />
      <ActionError error={save.error} />
      <div className="form__actions">
        <Button type="submit" variant="secondary" disabled={save.pending || unchanged}>
          {save.pending ? t.common.saving : t.account.save}
        </Button>
      </div>
    </form>
  );
}

function InvitationItem({
  accessToken,
  operatorId,
  operatorName,
  role,
  onAnswered,
}: {
  accessToken: string;
  operatorId: string;
  operatorName: string;
  role: string;
  onAnswered: () => void;
}) {
  const respond = useAction(
    (accept: boolean) => api.respondToInvitation(accessToken, operatorId, accept),
    onAnswered,
  );
  return (
    <li>
      <div className="list__body">
        {operatorName}
        <span className="muted text-sm">
          {" "}
          · {t.account.invitedAs} {role}
        </span>
        <ActionError error={respond.error} />
      </div>
      <div className="row">
        <Button
          variant="secondary"
          className="btn--sm"
          disabled={respond.pending}
          onClick={() => void respond.run(false)}
        >
          {t.account.decline}
        </Button>
        <Button
          className="btn--sm"
          disabled={respond.pending}
          onClick={() => void respond.run(true)}
        >
          {t.account.accept}
        </Button>
      </div>
    </li>
  );
}
