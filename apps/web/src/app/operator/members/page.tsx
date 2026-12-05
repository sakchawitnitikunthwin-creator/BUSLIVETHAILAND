"use client";

import { InvitableRole, type OperatorMember } from "@blt/shared";
import { useState, type FormEvent } from "react";
import { MemberStatusBadge } from "@/components/domain/badges";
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
import { CardSkeleton, TableSkeleton, Skeleton } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

const roles = InvitableRole.options;

export default function OperatorMembersPage() {
  return (
    <OperatorPage title={t.members.title}>{(context) => <Members {...context} />}</OperatorPage>
  );
}

function Members({ accessToken, operatorId }: { accessToken: string; operatorId: string }) {
  const { auth } = useAuth();
  const myId = auth.status === "signed_in" ? auth.session.user.id : null;
  const { state, retry } = useAsync(
    async (signal) => {
      const [operator, members] = await Promise.all([
        api.getOperator(accessToken, operatorId, signal),
        api.listMembers(accessToken, operatorId, signal),
      ]);
      return { operator, members: members.members };
    },
    [accessToken, operatorId],
  );

  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <CardSkeleton lines={3} />
          <div className="card card--flush">
            <div className="card__header">
              <Skeleton variant="text" width="10rem" style={{ fontSize: "var(--text-lg)" }} />
            </div>
            <TableSkeleton rows={4} columns={4} />
          </div>
        </div>
      }
    >
      {({ operator, members }) => {
        const isOwner = operator.my_role === "OWNER";
        const approved = operator.operator.status === "APPROVED";
        return (
          <div className="stack-lg appear">
            <Card as="div">
              <div className="stack">
                <h2>{t.members.inviteTitle}</h2>
                {!isOwner ? (
                  <p className="notice notice--info">{t.members.inviteOwnerOnly}</p>
                ) : !approved ? (
                  <p className="notice notice--warning">{t.members.inviteNotApproved}</p>
                ) : (
                  <InviteForm accessToken={accessToken} operatorId={operatorId} onInvited={retry} />
                )}
              </div>
            </Card>
            <Card flush>
              <CardHeader title={t.members.title} />
              {members.length === 0 ? (
                <EmptyState title={t.operator.noMatch} />
              ) : (
                <Table caption={t.members.title}>
                  <thead>
                    <tr>
                      <th scope="col">{t.members.colMember}</th>
                      <th scope="col">{t.members.role}</th>
                      <th scope="col">{t.members.colStatus}</th>
                      {isOwner && <th scope="col">{t.members.colActions}</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {members.map((member) => (
                      <MemberRow
                        key={member.id}
                        member={member}
                        isSelf={member.user_id === myId}
                        canManage={isOwner}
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

function InviteForm({
  accessToken,
  operatorId,
  onInvited,
}: {
  accessToken: string;
  operatorId: string;
  onInvited: () => void;
}) {
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<InvitableRole>("VIEWER");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const invite = useAction(
    () => api.inviteMember(accessToken, operatorId, { email, role }),
    () => {
      setEmail("");
      setDone(true);
      onInvited();
    },
  );
  const submit = (event: FormEvent) => {
    event.preventDefault();
    setDone(false);
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setEmailError(t.register.invalidEmail);
      return;
    }
    setEmailError(null);
    void invite.run();
  };
  return (
    <form className="form" onSubmit={submit} noValidate>
      <div className="form__grid">
        <TextField
          label={t.members.email}
          type="email"
          inputMode="email"
          autoComplete="off"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={emailError}
          hint={t.members.inviteHint}
          disabled={invite.pending}
        />
        <SelectField
          label={t.members.role}
          value={role}
          onChange={(event) => setRole(event.target.value as InvitableRole)}
          disabled={invite.pending}
        >
          {roles.map((option) => (
            <option key={option} value={option}>
              {t.role[option]}
            </option>
          ))}
        </SelectField>
      </div>
      <ActionError error={invite.error} />
      {done && (
        <p className="notice notice--info" role="status">
          {t.members.invited}
        </p>
      )}
      <div className="form__actions">
        <Button type="submit" disabled={invite.pending}>
          {invite.pending ? t.common.working : t.members.invite}
        </Button>
      </div>
    </form>
  );
}

function MemberRow({
  member,
  isSelf,
  canManage,
  accessToken,
  operatorId,
  onChanged,
}: {
  member: OperatorMember;
  isSelf: boolean;
  canManage: boolean;
  accessToken: string;
  operatorId: string;
  onChanged: () => void;
}) {
  const [confirming, setConfirming] = useState(false);
  const changeRole = useAction(
    (role: InvitableRole) => api.updateMember(accessToken, operatorId, member.id, { role }),
    onChanged,
  );
  const remove = useAction(
    () => api.removeMember(accessToken, operatorId, member.id),
    () => {
      setConfirming(false);
      onChanged();
    },
  );
  // Owners are managed by the platform, and nobody edits their own row here.
  const editable = canManage && !isSelf && member.role !== "OWNER";

  return (
    <tr>
      <th scope="row">
        <div className="stack" style={{ gap: 0 }}>
          <span className="row" style={{ flexWrap: "nowrap" }}>
            {member.display_name ?? t.members.noName}
            {isSelf && <Badge tone="primary">{t.members.you}</Badge>}
          </span>
          {member.masked_email && <span className="muted text-sm">{member.masked_email}</span>}
        </div>
      </th>
      <td>
        {editable ? (
          <SelectField
            compact
            label={`${t.members.changeRole}: ${member.display_name ?? t.members.noName}`}
            value={member.role}
            disabled={changeRole.pending}
            onChange={(event) => void changeRole.run(event.target.value as InvitableRole)}
          >
            {roles.map((option) => (
              <option key={option} value={option}>
                {t.role[option]}
              </option>
            ))}
          </SelectField>
        ) : (
          t.role[member.role]
        )}
        <ActionError error={changeRole.error} />
      </td>
      <td>
        <MemberStatusBadge status={member.status} />
      </td>
      {canManage && (
        <td>
          {editable && (
            <div className="table__actions">
              <Button variant="secondary" className="btn--sm" onClick={() => setConfirming(true)}>
                {t.members.remove}
              </Button>
            </div>
          )}
          <ConfirmModal
            open={confirming}
            title={t.members.removeTitle}
            body={t.members.removeBody}
            confirmLabel={t.members.remove}
            pending={remove.pending}
            error={remove.error}
            onConfirm={() => void remove.run()}
            onClose={() => {
              setConfirming(false);
              remove.reset();
            }}
          />
        </td>
      )}
    </tr>
  );
}
