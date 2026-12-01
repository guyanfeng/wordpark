"use client";

import { useEffect, useRef, useState } from "react";

let desiredTitle: string | null = null;
let titleOwner: symbol | null = null;
let titleObserver: MutationObserver | null = null;

function applyDocumentTitle() {
  if (desiredTitle && document.title !== desiredTitle) {
    document.title = desiredTitle;
  }
}

function watchDocumentTitle() {
  if (titleObserver) {
    return;
  }
  titleObserver = new MutationObserver(applyDocumentTitle);
  titleObserver.observe(document.head, {
    characterData: true,
    childList: true,
    subtree: true,
  });
}

export function useDelayedFlag(active: boolean, delay = 3000): boolean {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const reset = window.setTimeout(() => setVisible(false), 0);
    if (!active) {
      return () => window.clearTimeout(reset);
    }
    const show = window.setTimeout(() => setVisible(true), delay);
    return () => {
      window.clearTimeout(reset);
      window.clearTimeout(show);
    };
  }, [active, delay]);

  return active && visible;
}

export function useDocumentTitle(title: string): void {
  useEffect(() => {
    const owner = Symbol("document-title");
    titleOwner = owner;
    desiredTitle = title;
    watchDocumentTitle();
    applyDocumentTitle();

    return () => {
      if (titleOwner !== owner) {
        return;
      }
      titleOwner = null;
      desiredTitle = null;
      titleObserver?.disconnect();
      titleObserver = null;
    };
  }, [title]);
}

export function useFocusOnMount<T extends HTMLElement>(
  ref: React.RefObject<T | null>,
): void {
  useEffect(() => {
    const target = ref.current;
    if (!target) {
      return;
    }
    target.focus({ preventScroll: true });
  }, [ref]);
}

export function useLatest<T>(value: T): React.MutableRefObject<T> {
  const ref = useRef(value);
  useEffect(() => {
    ref.current = value;
  }, [value]);
  return ref;
}
