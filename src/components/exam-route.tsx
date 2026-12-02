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
import {
  BackspaceIcon,
  CheckIcon,
  CrossIcon,
  ReplayIcon,
  SoundOn,
  SubmitIcon,
} from "@/components/icons";
import { ConfirmDialog } from "@/components/modal";
import { ErrorPanel } from "@/components/page-states";
import { TypingKeyboard } from "@/components/typing-keyboard";
import { usePronunciation } from "@/components/use-pronunciation";
import { useRoundBackGuard } from "@/components/use-round-back-guard";
import { WordRack } from "@/components/word-rack";
import { useDocumentTitle } from "@/components/hooks";
import type { CatalogUnit } from "@/lib/catalog/types";
import {
  recordWrongAnswer,
  saveExamResult,
  type ProgressSnapshot,
  type WordStatus,
} from "@/lib/progress/db";
import {
  clearActiveExam,
  getActiveExam,
  type ActiveExamSession,
} from "@/lib/session/active";
import { setExamResult } from "@/lib/session/store";

type WrongSaveState = "idle" | "saving" | "saved" | "error";

function unitLabel(unit: CatalogUnit | null): string {
  return unit
    ? `Unit ${String(unit.sortOrder).padStart(2, "0")} · 考试`
    : "考试";
}

function letterTotal(word: string): number {
  return Array.from(word).filter((char) => /[A-Za-z]/.test(char)).length;
}

function lettersOnly(word: string): string {
  return Array.from(word)
    .filter((char) => /[A-Za-z]/.test(char))
    .join("")
    .toLowerCase();
}

function wrongLetterIndexes(answer: string, word: string): number[] {
  const expected = lettersOnly(word);
  return Array.from(answer.toLowerCase()).flatMap((letter, index) =>
    letter === expected[index] ? [] : [index],
  );
}

