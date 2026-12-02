"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useAppData } from "@/components/app-data-provider";
import { AppShell } from "@/components/app-shell";
import { ConfirmDialog } from "@/components/modal";
import { ErrorPanel } from "@/components/page-states";
import { TypingKeyboard } from "@/components/typing-keyboard";
import { usePronunciation } from "@/components/use-pronunciation";
import { useRoundBackGuard } from "@/components/use-round-back-guard";
import { WordRack } from "@/components/word-rack";
import {
  CheckIcon,
  DroopIcon,
  HintIcon,
  ReplayIcon,
} from "@/components/icons";
import { useDocumentTitle } from "@/components/hooks";
import type { CatalogUnit } from "@/lib/catalog/types";
import {
  recordPracticeResult,
  type ProgressSnapshot,
  type WordStatus,
} from "@/lib/progress/db";
import {
  clearActivePractice,
  getPracticeSessionForQuery,
  type ActivePracticeSession,
} from "@/lib/session/active";
import { setPracticeResult } from "@/lib/session/store";
import { playSfx } from "@/lib/sound";

const HINT_LIMIT = 3;

function unitLabel(unit: CatalogUnit | null): string {
  return unit
    ? `Unit ${String(unit.sortOrder).padStart(2, "0")} · 练习`
    : "练习";
}

function meaningSizeClass(meaning: string): string {
  const length = Array.from(meaning).length;
  if (length <= 12) {
    return "practice-meaning--large";
  }
  if (length <= 24) {
    return "practice-meaning--medium";
  }
  return "practice-meaning--small";
}

function statusesAfter(
  unit: CatalogUnit,
  snapshot: ProgressSnapshot,
): Record<string, WordStatus> {
  const byId = new Map(
    snapshot.words
      .filter((word) => word.unitId === unit.id)
      .map((word) => [word.wordId, word.status]),
  );
  return Object.fromEntries(
    unit.words.map((word) => [word.id, byId.get(word.id) ?? "unseen"]),
  );
}

function letterTotal(word: string): number {
  return Array.from(word).filter((char) => /[A-Za-z]/.test(char)).length;
}

