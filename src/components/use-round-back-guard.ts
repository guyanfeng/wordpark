"use client";

import { useEffect, useRef } from "react";

export function useRoundBackGuard(
  enabled: boolean,
  onBack: () => void,
): void {
  const callbackRef = useRef(onBack);

  useEffect(() => {
    callbackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const state = {
      ...(typeof window.history.state === "object" &&
      window.history.state !== null
        ? window.history.state
        : {}),
      wordparkRoundGuard: true,
    };
    window.history.pushState(state, "", window.location.href);

    const onPopState = () => {
      window.history.pushState(state, "", window.location.href);
      callbackRef.current();
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [enabled]);
}
