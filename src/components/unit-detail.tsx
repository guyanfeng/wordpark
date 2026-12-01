"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import {
  FullBedStamp,
  GardenBed,
} from "@/components/garden";
import { BackArrow } from "@/components/icons";
import { ErrorPanel, LoadingLines, Notice } from "@/components/page-states";
import { useDocumentTitle } from "@/components/hooks";
import { selectPracticeWords, shuffleWords } from "@/lib/progress/selectors";
import {
  createExamSession,
  createPracticeSession,
} from "@/lib/session/active";

const NOTICES: Record<string, string> = {
  "round-ended": "本轮已结束，请重新开始",
  "exam-ended": "本次考试已结束，请重新开始",
};

export function UnitDetail() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const unitId = searchParams.get("id");
  const from = searchParams.get("from");
  const notice = searchParams.get("notice");
  const {
    catalog,
    progress,
    loading,
    progressLoading,
    errors,
    retryCatalog,
  } = useAppData();
  const [startError, setStartError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);

  const unit = catalog?.units.find((item) => item.id === unitId) ?? null;
  const usableProgress = progress && !errors.progress ? progress : null;
  const unitProgress = usableProgress?.units.find(
    (item) => item.unitId === unitId,
  );
  const canStart =
    Boolean(unit && unit.words.length > 0 && usableProgress) &&
    !progressLoading;
  const title = unit
    ? `Unit ${String(unit.sortOrder).padStart(2, "0")} · ${unit.title} · WordPark`
    : "Unit · WordPark";
  useDocumentTitle(title);

  useEffect(() => {
    if (unit && !loading) {
      headingRef.current?.focus({ preventScroll: true });
    }
  }, [loading, unit]);

  function startPractice() {
    if (!unit || !catalog || !usableProgress || !canStart) {
      return;
    }
    const words = selectPracticeWords(unit, catalog, usableProgress, 5);
    if (words.length === 0) {
      setStartError("这个 Unit 还没有可练习的词");
      return;
    }
    createPracticeSession({
      unit,
      words,
      progress: usableProgress,
      mode: "unit",
    });
    router.push(`/practice?unit=${encodeURIComponent(unit.id)}`);
  }

  function startExam() {
    if (!unit || !catalog || !usableProgress || !canStart) {
      return;
    }
    if (unit.words.length === 0) {
      setStartError("这个 Unit 还没有可考试的词");
      return;
    }
    const words = shuffleWords(unit.words);
    createExamSession({ unit, words, progress: usableProgress });
    router.push(`/exam?unit=${encodeURIComponent(unit.id)}`);
  }

  if (catalogLoadingLike(catalog, loading) && !unit) {
    return (
      <AppShell>
        <div className="detail-loading">
          <LoadingLines count={6} />
          <p>正在准备 Unit…</p>
        </div>
      </AppShell>
    );
  }

  if (errors.catalog && !catalog) {
    return (
      <AppShell>
        <ErrorPanel
          detail="检查网络后重试。"
          onRetry={() => void retryCatalog()}
          title="Unit 暂时没有加载出来"
        />
      </AppShell>
    );
  }

  if (!unit) {
    return (
      <AppShell>
        <ErrorPanel
          detail="这个链接里的 Unit 不存在，或已经失效。"
          title="没有找到这个 Unit"
        >
          <Link className="button button--secondary" href="/">
            返回单元列表
          </Link>
        </ErrorPanel>
      </AppShell>
    );
  }

  const backHref = from === "park" ? "/park" : "/";
  const completed = unitProgress?.completed ?? false;
  const passed = unitProgress?.passed ?? false;
  const bestScore = unitProgress?.bestScore ?? null;
  const unavailable = !usableProgress;
  const actionHint = progressLoading && !errors.progress
    ? "正在读取本机记录…"
    : unavailable
      ? "本机练习记录没有读出来"
      : unit.words.length === 0
        ? "这个 Unit 还没有词"
        : null;

  return (
    <AppShell>
      {notice && NOTICES[notice] ? <Notice>{NOTICES[notice]}</Notice> : null}
      <Link className="back-link" href={backHref}>
        <BackArrow />
        {from === "park" ? "返回小公园" : "返回单元列表"}
      </Link>

      <div className="detail-title-row" data-tone={unit.sortOrder}>
        <div>
          <p className="eyebrow">
            Unit {String(unit.sortOrder).padStart(2, "0")}
          </p>
          <h1 ref={headingRef} tabIndex={-1}>
            {unit.title}
          </h1>
        </div>
        {completed ? <FullBedStamp size="normal" /> : null}
      </div>

      <div className="detail-grid" data-tone={unit.sortOrder}>
        <GardenBed
          ariaLabel={
            unavailable
              ? "花圃记录不可用"
              : `花圃共有 ${unit.words.length} 株，状态见下方统计`
          }
          completed={completed}
          passed={passed}
          statuses={Object.fromEntries(
            unit.words.map((word) => [
              word.id,
              usableProgress?.words.find(
                (item) => item.wordId === word.id && item.unitId === unit.id,
              )?.status ?? "unseen",
            ]),
          )}
          unavailable={unavailable}
          words={unit.words}
        />

        <section aria-label="Unit 统计与操作" className="detail-side">
          <div className="detail-score">
            <div>
              <span className="label">最高分</span>
              <strong>{bestScore === null ? "—" : `${bestScore}%`}</strong>
            </div>
            <p className={passed ? "score-pass" : ""}>
              {!usableProgress
                ? "考试状态不可用"
                : unitProgress
                  ? passed
                    ? "考试通过"
                    : bestScore === null
                      ? "还没考过"
                      : "未通过（需 80%）"
                  : "还没考过"}
            </p>
          </div>

          <div className="detail-actions">
            {actionHint ? <p className="action-hint">{actionHint}</p> : null}
            {startError ? (
              <p className="inline-error" role="alert">
                {startError}
              </p>
            ) : null}
            <button
              className="button button--primary detail-action"
              disabled={!canStart}
              onClick={startPractice}
              type="button"
            >
              开始练习
            </button>
            <p className="action-note">随机 5 个词；每轮 3 次提示</p>
            <button
              className="button button--secondary detail-action"
              disabled={!canStart}
              onClick={startExam}
              type="button"
            >
              开始考试
            </button>
            <p className="action-note">
              全部 {unit.words.length} 个词；不能使用提示
            </p>
            <p className="pass-rule">80% 及以上通过</p>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function catalogLoadingLike(
  catalog: ReturnType<typeof useAppData>["catalog"],
  loading: boolean,
): boolean {
  return !catalog && loading;
}