export function PracticeRoute() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const unitId = searchParams.get("unit");
  const wordId = searchParams.get("word");
  const { catalog, progress, setProgressSnapshot } = useAppData();
  const [session] = useState<ActivePracticeSession | null>(() =>
    getPracticeSessionForQuery(unitId, wordId),
  );
  const [wordIndex, setWordIndex] = useState(0);
  const [filled, setFilled] = useState(0);
  const [hadMistake, setHadMistake] = useState(false);
  const [mistakeCount, setMistakeCount] = useState(0);
  const [hintsLeft, setHintsLeft] = useState(HINT_LIMIT);
  const [feedback, setFeedback] = useState<"wrong" | null>(null);
  const [wrongKey, setWrongKey] = useState<string | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const redirectingRef = useRef(false);
  const filledRef = useRef(0);
  const hadMistakeRef = useRef(false);
  const mistakeCountRef = useRef(0);
  const hintCountRef = useRef(0);
  const revealedRef = useRef(false);
  const savingRef = useRef(false);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const wrongKeyTimerRef = useRef<number | null>(null);
  const latestSnapshotRef = useRef<ProgressSnapshot | null>(progress);

  const unit =
    catalog?.units.find((candidate) => candidate.id === session?.unitId) ??
    null;
  const currentWord = session?.words[wordIndex] ?? null;
  const totalLetters = currentWord ? letterTotal(currentWord.word) : 0;
  const isLastWord = Boolean(
    session && wordIndex === session.words.length - 1,
  );
  const unitTitle = unitLabel(unit);
  useDocumentTitle(
    unit
      ? `Unit ${String(unit.sortOrder).padStart(2, "0")} · 练习 · WordPark`
      : "练习 · WordPark",
  );

  useEffect(() => {
    if (progress) {
      latestSnapshotRef.current = progress;
    }
  }, [progress]);

  const pronunciation = usePronunciation({
    audioKey: currentWord?.audioKey ?? null,
    autoPlayKey:
      revealed && currentWord ? `${wordIndex}:${currentWord.id}` : null,
    soundEnabled: progress?.settings.soundEnabled ?? true,
  });

  useEffect(() => {
    if (!session) {
      if (redirectingRef.current) {
        return;
      }
      redirectingRef.current = true;
      const destination = unitId
        ? `/unit?id=${encodeURIComponent(unitId)}&notice=round-ended`
        : wordId
          ? "/words?notice=single-ended"
          : "/?notice=round-ended";
      router.replace(destination);
      return;
    }
    if (!unit && !catalog) {
      return;
    }
    promptRef.current?.focus({ preventScroll: true });
  }, [catalog, router, session, unit, unitId, wordId, wordIndex]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = window.setTimeout(() => {
      promptRef.current?.focus({ preventScroll: true });
    }, 0);
    return () => window.clearTimeout(timer);
  }, [session, wordIndex]);

  useEffect(() => {
    return () => {
      if (wrongKeyTimerRef.current) {
        window.clearTimeout(wrongKeyTimerRef.current);
      }
    };
  }, []);

  const completeWord = useCallback(async () => {
    if (
      !session ||
      !currentWord ||
      !catalog ||
      savingRef.current ||
      revealedRef.current
    ) {
      return;
    }
    savingRef.current = true;
    setIsSaving(true);
    setSaveError(false);
    try {
      const snapshot = await recordPracticeResult(
        catalog,
        currentWord.id,
        hadMistakeRef.current,
      );
      setProgressSnapshot(snapshot);
      latestSnapshotRef.current = snapshot;
      revealedRef.current = true;
      setRevealed(true);
      setFeedback(null);
      playSfx("complete");
      setAnnouncement(
        hadMistakeRef.current
          ? "这个词已记作错词"
          : "这个词已记作练过",
      );
      if (session.mode === "single" || wordIndex === session.words.length - 1) {
        clearActivePractice();
      }
    } catch {
      setSaveError(true);
      setAnnouncement("这个词没有保存到本机");
    } finally {
      savingRef.current = false;
      setIsSaving(false);
    }
  }, [
    catalog,
    currentWord,
    session,
    setProgressSnapshot,
    wordIndex,
  ]);

  const acceptLetter = useCallback(
    (rawLetter: string) => {
      if (
        !currentWord ||
        revealedRef.current ||
        savingRef.current ||
        exitOpen ||
        saveError
      ) {
        return;
      }
      const letters = Array.from(currentWord.word).filter((char) =>
        /[A-Za-z]/.test(char),
      );
      const expected = letters[filledRef.current];
      if (rawLetter.toLowerCase() !== expected?.toLowerCase()) {
        hadMistakeRef.current = true;
        setHadMistake(true);
        mistakeCountRef.current += 1;
        setMistakeCount(mistakeCountRef.current);
        setFeedback("wrong");
        setWrongKey(rawLetter.toUpperCase());
        setAnnouncement(
          `第 ${filledRef.current + 1} 个字母不对，再试一次`,
        );
        playSfx("wrong");
        if (wrongKeyTimerRef.current) {
          window.clearTimeout(wrongKeyTimerRef.current);
        }
        wrongKeyTimerRef.current = window.setTimeout(
          () => setWrongKey(null),
          180,
        );
        return;
      }

      const next = filledRef.current + 1;
      filledRef.current = next;
      setFilled(next);
      setFeedback(null);
      setWrongKey(null);
      setAnnouncement(`已填第 ${next} 个字母`);
      playSfx("correct");
      if (next === totalLetters) {
        void completeWord();
      }
    },
    [completeWord, currentWord, exitOpen, saveError, totalLetters],
  );

  const finishSingle = useCallback(() => {
    if (!session) {
      return;
    }
    clearActivePractice();
    const base = session.returnTo ?? "/words";
    const separator = base.includes("?") ? "&" : "?";
    router.replace(
      `${base}${separator}notice=${hadMistakeRef.current ? "wrong" : "practiced"}`,
    );
  }, [router, session]);

  const viewResult = useCallback(() => {
    if (!session || !unit || !latestSnapshotRef.current) {
      return;
    }
    const snapshot = latestSnapshotRef.current;
    const unitProgress = snapshot.units.find(
      (item) => item.unitId === unit.id,
    );
    setPracticeResult({
      mode: session.mode,
      unitId: unit.id,
      wordIds: session.words.map((word) => word.id),
      mistakeCount: mistakeCountRef.current,
      hintCount: hintCountRef.current,
      statusBefore: session.statusBefore,
      statusAfter: statusesAfter(unit, snapshot),
      unitCompleted: unitProgress?.completed ?? false,
      finishedAt: Date.now(),
    });
    clearActivePractice();
    router.replace(`/practice/result?unit=${encodeURIComponent(unit.id)}`);
  }, [router, session, unit]);

  const nextWord = useCallback(() => {
    if (!session) {
      return;
    }
    if (isLastWord) {
      if (session.mode === "single") {
        finishSingle();
      } else {
        viewResult();
      }
      return;
    }
    const nextIndex = wordIndex + 1;
    filledRef.current = 0;
    hadMistakeRef.current = false;
    revealedRef.current = false;
    setWordIndex(nextIndex);
    setFilled(0);
    setHadMistake(false);
    setFeedback(null);
    setWrongKey(null);
    setRevealed(false);
    setSaveError(false);
    setAnnouncement(`第 ${nextIndex + 1} 个词`);
  }, [finishSingle, isLastWord, session, viewResult, wordIndex]);

  useEffect(() => {
    if (!session || exitOpen) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.repeat ||
        event.isComposing ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      ) {
        return;
      }
      const target = event.target instanceof HTMLElement ? event.target : null;
      const isInteractiveTarget = Boolean(
        target &&
          !target.classList.contains("key-button") &&
          target.closest("button, a, input, textarea, select, [role='button']"),
      );
      if (event.key === "Enter") {
        if (isInteractiveTarget) {
          return;
        }
        if (revealed) {
          event.preventDefault();
          nextWord();
          return;
        }
        if (saveError && !isSaving) {
          event.preventDefault();
          void completeWord();
          return;
        }
        return;
      }
      if (revealed) {
        return;
      }
      const match = /^[a-zA-Z]$/.exec(event.key);
      if (!match) {
        return;
      }
      event.preventDefault();
      acceptLetter(match[0]);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    acceptLetter,
    completeWord,
    exitOpen,
    isSaving,
    nextWord,
    revealed,
    saveError,
    session,
  ]);

  useRoundBackGuard(Boolean(session), () => setExitOpen(true));

  const applyHint = useCallback(() => {
    if (
      !currentWord ||
      revealedRef.current ||
      savingRef.current ||
      exitOpen ||
      saveError
    ) {
      return;
    }
    if (hintsLeft <= 0) {
      setAnnouncement("本轮提示已用完");
      return;
    }
    const next = filledRef.current + 1;
    filledRef.current = next;
    setFilled(next);
    setHintsLeft((count) => count - 1);
    hintCountRef.current += 1;
    setFeedback(null);
    setWrongKey(null);
    setAnnouncement(`已提示第 ${next} 个字母`);
    playSfx("correct");
    if (next === totalLetters) {
      void completeWord();
    }
  }, [completeWord, currentWord, exitOpen, hintsLeft, saveError, totalLetters]);

  function exitRound() {
    if (!session) {
      return;
    }
    clearActivePractice();
    const destination =
      session.mode === "single"
        ? session.returnTo ?? "/words"
        : `/unit?id=${encodeURIComponent(session.unitId)}`;
    router.replace(destination);
  }

  const progressPercent =
    session && session.words.length > 0
      ? ((wordIndex + (revealed ? 1 : 0)) / session.words.length) * 100
      : 0;

  if (!session) {
    return (
      <AppShell focused exitLabel="退出本轮" focusLabel="练习">
        <div className="route-fallback">
          <p>本轮已结束，正在返回…</p>
        </div>
      </AppShell>
    );
  }

  if (!catalog || !unit || !currentWord) {
    return (
      <AppShell focused exitLabel="退出本轮" focusLabel={unitTitle}>
        <ErrorPanel
          detail="这个词暂时不能练习。"
          title="练习内容不可用"
        >
          <button
            className="button button--secondary"
            onClick={exitRound}
            type="button"
          >
            返回 Unit
          </button>
        </ErrorPanel>
      </AppShell>
    );
  }

  return (
    <AppShell
      exitLabel="退出本轮"
      focusLabel={unitTitle}
      focused
      onExit={() => setExitOpen(true)}
    >
      <div className="practice-screen" data-tone={unit.sortOrder}>
        <div className="practice-progress-row">
          <p>
            {session.mode === "single"
              ? "单词语练"
              : `第 ${wordIndex + 1} / ${session.words.length} 词`}
          </p>
          {session.mode === "unit" ? (
            <span
              aria-hidden="true"
              className="practice-progress"
              style={{ "--practice-progress": `${progressPercent}%` } as React.CSSProperties}
            />
          ) : null}
        </div>

        {revealed ? (
          <RevealPanel
            hadMistake={hadMistake}
            isLastWord={isLastWord}
            mode={session.mode}
            onNext={nextWord}
            pronounced={pronunciation}
            word={currentWord}
          />
        ) : (
          <div className="practice-playfield">
            <div className="practice-playfield__top">
              <p className="prompt-label">看中文，拼英文</p>
              <span className="letter-count-chip">
                {totalLetters} 个字母
              </span>
            </div>
            <h1
              className={`practice-meaning ${meaningSizeClass(
                currentWord.meaning,
              )}`}
              ref={promptRef}
              tabIndex={-1}
            >
              {currentWord.meaning}
            </h1>
            <div className="rack-zone">
              <WordRack
                filledCount={filled}
                word={currentWord.word}
                wrongCurrent={feedback === "wrong"}
              />
            </div>
            <Feedback
              isSaving={isSaving}
              onRetry={() => void completeWord()}
              saveError={saveError}
              wrong={feedback === "wrong"}
            />
            <div className="practice-action-row">
              <button
                aria-disabled={hintsLeft <= 0}
                className="hint-button"
                onClick={(event) => {
                  if (event.detail > 0) {
                    event.currentTarget.blur();
                  }
                  applyHint();
                }}
                type="button"
              >
                <HintIcon />
                提示 · {hintsLeft}
              </button>
              <p className="mistake-count">
                {mistakeCount > 0 ? (
                  <span aria-hidden="true" className="mistake-dot" />
                ) : null}
                试错 {mistakeCount}
              </p>
            </div>
          </div>
        )}
        {!revealed ? (
          <div className="keyboard-zone">
            <TypingKeyboard
              disabled={isSaving || saveError}
              onLetter={acceptLetter}
              wrongKey={wrongKey}
            />
            <p>也可以使用实体键盘。</p>
          </div>
        ) : null}

        {isSaving ? (
          <p aria-live="polite" className="saving-note" role="status">
            正在保存这个词…
          </p>
        ) : null}
        <p aria-live="polite" className="sr-only" role="status">
          {announcement}
        </p>
      </div>

      <ConfirmDialog
        description="本轮位置不会保存；已经拼完的词已经保存。"
        onClose={() => setExitOpen(false)}
        onPrimary={() => setExitOpen(false)}
        onSecondary={exitRound}
        open={exitOpen}
        primaryLabel="继续练习"
        secondaryLabel="退出本轮"
        title="退出本轮？"
      />
    </AppShell>
  );
}

