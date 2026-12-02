"use client";

import { useEffect, useRef, useState } from "react";
import type { BalloonTarget } from "@/lib/practice/balloons";

export interface BalloonShotEvent {
  id: number;
  targetX: number;
  targetY: number;
  hit: boolean;
}

interface BalloonShooterProps {
  targets: readonly BalloonTarget[];
  poppedIds: ReadonlySet<string>;
  wrongBalloonId: string | null;
  lastShot: BalloonShotEvent | null;
  disabled?: boolean;
  onShoot: (target: BalloonTarget) => void;
}

function computeAimAngle(
  xPct: number,
  yPct: number,
  width: number,
  height: number,
): number {
  const dx = (xPct / 100 - 0.5) * width;
  const dy = (yPct / 100 - 0.88) * height;
  return (Math.atan2(dy, dx) * 180) / Math.PI;
}

export function BalloonShooter({
  targets,
  poppedIds,
  wrongBalloonId,
  lastShot,
  disabled = false,
  onShoot,
}: BalloonShooterProps) {
  const arenaRef = useRef<HTMLDivElement>(null);
  const [arenaSize, setArenaSize] = useState({ width: 960, height: 214 });
  const [hoverTarget, setHoverTarget] = useState<{ x: number; y: number } | null>(
    null,
  );
  const [endedShotId, setEndedShotId] = useState<number | null>(null);
  const [endedBurstId, setEndedBurstId] = useState<number | null>(null);
  const [endedRecoilId, setEndedRecoilId] = useState<number | null>(null);

  useEffect(() => {
    const element = arenaRef.current;
    if (!element) {
      return;
    }
    const updateSize = () => {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setArenaSize({ width: rect.width, height: rect.height });
      }
    };
    updateSize();
    if (typeof ResizeObserver === "undefined") {
      return;
    }
    const observer = new ResizeObserver(updateSize);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!lastShot) {
      return;
    }
    const shotId = lastShot.id;
    const shotTimer = window.setTimeout(() => setEndedShotId(shotId), 190);
    const burstTimer = window.setTimeout(() => setEndedBurstId(shotId), 300);
    const recoilTimer = window.setTimeout(() => setEndedRecoilId(shotId), 150);
    return () => {
      window.clearTimeout(shotTimer);
      window.clearTimeout(burstTimer);
      window.clearTimeout(recoilTimer);
    };
  }, [lastShot]);

  const activeShot =
    lastShot && endedShotId !== lastShot.id ? lastShot : null;
  const activeBurst =
    lastShot && endedBurstId !== lastShot.id ? lastShot : null;
  const recoiling = Boolean(lastShot && endedRecoilId !== lastShot.id);

  const aimPoint = activeShot
    ? { x: activeShot.targetX, y: activeShot.targetY }
    : hoverTarget ??
      (lastShot ? { x: lastShot.targetX, y: lastShot.targetY } : null);
  const aimAngle = aimPoint
    ? computeAimAngle(
        aimPoint.x,
        aimPoint.y,
        arenaSize.width,
        arenaSize.height,
      )
    : -90;

  return (
    <div className="balloon-zone">
      <div
        className={`balloon-arena ${
          targets.length >= 11 ? "balloon-arena--dense" : ""
        }`.trim()}
        ref={arenaRef}
      >
        <svg
          aria-hidden="true"
          className="balloon-arena__scene"
          preserveAspectRatio="none"
          viewBox="0 0 960 214"
        >
          <path
            d="M0 194 Q240 162 480 182 T960 190 L960 214 L0 214 Z"
            fill="#eaf1da"
          />
          <path
            d="M0 194 Q240 162 480 182 T960 190"
            fill="none"
            stroke="#c5dca5"
            strokeWidth="2"
          />
        </svg>

        <svg aria-hidden="true" className="balloon-arena__fx">
          {activeShot ? (
            <>
              <line
                className={`balloon-shot-line ${
                  activeShot.hit
                    ? "balloon-shot-line--hit"
                    : "balloon-shot-line--wrong"
                }`}
                x1="50%"
                x2={`${activeShot.targetX}%`}
                y1="88%"
                y2={`${activeShot.targetY}%`}
              />
              <circle
                className={`balloon-shot-orb ${
                  activeShot.hit
                    ? "balloon-shot-orb--hit"
                    : "balloon-shot-orb--wrong"
                }`}
                cx={`${activeShot.targetX}%`}
                cy={`${activeShot.targetY}%`}
                r="6"
              />
            </>
          ) : null}
          {activeBurst ? (
            <circle
              className={`balloon-burst-ring ${
                activeBurst.hit
                  ? "balloon-burst-ring--hit"
                  : "balloon-burst-ring--wrong"
              }`}
              cx={`${activeBurst.targetX}%`}
              cy={`${activeBurst.targetY}%`}
              key={activeBurst.id}
              r="24"
            />
          ) : null}
        </svg>

        <div
          aria-label="字母气球靶场"
          className="balloon-field"
          role="group"
        >
          {targets.map((target) => {
            if (poppedIds.has(target.id)) {
              return null;
            }
            const isWrong = wrongBalloonId === target.id;
            return (
              <button
                aria-label={`射击字母 ${target.letter}`}
                className={`balloon-target ${
                  isWrong ? "balloon-target--wrong" : ""
                }`.trim()}
                data-balloon-decoy={target.isDecoy ? "true" : "false"}
                data-balloon-letter={target.letter}
                disabled={disabled}
                key={target.id}
                onClick={(event) => {
                  if (event.detail > 0) {
                    event.currentTarget.blur();
                  }
                  onShoot(target);
                }}
                onFocus={() => setHoverTarget({ x: target.x, y: target.y })}
                onPointerEnter={() =>
                  setHoverTarget({ x: target.x, y: target.y })
                }
                onPointerLeave={() => setHoverTarget(null)}
                style={
                  {
                    left: `${target.x}%`,
                    top: `${target.y}%`,
                    "--float-delay": `${target.floatDelayMs}ms`,
                    "--float-duration": `${target.floatDurationMs}ms`,
                  } as React.CSSProperties
                }
                type="button"
              >
                <span
                  className={`balloon-target__body balloon-target--tone-${target.tone}`}
                >
                  <span className="balloon-target__letter">{target.letter}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div
          aria-hidden="true"
          className={`balloon-cannon ${
            recoiling ? "balloon-cannon--recoil" : ""
          }`.trim()}
        >
          <svg viewBox="0 0 80 60">
            <g
              className="balloon-cannon__barrel"
              style={{
                transform: `rotate(${aimAngle + 90}deg)`,
                transformOrigin: "40px 34px",
              }}
            >
              <rect
                fill="#1f6248"
                height="24"
                rx="5"
                stroke="#17372b"
                strokeWidth="1.6"
                width="12"
                x="34"
                y="6"
              />
              <rect
                fill="#347354"
                height="7"
                rx="3"
                stroke="#17372b"
                strokeWidth="1.4"
                width="18"
                x="31"
                y="3"
              />
            </g>
            <path
              d="M21 34 L59 34 L54 55 L26 55 Z"
              fill="#ea836e"
              stroke="#17372b"
              strokeWidth="1.6"
            />
            <rect
              fill="#f2c94c"
              height="8"
              rx="4"
              stroke="#17372b"
              strokeWidth="1.5"
              width="44"
              x="18"
              y="29"
            />
          </svg>
        </div>
      </div>
      <p>点击气球或敲实体键盘发射水炮，小心混入的干扰气球。</p>
    </div>
  );
}
