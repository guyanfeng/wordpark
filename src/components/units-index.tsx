"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type CSSProperties, useMemo, useState } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { Plant } from "@/components/garden";
import { ArrowRight, GateIcon } from "@/components/icons";
import {
  ErrorPanel,
  LoadingLines,
  Notice,
} from "@/components/page-states";
import { useDelayedFlag, useDocumentTitle } from "@/components/hooks";
import { countWordStates, selectPracticeWords } from "@/lib/progress/selectors";
import { createPracticeSession } from "@/lib/session/active";
import type {
  ProgressSnapshot,
  UnitProgress,
  WordStatus,
} from "@/lib/progress/db";
import type { CatalogUnit } from "@/lib/catalog/types";

type ParkFilter = "all" | "incomplete" | "completed";
type UnitCardState = "unstarted" | "active" | "complete";

function unitNumber(unit: CatalogUnit): string {
  return String(unit.sortOrder).padStart(2, "0");
}

function statusesForUnit(
  unit: CatalogUnit,
  progress: ProgressSnapshot | null,
): Record<string, WordStatus> {
  const statuses: Record<string, WordStatus> = {};
  for (const word of unit.words) {
    statuses[word.id] =
      progress?.words.find(
        (item) => item.wordId === word.id && item.unitId === unit.id,
      )?.status ?? "unseen";
  }
  return statuses;
}

function resolveUnitState(
  unitProgress: UnitProgress | undefined,
  counts: ReturnType<typeof countWordStates> | null,
): UnitCardState {
  if (unitProgress?.completed) {
    return "complete";
  }
  if (
    counts &&
    (counts.practiced > 0 ||
      counts.wrong > 0 ||
      unitProgress?.passed ||
      unitProgress?.bestScore != null)
  ) {
    return "active";
  }
  return "unstarted";
}

function unitAriaStatus(
  state: UnitCardState,
  unitProgress: UnitProgress | undefined,
  counts: ReturnType<typeof countWordStates> | null,
): string {
  if (!counts) {
    return "本机记录不可用";
  }
  if (state === "complete") {
    return "全部完成";
  }
  if (unitProgress?.passed) {
    return "考试通过";
  }
  return state === "active" ? "进行中" : "还没开始";
}

function UnitRow({
  unit,
  progress,
}: {
  unit: CatalogUnit;
  progress: ProgressSnapshot | null;
}) {
  const unitProgress = progress?.units.find((item) => item.unitId === unit.id);
  const counts = progress ? countWordStates(unit, progress) : null;
  const statuses = statusesForUnit(unit, progress);
  const state = resolveUnitState(unitProgress, counts);
  const completed = state === "complete";
  const progressRatio =
    counts && unit.words.length > 0
      ? Math.round((counts.practiced / unit.words.length) * 100)
      : 0;
  const bestScore = unitProgress?.bestScore ?? null;
  const ariaStatus = unitAriaStatus(state, unitProgress, counts);

  return (
    <Link
      aria-label={`Unit ${unitNumber(unit)} ${unit.title}，${ariaStatus}`}
      className={`unit-row unit-row--${state}`}
      data-tone={unit.sortOrder}
      href={`/unit?id=${encodeURIComponent(unit.id)}`}
      style={{ "--unit-progress": `${progressRatio}%` } as CSSProperties}
    >
      <div className="unit-row__head">
        <div className="unit-row__identity">
          <span className="unit-row__number">
            <span>Unit</span>
            <strong>{unitNumber(unit)}</strong>
          </span>
          <span className="unit-row__title">{unit.title}</span>
        </div>
        <div className="unit-row__marks">
          {unitProgress?.passed ? (
            <span aria-label="考试通过" className="unit-row__gate">
              <GateIcon />
            </span>
          ) : null}
          {completed ? (
            <span aria-label="全部完成" className="mini-stamp">
              全部完成
            </span>
          ) : null}
        </div>
      </div>

      <span aria-hidden="true" className="mini-garden">
        {unit.words.slice(0, 12).map((word) =>
          progress ? (
            <Plant key={word.id} size={28} status={statuses[word.id]} />
          ) : (
            <span className="mini-slot" key={word.id} />
          ),
        )}
      </span>

      <div className="unit-row__foot">
        <span className="unit-row__summary">
          {!counts ? (
            "本机记录不可用"
          ) : completed ? (
            bestScore !== null ? (
              `全部完成 · 最高 ${bestScore}%`
            ) : (
              "全部完成"
            )
          ) : state === "unstarted" ? (
            `${unit.words.length} 个词 · 还没开始`
          ) : (
            <>
              已练 {counts.practiced} / {unit.words.length} 词
              {counts.wrong > 0 ? (
                <span className="unit-row__wrong">
                  {" "}
                  · {counts.wrong} 词待重练
                </span>
              ) : unitProgress?.passed ? (
                " · 考试通过"
              ) : (
                " · 未考试"
              )}
            </>
          )}
        </span>
        <span aria-hidden="true" className="unit-row__arrow">
          <ArrowRight />
        </span>
      </div>
    </Link>
  );
}

