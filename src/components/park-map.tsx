"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { FullBedStamp, Plant, StatusGlyph } from "@/components/garden";
import { ArrowRight, GateIcon } from "@/components/icons";
import { ErrorPanel, LoadingLines } from "@/components/page-states";
import { useDocumentTitle } from "@/components/hooks";
import { countWordStates } from "@/lib/progress/selectors";
import type { ProgressSnapshot, WordStatus } from "@/lib/progress/db";
import type { CatalogUnit } from "@/lib/catalog/types";

function completeCount(
  units: CatalogUnit[],
  progress: ProgressSnapshot | null,
): number {
  if (!progress) {
    return 0;
  }
  return progress.units.filter(
    (unit) =>
      units.some((candidate) => candidate.id === unit.unitId) && unit.completed,
  ).length;
}

function statusOf(
  progress: ProgressSnapshot | null,
  unitId: string,
  wordId: string,
): WordStatus {
  return (
    progress?.words.find(
      (word) => word.wordId === wordId && word.unitId === unitId,
    )?.status ?? "unseen"
  );
}

export function ParkMap() {
  const { catalog, progress, loading, errors, retryCatalog } = useAppData();
  const headingRef = useRef<HTMLHeadingElement>(null);
  useDocumentTitle("小公园 · WordPark");

  useEffect(() => {
    if (!loading && catalog) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [catalog, loading]);

  const units = catalog?.units ?? [];
  const progressAvailable = Boolean(progress && !errors.progress);
  const visibleProgress = progressAvailable ? progress : null;
  const columns = units.length === 6 ? 3 : 4;
  const totalWords = units.reduce((sum, unit) => sum + unit.words.length, 0);
  const practicedTotal =
    progressAvailable && visibleProgress
      ? units.reduce(
          (sum, unit) => sum + countWordStates(unit, visibleProgress).practiced,
          0,
        )
      : 0;
  const parkPercent =
    totalWords > 0 ? Math.round((practicedTotal / totalWords) * 100) : 0;

  return (
    <AppShell>
      <div className="park-page">
        <div className="page-title-row">
          <h1 ref={headingRef} tabIndex={-1}>
            小公园
          </h1>
          <p className="page-total">
            {catalog
              ? `${units.length} 块花圃 · ${
                  progressAvailable
                    ? `${completeCount(units, visibleProgress)} 块已完成`
                    : "完成状态不可用"
                }`
              : "正在读取花圃"}
          </p>
        </div>

        <div className="park-summary-bar">
          <div aria-label="花圃图例" className="park-legend">
            <span>
              <Plant size={24} status="unseen" />
              还没练
            </span>
            <span>
              <Plant size={24} status="practiced" />
              练过了
            </span>
            <span>
              <Plant size={24} status="wrong" />
              还要练
            </span>
            <span>
              <GateIcon />
              考试通过
            </span>
          </div>
          {catalog && progressAvailable ? (
            <div className="park-overview">
              <span>
                全园已练 <strong>{practicedTotal}</strong> / {totalWords} 词
              </span>
              <span
                aria-hidden="true"
                className="park-meter"
                style={
                  { "--park-progress": `${parkPercent}%` } as React.CSSProperties
                }
              />
            </div>
          ) : null}
        </div>

        {errors.catalog && !catalog ? (
          <ErrorPanel
            detail="检查网络后重试。"
            onRetry={() => void retryCatalog()}
            title="花圃暂时没有加载出来"
          />
        ) : loading && !catalog ? (
          <div
            className="park-grid park-grid--skeleton"
            style={{ "--park-columns": columns } as React.CSSProperties}
          >
            {Array.from({ length: 8 }, (_, index) => (
              <div className="park-card-skeleton" key={index}>
                <LoadingLines count={4} />
              </div>
            ))}
          </div>
        ) : units.length === 0 ? (
          <ErrorPanel
            detail="小公园里还没有花圃。"
            onRetry={() => void retryCatalog()}
            title="小公园里还没有花圃"
          />
        ) : (
          <div
            className="park-grid"
            style={{ "--park-columns": columns } as React.CSSProperties}
          >
            {units.map((unit) => {
              const unitProgress = visibleProgress?.units.find(
                (item) => item.unitId === unit.id,
              );
              const counts = visibleProgress
                ? countWordStates(unit, visibleProgress)
                : null;
              const content = (
                <>
                  <div className="park-card__head">
                    <div>
                      <span className="eyebrow">
                        Unit {String(unit.sortOrder).padStart(2, "0")}
                      </span>
                      <h2>{unit.title}</h2>
                    </div>
                    <div className="park-card__marks">
                      {unitProgress?.passed ? (
                        <span
                          aria-label="考试通过"
                          className="park-gate"
                        >
                          <GateIcon />
                        </span>
                      ) : null}
                      {unitProgress?.completed ? (
                        <FullBedStamp size="small" />
                      ) : null}
                    </div>
                  </div>
                  <div aria-hidden="true" className="park-plants">
                    {unit.words.slice(0, 12).map((word) => (
                      <span
                        className={`park-plant ${
                          progressAvailable ? "" : "park-plant--empty"
                        }`}
                        key={word.id}
                      >
                        {progressAvailable ? (
                          <Plant
                            size={32}
                            status={statusOf(
                              visibleProgress,
                              unit.id,
                              word.id,
                            )}
                          />
                        ) : null}
                      </span>
                    ))}
                  </div>
                  <div className="park-card__foot">
                    {counts && progressAvailable ? (
                      <span className="park-counts">
                        <span>
                          <StatusGlyph status="unseen" />
                          还没练 {counts.unseen}
                        </span>
                        <span>
                          <StatusGlyph status="practiced" />
                          练过了 {counts.practiced}
                        </span>
                        <span>
                          <StatusGlyph status="wrong" />
                          还要练 {counts.wrong}
                        </span>
                      </span>
                    ) : (
                      <span className="park-counts">状态不可用</span>
                    )}
                    <span className="park-card__state">
                      {progressAvailable
                        ? unitProgress?.passed
                          ? "考试通过"
                          : "考试还没通过"
                        : "考试状态不可用"}
                    </span>
                    <span aria-hidden="true" className="park-card__arrow">
                      <ArrowRight />
                    </span>
                  </div>
                </>
              );
              return progressAvailable ? (
                <Link
                  aria-label={`Unit ${String(unit.sortOrder).padStart(
                    2,
                    "0",
                  )} ${unit.title}`}
                  className="park-card"
                  data-tone={unit.sortOrder}
                  href={`/unit?id=${encodeURIComponent(unit.id)}&from=park`}
                  key={unit.id}
                >
                  {content}
                </Link>
              ) : (
                <div
                  className="park-card park-card--disabled"
                  data-tone={unit.sortOrder}
                  key={unit.id}
                >
                  {content}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </AppShell>
  );
}
