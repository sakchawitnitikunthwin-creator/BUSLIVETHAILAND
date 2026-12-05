"use client";

import type { PublicRoute } from "@blt/shared";
import { useRef, useState } from "react";
import { RouteArt } from "@/components/domain/route-art";
import { RouteCard } from "@/components/domain/route-card";
import { SiteLayout } from "@/components/layout/site-header";
import { Reveal } from "@/components/ui/motion";
import { ArrowRightIcon, ClockIcon, ShieldCheckIcon, SignalIcon } from "@/components/ui/icons";
import { Button, ButtonLink, SearchField } from "@/components/ui/primitives";
import { RouteListSkeleton, SkeletonRegion } from "@/components/ui/skeletons";
import { AsyncView, EmptyState } from "@/components/ui/states";
import { api } from "@/lib/api";
import { describeError, t } from "@/lib/i18n";
import { useAsync, useDebounced } from "@/lib/use-async";

const PAGE_SIZE = 12;

interface MoreState {
  /** The search these extra pages belong to; pages of an older search are ignored. */
  query: string;
  routes: PublicRoute[];
  hasMore: boolean;
  status: "idle" | "loading" | "error";
  error?: unknown;
}

export default function HomePage() {
  const [text, setText] = useState("");
  const q = useDebounced(text.trim(), 300);

  const { state, retry } = useAsync(
    (signal) => api.listRoutes({ q: q || undefined, limit: PAGE_SIZE, offset: 0 }, signal),
    [q],
  );
  const [moreRaw, setMore] = useState<MoreState | null>(null);
  const more = moreRaw?.query === q ? moreRaw : null;

  const loadMore = async (loaded: number) => {
    const previous = more?.routes ?? [];
    setMore({ query: q, routes: previous, hasMore: true, status: "loading" });
    try {
      const page = await api.listRoutes({ q: q || undefined, limit: PAGE_SIZE, offset: loaded });
      setMore({
        query: q,
        routes: [...previous, ...page.routes],
        hasMore: page.has_more,
        status: "idle",
      });
    } catch (error) {
      setMore({ query: q, routes: previous, hasMore: true, status: "error", error });
    }
  };

  const resultsRef = useRef<HTMLElement>(null);

  return (
    <SiteLayout bleed>
      <section className="hero">
        <div className="container hero__inner">
          <div className="hero__copy">
            <span className="hero__chip">{t.hero.eyebrow}</span>
            <h1 className="hero__title">
              {t.hero.titleLead}
              <span>{t.hero.titleAccent}</span>
            </h1>
            <p className="hero__lead">{t.hero.lead}</p>
            <form
              className="hero-search"
              onSubmit={(event) => {
                event.preventDefault();
                resultsRef.current?.scrollIntoView({ block: "start" });
              }}
            >
              <SearchField
                label={t.home.searchLabel}
                placeholder={t.home.searchPlaceholder}
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={80}
                autoComplete="off"
              />
              <Button type="submit">{t.hero.search}</Button>
            </form>
          </div>
          <div className="hero__art">
            <RouteArt />
          </div>
        </div>
      </section>

      <section className="section" ref={resultsRef} aria-labelledby="routes-title">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">{t.home.listEyebrow}</span>
            <h2 id="routes-title">{q ? `${t.home.resultsFor} “${q}”` : t.home.listTitle}</h2>
            <p>{t.home.listLead}</p>
          </div>
          <AsyncView
            state={state}
            onRetry={retry}
            skeleton={<RouteListSkeleton count={6} />}
            isEmpty={(data) => data.routes.length === 0}
            empty={
              <div className="card">
                {q ? (
                  <EmptyState title={t.home.noMatchTitle} body={t.home.noMatchBody} />
                ) : (
                  <EmptyState title={t.home.emptyTitle} body={t.home.emptyBody} />
                )}
              </div>
            }
          >
            {(first) => {
              const seen = new Set(first.routes.map((route) => route.id));
              const routes = [
                ...first.routes,
                ...(more?.routes.filter((route) => !seen.has(route.id)) ?? []),
              ];
              const hasMore = more ? more.hasMore : first.has_more;
              const loaded = first.routes.length + (more?.routes.length ?? 0);
              return (
                <div className="stack">
                  <ul className="grid grid--3 grid--routes">
                    {routes.map((route) => (
                      <li key={route.id}>
                        <RouteCard route={route} />
                      </li>
                    ))}
                  </ul>
                  {more?.status === "loading" && (
                    <SkeletonRegion>
                      <RouteListSkeleton count={3} />
                    </SkeletonRegion>
                  )}
                  {more?.status === "error" && (
                    <p className="notice notice--error" role="alert">
                      {describeError(more.error)}
                    </p>
                  )}
                  {hasMore && more?.status !== "loading" && (
                    <div className="row" style={{ justifyContent: "center" }}>
                      <Button variant="secondary" onClick={() => void loadMore(loaded)}>
                        {more?.status === "error" ? t.retry : t.home.more}
                      </Button>
                    </div>
                  )}
                </div>
              );
            }}
          </AsyncView>
        </div>
      </section>

      <section className="section section--surface" aria-labelledby="features-title">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">{t.features.eyebrow}</span>
            <h2 id="features-title">{t.features.title}</h2>
          </div>
          <Reveal as="ul" stagger className="grid grid--3">
            <li className="feature">
              <span className="icon-chip">
                <ShieldCheckIcon />
              </span>
              <h3>{t.features.verifiedTitle}</h3>
              <p>{t.features.verifiedBody}</p>
            </li>
            <li className="feature">
              <span className="icon-chip">
                <SignalIcon />
              </span>
              <h3>{t.features.gpsTitle}</h3>
              <p>{t.features.gpsBody}</p>
            </li>
            <li className="feature">
              <span className="icon-chip">
                <ClockIcon />
              </span>
              <h3>{t.features.freshTitle}</h3>
              <p>{t.features.freshBody}</p>
            </li>
          </Reveal>
        </div>
      </section>

      <section className="section" aria-labelledby="steps-title">
        <div className="container">
          <div className="section-head">
            <span className="eyebrow">{t.steps.eyebrow}</span>
            <h2 id="steps-title">{t.steps.title}</h2>
          </div>
          <Reveal as="ol" stagger className="steps">
            <li className="step">
              <div>
                <h3>{t.steps.s1Title}</h3>
                <p>{t.steps.s1Body}</p>
              </div>
            </li>
            <li className="step">
              <div>
                <h3>{t.steps.s2Title}</h3>
                <p>{t.steps.s2Body}</p>
              </div>
            </li>
            <li className="step">
              <div>
                <h3>{t.steps.s3Title}</h3>
                <p>{t.steps.s3Body}</p>
              </div>
            </li>
          </Reveal>
          <Reveal className="cta-band cta-band--spaced">
            <div>
              <h2>{t.cta.title}</h2>
              <p>{t.cta.body}</p>
            </div>
            <ButtonLink href="/auth/sign-in/" variant="inverse" className="btn--lg">
              {t.cta.action}
              <ArrowRightIcon />
            </ButtonLink>
          </Reveal>
        </div>
      </section>
    </SiteLayout>
  );
}
