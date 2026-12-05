"use client";

import { useState, type FormEvent } from "react";
import { TextAreaField, TextField } from "@/components/ui/primitives";
import { t } from "@/lib/i18n";

export interface OperatorFormValues {
  display_name: string;
  description: string;
  website_url: string;
  public_contact_phone: string;
  legal_name: string;
  business_registration_number: string;
  contact_name: string;
  contact_email: string;
  contact_phone: string;
  address: string;
}

export const emptyOperatorForm: OperatorFormValues = {
  display_name: "",
  description: "",
  website_url: "",
  public_contact_phone: "",
  legal_name: "",
  business_registration_number: "",
  contact_name: "",
  contact_email: "",
  contact_phone: "",
  address: "",
};

type Errors = Partial<Record<keyof OperatorFormValues, string>>;

function validate(values: OperatorFormValues, withPublicContact: boolean): Errors {
  const errors: Errors = {};
  for (const key of ["display_name", "legal_name", "contact_name", "contact_phone"] as const) {
    if (!values[key].trim()) errors[key] = t.common.required;
  }
  if (!/^\S+@\S+\.\S+$/.test(values.contact_email.trim())) {
    errors.contact_email = t.register.invalidEmail;
  }
  if (
    withPublicContact &&
    values.website_url.trim() &&
    !/^https?:\/\/\S+$/.test(values.website_url.trim())
  ) {
    errors.website_url = t.register.invalidUrl;
  }
  return errors;
}

/**
 * The operator profile form, shared by registration and editing so both collect and
 * validate the same fields. `actions` renders the submit row.
 */
export function OperatorForm({
  initial,
  withPublicContact = false,
  disabled = false,
  onSubmit,
  children,
}: {
  initial: OperatorFormValues;
  /** Website and passenger phone are editable after registration. */
  withPublicContact?: boolean;
  disabled?: boolean;
  onSubmit: (values: OperatorFormValues) => void;
  children: React.ReactNode;
}) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Errors>({});
  const bind = (key: keyof OperatorFormValues) => ({
    value: values[key],
    disabled,
    error: errors[key],
    onChange: (event: { target: { value: string } }) =>
      setValues((prev) => ({ ...prev, [key]: event.target.value })),
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const found = validate(values, withPublicContact);
    setErrors(found);
    if (Object.keys(found).length === 0) onSubmit(values);
  };

  return (
    <form className="form" onSubmit={submit} noValidate>
      <h3>{t.register.publicSection}</h3>
      <div className="form__grid">
        <div className="span-2">
          <TextField
            label={t.register.displayName}
            required
            maxLength={200}
            {...bind("display_name")}
          />
        </div>
        <div className="span-2">
          <TextAreaField
            label={`${t.register.description} (${t.common.optional})`}
            maxLength={2000}
            {...bind("description")}
          />
        </div>
        {withPublicContact && (
          <>
            <TextField
              label={`${t.register.website} (${t.common.optional})`}
              type="url"
              inputMode="url"
              hint={t.register.websiteHint}
              maxLength={500}
              {...bind("website_url")}
            />
            <TextField
              label={`${t.register.publicPhone} (${t.common.optional})`}
              type="tel"
              inputMode="tel"
              maxLength={40}
              {...bind("public_contact_phone")}
            />
          </>
        )}
      </div>
      <div className="form__section">
        <h3>{t.register.privateSection}</h3>
        <p className="muted text-sm">{t.register.privateNote}</p>
        <div className="form__grid">
          <TextField
            label={t.register.legalName}
            required
            maxLength={300}
            {...bind("legal_name")}
          />
          <TextField
            label={`${t.register.registrationNumber} (${t.common.optional})`}
            inputMode="numeric"
            maxLength={60}
            {...bind("business_registration_number")}
          />
          <TextField
            label={t.register.contactName}
            required
            autoComplete="name"
            maxLength={200}
            {...bind("contact_name")}
          />
          <TextField
            label={t.register.contactPhone}
            required
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            maxLength={40}
            {...bind("contact_phone")}
          />
          <TextField
            label={t.register.contactEmail}
            required
            type="email"
            inputMode="email"
            autoComplete="email"
            maxLength={320}
            {...bind("contact_email")}
          />
          <div className="span-2">
            <TextAreaField
              label={`${t.register.address} (${t.common.optional})`}
              autoComplete="street-address"
              maxLength={1000}
              {...bind("address")}
            />
          </div>
        </div>
      </div>
      {children}
    </form>
  );
}
