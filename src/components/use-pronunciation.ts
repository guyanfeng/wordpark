"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getAudioUrl } from "@/lib/catalog/api";

interface PronunciationState {
  hasAudio: boolean;
  isPlaying: boolean;
  message: string | null;
  play: () => Promise<void>;
}

interface AudioState {
  key: string;
  isPlaying: boolean;
  message: string | null;
}

export function usePronunciation({
  audioKey,
  autoPlayKey,
  soundEnabled,
}: {
  audioKey: string | null;
  autoPlayKey: string | null;
  soundEnabled: boolean;
}): PronunciationState {
  const audioUrl = getAudioUrl(audioKey);
  const stateKey = `${audioUrl ?? ""}|${autoPlayKey ?? ""}`;
  const [audioState, setAudioState] = useState<AudioState>({
    key: stateKey,
    isPlaying: false,
    message: null,
  });
  const isPlaying = audioState.key === stateKey && audioState.isPlaying;
  const message = audioState.key === stateKey ? audioState.message : null;
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const playbackRef = useRef(0);
  const autoPlayedRef = useRef<string | null>(null);

  const stopAudio = useCallback(() => {
    playbackRef.current += 1;
    const audio = audioRef.current;
    if (audio) {
      audio.onended = null;
      audio.onerror = null;
      audio.pause();
      audio.removeAttribute("src");
      audio.load();
    }
    audioRef.current = null;
  }, []);

  const playInternal = useCallback(
    async (automatic: boolean) => {
      if (!audioUrl) {
        return;
      }
      stopAudio();
      const token = playbackRef.current + 1;
      playbackRef.current = token;
      setAudioState({ key: stateKey, isPlaying: false, message: null });
      const audio = new Audio(audioUrl);
      audioRef.current = audio;
      audio.onended = () => {
        if (playbackRef.current === token) {
          setAudioState({ key: stateKey, isPlaying: false, message: null });
        }
      };
      audio.onerror = () => {
        if (playbackRef.current !== token) {
          return;
        }
        setAudioState({
          key: stateKey,
          isPlaying: false,
          message: automatic
            ? "没有自动播放？点“播放发音”听一次。"
            : "发音暂时无法播放，可以继续。",
        });
      };
      try {
        await audio.play();
        if (playbackRef.current === token) {
          setAudioState({ key: stateKey, isPlaying: true, message: null });
        }
      } catch {
        if (playbackRef.current !== token) {
          return;
        }
        setAudioState({
          key: stateKey,
          isPlaying: false,
          message: automatic
            ? "没有自动播放？点“播放发音”听一次。"
            : "发音暂时无法播放，可以继续。",
        });
      }
    },
    [audioUrl, stateKey, stopAudio],
  );

  const play = useCallback(async () => {
    await playInternal(false);
  }, [playInternal]);

  useEffect(() => {
    stopAudio();
  }, [audioUrl, stopAudio]);

  useEffect(() => {
    autoPlayedRef.current = null;
  }, [autoPlayKey]);

  useEffect(() => {
    if (!autoPlayKey || autoPlayedRef.current === autoPlayKey) {
      return;
    }
    autoPlayedRef.current = autoPlayKey;
    if (!soundEnabled || !audioUrl) {
      return;
    }
    const timer = window.setTimeout(() => {
      void playInternal(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [audioUrl, autoPlayKey, playInternal, soundEnabled]);

  useEffect(() => stopAudio, [stopAudio]);

  return {
    hasAudio: Boolean(audioUrl),
    isPlaying,
    message,
    play,
  };
}