function Feedback({
  wrong,
  saveError,
  isSaving,
  onRetry,
}: {
  wrong: boolean;
  saveError: boolean;
  isSaving: boolean;
  onRetry: () => void;
}) {
  if (saveError) {
    return (
      <div className="feedback feedback--error" role="alert">
        <strong>这个词没有保存到本机</strong>
        <button className="text-action" onClick={onRetry} type="button">
          重试保存
        </button>
      </div>
    );
  }
  if (isSaving) {
    return <div className="feedback">正在保存…</div>;
  }
  if (wrong) {
    return (
      <div className="feedback feedback--wrong" role="status">
        这个字母不对，再试一次。
      </div>
    );
  }
  return (
    <div className="feedback">
      按顺序拼写，答对一个字母，花盆里就长出一颗芽。
    </div>
  );
}

function RevealPanel({
  word,
  hadMistake,
  isLastWord,
  mode,
  onNext,
  pronounced,
}: {
  word: { word: string; meaning: string; phonetic: string | null; examples: string[] };
  hadMistake: boolean;
  isLastWord: boolean;
  mode: "unit" | "single";
  onNext: () => void;
  pronounced: ReturnType<typeof usePronunciation>;
}) {
  return (
    <section aria-label="单词揭晓" className="reveal-panel">
      <header
        className={`reveal-feedback ${
          hadMistake
            ? "reveal-feedback--practice-wrong"
            : "reveal-feedback--correct"
        }`}
      >
        <span aria-hidden="true" className="reveal-feedback__icon">
          {hadMistake ? <DroopIcon /> : <CheckIcon />}
        </span>
        <div>
          <p className="reveal-feedback__title">
            {hadMistake ? "再练一次会更稳" : "拼写完成"}
          </p>
          <p className="reveal-feedback__note reveal-status">
            {hadMistake ? "这个词已记作错词" : "这个词已记作练过"}
          </p>
        </div>
      </header>
      <h1
        className={`reveal-word ${
          word.word.length > 24 ? "reveal-word--long" : ""
        }`}
        lang="en"
      >
        {word.word}
      </h1>
      <p className="reveal-meaning">{word.meaning}</p>
      {word.phonetic ? (
        <p className="reveal-phonetic">{word.phonetic}</p>
      ) : null}
      {word.examples.length > 0 ? (
        <ul aria-label="例句" className="reveal-examples" lang="en">
          {word.examples.map((sentence, index) => (
            <li key={index}>{sentence}</li>
          ))}
        </ul>
      ) : null}
      <div className="reveal-audio">
        {pronounced.hasAudio ? (
          <button
            className="button button--secondary pronunciation-button"
            onClick={() => void pronounced.play()}
            type="button"
          >
            <ReplayIcon />
            {pronounced.isPlaying ? "正在播放" : "播放发音"}
          </button>
        ) : null}
        {pronounced.message ? (
          <p role="status">{pronounced.message}</p>
        ) : null}
      </div>
      <div className="reveal-actions">
        <button
          className="button button--primary reveal-next"
          onClick={onNext}
          type="button"
        >
          {mode === "single"
            ? "回词库"
            : isLastWord
              ? "查看结果"
              : "下一个词"}
        </button>
      </div>
    </section>
  );
}
