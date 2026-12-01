"use client";

import type { ReactNode } from "react";
import { SeedIcon, SproutIcon } from "@/components/icons";

export function LoadingLines({ count = 4 }: { count?: number }) {
  return (
    <div aria-label="正在加载" aria-live="polite" className="loading-lines" role="status">
      <span className="sr-only">正在加载</span>
      {Array.from({ length: count }, (_, index) => (
        <span className="loading-line" key={index} />
      ))}
    </div>
  );
}

export function EmptyBed({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <div className="empty-bed">
      <div aria-hidden="true" className="empty-bed__art">
        <span />
        <span />
        <span />
      </div>
      <p>{title}</p>
      {action}
    </div>
  );
}

export function ErrorPanel({
  title,
  detail,
  onRetry,
  retrying = false,
  children,
}: {
  title: string;
  detail?: string;
  onRetry?: () => void;
  retrying?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="state-panel" role="alert">
      <div aria-hidden="true" className="state-panel__icons">
        <SeedIcon />
        <span />
        <SproutIcon />
      </div>
      <h1>{title}</h1>
      {detail ? <p>{detail}</p> : null}
      {onRetry ? (
        <button
          className="button button--primary"
          disabled={retrying}
          onClick={onRetry}
          type="button"
        >
          {retrying ? "正在重试…" : "重试"}
        </button>
      ) : null}
      {children}
    </section>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return (
    <p className="notice" role="status">
      {children}
    </p>
  );
}
