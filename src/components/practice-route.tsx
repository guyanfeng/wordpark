"use client";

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
import {
  BalloonShooter,
  type BalloonShotEvent,
} from "@/components/balloon-shooter";
import { ConfirmDialog } from "@/components/modal";
import { MoleGarden } from "@/components/mole-garden";
import { ErrorPanel } from "@/components/page-states";
import { PathGrid } from "@/components/path-grid";
import { PetalGuess } from "@/components/petal-guess";
import { TypingKeyboard } from "@/components/typing-keyboard";
import { usePronunciation } from "@/components/use-pronunciation";
import { useRoundBackGuard } from "@/components/use-round-back-guard";
import { WordRack } from "@/components/word-rack";
import {
  CheckIcon,
  DroopIcon,
  HintIcon,
  ReplayIcon,
  SoundOn,
} from "@/components/icons";
import { useDocumentTitle } from "@/components/hooks";
import type { CatalogUnit } from "@/lib/catalog/types";
import {
  buildBalloonTargets,
  type BalloonTarget,
} from "@/lib/practice/balloons";
import { buildMoleWave, type MoleSlot } from "@/lib/practice/mole";
import { buildPathBoard, type PathCell } from "@/lib/practice/path-grid";
import {
  findLetterIndexes,
  nextUnrevealedLetter,
  PETAL_MAX_MISTAKES,
} from "@/lib/practice/petal";
import type { PracticeStyle } from "@/lib/session/active";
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
  const [poppedBalloonIds, setPoppedBalloonIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [wrongBalloonId, setWrongBalloonId] = useState<string | null>(null);
  const [lastShot, setLastShot] = useState<BalloonShotEvent | null>(null);
  const [moleWrongHole, setMoleWrongHole] = useState<number | null>(null);
  const [moleBonkHole, setMoleBonkHole] = useState<number | null>(null);
  const [pathWrongKey, setPathWrongKey] = useState<string | null>(null);
  const [petalHitLetters, setPetalHitLetters] = useState<Set<string>>(
    () => new Set(),
  );
  const [petalMissLetters, setPetalMissLetters] = useState<Set<string>>(
    () => new Set(),
  );
  const [petalRevealed, setPetalRevealed] = useState<Set<number>>(
    () => new Set(),
  );
  const [petalWrongMessage, setPetalWrongMessage] = useState<string | null>(
    null,
  );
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
  const poppedBalloonIdsRef = useRef<Set<string>>(new Set());
  const shotSeqRef = useRef(0);
  const petalHitRef = useRef<Set<string>>(new Set());
  const petalMissRef = useRef<Set<string>>(new Set());
  const petalRevealedRef = useRef<Set<number>>(new Set());
  const promptRef = useRef<HTMLHeadingElement>(null);
  const wrongKeyTimerRef = useRef<number | null>(null);
  const wrongBalloonTimerRef = useRef<number | null>(null);
  const moleWrongTimerRef = useRef<number | null>(null);
  const moleBonkTimerRef = useRef<number | null>(null);
  const pathWrongTimerRef = useRef<number | null>(null);
  const latestSnapshotRef = useRef<ProgressSnapshot | null>(progress);

  const unit =
    catalog?.units.find((candidate) => candidate.id === session?.unitId) ??
    null;
  const currentWord = session?.words[wordIndex] ?? null;
  const practiceStyle: PracticeStyle = session?.style ?? "keyboard";
  const balloonTargets = useMemo(
    () =>
      practiceStyle === "balloon" && currentWord
        ? buildBalloonTargets(currentWord.word)
        : [],
    [currentWord, practiceStyle],
  );
  const moleSlots = useMemo(
    () =>
      practiceStyle === "mole" && currentWord
        ? buildMoleWave(currentWord.word, filled)
        : [],
    [currentWord, filled, practiceStyle],
  );
  const pathBoard = useMemo(
    () =>
      practiceStyle === "path" && currentWord
        ? buildPathBoard(currentWord.word)
        : null,
    [currentWord, practiceStyle],
  );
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
      if (wrongBalloonTimerRef.current) {
        window.clearTimeout(wrongBalloonTimerRef.current);
      }
      if (moleWrongTimerRef.current) {
        window.clearTimeout(moleWrongTimerRef.current);
      }
      if (moleBonkTimerRef.current) {
        window.clearTimeout(moleBonkTimerRef.current);
      }
      if (pathWrongTimerRef.current) {
        window.clearTimeout(pathWrongTimerRef.current);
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

  const triggerShot = useCallback(
    (targetX: number, targetY: number, hit: boolean) => {
      shotSeqRef.current += 1;
      setLastShot({
        id: shotSeqRef.current,
        targetX,
        targetY,
        hit,
      });
    },
    [],
  );

  const flashWrongBalloon = useCallback((id: string) => {
    setWrongBalloonId(id);
    if (wrongBalloonTimerRef.current) {
      window.clearTimeout(wrongBalloonTimerRef.current);
    }
    wrongBalloonTimerRef.current = window.setTimeout(() => {
      setWrongBalloonId(null);
    }, 360);
  }, []);

  const flashMoleHole = useCallback(
    (kind: "wrong" | "bonk", holeIndex: number) => {
      if (kind === "wrong") {
        setMoleWrongHole(holeIndex);
        if (moleWrongTimerRef.current) {
          window.clearTimeout(moleWrongTimerRef.current);
        }
        moleWrongTimerRef.current = window.setTimeout(() => {
          setMoleWrongHole(null);
        }, 320);
      } else {
        setMoleBonkHole(holeIndex);
        if (moleBonkTimerRef.current) {
          window.clearTimeout(moleBonkTimerRef.current);
        }
        moleBonkTimerRef.current = window.setTimeout(() => {
          setMoleBonkHole(null);
        }, 160);
      }
    },
    [],
  );

  const flashWrongPath = useCallback((cellKey: string) => {
    setPathWrongKey(cellKey);
    if (pathWrongTimerRef.current) {
      window.clearTimeout(pathWrongTimerRef.current);
    }
    pathWrongTimerRef.current = window.setTimeout(() => {
      setPathWrongKey(null);
    }, 340);
  }, []);

  const recordWrongAttempt = useCallback(
    (rawLetter: string, notice?: string) => {
      hadMistakeRef.current = true;
      setHadMistake(true);
      mistakeCountRef.current += 1;
      setMistakeCount(mistakeCountRef.current);
      setFeedback("wrong");
      setWrongKey(rawLetter.toUpperCase());
      setAnnouncement(
        notice ?? `第 ${filledRef.current + 1} 个字母不对，再试一次`,
      );
      playSfx("wrong");
      if (wrongKeyTimerRef.current) {
        window.clearTimeout(wrongKeyTimerRef.current);
      }
      wrongKeyTimerRef.current = window.setTimeout(
        () => setWrongKey(null),
        180,
      );
    },
    [],
  );

  const acceptLetter = useCallback(
    (rawLetter: string): "correct" | "wrong" | "ignored" => {
      if (
        !currentWord ||
        revealedRef.current ||
        savingRef.current ||
        exitOpen ||
        saveError
      ) {
        return "ignored";
      }
      const letters = Array.from(currentWord.word).filter((char) =>
        /[A-Za-z]/.test(char),
      );
      const expected = letters[filledRef.current];
      if (rawLetter.toLowerCase() !== expected?.toLowerCase()) {
        recordWrongAttempt(rawLetter);
        return "wrong";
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
      return "correct";
    },
    [
      completeWord,
      currentWord,
      exitOpen,
      recordWrongAttempt,
      saveError,
      totalLetters,
    ],
  );

  const shootBalloon = useCallback(
    (target: BalloonTarget) => {
      if (poppedBalloonIdsRef.current.has(target.id)) {
        return;
      }
      const result = acceptLetter(target.letter);
      if (result === "ignored") {
        return;
      }
      if (result === "correct") {
        const nextPopped = new Set(poppedBalloonIdsRef.current);
        nextPopped.add(target.id);
        poppedBalloonIdsRef.current = nextPopped;
        setPoppedBalloonIds(nextPopped);
        triggerShot(target.x, target.y, true);
      } else {
        flashWrongBalloon(target.id);
        triggerShot(target.x, target.y, false);
      }
    },
    [acceptLetter, flashWrongBalloon, triggerShot],
  );

  const hitMole = useCallback(
    (slot: MoleSlot) => {
      const result = acceptLetter(slot.letter);
      if (result === "ignored") {
        return;
      }
      flashMoleHole(result === "correct" ? "bonk" : "wrong", slot.holeIndex);
    },
    [acceptLetter, flashMoleHole],
  );

  const stepPathCell = useCallback(
    (cell: PathCell) => {
      if (
        !currentWord ||
        revealedRef.current ||
        savingRef.current ||
        exitOpen ||
        saveError
      ) {
        return;
      }
      if (cell.stepIndex >= 0 && cell.stepIndex < filledRef.current) {
        return;
      }
      if (cell.stepIndex === filledRef.current) {
        acceptLetter(cell.letter);
        return;
      }
      flashWrongPath(`${cell.row}-${cell.col}`);
      recordWrongAttempt(
        cell.letter,
        filledRef.current === 0
          ? "请从发光起点开始连线"
          : "请点击相邻的下一个字母石板",
      );
    },
    [
      acceptLetter,
      currentWord,
      exitOpen,
      flashWrongPath,
      recordWrongAttempt,
      saveError,
    ],
  );

  const guessPetalLetter = useCallback(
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
      const upper = rawLetter.toUpperCase();
      if (!/^[A-Z]$/.test(upper)) {
        return;
      }
      if (petalHitRef.current.has(upper) || petalMissRef.current.has(upper)) {
        setAnnouncement(`字母 ${upper} 已经猜过了`);
        return;
      }
      const indexes = findLetterIndexes(currentWord.word, upper);
      if (indexes.length > 0) {
        const nextHit = new Set(petalHitRef.current);
        nextHit.add(upper);
        petalHitRef.current = nextHit;
        setPetalHitLetters(nextHit);

        const nextRevealed = new Set(petalRevealedRef.current);
        for (const index of indexes) {
          nextRevealed.add(index);
        }
        petalRevealedRef.current = nextRevealed;
        setPetalRevealed(nextRevealed);
        setFeedback(null);
        setWrongKey(null);
        setPetalWrongMessage(null);
        setAnnouncement(`猜中字母 ${upper}，翻开 ${indexes.length} 格`);
        playSfx("correct");
        if (nextRevealed.size === totalLetters) {
          void completeWord();
        }
        return;
      }

      const nextMiss = new Set(petalMissRef.current);
      nextMiss.add(upper);
      petalMissRef.current = nextMiss;
      setPetalMissLetters(nextMiss);
      setPetalWrongMessage(`词里没有字母 ${upper}，再试试别的字母。`);
      recordWrongAttempt(upper, `词里没有字母 ${upper}`);
    },
    [completeWord, currentWord, exitOpen, recordWrongAttempt, saveError, totalLetters],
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
    poppedBalloonIdsRef.current = new Set();
    petalHitRef.current = new Set();
    petalMissRef.current = new Set();
    petalRevealedRef.current = new Set();
    if (wrongBalloonTimerRef.current) {
      window.clearTimeout(wrongBalloonTimerRef.current);
      wrongBalloonTimerRef.current = null;
    }
    if (moleWrongTimerRef.current) {
      window.clearTimeout(moleWrongTimerRef.current);
      moleWrongTimerRef.current = null;
    }
    if (moleBonkTimerRef.current) {
      window.clearTimeout(moleBonkTimerRef.current);
      moleBonkTimerRef.current = null;
    }
    if (pathWrongTimerRef.current) {
      window.clearTimeout(pathWrongTimerRef.current);
      pathWrongTimerRef.current = null;
    }
    setWordIndex(nextIndex);
    setFilled(0);
    setHadMistake(false);
    setFeedback(null);
    setWrongKey(null);
    setPoppedBalloonIds(new Set());
    setWrongBalloonId(null);
    setLastShot(null);
    setMoleWrongHole(null);
    setMoleBonkHole(null);
    setPathWrongKey(null);
    setPetalHitLetters(new Set());
    setPetalMissLetters(new Set());
    setPetalRevealed(new Set());
    setPetalWrongMessage(null);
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
          !target.classList.contains("petal-key") &&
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
      const upper = match[0].toUpperCase();
      if (practiceStyle === "balloon") {
        const unpopped = balloonTargets.filter(
          (candidate) =>
            !poppedBalloonIdsRef.current.has(candidate.id) &&
            candidate.letter === upper,
        );
        const preferred =
          unpopped.find((candidate) => !candidate.isDecoy) ?? unpopped[0];
        if (preferred) {
          shootBalloon(preferred);
        } else {
          acceptLetter(match[0]);
        }
        return;
      }
      if (practiceStyle === "mole") {
        const activeMole =
          moleSlots.find(
            (slot): slot is MoleSlot =>
              slot !== null && slot.letter === upper && slot.isExpected,
          ) ??
          moleSlots.find(
            (slot): slot is MoleSlot => slot !== null && slot.letter === upper,
          );
        if (activeMole) {
          hitMole(activeMole);
        } else {
          acceptLetter(match[0]);
        }
        return;
      }
      if (practiceStyle === "path" && pathBoard) {
        const expectedCell = pathBoard.cells.find(
          (cell) => cell.stepIndex === filledRef.current,
        );
        if (expectedCell && expectedCell.letter === upper) {
          acceptLetter(match[0]);
        } else {
          const wrongCell = pathBoard.cells.find(
            (cell) =>
              cell.letter === upper && cell.stepIndex !== filledRef.current,
          );
          if (wrongCell) {
            flashWrongPath(`${wrongCell.row}-${wrongCell.col}`);
          }
          recordWrongAttempt(match[0]);
        }
        return;
      }
      if (practiceStyle === "petal") {
        guessPetalLetter(match[0]);
        return;
      }
      acceptLetter(match[0]);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    acceptLetter,
    balloonTargets,
    completeWord,
    exitOpen,
    flashWrongPath,
    guessPetalLetter,
    hitMole,
    isSaving,
    moleSlots,
    nextWord,
    pathBoard,
    practiceStyle,
    recordWrongAttempt,
    revealed,
    saveError,
    session,
    shootBalloon,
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
    if (practiceStyle === "petal") {
      const hintLetter = nextUnrevealedLetter(
        currentWord.word,
        petalRevealedRef.current,
      );
      if (!hintLetter) {
        return;
      }
      const indexes = findLetterIndexes(currentWord.word, hintLetter);
      const nextHit = new Set(petalHitRef.current);
      nextHit.add(hintLetter);
      petalHitRef.current = nextHit;
      setPetalHitLetters(nextHit);

      const nextRevealed = new Set(petalRevealedRef.current);
      for (const index of indexes) {
        nextRevealed.add(index);
      }
      petalRevealedRef.current = nextRevealed;
      setPetalRevealed(nextRevealed);
      setHintsLeft((count) => count - 1);
      hintCountRef.current += 1;
      setFeedback(null);
      setWrongKey(null);
      setPetalWrongMessage(null);
      setAnnouncement(`已提示字母 ${hintLetter}`);
      playSfx("correct");
      if (nextRevealed.size === totalLetters) {
        void completeWord();
      }
      return;
    }
    const letters = Array.from(currentWord.word).filter((char) =>
      /[A-Za-z]/.test(char),
    );
    const expectedLetter = letters[filledRef.current]?.toUpperCase();
    if (practiceStyle === "balloon" && expectedLetter) {
      const target =
        balloonTargets.find(
          (candidate) =>
            !poppedBalloonIdsRef.current.has(candidate.id) &&
            !candidate.isDecoy &&
            candidate.letter === expectedLetter,
        ) ??
        balloonTargets.find(
          (candidate) =>
            !poppedBalloonIdsRef.current.has(candidate.id) &&
            candidate.letter === expectedLetter,
        );
      if (target) {
        const nextPopped = new Set(poppedBalloonIdsRef.current);
        nextPopped.add(target.id);
        poppedBalloonIdsRef.current = nextPopped;
        setPoppedBalloonIds(nextPopped);
        triggerShot(target.x, target.y, true);
      }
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
  }, [
    balloonTargets,
    completeWord,
    currentWord,
    exitOpen,
    hintsLeft,
    practiceStyle,
    saveError,
    totalLetters,
    triggerShot,
  ]);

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

  const petalsLeft = Math.max(0, PETAL_MAX_MISTAKES - petalMissLetters.size);
  const promptLabel =
    practiceStyle === "balloon"
      ? "气球水炮 · 看中文射字母"
      : practiceStyle === "mole"
        ? "地鼠花园 · 看中文敲字母"
        : practiceStyle === "path"
          ? "花径寻词 · 看中文连石板"
          : practiceStyle === "petal"
            ? "花瓣猜词 · 猜字母亮全词"
            : "看中文，拼英文";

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
              <p className="prompt-label">{promptLabel}</p>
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
                filledCount={
                  practiceStyle === "petal" ? petalRevealed.size : filled
                }
                revealedIndexes={
                  practiceStyle === "petal" ? petalRevealed : undefined
                }
                word={currentWord.word}
                wrongCurrent={
                  practiceStyle !== "petal" && feedback === "wrong"
                }
              />
            </div>
            <Feedback
              audioMessage={!revealed ? pronunciation.message : null}
              isSaving={isSaving}
              onRetry={() => void completeWord()}
              practiceStyle={practiceStyle}
              saveError={saveError}
              wrong={feedback === "wrong"}
              wrongMessage={
                practiceStyle === "petal" ? petalWrongMessage : null
              }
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
          practiceStyle === "balloon" ? (
            <BalloonShooter
              disabled={isSaving || saveError}
              lastShot={lastShot}
              onShoot={shootBalloon}
              poppedIds={poppedBalloonIds}
              targets={balloonTargets}
              wrongBalloonId={wrongBalloonId}
            />
          ) : practiceStyle === "mole" ? (
            <MoleGarden
              bonkHole={moleBonkHole}
              disabled={isSaving || saveError}
              onHit={hitMole}
              slots={moleSlots}
              wrongHole={moleWrongHole}
            />
          ) : practiceStyle === "path" && pathBoard ? (
            <PathGrid
              board={pathBoard}
              disabled={isSaving || saveError}
              filledCount={filled}
              onStep={stepPathCell}
              wrongCellKey={pathWrongKey}
            />
          ) : practiceStyle === "petal" ? (
            <PetalGuess
              disabled={isSaving || saveError}
              hitLetters={petalHitLetters}
              missLetters={petalMissLetters}
              onGuess={guessPetalLetter}
              petalsLeft={petalsLeft}
              wrongKey={wrongKey}
            />
          ) : (
            <div className="keyboard-zone">
              <TypingKeyboard
                disabled={isSaving || saveError}
                onLetter={acceptLetter}
                wrongKey={wrongKey}
              />
              <p>也可以使用实体键盘。</p>
            </div>
          )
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

const IDLE_FEEDBACK_BY_STYLE: Record<PracticeStyle, string> = {
  keyboard: "按顺序拼写，答对一个字母，花盆里就长出一颗芽。",
  balloon: "点击或敲键盘射击气球，按顺序拼出这个词。",
  mole: "点中举着下一个字母的小地鼠，按顺序拼出这个词。",
  path: "从发光起点开始，沿上下左右相邻石板拼出这个词。",
  petal: "不用按顺序，猜中任意字母就能把相同位置一起翻开。",
};

function Feedback({
  wrong,
  wrongMessage,
  saveError,
  isSaving,
  audioMessage,
  practiceStyle,
  onRetry,
}: {
  wrong: boolean;
  wrongMessage: string | null;
  saveError: boolean;
  isSaving: boolean;
  audioMessage: string | null;
  practiceStyle: PracticeStyle;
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
        {wrongMessage ?? "这个字母不对，再试一次。"}
      </div>
    );
  }
  if (audioMessage) {
    return (
      <div className="feedback" role="status">
        {audioMessage}
      </div>
    );
  }
  return <div className="feedback">{IDLE_FEEDBACK_BY_STYLE[practiceStyle]}</div>;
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
