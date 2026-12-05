"use client";

import { useRouter } from "next/navigation";
import { ActionError, operatorNav } from "@/components/domain/portal";
import { emptyOperatorForm, OperatorForm } from "@/components/domain/operator-form";
import { DashboardShell } from "@/components/layout/dashboard-shell";
import { Button, ButtonLink, Card } from "@/components/ui/primitives";
import { api } from "@/lib/api";
import { t } from "@/lib/i18n";
import { useAction } from "@/lib/use-action";

export default function RegisterOperatorPage() {
  return (
    <DashboardShell title={t.register.title} nav={operatorNav()}>
      {(accessToken) => <RegisterForm accessToken={accessToken} />}
    </DashboardShell>
  );
}

function RegisterForm({ accessToken }: { accessToken: string }) {
  const router = useRouter();
  const register = useAction(async (values: typeof emptyOperatorForm) => {
    const { operator_id } = await api.registerOperator(accessToken, {
      display_name: values.display_name,
      description: values.description,
      legal_name: values.legal_name,
      business_registration_number: values.business_registration_number,
      contact_name: values.contact_name,
      contact_email: values.contact_email,
      contact_phone: values.contact_phone,
      address: values.address,
    });
    router.push(`/operator/org/?id=${operator_id}`);
  });

  return (
    <Card as="div" className="appear">
      <div className="stack">
        <p className="muted">{t.register.intro}</p>
        <OperatorForm
          initial={emptyOperatorForm}
          disabled={register.pending}
          onSubmit={register.run}
        >
          <ActionError error={register.error} />
          <div className="form__actions">
            <ButtonLink href="/operator/" variant="secondary">
              {t.common.cancel}
            </ButtonLink>
            <Button type="submit" disabled={register.pending}>
              {register.pending ? t.common.working : t.register.submit}
            </Button>
          </div>
        </OperatorForm>
      </div>
    </Card>
  );
}
