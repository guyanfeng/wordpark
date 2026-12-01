"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { Plant, StatusGlyph } from "@/components/garden";
import {
  ArrowRight,
  HintIcon,
} from "@/components/icons";
import {
  ErrorPanel,
  LoadingLines,
  Notice,
} from "@/components/page-states";
import {
  useDelayedFlag,
  useDocumentTitle,
} from "@/components/hooks";
import { countWordStates } from "@/lib/progress/selectors";
import { selectPracticeWords } from "@/lib/progress/selectors";
import { createPracticeSession } from "@/lib/session/active";
import type { WordStatus } from "@/lib/progress/db";
import type { CatalogUnit } from "@/lib/catalog/types";
import type { ProgressSnapshot } from "@/lib/progress/db";
import type { UnitProgress } from "@/lib/progress/db";

function unitNumber(unit: CatalogUnit): string {
  return String(unit.sortOrder).padStart(2, "0");
}

function unitStatusText(
  unitProgress: UnitProgress | undefined,
  counts: ReturnType<typeof countWordStates> | null,
): string {
  if (!counts) {
    return "本机记录不可用";
  }
  if (unitProgress?.completed) {
    return "全部完成";
  }
  if (unitProgress?.passed) {
    return "考试通过";
  }
  if (counts.wrong > 0) {
    return "有词要再练";
  }
  return "还没考试";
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

declare global {
  interface Window {
    __wordparkMountMoment?: (element: Element) => void;
    __wordparkUnmountMoments?: (root: Document | Element) => void;
  }
}

const PREVIEW_KEYS = ["P", "L", "A", "N", "T", "E", "R", "S", "D"];
const PREVIEW_SLOTS = ["p", "l", "a", "", ""];

function SpellingPreview() {
  return (
    <div
      aria-hidden="true"
      className="home-preview"
      data-ui="spelling-preview"
    >
      <div className="home-preview__bar">
        <span className="home-preview__kicker">今日一练</span>
        <span className="home-preview__count">第 1 / 5 词</span>
      </div>
      <p className="home-preview__prompt">看中文，拼英文</p>
      <p className="home-preview__clue">n. 植物</p>
      <div className="home-preview__slots">
        {PREVIEW_SLOTS.map((letter, index) => (
          <span
            className={
              letter
                ? "is-filled"
                : index === 3
                  ? "is-solving"
                  : undefined
            }
            key={index}
          >
            {letter}
          </span>
        ))}
      </div>
      <div className="home-preview__meta">
        <span>已拼 3 / 5 字母</span>
        <span className="home-preview__hint">
          <HintIcon />
          提示 · 3
        </span>
      </div>
      <div className="home-preview__keys">
        {PREVIEW_KEYS.map((letter) => (
          <span key={letter}>{letter}</span>
        ))}
      </div>
    </div>
  );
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
  const completed = unitProgress?.completed ?? false;
  const statusText = unitStatusText(unitProgress, counts);
  const progressRatio = counts
    ? ((counts.practiced + counts.wrong) / unit.words.length) * 100
    : 0;

  return (
    <Link
      aria-label={`Unit ${unitNumber(unit)} ${unit.title}，${statusText}`}
      className={`unit-row ${completed ? "unit-row--complete" : ""}`}
      data-progress={progressRatio}
      data-tone={unit.sortOrder}
      href={`/unit?id=${encodeURIComponent(unit.id)}`}
    >
      <span className="unit-row__number">
        <span>Unit</span>
        <strong>{unitNumber(unit)}</strong>
      </span>
      <span className="unit-row__name">
        <span className="unit-row__title-line">
          <span className="unit-row__title">{unit.title}</span>
          {completed ? (
            <span aria-label="全部完成" className="mini-stamp">
              全部完成
            </span>
          ) : null}
        </span>
        <span className="unit-row__status">{statusText}</span>
      </span>
      <span aria-hidden="true" className="mini-garden">
        {unit.words.slice(0, 10).map((word) =>
          progress ? (
            <Plant
              key={word.id}
              size={24}
              status={statuses[word.id]}
            />
          ) : (
            <span className="mini-slot" key={word.id} />
          ),
        )}
      </span>
      <span className="unit-row__counts">
        {(["unseen", "practiced", "wrong"] as WordStatus[]).map((status) => (
          <span key={status}>
            <StatusGlyph status={status} />
            {status === "unseen"
              ? "还没练"
              : status === "practiced"
                ? "练过了"
                : "还要练"}{" "}
            <strong>{counts ? counts[status] : "—"}</strong>
          </span>
        ))}
      </span>
      <span aria-hidden="true" className="unit-row__arrow">
        <ArrowRight />
      </span>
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
  const headingRef = useRef<HTMLHeadingElement>(null);
  const slow = useDelayedFlag(loading && !catalog, 3000);
  const displayProgress = progress && !errors.progress ? progress : null;
  const recommendedUnit = useMemo(() => {
    if (!catalog) {
      return null;
    }
    const candidates = catalog.units.filter((unit) => unit.words.length > 0);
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
  }, [catalog, displayProgress]);
  const canStartPractice = Boolean(
    catalog && displayProgress && recommendedUnit,
  );
  const practiceHint = recommendedUnit
    ? `从 Unit ${unitNumber(recommendedUnit)} · ${recommendedUnit.title} 开始`
    : "正在准备今天的练习";
  useDocumentTitle("WordPark 单词公园：小学英语拼写练习");

  useEffect(() => {
    const element = headingRef.current;
    if (!element) {
      return;
    }
    const mount = () => window.__wordparkMountMoment?.(element);
    if (window.__wordparkMountMoment) {
      mount();
    } else {
      window.addEventListener("wordpark:moments-ready", mount, { once: true });
    }
    return () => {
      window.removeEventListener("wordpark:moments-ready", mount);
      window.__wordparkUnmountMoments?.(document);
    };
  }, []);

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
    router.push(
      `/practice?unit=${encodeURIComponent(recommendedUnit.id)}`,
    );
  }

  return (
    <AppShell fullBleed>
      <section
        aria-labelledby="home-title"
        className="home-hero hero"
        data-enter
      >
        <div className="wrap">
          <div className="hero-text home-hero__inner">
            <div className="home-hero__copy">
              <p className="home-eyebrow">
                教材同步 · 按 Unit 练习
                <span aria-hidden="true" />
              </p>
              <h1
                className="home-title mo-lt__type"
                data-moment="liquid-type"
                id="home-title"
                ref={headingRef}
              >
                <span className="home-title__name">单词公园</span>
                <span className="home-title__category">
                  小学英语拼写练习
                </span>
              </h1>
              <p className="home-tagline">
                看中文，拼英文。把教材里的每个 Unit，练成自己的小花园。
              </p>
              <p className="home-fact">
                {catalog ? (
                  <>
                    <span>
                      <strong>{catalog.units.length}</strong> 个 Unit
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong>
                        {catalog.units.reduce(
                          (total, unit) => total + unit.words.length,
                          0,
                        )}
                      </strong>{" "}
                      个词
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>5 词一轮，练完即长芽</span>
                  </>
                ) : (
                  "正在读取 Unit"
                )}
              </p>
              <div className="home-hero__actions">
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
            </div>
            <div className="home-hero__visual">
              <SpellingPreview />
            </div>
          </div>
        </div>
      </section>

      <section className="home-units">
        <div className="wrap">
          <div className="unit-section-head">
            <h2>选一块花圃</h2>
            <p>挑一块花圃，开始今天的拼写</p>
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
            ) : catalog ? (
              catalog.units.map((unit) => (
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

          <div className="home-close">
            <div>
              <p className="home-close__label">还没想好从哪块开始？</p>
              <p>先从推荐的一块开始，5 个词一轮。</p>
            </div>
            <button
              className="button button--primary"
              disabled={!canStartPractice}
              onClick={startPractice}
              type="button"
            >
              开始练习
              <ArrowRight />
            </button>
          </div>
        </div>
      </section>
    </AppShell>
  );
}
