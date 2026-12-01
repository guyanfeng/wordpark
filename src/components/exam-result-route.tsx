"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { FullBedStamp, GardenBed } from "@/components/garden";
import { ErrorPanel } from "@/components/page-states";
import { useDocumentTitle, useFocusOnMount } from "@/components/hooks";
import { shuffleWords } from "@/lib/progress/selectors";
import {
  clearExamResult,
  getExamResult,
  type ExamResult,
} from "@/lib/session/store";
import { createExamSession } from "@/lib/session/active";

function changedWordIds(result: ExamResult): string[] {
  return Object.keys(result.statusAfter).filter(
    (wordId) => result.statusBefore[wordId] !== result.statusAfter[wordId],
  );
}

export function ExamResultRoute() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryUnit = searchParams.get("unit");
  const [result] = useState<ExamResult | null>(() => getExamResult());
  const { catalog, progress, loading } = useAppData();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const redirectingRef = useRef(false);
  useFocusOnMount(headingRef);
  useDocumentTitle("考试结束 · WordPark");

  useEffect(() => {
    if (result) {
      clearExamResult();
      return;
    }
    if (redirectingRef.current) {
      return;
    }
    redirectingRef.current = true;
    router.replace(
      queryUnit
        ? `/unit?id=${encodeURIComponent(queryUnit)}&notice=exam-ended`
        : "/?notice=exam-ended",
    );
  }, [queryUnit, result, router]);

  if (!result) {
    return (
      <AppShell>
        <div className="route-fallback">
          <p>本次考试已结束，正在返回…</p>
        </div>
      </AppShell>
    );
  }

  const unit =
    catalog?.units.find((candidate) => candidate.id === result.unitId) ??
    null;
  const unitId = result.unitId;
  const changed = changedWordIds(result);

  function examAgain() {
    if (!catalog || !progress || !unit) {
      return;
    }
    createExamSession({
      unit,
      words: shuffleWords(unit.words),
      progress,
    });
    router.push(`/exam?unit=${encodeURIComponent(unit.id)}`);
  }

  function returnUnit() {
    router.replace(`/unit?id=${encodeURIComponent(unitId)}`);
  }

  return (
    <AppShell>
      <div
        className="result-page exam-result-page"
        data-tone={unit?.sortOrder}
      >
        <div className="result-title-row">
          <div>
            <p className="eyebrow">考试结算</p>
            <h1 ref={headingRef} tabIndex={-1}>
              考试结束
            </h1>
          </div>
          {result.unitCompleted ? <FullBedStamp /> : null}
        </div>

        {unit && !loading ? (
          <>
            <div className="exam-result-main">
              <div className="exam-score">
                <span>答对</span>
                <strong>
                  {result.correctCount} / {result.total}
                </strong>
              </div>
              <div className="exam-percent">
                <strong>{result.score}%</strong>
                <span>正确率</span>
              </div>
              <div className="exam-facts">
                <p className={result.passed ? "score-pass" : ""}>
                  本次：{result.passed ? "通过" : "未通过"}
                </p>
                <p>
                  Unit 考试：
                  {result.unitPassed ? "已通过" : "未通过"}
                </p>
                <p>Unit 最高分 {result.bestScore}%</p>
                {result.isNewBest ? <strong>新的最高分</strong> : null}
                <span>80% 及以上通过</span>
              </div>
            </div>

            <section aria-labelledby="exam-garden-title" className="result-garden">
              <div className="result-garden__head">
                <h2 id="exam-garden-title">Unit 花圃</h2>
                {result.unitCompleted ? <p>Unit 已完成</p> : null}
              </div>
              <GardenBed
                ariaLabel="考试结束后的 Unit 花圃"
                changedWordIds={changed}
                completed={result.unitCompleted}
                passed={result.unitPassed}
                statuses={result.statusAfter}
                unavailable={!progress}
                variant="result"
                words={unit.words}
              />
            </section>

            {result.unitCompleted ? (
              <p className="completion-note">Unit 已完成</p>
            ) : null}

            <div className="result-actions">
              <button
                className="button button--secondary"
                disabled={!progress}
                onClick={examAgain}
                type="button"
              >
                再考一次
              </button>
              <button
                className="button button--primary"
                onClick={returnUnit}
                type="button"
              >
                回 Unit
              </button>
            </div>
          </>
        ) : (
          <ErrorPanel
            detail="考试数字仍保留，花圃内容暂时没有读出来。"
            title="正在读取花圃…"
          />
        )}
      </div>
    </AppShell>
  );
}
