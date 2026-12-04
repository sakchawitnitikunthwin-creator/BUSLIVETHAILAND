"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { RouteArt } from "@/components/domain/route-art";
import { SiteLayout } from "@/components/layout/site-header";
import { CheckIcon } from "@/components/ui/icons";
import { Button, Card, TextField } from "@/components/ui/primitives";
import { CardSkeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { ErrorState } from "@/components/ui/states";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";

const MIN_PASSWORD = 10;

export default function SignInPage() {
  const { auth, supabase } = useAuth();
  const router = useRouter();
  const [mode, setMode] = useState<"sign_in" | "sign_up">("sign_in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (auth.status === "signed_in") router.replace("/account/");
  }, [auth.status, router]);

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || submitting) return;
    const errors: typeof fieldErrors = {};
    if (!/^\S+@\S+\.\S+$/.test(email)) errors.email = t.auth.invalidEmail;
    if (password.length < MIN_PASSWORD) errors.password = t.auth.invalidPassword;
    setFieldErrors(errors);
    setFormError(null);
    setNotice(null);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    try {
      if (mode === "sign_in") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        // One generic message: do not reveal whether the e-mail exists.
        if (error) setFormError(t.auth.failed);
      } else {
        const { data, error } = await supabase.auth.signUp({ email, password });
        if (error) setFormError(t.auth.signUpFailed);
        else if (!data.session) setNotice(t.auth.checkEmail);
      }
    } catch {
      setFormError(t.error.network);
    } finally {
      setSubmitting(false);
    }
  };

  const title = mode === "sign_in" ? t.auth.signInTitle : t.auth.signUpTitle;
  return (
    <SiteLayout bleed>
      <div className="auth">
        <aside className="auth__aside">
          <h2>{t.auth.asideTitle}</h2>
          <ul className="check-list">
            {[t.auth.asidePoint1, t.auth.asidePoint2, t.auth.asidePoint3].map((point) => (
              <li key={point}>
                <CheckIcon />
                {point}
              </li>
            ))}
          </ul>
          <RouteArt compact />
        </aside>
        <div className="auth__main appear">
          <div className="page-header">
            <h1>{title}</h1>
            <p className="muted text-sm">{t.auth.intro}</p>
          </div>
          {(auth.status === "loading" || auth.status === "signed_in") && (
            <SkeletonRegion>
              <CardSkeleton lines={5} />
            </SkeletonRegion>
          )}
          {auth.status === "unconfigured" && (
            <div className="card">
              <ErrorState error={{ kind: "config" }} />
            </div>
          )}
          {auth.status === "signed_out" && (
            <Card as="div">
              <form className="stack" onSubmit={onSubmit} noValidate>
                <TextField
                  label={t.auth.email}
                  type="email"
                  name="email"
                  autoComplete="email"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  error={fieldErrors.email}
                />
                <TextField
                  label={t.auth.password}
                  type="password"
                  name="password"
                  autoComplete={mode === "sign_in" ? "current-password" : "new-password"}
                  required
                  minLength={MIN_PASSWORD}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  hint={mode === "sign_up" ? t.auth.passwordHint : undefined}
                  error={fieldErrors.password}
                />
                {formError && (
                  <p className="notice notice--error" role="alert">
                    {formError}
                  </p>
                )}
                {notice && (
                  <p className="notice notice--info" role="status">
                    {notice}
                  </p>
                )}
                <Button type="submit" block disabled={submitting}>
                  {submitting
                    ? t.auth.submitting
                    : mode === "sign_in"
                      ? t.auth.submitSignIn
                      : t.auth.submitSignUp}
                </Button>
                <Button
                  variant="ghost"
                  block
                  onClick={() => {
                    setMode(mode === "sign_in" ? "sign_up" : "sign_in");
                    setFormError(null);
                    setNotice(null);
                    setFieldErrors({});
                  }}
                >
                  {mode === "sign_in" ? t.auth.toSignUp : t.auth.toSignIn}
                </Button>
              </form>
            </Card>
          )}
        </div>
      </div>
    </SiteLayout>
  );
}
