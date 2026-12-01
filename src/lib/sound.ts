export type SfxName = "correct" | "wrong" | "complete";

const SFX_URLS: Record<SfxName, string> = {
  correct: "/assets/sfx/sfx-correct.mp3",
  wrong: "/assets/sfx/sfx-wrong.mp3",
  complete: "/assets/sfx/sfx-complete.mp3",
};

let muted = false;
const audioBySfx = new Map<SfxName, HTMLAudioElement>();

function getAudio(name: SfxName): HTMLAudioElement | null {
  if (typeof Audio === "undefined") {
    return null;
  }

  const existing = audioBySfx.get(name);
  if (existing) {
    return existing;
  }

  try {
    const audio = new Audio(SFX_URLS[name]);
    audio.preload = "auto";
    audioBySfx.set(name, audio);
    return audio;
  } catch {
    return null;
  }
}

export function preloadSfx(): void {
  if (typeof window === "undefined") {
    return;
  }
  for (const name of Object.keys(SFX_URLS) as SfxName[]) {
    try {
      getAudio(name)?.load();
    } catch {
      // Sound is an enhancement; failures must not interrupt practice.
    }
  }
}

export function setSfxMuted(nextMuted: boolean): void {
  muted = nextMuted;
}

export function isSfxMuted(): boolean {
  return muted;
}

export function playSfx(name: SfxName): void {
  if (muted) {
    return;
  }

  try {
    const audio = getAudio(name);
    if (!audio) {
      return;
    }
    audio.currentTime = 0;
    const played = audio.play();
    if (played && typeof played.catch === "function") {
      played.catch(() => {});
    }
  } catch {
    // Browsers may reject playback before a user gesture or when files fail.
  }
}
