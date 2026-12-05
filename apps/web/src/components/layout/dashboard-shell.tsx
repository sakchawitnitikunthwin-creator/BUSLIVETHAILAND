"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";
import { Button, ButtonLink } from "@/components/ui/primitives";
import { DashboardSkeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { EmptyState, ErrorState } from "@/components/ui/states";
import { Brand } from "./site-header";

const normalise = (path: string) => path.split("?")[0]!.replace(/\/+$/, "");
const samePath = (pathname: string, href: string) => normalise(pathname) === normalise(href);

export interface ShellNavItem {
  href: string;
  label: string;
  icon?: ReactNode;
}

/**
 * Shared chrome for every signed-in area (operator, platform admin, driver): sidebar that
 * becomes an off-canvas drawer below 1024px, sticky top bar, and an auth gate that shows a
 * skeleton while the session resolves — never a blank page, never a flash of private UI.
 */
export function DashboardShell({
  title,
  nav,
  children,
}: {
  title: string;
  nav: ShellNavItem[];
  children: (accessToken: string) => ReactNode;
}) {
  const { auth, supabase } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="shell">
      {open && (
        <button
          className="shell__scrim"
          aria-label={t.nav.closeMenu}
          onClick={() => setOpen(false)}
        />
      )}
      <aside id="shell-sidebar" className="shell__sidebar" data-open={open}>
        <div className="row-between">
          <Brand />
          <Button
            className="shell__menu-button"
            variant="ghost"
            iconOnly
            aria-label={t.nav.closeMenu}
            onClick={() => setOpen(false)}
          >
            <CloseIcon />
          </Button>
        </div>
        <nav className="shell__nav" aria-label={t.nav.main}>
          {nav.map((item) => (
            <Link
              key={item.href}
              className="nav-link"
              href={item.href}
              aria-current={samePath(pathname, item.href) ? "page" : undefined}
            >
              {item.icon}
              {item.label}
            </Link>
          ))}
        </nav>
        <div className="shell__nav" style={{ marginTop: "auto" }}>
          <Link className="nav-link" href="/">
            {t.nav.backToSite}
          </Link>
        </div>
      </aside>

      <div className="shell__main">
        <header className="shell__topbar">
          <div className="row" style={{ flexWrap: "nowrap", minWidth: 0 }}>
            <Button
              className="shell__menu-button"
              variant="ghost"
              iconOnly
              aria-label={t.nav.openMenu}
              aria-expanded={open}
              aria-controls="shell-sidebar"
              onClick={() => setOpen(true)}
            >
              <MenuIcon />
            </Button>
            <h1 className="shell__title">{title}</h1>
          </div>
          {auth.status === "signed_in" && (
            <Button variant="secondary" onClick={() => void supabase?.auth.signOut()}>
              {t.nav.signOut}
            </Button>
          )}
        </header>
        <main id="main" className="shell__content">
          {auth.status === "loading" && (
            <SkeletonRegion>
              <DashboardSkeleton />
            </SkeletonRegion>
          )}
          {auth.status === "unconfigured" && <ErrorState error={{ kind: "config" }} />}
          {auth.status === "signed_out" && (
            <div className="card">
              <EmptyState
                title={t.auth.required}
                action={<ButtonLink href="/auth/sign-in/">{t.nav.signIn}</ButtonLink>}
              />
            </div>
          )}
          {auth.status === "signed_in" && children(auth.session.access_token)}
        </main>
      </div>
    </div>
  );
}