function wrongAnswerHint(answer: string, word: string): string {
  const mismatches = wrongLetterIndexes(answer, word);
  return mismatches.length === 1 &&
    mismatches[0] === lettersOnly(word).length - 1
    ? "只差最后一个字母"
    : "这次没拼对";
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

export function ExamRoute() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const unitId = searchParams.get("unit");
  const { catalog, progress, setProgressSnapshot } = useAppData();
  const [session] = useState<ActiveExamSession | null>(() =>
    getActiveExam(unitId),
  );
  const [wordIndex, setWordIndex] = useState(0);
  const [answer, setAnswer] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [wasCorrect, setWasCorrect] = useState(false);
  const [wrongSaveState, setWrongSaveState] =
    useState<WrongSaveState>("idle");
  const [savingResult, setSavingResult] = useState(false);
  const [resultSaveError, setResultSaveError] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const correctCountRef = useRef(0);
  const redirectingRef = useRef(false);
  const promptRef = useRef<HTMLHeadingElement>(null);
  const submittedRef = useRef(false);
  const wrongSaveRef = useRef<WrongSaveState>("idle");

  const unit =
    catalog?.units.find((candidate) => candidate.id === session?.unitId) ??
    null;
  const currentWord = session?.words[wordIndex] ?? null;
  const totalLetters = currentWord ? letterTotal(currentWord.word) : 0;
  const isLastWord = Boolean(
    session && wordIndex === session.words.length - 1,
  );
  const focusTitle = unitLabel(unit);
  useDocumentTitle(
    unit
      ? `Unit ${String(unit.sortOrder).padStart(2, "0")} · 考试 · WordPark`
      : "考试 · WordPark",
  );

  useEffect(() => {
    wrongSaveRef.current = wrongSaveState;
  }, [wrongSaveState]);

  const pronunciation = usePronunciation({
    audioKey: currentWord?.audioKey ?? null,
    autoPlayKey:
      submitted && currentWord ? `${wordIndex}:${currentWord.id}` : null,
    soundEnabled: progress?.settings.soundEnabled ?? true,
  });

  useEffect(() => {
    if (!session) {
      if (redirectingRef.current) {
        return;
      }
      redirectingRef.current = true;
      const destination = unitId
        ? `/unit?id=${encodeURIComponent(unitId)}&notice=exam-ended`
        : "/?notice=exam-ended";
      router.replace(destination);
      return;
    }
    if (!unit && !catalog) {
      return;
    }
    promptRef.current?.focus({ preventScroll: true });
  }, [catalog, router, session, unit, unitId, wordIndex]);

  useEffect(() => {
    if (!session) {
      return;
    }
    const timer = window.setTimeout(
      () => promptRef.current?.focus({ preventScroll: true }),
      0,
    );
    return () => window.clearTimeout(timer);
  }, [session, wordIndex]);

  const saveWrong = useCallback(async () => {
    if (!currentWord || !catalog) {
      return;
    }
    setWrongSaveState("saving");
    wrongSaveRef.current = "saving";
    try {
      const snapshot = await recordWrongAnswer(catalog, currentWord.id);
      setProgressSnapshot(snapshot);
      setWrongSaveState("saved");
      wrongSaveRef.current = "saved";
    } catch {
      setWrongSaveState("error");
      wrongSaveRef.current = "error";
      setAnnouncement("这个词的状态没有保存");
    }
  }, [catalog, currentWord, setProgressSnapshot]);

  const submit = useCallback(() => {
    if (
      !currentWord ||
      submittedRef.current ||
      answer.length !== totalLetters
    ) {
      return;
    }
    submittedRef.current = true;
    setSubmitted(true);
    const correct = answer.toLowerCase() === lettersOnly(currentWord.word);
    setWasCorrect(correct);
    if (correct) {
      correctCountRef.current += 1;
      setWrongSaveState("saved");
      wrongSaveRef.current = "saved";
      setAnnouncement(
        `答对了。正确拼写是 ${currentWord.word}。`,
      );
    } else {
      setWrongSaveState("saving");
      wrongSaveRef.current = "saving";
      setAnnouncement(
        `答错了。你写的是 ${answer}。正确拼写是 ${currentWord.word}。${wrongAnswerHint(
          answer,
          currentWord.word,
        )}。`,
      );
      void saveWrong();
    }
  }, [answer, currentWord, saveWrong, totalLetters]);

  const typeLetter = useCallback(
    (letter: string) => {
      if (
        submittedRef.current ||
        exitOpen ||
        answer.length >= totalLetters
      ) {
        return;
      }
      setAnswer((current) => `${current}${letter.toUpperCase()}`);
    },
    [answer.length, exitOpen, totalLetters],
  );

  const backspace = useCallback(() => {
    if (submittedRef.current || exitOpen) {
      return;
    }
    setAnswer((current) => current.slice(0, -1));
  }, [exitOpen]);

  useRoundBackGuard(Boolean(session), () => setExitOpen(true));

  function exitExam() {
    clearActiveExam();
    router.replace(
      session
        ? `/unit?id=${encodeURIComponent(session.unitId)}`
        : "/",
    );
  }

  const viewResult = useCallback(async () => {
    if (
      !session ||
      !unit ||
      !catalog ||
      !submitted ||
      savingResult ||
      specificWrongSavePending(wrongSaveRef.current)
    ) {
      return;
    }
    setSavingResult(true);
    setResultSaveError(false);
    try {
      if (wrongSaveRef.current === "error" && currentWord) {
        setWrongSaveState("saving");
        wrongSaveRef.current = "saving";
        try {
          const wrongSnapshot = await recordWrongAnswer(
            catalog,
            currentWord.id,
          );
          setProgressSnapshot(wrongSnapshot);
          setWrongSaveState("saved");
          wrongSaveRef.current = "saved";
        } catch {
          setWrongSaveState("error");
          wrongSaveRef.current = "error";
          setAnnouncement("这个词的状态仍未保存，请再试一次");
          return;
        }
      }

      const saved = await saveExamResult(
        catalog,
        unit.id,
        correctCountRef.current,
        session.words.length,
      );
      setProgressSnapshot(saved.snapshot);
      const score = Math.floor(
        (correctCountRef.current / session.words.length) * 100,
      );
      setExamResult({
        unitId: unit.id,
        correctCount: correctCountRef.current,
        total: session.words.length,
        score,
        passed: score >= 80,
        bestScore: saved.bestScore,
        unitPassed: saved.passed,
        isNewBest: saved.isNewBest,
        unitCompleted: saved.unit.completed,
        statusBefore: session.statusBefore,
        statusAfter: statusesAfter(unit, saved.snapshot),
        finishedAt: Date.now(),
      });
      clearActiveExam();
      router.replace(`/exam/result?unit=${encodeURIComponent(unit.id)}`);
    } catch {
      setResultSaveError(true);
      setAnnouncement("本次成绩没有保存");
    } finally {
      setSavingResult(false);
    }
  }, [
    catalog,
    currentWord,
    router,
    savingResult,
    session,
    setProgressSnapshot,
    submitted,
    unit,
  ]);

  const nextWord = useCallback(() => {
    if (!session) {
      return;
    }
    if (isLastWord) {
      void viewResult();
      return;
    }
    const nextIndex = wordIndex + 1;
    submittedRef.current = false;
    wrongSaveRef.current = "idle";
    setWordIndex(nextIndex);
    setAnswer("");
    setSubmitted(false);
    setWasCorrect(false);
    setWrongSaveState("idle");
    setResultSaveError(false);
    setAnnouncement(`第 ${nextIndex + 1} 个词`);
  }, [isLastWord, session, viewResult, wordIndex]);

  const wrongSavePending = specificWrongSavePending(wrongSaveState);
  const nextDisabled =
    !submitted ||
    wrongSavePending ||
    (wrongSaveState === "error" && !isLastWord) ||
    savingResult;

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
        if (!submitted) {
          if (answer.length === totalLetters) {
            event.preventDefault();
            submit();
          }
          return;
        }
        if (!nextDisabled) {
          event.preventDefault();
          nextWord();
        }
        return;
      }
      if (submitted) {
        return;
      }
      if (event.key === "Backspace") {
        event.preventDefault();
        backspace();
        return;
      }
      const match = /^[a-zA-Z]$/.exec(event.key);
      if (!match) {
        return;
      }
      event.preventDefault();
      typeLetter(match[0]);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    answer.length,
    backspace,
    exitOpen,
    nextDisabled,
    nextWord,
    session,
    submit,
    submitted,
    totalLetters,
    typeLetter,
  ]);

  if (!session) {
    return (
      <AppShell exitLabel="退出考试" focusLabel="考试" focused>
        <div className="route-fallback">
          <p>本次考试已结束，正在返回…</p>
        </div>
      </AppShell>
    );
  }

  if (!catalog || !unit || !currentWord) {
    return (
      <AppShell exitLabel="退出考试" focusLabel={focusTitle} focused>
        <ErrorPanel
          detail="考试内容暂时没有加载出来。"
          title="考试内容不可用"
        >
          <button
            className="button button--secondary"
            onClick={exitExam}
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
      exitLabel="退出考试"
      focusLabel={focusTitle}
      focused
      onExit={() => setExitOpen(true)}
    >
      <div
        className="practice-screen exam-screen"
        data-tone={unit.sortOrder}
      >
        <div className="practice-progress-row">
          <p>
            第 {wordIndex + 1} / {session.words.length} 词
          </p>
        </div>

        {submitted ? (
          <ExamReveal
            answer={answer}
            currentWord={currentWord}
            isLastWord={isLastWord}
            nextDisabled={nextDisabled}
            onExit={exitExam}
            onNext={nextWord}
            onRetryResult={() => void viewResult()}
            onRetryWrong={() => void saveWrong()}
            pronounced={pronunciation}
            resultSaveError={resultSaveError}
            savingResult={savingResult}
            wasCorrect={wasCorrect}
            wrongSaveState={wrongSaveState}
          />
        ) : (
          <div className="practice-playfield">
            <div className="practice-playfield__top">
              <p className="prompt-label">看中文，拼英文</p>
              <div className="practice-playfield__meta">
                {pronunciation.hasAudio ? (
                  <button
                    aria-label="听发音"
                    className="prompt-audio-button"
                    onClick={(event) => {
                      if (event.detail > 0) {
                        event.currentTarget.blur();
                      }
                      void pronunciation.play();
                    }}
                    type="button"
                  >
                    <SoundOn />
                    <span>{pronunciation.isPlaying ? "播放中" : "听发音"}</span>
                  </button>
                ) : null}
                <span className="letter-count-chip">
                  {totalLetters} 个字母
                </span>
              </div>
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
                answer={answer}
                filledCount={answer.length}
                word={currentWord.word}
              />
            </div>
            <div className="feedback" role={pronunciation.message ? "status" : undefined}>
              {pronunciation.message ?? "按顺序输入，写错可以用退格修改。"}
            </div>
            <div className="exam-action-row">
              <p>考试不能使用提示；拼完整后提交。</p>
              <div>
                <button
                  className="button button--secondary backspace-button"
                  disabled={answer.length === 0}
                  onClick={(event) => {
                    if (event.detail > 0) {
                      event.currentTarget.blur();
                    }
                    backspace();
                  }}
                  type="button"
                >
                  <BackspaceIcon />
                  退格
                </button>
                <button
                  className="button button--primary submit-button"
                  disabled={answer.length !== totalLetters}
                  onClick={submit}
                  type="button"
                >
                  <SubmitIcon />
                  提交这个词
                </button>
              </div>
            </div>
          </div>
        )}
        {!submitted ? (
          <div className="keyboard-zone">
            <TypingKeyboard onLetter={typeLetter} />
            <p>也可以使用实体键盘。</p>
          </div>
        ) : null}
        <p aria-live="polite" className="sr-only" role="status">
          {announcement}
        </p>
      </div>

      <ConfirmDialog
        description="本次成绩不会保存；已经考过的词会保留当前状态。"
        onClose={() => setExitOpen(false)}
        onPrimary={() => setExitOpen(false)}
        onSecondary={exitExam}
        open={exitOpen}
        primaryLabel="继续考试"
        secondaryLabel="退出考试"
        title="退出考试？"
      />
    </AppShell>
  );
}

