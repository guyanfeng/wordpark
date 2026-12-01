"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useAppData } from "@/components/app-data-provider";
import {
  BackArrow,
  BrandMark,
  SoundOff,
  SoundOn,
} from "@/components/icons";

interface AppShellProps {
  children: ReactNode;
  fullBleed?: boolean;
  focused?: boolean;
  focusLabel?: string;
  exitLabel?: string;
  onExit?: (trigger: HTMLButtonElement) => void;
}

function navCurrent(pathname: string, href: string): boolean {
  if (href === "/") {
    return pathname === "/" || pathname.startsWith("/unit");
  }
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AppShell({
  children,
  fullBleed = false,
  focused = false,
  focusLabel,
  exitLabel = "退出",
  onExit,
}: AppShellProps) {
  const pathname = usePathname();
  const { progress, errors, toggleSound } = useAppData();
  const soundEnabled = progress?.settings.soundEnabled ?? true;
  const soundAvailable = Boolean(progress);
  const headerClass = focused
    ? "app-header__inner app-header__inner--focused"
    : "app-header__inner";
  const headerPageClass = fullBleed
    ? "app-header app-header--overlay nav"
    : "app-header nav";

  return (
    <>
      <header className={headerPageClass}>
        <div className={`wrap ${headerClass}`}>
          <a
            aria-label="跳到主要内容 Skip to content"
            className="skip-link"
            href="#main-content"
          >
            跳到主要内容
          </a>
          {focused ? (
            <>
              <button
                className="focus-exit"
                onClick={(event) => onExit?.(event.currentTarget)}
                type="button"
              >
                <BackArrow />
                <span>{exitLabel}</span>
              </button>
              <p className="focus-title">{focusLabel}</p>
            </>
          ) : (
            <>
              <Link
                aria-label="WordPark 单词公园首页"
                className="brand"
                href="/"
              >
                <BrandMark className="brand__mark" />
                <span className="brand__name">WordPark</span>
              </Link>
              <nav aria-label="主要导航" className="app-nav">
                {[
                  { href: "/", label: "单元" },
                  { href: "/park", label: "小公园" },
                  { href: "/words", label: "词库" },
                ].map((item) => (
                  <Link
                    aria-current={
                      navCurrent(pathname, item.href) ? "page" : undefined
                    }
                    className="app-nav__link"
                    href={item.href}
                    key={item.href}
                  >
                    {item.label}
                  </Link>
                ))}
              </nav>
            </>
          )}
          <button
            aria-label={
              soundAvailable
                ? soundEnabled
                  ? "关闭声音"
                  : "打开声音"
                : "声音状态不可用"
            }
            aria-pressed={soundAvailable ? soundEnabled : undefined}
            className="sound-control"
            disabled={!soundAvailable}
            onClick={() => void toggleSound()}
            type="button"
          >
            {soundEnabled ? <SoundOn /> : <SoundOff />}
            <span>
              {soundAvailable ? (soundEnabled ? "声音开" : "声音关") : "声音"}
            </span>
          </button>
        </div>
        {errors.progress ? (
          <ProgressErrorBar message={errors.progress} />
        ) : null}
        {errors.sound ? (
          <p className="app-banner app-banner--note" role="status">
            {errors.sound}
          </p>
        ) : null}
      </header>
      <main
        className={`page-main${fullBleed ? " page-main--full" : ""}`}
        id="main-content"
      >
        {children}
      </main>
    </>
  );
}

function ProgressErrorBar({ message }: { message: string }) {
  const { retryProgress, progressLoading } = useAppData();
  return (
    <div className="app-banner" role="alert">
      <span>{message || "本机练习记录没有读出来"}</span>
      <button
        className="button button--small button--secondary"
        disabled={progressLoading}
        onClick={() => void retryProgress()}
        type="button"
      >
        {progressLoading ? "正在重试…" : "重试"}
      </button>
    </div>
  );
}
