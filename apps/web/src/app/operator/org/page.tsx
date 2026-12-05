"use client";

import type { OperatorDetailResponse } from "@blt/shared";
import { useState } from "react";
import { OperatorStatusBadge } from "@/components/domain/badges";
import {
  ActionError,
  DefinitionList,
  FormSkeleton,
  OperatorPage,
} from "@/components/domain/portal";
import { OperatorForm, type OperatorFormValues } from "@/components/domain/operator-form";
import { Badge, Button, Card } from "@/components/ui/primitives";
import { CardSkeleton } from "@/components/ui/skeletons";
import { AsyncView } from "@/components/ui/states";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";
import { useAsync } from "@/lib/use-async";

export default function OperatorOrgPage() {
  return (
    <OperatorPage title={t.org.title}>{(context) => <OrgContent {...context} />}</OperatorPage>
  );
}

function OrgContent({ accessToken, operatorId }: { accessToken: string; operatorId: string }) {
  const { state, retry } = useAsync(
    (signal) => api.getOperator(accessToken, operatorId, signal),
    [accessToken, operatorId],
  );
  return (
    <AsyncView
      state={state}
      onRetry={retry}
      skeleton={
        <div className="stack-lg">
          <CardSkeleton lines={2} />
          <FormSkeleton fields={8} />
        </div>
      }
    >
      {(data) => (
        <OrgDetail
          key={data.operator.status_changed_at ?? data.operator.id}
          data={data}
          accessToken={accessToken}
          onChanged={retry}
        />
      )}
    </AsyncView>
  );
}

function OrgDetail({
  data,
  accessToken,
  onChanged,
}: {
  data: OperatorDetailResponse;
  accessToken: string;
  onChanged: () => void;
}) {
  const { operator, private: details, my_role: role } = data;
  const [saved, setSaved] = useState(false);
  const save = useAction(
    (values: OperatorFormValues) =>
      api.updateOperator(accessToken, operator.id, {
        ...values,
        website_url: values.website_url.trim() || null,
      }),
    () => setSaved(true),
  );
  const resubmit = useAction(() => api.resubmitOperator(accessToken, operator.id), onChanged);
  const canEdit = details !== null && (role === "OWNER" || role === "ADMIN");

  return (
    <div className="stack-lg appear">
      <Card as="div">
        <div className="stack">
          <div className="row-between">
            <h2>{operator.display_name}</h2>
            <div className="row">
              {role && (
                <Badge tone="primary">
                  {t.org.myRole}: {t.role[role]}
                </Badge>
              )}
              <OperatorStatusBadge status={operator.status} />
            </div>
          </div>
          <p className="muted">{t.org.statusHelp[operator.status]}</p>
          {details?.review_note && (
            <p className="notice notice--warning">
              <span>
                <strong>{t.org.reviewNote}: </strong>
                {details.review_note}
              </span>
            </p>
          )}
          {operator.status === "REJECTED" && role === "OWNER" && (
            <>
              <ActionError error={resubmit.error} />
              <div>
                <Button onClick={() => void resubmit.run()} disabled={resubmit.pending}>
                  {resubmit.pending ? t.common.working : t.org.resubmit}
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>

      <Card as="div">
        {canEdit ? (
          <OperatorForm
            withPublicContact
            disabled={save.pending}
            initial={{
              display_name: operator.display_name,
              description: operator.description ?? "",
              website_url: operator.website_url ?? "",
              public_contact_phone: operator.public_contact_phone ?? "",
              legal_name: details.legal_name ?? "",
              business_registration_number: details.business_registration_number ?? "",
              contact_name: details.contact_name ?? "",
              contact_email: details.contact_email ?? "",
              contact_phone: details.contact_phone ?? "",
              address: details.address ?? "",
            }}
            onSubmit={(values) => {
              setSaved(false);
              void save.run(values);
            }}
          >
            <ActionError error={save.error} />
            {saved && (
              <p className="notice notice--info" role="status">
                {t.account.saved}
              </p>
            )}
            <div className="form__actions">
              <Button type="submit" disabled={save.pending}>
                {save.pending ? t.common.saving : t.common.save}
              </Button>
            </div>
          </OperatorForm>
        ) : (
          <div className="stack">
            <p className="notice notice--info">{t.org.readOnly}</p>
            <DefinitionList
              items={[
                [t.register.displayName, operator.display_name],
                [t.register.description, operator.description],
                [t.register.website, operator.website_url],
                [t.register.publicPhone, operator.public_contact_phone],
              ]}
            />
          </div>
        )}
      </Card>
    </div>
  );
}
