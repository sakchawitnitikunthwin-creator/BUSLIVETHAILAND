"use client";

import type { PublicRoute } from "@blt/shared";
import { useState } from "react";
import { RouteCard } from "@/components/domain/route-card";
import { SiteLayout } from "@/components/layout/site-header";
import { Button, SearchField } from "@/components/ui/primitives";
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

  return (
    <SiteLayout>
      <div className="page-header">
        <h1>{t.home.title}</h1>
        <p className="muted">{t.tagline}</p>
      </div>
      <div className="stack">
        <SearchField
          label={t.home.searchLabel}
          placeholder={t.home.searchPlaceholder}
          value={text}
          onChange={(event) => setText(event.target.value)}
          maxLength={80}
          autoComplete="off"
        />
        <section aria-label={t.home.results}>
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
                  <ul className="grid grid--3">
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
        </section>
      </div>
    </SiteLayout>
  );
}
