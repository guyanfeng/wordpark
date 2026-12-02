"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { StatusGlyph } from "@/components/garden";
import {
  ArrowRight,
  ReplayIcon,
} from "@/components/icons";
import { ErrorPanel, LoadingLines, Notice } from "@/components/page-states";
import { useDocumentTitle } from "@/components/hooks";
import { getAudioUrl } from "@/lib/catalog/api";
import type { CatalogUnit, CatalogWord } from "@/lib/catalog/types";
import type {
  ProgressSnapshot,
  WordStatus,
} from "@/lib/progress/db";
import { createPracticeSession } from "@/lib/session/active";

type StatusFilter = "all" | WordStatus;

const STATUS_LABEL: Record<WordStatus, string> = {
  unseen: "未练",
  practiced: "练过",
  wrong: "错词",
};

const SCROLL_STORAGE_KEY = "wordpark.words.scroll";

function normalizeUnitFilter(value: string | null, units: CatalogUnit[]): string {
  return value && units.some((unit) => unit.id === value) ? value : "all";
}

function normalizeStatusFilter(value: string | null): StatusFilter {
  return value === "unseen" || value === "practiced" || value === "wrong"
    ? value
    : "all";
}

function statusOfWord(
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

function allWords(catalogUnits: CatalogUnit[]): Array<{
  unit: CatalogUnit;
  word: CatalogWord;
}> {
  return catalogUnits.flatMap((unit) =>
    unit.words.map((word) => ({ unit, word })),
  );
}

export function WordsLibrary() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const {
    catalog,
    progress,
    loading,
    progressLoading,
    errors,
    retryCatalog,
  } = useAppData();
  const [playingWordId, setPlayingWordId] = useState<string | null>(null);
  const [previewErrorWordId, setPreviewErrorWordId] = useState<string | null>(
    null,
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  const resultsHeadingRef = useRef<HTMLHeadingElement>(null);
  const savedScrollRef = useRef<Record<string, number>>({});
  const pendingResetRef = useRef(false);
  const hydratedScrollRef = useRef(false);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  useDocumentTitle("词库 · WordPark");

  const units = useMemo(() => catalog?.units ?? [], [catalog]);
  const unitFilter = normalizeUnitFilter(searchParams.get("unit"), units);
  const statusFilter = normalizeStatusFilter(searchParams.get("status"));
  const noticeParam = searchParams.get("notice");
  const queryKey = `${unitFilter}|${statusFilter}`;
  const progressUsable = Boolean(progress && !errors.progress && !progressLoading);
  const returnNotice =
    noticeParam === "practiced"
      ? "这个词已更新为练过"
      : noticeParam === "wrong"
        ? "这个词已更新为错词"
        : noticeParam === "single-ended"
          ? "单词语练已结束，请重新开始"
          : null;

  useEffect(() => {
    const stored = window.sessionStorage.getItem(SCROLL_STORAGE_KEY);
    if (stored) {
      try {
        savedScrollRef.current = JSON.parse(stored) as Record<string, number>;
      } catch {
        savedScrollRef.current = {};
      }
    }
    hydratedScrollRef.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedScrollRef.current) {
      return;
    }
    const element = scrollRef.current;
    if (!element) {
      return;
    }
    if (pendingResetRef.current) {
      pendingResetRef.current = false;
      element.scrollTop = 0;
      savedScrollRef.current[queryKey] = 0;
    } else {
      element.scrollTop = savedScrollRef.current[queryKey] ?? 0;
    }

    const save = () => {
      savedScrollRef.current[queryKey] = element.scrollTop;
      window.sessionStorage.setItem(
        SCROLL_STORAGE_KEY,
        JSON.stringify(savedScrollRef.current),
      );
    };
    element.addEventListener("scroll", save, { passive: true });
    return () => {
      element.removeEventListener("scroll", save);
      save();
    };
  }, [queryKey]);

  useEffect(() => {
    if (!returnNotice) {
      return;
    }
    const timer = window.setTimeout(() => {
      const firstResult = scrollRef.current?.querySelector<HTMLElement>(
        "[data-word-result] a, [data-word-result] button",
      );
      if (firstResult) {
        firstResult.focus({ preventScroll: true });
      } else {
        resultsHeadingRef.current?.focus({ preventScroll: true });
      }
    }, 120);
    return () => window.clearTimeout(timer);
  }, [returnNotice, progress]);

  useEffect(() => {
    return () => {
      previewAudioRef.current?.pause();
      previewAudioRef.current = null;
    };
  }, []);

  const unitCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of allWords(units)) {
      counts.set(item.unit.id, (counts.get(item.unit.id) ?? 0) + 1);
    }
    return counts;
  }, [units]);

  const filtered = useMemo(() => {
    const selectedUnits =
      unitFilter === "all"
        ? units
        : units.filter((unit) => unit.id === unitFilter);
    return selectedUnits
      .map((unit) => ({
        unit,
        words: unit.words.filter((word) => {
          if (statusFilter === "all") {
            return true;
          }
          if (!progressUsable) {
            return false;
          }
          return (
            statusOfWord(progress, unit.id, word.id) === statusFilter
          );
        }),
      }))
      .filter((group) => group.words.length > 0);
  }, [progress, progressUsable, statusFilter, unitFilter, units]);

  const statusCounts = useMemo(() => {
    if (!progressUsable) {
      return null;
    }
    const selectedUnits =
      unitFilter === "all"
        ? units
        : units.filter((unit) => unit.id === unitFilter);
    const counts = { unseen: 0, practiced: 0, wrong: 0, all: 0 };
    for (const unit of selectedUnits) {
      counts.all += unit.words.length;
      for (const word of unit.words) {
        counts[statusOfWord(progress, unit.id, word.id)] += 1;
      }
    }
    return counts;
  }, [progress, progressUsable, unitFilter, units]);
  const totalWords = units.reduce((total, unit) => total + unit.words.length, 0);

  const hrefForFilters = useCallback(
    (nextUnit: string, nextStatus: StatusFilter): string => {
      const params = new URLSearchParams();
      if (nextUnit !== "all") {
        params.set("unit", nextUnit);
      }
      if (nextStatus !== "all") {
        params.set("status", nextStatus);
      }
      const query = params.toString();
      return query ? `/words?${query}` : "/words";
    },
    [],
  );

  function applyFilters(nextUnit: string, nextStatus: StatusFilter) {
    pendingResetRef.current = true;
    router.push(hrefForFilters(nextUnit, nextStatus));
  }

  function currentHref(): string {
    return hrefForFilters(unitFilter, statusFilter);
  }

  function startSingle(unit: CatalogUnit, word: CatalogWord) {
    if (!catalog || !progress || !progressUsable) {
      return;
    }
    const element = scrollRef.current;
    if (element) {
      savedScrollRef.current[queryKey] = element.scrollTop;
      window.sessionStorage.setItem(
        SCROLL_STORAGE_KEY,
        JSON.stringify(savedScrollRef.current),
      );
    }
    createPracticeSession({
      unit,
      words: [word],
      progress,
      mode: "single",
      returnTo: currentHref(),
    });
    router.push(`/practice?word=${encodeURIComponent(word.id)}`);
  }

  async function playPreview(word: CatalogWord) {
    const audioUrl = getAudioUrl(word.audioKey);
    if (!audioUrl) {
      return;
    }
    previewAudioRef.current?.pause();
    previewAudioRef.current = null;
    setPreviewErrorWordId(null);
    setPlayingWordId(word.id);

    const audio = new Audio(audioUrl);
    previewAudioRef.current = audio;
    audio.onended = () => {
      if (previewAudioRef.current === audio) {
        setPlayingWordId(null);
      }
    };
    audio.onerror = () => {
      if (previewAudioRef.current === audio) {
        setPlayingWordId(null);
        setPreviewErrorWordId(word.id);
      }
    };
    try {
      await audio.play();
    } catch {
      if (previewAudioRef.current === audio) {
        setPlayingWordId(null);
        setPreviewErrorWordId(word.id);
      }
    }
  }

  const statusOptions: Array<{ value: StatusFilter; label: string }> = [
    { value: "all", label: "全部" },
    { value: "unseen", label: "未练" },
    { value: "practiced", label: "练过" },
    { value: "wrong", label: "错词" },
  ];

  return (
    <AppShell>
      <div className="words-page">
        <div className="page-title-row">
          <h1>词库</h1>
          <p className="page-total">
            {catalog ? `${totalWords} 个词` : "正在读取词库"}
          </p>
        </div>
        {returnNotice ? <Notice>{returnNotice}</Notice> : null}

        <div className="words-layout">
          <aside aria-label="Unit 筛选" className="words-units">
            <h2>Unit</h2>
            {!catalog ? (
              <LoadingLines count={6} />
            ) : (
              <div className="unit-filter-list">
                <button
                  aria-current={unitFilter === "all" ? "true" : undefined}
                  className="unit-filter"
                  onClick={() => applyFilters("all", statusFilter)}
                  type="button"
                >
                  <span>全部 Unit</span>
                  <span>{totalWords}</span>
                </button>
                {units.map((unit) => (
                  <button
                    aria-current={unitFilter === unit.id ? "true" : undefined}
                    className="unit-filter"
                    key={unit.id}
                    onClick={() => applyFilters(unit.id, statusFilter)}
                    type="button"
                  >
                    <span>
                      Unit {String(unit.sortOrder).padStart(2, "0")}
                    </span>
                    <span>{unitCounts.get(unit.id) ?? 0}</span>
                  </button>
                ))}
              </div>
            )}
            {catalog ? (
              <div className="words-aside-note">
                <span className="eyebrow">复习提示</span>
                <p>点一张词卡，就能单独重练这个单词。</p>
              </div>
            ) : null}
          </aside>

          <section aria-label="词条" className="words-results">
            <div className="status-filters">
              <h2 className="sr-only" ref={resultsHeadingRef} tabIndex={-1}>
                词条筛选结果
              </h2>
              {statusOptions.map((option) => (
                <button
                  aria-current={
                    statusFilter === option.value ? "true" : undefined
                  }
                  className="status-filter"
                  key={option.value}
                  onClick={() => applyFilters(unitFilter, option.value)}
                  type="button"
                >
                  <span>{option.label}</span>
                    <span>
                      {statusCounts ? statusCounts[option.value] : "—"}
                    </span>
                </button>
              ))}
            </div>

            <div className="words-scroll" ref={scrollRef}>
              {errors.catalog && !catalog ? (
                <ErrorPanel
                  detail="检查网络后重试。"
                  onRetry={() => void retryCatalog()}
                  title="词库暂时没有加载出来"
                />
              ) : loading && !catalog ? (
                <LoadingLines count={4} />
              ) : units.length === 0 ? (
                <ErrorPanel
                  detail="还没有可查看的 Unit。"
                  onRetry={() => void retryCatalog()}
                  title="还没有可查看的 Unit"
                />
              ) : filtered.length === 0 ? (
                <div className="filter-empty">
                  <p>这个筛选下还没有词</p>
                  <button
                    className="button button--secondary"
                    onClick={() => applyFilters(unitFilter, "all")}
                    type="button"
                  >
                    清除筛选
                  </button>
                </div>
              ) : (
                filtered.map((group) => (
                  <section
                    aria-labelledby={`group-${group.unit.id}`}
                    className="word-group"
                    key={group.unit.id}
                  >
                    {unitFilter === "all" ? (
                      <div className="word-group__head">
                        <h3 id={`group-${group.unit.id}`}>
                          Unit {String(group.unit.sortOrder).padStart(2, "0")}
                        </h3>
                        <span>{group.words.length} 个词</span>
                      </div>
                    ) : null}
                    <div className="word-grid">
                      {group.words.map((word) => (
                        <WordEntry
                          canPractice={progressUsable}
                          key={word.id}
                          onAudio={() => void playPreview(word)}
                          onStart={() => startSingle(group.unit, word)}
                          playing={playingWordId === word.id}
                          previewError={previewErrorWordId === word.id}
                          progress={progressUsable ? progress : null}
                          unit={group.unit}
                          word={word}
                        />
                      ))}
                    </div>
                  </section>
                ))
              )}
            </div>
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function WordEntry({
  unit,
  word,
  progress,
  canPractice,
  onStart,
  onAudio,
  playing,
  previewError,
}: {
  unit: CatalogUnit;
  word: CatalogWord;
  progress: ProgressSnapshot | null;
  canPractice: boolean;
  onStart: () => void;
  onAudio: () => void;
  playing: boolean;
  previewError: boolean;
}) {
  const knownStatus = progress ? statusOfWord(progress, unit.id, word.id) : null;
  const status = knownStatus ?? "unseen";
  const revealEnglish = knownStatus === "practiced" || knownStatus === "wrong";
  const letterCount = Array.from(word.word).filter((char) =>
    /[A-Za-z]/.test(char),
  ).length;
  const content = (
    <>
      {revealEnglish ? (
        <span className="word-entry__word" lang="en">
          {word.word}
        </span>
      ) : null}
        <span
          className={`word-entry__status word-entry__status--${status}`}
        >
        <StatusGlyph status={status} />
        {knownStatus ? STATUS_LABEL[knownStatus] : "状态不可用"}
      </span>
      <span className="word-entry__meaning">{word.meaning}</span>
      {revealEnglish && word.phonetic ? (
        <span className="word-entry__phonetic">{word.phonetic}</span>
      ) : null}
      {revealEnglish && word.examples.length > 0 ? (
        <span className="word-entry__examples" lang="en">
          {word.examples.map((sentence, index) => (
            <span className="word-entry__example" key={index}>
              {sentence}
            </span>
          ))}
        </span>
      ) : null}
      <span className="word-entry__hint">
        {letterCount} 个字母
        {canPractice ? " · 点击练习" : ""}
      </span>
      <span aria-hidden="true" className="word-entry__arrow">
        <ArrowRight />
      </span>
    </>
  );

  return (
    <article className="word-entry" data-status={status} data-word-result>
      {canPractice ? (
        <Link
          aria-label={
            revealEnglish
              ? `练习 ${word.word}`
              : `练习 ${word.meaning}`
          }
          className="word-entry__link"
          href={`/practice?word=${encodeURIComponent(word.id)}`}
          onClick={(event) => {
            event.preventDefault();
            onStart();
          }}
        >
          {content}
        </Link>
      ) : (
        <div className="word-entry__link word-entry__link--disabled">
          {content}
        </div>
      )}
      {revealEnglish && word.audioKey ? (
        <button
          aria-label={`播放 ${word.word} 的发音`}
          className="word-entry__audio"
          onClick={onAudio}
          type="button"
        >
          <ReplayIcon />
          {playing ? "播放中" : "播放发音"}
        </button>
      ) : null}
      {previewError ? (
        <p className="word-entry__audio-error" role="status">
          发音暂时无法播放
        </p>
      ) : null}
    </article>
  );
}