function specificWrongSavePending(state: WrongSaveState): boolean {
  return state === "saving";
}

function ExamReveal({
  currentWord,
  answer,
  wasCorrect,
  wrongSaveState,
  savingResult,
  resultSaveError,
  isLastWord,
  nextDisabled,
  pronounced,
  onRetryWrong,
  onRetryResult,
  onNext,
  onExit,
}: {
  currentWord: {
    word: string;
    meaning: string;
    phonetic: string | null;
    examples: string[];
  };
  answer: string;
  wasCorrect: boolean;
  wrongSaveState: WrongSaveState;
  savingResult: boolean;
  resultSaveError: boolean;
  isLastWord: boolean;
  nextDisabled: boolean;
  pronounced: ReturnType<typeof usePronunciation>;
  onRetryWrong: () => void;
  onRetryResult: () => void;
  onNext: () => void;
  onExit: () => void;
}) {
  const wrongLetters = new Set(wrongLetterIndexes(answer, currentWord.word));
  return (
    <section aria-label="考试揭晓" className="reveal-panel exam-reveal">
      <header
        className={`reveal-feedback ${
          wasCorrect
            ? "reveal-feedback--correct"
            : "reveal-feedback--wrong"
        }`}
      >
        <span aria-hidden="true" className="reveal-feedback__icon">
          {wasCorrect ? <CheckIcon /> : <CrossIcon />}
        </span>
        <div>
          <h2 className="reveal-feedback__title">
            {wasCorrect ? "答对了" : "答错了"}
          </h2>
          <p className="reveal-feedback__note">
            {wasCorrect
              ? "拼写完全正确。"
              : wrongAnswerHint(answer, currentWord.word)}
          </p>
        </div>
      </header>
      {!wasCorrect ? (
        <p className="your-spelling">
          你写的是：
          <span
            aria-label={answer}
            className="your-spelling__letters"
          >
            {Array.from(answer).map((letter, index) => (
              <span
                aria-hidden="true"
                className={
                  wrongLetters.has(index) ? "is-different" : undefined
                }
                key={`${letter}-${index}`}
              >
                {letter}
              </span>
            ))}
          </span>
        </p>
      ) : null}
      <div className="reveal-answer">
        <p className="reveal-answer__label">正确拼写</p>
        <h1
          className={`reveal-word ${
            currentWord.word.length > 24 ? "reveal-word--long" : ""
          }`}
          lang="en"
        >
          {currentWord.word}
        </h1>
      </div>
      <p className="reveal-meaning">{currentWord.meaning}</p>
      {currentWord.phonetic ? (
        <p className="reveal-phonetic">{currentWord.phonetic}</p>
      ) : null}
      {currentWord.examples.length > 0 ? (
        <ul aria-label="例句" className="reveal-examples" lang="en">
          {currentWord.examples.map((sentence, index) => (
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

      {wrongSaveState === "saving" ? (
        <p className="saving-note" role="status">
          正在保存这个词的状态…
        </p>
      ) : null}
      {wrongSaveState === "error" ? (
        <div className="feedback feedback--error" role="alert">
          <strong>这个词的状态没有保存</strong>
          <button className="text-action" onClick={onRetryWrong} type="button">
            重试保存
          </button>
          <button className="text-action" onClick={onExit} type="button">
            退出考试
          </button>
        </div>
      ) : null}
      {resultSaveError ? (
        <div className="feedback feedback--error" role="alert">
          <strong>本次成绩没有保存</strong>
          <button
            className="text-action"
            disabled={savingResult}
            onClick={onRetryResult}
            type="button"
          >
            {savingResult ? "正在重试…" : "重试保存"}
          </button>
        </div>
      ) : null}

      <div className="reveal-actions">
        <button
          className="button button--primary reveal-next"
          disabled={nextDisabled}
          onClick={onNext}
          type="button"
        >
          {savingResult
            ? "正在保存…"
            : isLastWord
              ? wrongSaveState === "error"
                ? "保存并查看结果"
                : "查看结果"
              : "下一个词"}
        </button>
      </div>
    </section>
  );
}

export function ExamRouteFallback() {
  return (
    <AppShell exitLabel="退出考试" focusLabel="考试" focused>
      <div className="route-fallback">
        <p>正在准备考试…</p>
      </div>
    </AppShell>
  );
}
