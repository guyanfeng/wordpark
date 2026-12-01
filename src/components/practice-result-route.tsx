"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import {
  FullBedStamp,
  GardenBed,
} from "@/components/garden";
import { ErrorPanel } from "@/components/page-states";
import { useDocumentTitle, useFocusOnMount } from "@/components/hooks";
import { selectPracticeWords } from "@/lib/progress/selectors";
import type { CatalogUnit } from "@/lib/catalog/types";
import type { WordStatus } from "@/lib/progress/db";
import {
  clearPracticeResult,
  getPracticeResult,
  type PracticeResult,
} from "@/lib/session/store";
import { createPracticeSession } from "@/lib/session/active";

function changeSummaries(
  unit: CatalogUnit,
  before: Record<string, WordStatus>,
  after: Record<string, WordStatus>,
): string[] {
  const counts = {
    grow: 0,
    seedToDroop: 0,
    recover: 0,
    toDroop: 0,
  };
  for (const word of unit.words) {
    const from = before[word.id] ?? "unseen";
    const to = after[word.id] ?? from;
    if (from === to) {
      continue;
    }
    if (from === "unseen" && to === "practiced") {
      counts.grow += 1;
    } else if (from === "unseen" && to === "wrong") {
      counts.seedToDroop += 1;
    } else if (from === "wrong" && to === "practiced") {
      counts.recover += 1;
    } else if (to === "wrong") {
      counts.toDroop += 1;
    }
  }
  const summaries = [
    counts.grow > 0 ? `${counts.grow} 个词从没练变成练过` : null,
    counts.recover > 0 ? `${counts.recover} 个错词这次练对了` : null,
    counts.seedToDroop > 0
      ? `${counts.seedToDroop} 个新词这次没拼对`
      : null,
    counts.toDroop > 0
      ? `${counts.toDroop} 个练过的词这次没拼对`
      : null,
  ].filter((item): item is string => Boolean(item));
  return summaries.length > 0 ? summaries.slice(0, 3) : ["这次没有变化"];
}

function changedWordIds(result: PracticeResult): string[] {
  return Object.keys(result.statusAfter).filter(
    (wordId) => result.statusBefore[wordId] !== result.statusAfter[wordId],
  );
}

export function PracticeResultRoute() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const queryUnit = searchParams.get("unit");
  const [result] = useState<PracticeResult | null>(() => getPracticeResult());
  const { catalog, progress, loading } = useAppData();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const redirectingRef = useRef(false);
  useFocusOnMount(headingRef);
  useDocumentTitle("本轮完成 · WordPark");

  useEffect(() => {
    if (result) {
      clearPracticeResult();
      return;
    }
    if (redirectingRef.current) {
      return;
    }
    redirectingRef.current = true;
    router.replace(
      queryUnit
        ? `/unit?id=${encodeURIComponent(queryUnit)}&notice=round-ended`
        : "/?notice=round-ended",
    );
  }, [queryUnit, result, router]);

  if (!result) {
    return (
      <AppShell>
        <div className="route-fallback">
          <p>本轮已结束，正在返回…</p>
        </div>
      </AppShell>
    );
  }

  const unit =
    catalog?.units.find((candidate) => candidate.id === result.unitId) ??
    null;
  const unitId = result.unitId;
  const unitProgress = progress?.units.find(
    (candidate) => candidate.unitId === result.unitId,
  );
  const summaries = unit
    ? changeSummaries(unit, result.statusBefore, result.statusAfter)
    : [];
  const changed = changedWordIds(result);

  function practiceAgain() {
    if (!catalog || !progress || !unit) {
      return;
    }
    const words = selectPracticeWords(unit, catalog, progress, 5);
    if (words.length === 0) {
      return;
    }
    createPracticeSession({
      unit,
      words,
      progress,
      mode: "unit",
    });
    router.push(`/practice?unit=${encodeURIComponent(unit.id)}`);
  }

  function returnUnit() {
    router.replace(`/unit?id=${encodeURIComponent(unitId)}`);
  }

  return (
    <AppShell>
      <div className="result-page" data-tone={unit?.sortOrder}>
        <div className="result-title-row">
          <div>
            <p className="eyebrow">练习结算</p>
            <h1 ref={headingRef} tabIndex={-1}>
              本轮完成
            </h1>
          </div>
          {result.unitCompleted ? <FullBedStamp /> : null}
        </div>

        {unit && !loading ? (
          <>
            <div className="result-stats">
              <ResultStat
                label="完成词目"
                value={String(result.wordIds.length)}
              />
              <ResultStat label="试错" value={`${result.mistakeCount}`} />
              <ResultStat label="使用提示" value={`${result.hintCount}`} />
              <div className="result-changes">
                <span>花圃变化</span>
                <ul>
                  {summaries.map((summary) => (
                    <li key={summary}>{summary}</li>
                  ))}
                </ul>
              </div>
            </div>

            <section aria-labelledby="result-garden-title" className="result-garden">
              <div className="result-garden__head">
                <h2 id="result-garden-title">Unit 花圃</h2>
                {result.unitCompleted ? (
                  <p>Unit 已完成</p>
                ) : null}
              </div>
              <GardenBed
                ariaLabel="本轮结束后的 Unit 花圃"
                changedWordIds={changed}
                completed={result.unitCompleted}
                passed={unitProgress?.passed ?? false}
                statuses={result.statusAfter}
                unavailable={!progress}
                variant="result"
                words={unit.words}
              />
              {!progress ? (
                <p className="inline-note">
                  花圃变化暂时没有读出来，请回到 Unit 重试读取。
                </p>
              ) : null}
            </section>

            {result.unitCompleted ? (
              <p className="completion-note">Unit 已完成</p>
            ) : null}

            <div className="result-actions">
              <button
                className="button button--primary"
                disabled={!progress}
                onClick={practiceAgain}
                type="button"
              >
                再练一轮
              </button>
              <button
                className="button button--secondary"
                onClick={returnUnit}
                type="button"
              >
                回 Unit
              </button>
            </div>
          </>
        ) : (
          <ErrorPanel
            detail="结算数字仍保留，花圃内容暂时没有读出来。"
            title="正在读取花圃…"
          />
        )}
      </div>
    </AppShell>
  );
}

function ResultStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="result-stat">
      <strong>{value}</strong>
      <span>{label}</span>
    </div>
  );
}
