"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";
import { t } from "@/lib/i18n";
import { BusIcon } from "@/components/ui/icons";
import { Skeleton } from "@/components/ui/skeletons";

export function Brand() {
  return (
    <Link className="brand" href="/">
      <span className="brand__mark">
        <BusIcon />
      </span>
      <span className="brand__name">
        BUS LIVE
        <small>THAILAND</small>
      </span>
    </Link>
  );
}

function NavLink({ href, label }: { href: string; label: string }) {
  const pathname = usePathname();
  const current = href === "/" ? pathname === "/" : pathname.startsWith(href);
  return (
    <Link className="nav-link" href={href} aria-current={current ? "page" : undefined}>
      {label}
    </Link>
  );
}

export function SiteHeader() {
  const { auth } = useAuth();
  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Brand />
        <nav className="site-nav" aria-label={t.nav.main}>
          <NavLink href="/" label={t.nav.routes} />
          {auth.status === "loading" && (
            <span className="nav-link" aria-hidden="true">
              <Skeleton variant="text" width="5rem" />
            </span>
          )}
          {(auth.status === "signed_out" || auth.status === "unconfigured") && (
            <NavLink href="/auth/sign-in/" label={t.nav.signIn} />
          )}
          {auth.status === "signed_in" && <NavLink href="/account/" label={t.nav.account} />}
        </nav>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer__inner">
        <div className="site-footer__about">
          <Brand />
          <p className="text-sm">{t.tagline}</p>
        </div>
        <nav aria-label={t.footerCols.passenger}>
          <h3>{t.footerCols.passenger}</h3>
          <ul className="text-sm">
            <li>
              <Link href="/">{t.nav.routes}</Link>
            </li>
          </ul>
        </nav>
        <nav aria-label={t.footerCols.operator}>
          <h3>{t.footerCols.operator}</h3>
          <ul className="text-sm">
            <li>
              <Link href="/auth/sign-in/">{t.nav.signIn}</Link>
            </li>
            <li>
              <Link href="/operator/">{t.footerCols.operatorPortal}</Link>
            </li>
          </ul>
        </nav>
        <div>
          <h3>{t.footerCols.principles}</h3>
          <ul className="text-sm">
            <li>{t.footerCols.principle1}</li>
            <li>{t.footerCols.principle2}</li>
            <li>{t.footerCols.principle3}</li>
          </ul>
        </div>
        <p className="site-footer__legal">{t.footer}</p>
      </div>
    </footer>
  );
}

/**
 * Standard chrome for passenger and auth pages. `bleed` lets a page own full-width
 * sections (hero bands); otherwise content sits in the standard page container.
 */
export function SiteLayout({
  children,
  narrow,
  bleed,
}: {
  children: React.ReactNode;
  narrow?: boolean;
  bleed?: boolean;
}) {
  return (
    <>
      <SiteHeader />
      <main id="main" className={bleed ? undefined : `page${narrow ? " page--narrow" : ""}`}>
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
