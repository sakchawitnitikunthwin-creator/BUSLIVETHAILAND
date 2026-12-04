"use client";

import type { ReactNode } from "react";
import { describeError, formatTime, t } from "@/lib/i18n";
import type { AsyncState } from "@/lib/use-async";
import { AlertIcon, InboxIcon } from "./icons";
import { Button } from "./primitives";
import { SkeletonRegion } from "./skeletons";

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="state">
      <span className="state__icon">
        <InboxIcon />
      </span>
      <h3>{title}</h3>
      {body && <p className="muted text-sm">{body}</p>}
      {action}
    </div>
  );
}

export function ErrorState({
  error,
  onRetry,
  title = t.error.title,
}: {
  error: unknown;
  onRetry?: () => void;
  title?: string;
}) {
  return (
    <div className="state state--error" role="alert">
      <span className="state__icon">
        <AlertIcon />
      </span>
      <h3>{title}</h3>
      <p className="muted text-sm">{describeError(error)}</p>
      {onRetry && (
        <Button variant="secondary" onClick={onRetry}>
          {t.retry}
        </Button>
      )}
    </div>
  );
}

/**
 * Fixed-height line under live data: shows "updating…", a refresh failure, or the time of
 * the last successful check. Its height is reserved, so it never shifts the layout.
 */
export function RefreshStatus<T>({ state }: { state: AsyncState<T> }) {
  let text = "";
  if (state.status === "success") {
    if (state.isRefreshing) text = t.refreshing;
    else if (state.refreshError) text = t.error.refreshFailed;
    else text = `${t.route.checkedAt} ${formatTime(state.loadedAt)}`;
  }
  return (
    <p className="refresh-slot" aria-live="polite">
      {text}
    </p>
  );
}

interface AsyncViewProps<T> {
  state: AsyncState<T>;
  /** Skeleton shaped like the eventual content. Required: no blank screens, no spinners. */
  skeleton: ReactNode;
  children: (data: T) => ReactNode;
  isEmpty?: (data: T) => boolean;
  empty?: ReactNode;
  onRetry?: () => void;
  /** Custom error rendering (e.g. a dedicated not-found state). */
  renderError?: (error: unknown) => ReactNode | undefined;
}

/** The single place where loading / error / empty / success are told apart. */
export function AsyncView<T>({
  state,
  skeleton,
  children,
  isEmpty,
  empty,
  onRetry,
  renderError,
}: AsyncViewProps<T>) {
  if (state.status === "loading") return <SkeletonRegion>{skeleton}</SkeletonRegion>;
  if (state.status === "error") {
    return (
      <>{renderError?.(state.error) ?? <ErrorState error={state.error} onRetry={onRetry} />}</>
    );
  }
  if (isEmpty?.(state.data)) return <>{empty}</>;
  return <>{children(state.data)}</>;
}