export function UnitsIndex() {
  const router = useRouter();
  const {
    catalog,
    progress,
    loading,
    catalogLoading,
    errors,
    retryCatalog,
  } = useAppData();
  const [filter, setFilter] = useState<ParkFilter>("all");
  const slow = useDelayedFlag(loading && !catalog, 3000);
  const displayProgress = progress && !errors.progress ? progress : null;
  const units = useMemo(() => catalog?.units ?? [], [catalog]);

  const completedUnits = useMemo(() => {
    if (!displayProgress) {
      return 0;
    }
    return units.filter((unit) =>
      displayProgress.units.some(
        (item) => item.unitId === unit.id && item.completed,
      ),
    ).length;
  }, [displayProgress, units]);
  const incompleteUnits = units.length - completedUnits;

  const totalWords = useMemo(
    () => units.reduce((sum, unit) => sum + unit.words.length, 0),
    [units],
  );
  const practicedTotal = useMemo(() => {
    if (!displayProgress) {
      return 0;
    }
    return units.reduce(
      (sum, unit) => sum + countWordStates(unit, displayProgress).practiced,
      0,
    );
  }, [displayProgress, units]);
  const parkPercent =
    totalWords > 0 ? Math.round((practicedTotal / totalWords) * 100) : 0;

  const filteredUnits = useMemo(() => {
    if (filter === "all") {
      return units;
    }
    return units.filter((unit) => {
      const isComplete = Boolean(
        displayProgress?.units.some(
          (item) => item.unitId === unit.id && item.completed,
        ),
      );
      return filter === "completed" ? isComplete : !isComplete;
    });
  }, [displayProgress, filter, units]);

  const recommendedUnit = useMemo(() => {
    const candidates = units.filter((unit) => unit.words.length > 0);
    if (!displayProgress) {
      return candidates[0] ?? null;
    }
    return (
      candidates.find((unit) => countWordStates(unit, displayProgress).wrong > 0) ??
      candidates.find(
        (unit) =>
          !displayProgress.units.some(
            (item) => item.unitId === unit.id && item.completed,
          ),
      ) ??
      candidates[0] ??
      null
    );
  }, [displayProgress, units]);

  const canStartPractice = Boolean(
    catalog && displayProgress && recommendedUnit,
  );
  const practiceHint = recommendedUnit
    ? `推荐：Unit ${unitNumber(recommendedUnit)} · ${recommendedUnit.title}`
    : "正在准备今天的练习";
  useDocumentTitle("WordPark 单词公园：小学英语拼写练习");

  function startPractice() {
    if (!catalog || !displayProgress || !recommendedUnit) {
      return;
    }
    const words = selectPracticeWords(
      recommendedUnit,
      catalog,
      displayProgress,
      5,
    );
    if (words.length === 0) {
      return;
    }
    createPracticeSession({
      mode: "unit",
      progress: displayProgress,
      unit: recommendedUnit,
      words,
    });
    router.push(`/practice?unit=${encodeURIComponent(recommendedUnit.id)}`);
  }

  return (
    <AppShell>
      <div className="home-page">
        <header aria-labelledby="home-title" className="home-header">
          <div className="home-header__intro">
            <h1 className="home-title" id="home-title">
              <span className="home-title__name">单词公园</span>
              <span className="home-title__category">小学英语拼写练习</span>
            </h1>
            <div className="home-overview">
              {catalog ? (
                <>
                  <span>
                    <strong>{units.length}</strong> 块花圃 ·{" "}
                    {displayProgress ? (
                      <>
                        <strong>{completedUnits}</strong> 块已完成
                      </>
                    ) : (
                      "完成状态不可用"
                    )}
                  </span>
                  {displayProgress ? (
                    <span className="home-overview__meter">
                      <span>
                        已练 <strong>{practicedTotal}</strong> / {totalWords} 词
                      </span>
                      <span
                        aria-hidden="true"
                        className="home-meter"
                        style={
                          {
                            "--park-progress": `${parkPercent}%`,
                          } as CSSProperties
                        }
                      />
                    </span>
                  ) : null}
                </>
              ) : (
                <span>正在读取花圃</span>
              )}
            </div>
          </div>

          <div className="home-header__action">
            <button
              className="button button--primary home-start"
              disabled={!canStartPractice}
              onClick={startPractice}
              type="button"
            >
              开始练习
              <ArrowRight />
            </button>
            <p className="home-start-note">{practiceHint}</p>
          </div>
        </header>

        <div className="home-toolbar">
          <div aria-label="花圃筛选" className="home-filters" role="group">
            {(
              [
                ["all", `全部 ${units.length}`],
                ["incomplete", `未完成 ${incompleteUnits}`],
                ["completed", `已完成 ${completedUnits}`],
              ] as const
            ).map(([value, label]) => (
              <button
                aria-pressed={filter === value}
                className={`home-filter ${
                  filter === value ? "home-filter--active" : ""
                }`}
                key={value}
                onClick={() => setFilter(value)}
                type="button"
              >
                {label}
              </button>
            ))}
          </div>

          <div aria-label="花圃图例" className="home-legend">
            <span>
              <Plant size={20} status="unseen" />
              还没练
            </span>
            <span>
              <Plant size={20} status="practiced" />
              练过了
            </span>
            <span>
              <Plant size={20} status="wrong" />
              还要练
            </span>
            <span>
              <GateIcon />
              考试通过
            </span>
          </div>
        </div>

        {errors.catalog && catalog ? (
          <Notice>Unit 刷新失败，当前显示上次读取的内容。</Notice>
        ) : null}

        <div
          aria-label="Unit 索引"
          className="units-index"
          data-ui="unit-picker"
          role="region"
        >
          {catalogLoading && !catalog ? (
            <div className="units-loading">
              <LoadingLines count={5} />
              {slow ? <p>还在加载 Unit…</p> : null}
            </div>
          ) : errors.catalog && !catalog ? (
            <ErrorPanel
              detail="检查网络后重试。"
              onRetry={() => void retryCatalog()}
              title="Unit 暂时没有加载出来"
            />
          ) : catalog && catalog.units.length === 0 ? (
            <ErrorPanel
              detail="还没有可练习的 Unit。"
              onRetry={() => void retryCatalog()}
              title="还没有可练习的 Unit"
            />
          ) : catalog && filteredUnits.length === 0 ? (
            <div className="home-empty-filter">
              <p>
                {filter === "completed"
                  ? "还没有全部完成的花圃，先练完并考过一个 Unit。"
                  : "全部花圃都完成了。"}
              </p>
            </div>
          ) : catalog ? (
            filteredUnits.map((unit) => (
              <UnitRow
                key={unit.id}
                progress={displayProgress}
                unit={unit}
              />
            ))
          ) : null}
        </div>

        {catalog && !displayProgress && errors.progress ? (
          <p className="home-record-note">
            Unit 内容可进入；花圃与本机统计暂不可用。
          </p>
        ) : null}
      </div>
    </AppShell>
  );
}
