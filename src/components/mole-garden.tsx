"use client";

import type { MoleSlot } from "@/lib/practice/mole";

interface MoleGardenProps {
  slots: ReadonlyArray<MoleSlot | null>;
  wrongHole: number | null;
  bonkHole: number | null;
  disabled?: boolean;
  onHit: (slot: MoleSlot) => void;
}

export function MoleGarden({
  slots,
  wrongHole,
  bonkHole,
  disabled = false,
  onHit,
}: MoleGardenProps) {
  return (
    <div className="mole-zone">
      <div aria-label="地鼠花园" className="mole-grid" role="group">
        {slots.map((slot, holeIndex) => {
          if (!slot) {
            return (
              <div
                aria-hidden="true"
                className="mole-hole-empty"
                key={holeIndex}
              >
                <span className="mole-mound" />
              </div>
            );
          }
          const isWrong = wrongHole === holeIndex;
          const isBonk = bonkHole === holeIndex;
          return (
            <button
              aria-label={`敲击字母 ${slot.letter}`}
              className={`mole-hole-btn ${
                isWrong ? "mole-hole-btn--wrong" : ""
              } ${isBonk ? "mole-hole-btn--bonk" : ""}`.trim()}
              data-mole-expected={slot.isExpected ? "true" : "false"}
              data-mole-letter={slot.letter}
              disabled={disabled}
              key={holeIndex}
              onClick={(event) => {
                if (event.detail > 0) {
                  event.currentTarget.blur();
                }
                onHit(slot);
              }}
              type="button"
            >
              <span aria-hidden="true" className="mole-mound" />
              <span aria-hidden="true" className="mole-character">
                <svg className="mole-character__svg" viewBox="0 0 64 46">
                  <path
                    d="M12 44 L14 20 A18 18 0 0 1 50 20 L52 44 Z"
                    fill={isWrong ? "#ea836e" : "#c79a6b"}
                    stroke="#17372b"
                    strokeWidth="2"
                  />
                  <circle cx="25" cy="18" fill="#17372b" r="2.3" />
                  <circle cx="39" cy="18" fill="#17372b" r="2.3" />
                  <ellipse cx="32" cy="23" fill="#ea836e" rx="3.8" ry="2.6" />
                </svg>
                <span className="mole-sign">{slot.letter}</span>
              </span>
            </button>
          );
        })}
      </div>
      <p>点中举着下一个字母的小地鼠，或直接敲实体键盘。</p>
    </div>
  );
}
