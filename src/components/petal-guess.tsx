"use client";

import {
  PETAL_KEYBOARD_ROWS,
  PETAL_MAX_MISTAKES,
} from "@/lib/practice/petal";

interface PetalGuessProps {
  hitLetters: ReadonlySet<string>;
  missLetters: ReadonlySet<string>;
  petalsLeft: number;
  wrongKey: string | null;
  disabled?: boolean;
  onGuess: (letter: string) => void;
}

export function PetalGuess({
  hitLetters,
  missLetters,
  petalsLeft,
  wrongKey,
  disabled = false,
  onGuess,
}: PetalGuessProps) {
  return (
    <div className="petal-zone">
      <div className="petal-zone__body">
        <div aria-hidden="true" className="petal-flower-card">
          <svg className="petal-flower-card__svg" viewBox="0 0 110 112">
            <path
              d="M55 54 L55 104"
              stroke="#347354"
              strokeLinecap="round"
              strokeWidth="4.5"
            />
            <path
              d="M55 88 Q37 74 30 88 Q43 96 55 88 Z"
              fill="#c5dca5"
              stroke="#347354"
              strokeWidth="1.5"
            />
            {Array.from({ length: PETAL_MAX_MISTAKES }, (_, index) => {
              const deg = index * 60 - 90;
              const rad = (deg * Math.PI) / 180;
              const cx = 55 + Math.cos(rad) * 24;
              const cy = 44 + Math.sin(rad) * 24;
              const alive = index < petalsLeft;
              return (
                <ellipse
                  cx={cx}
                  cy={cy}
                  fill={alive ? "#f8e8a4" : "none"}
                  key={index}
                  rx="13"
                  ry="9.5"
                  stroke={alive ? "#17372b" : "#bdb59f"}
                  strokeDasharray={alive ? undefined : "3 3"}
                  strokeWidth="1.5"
                  transform={`rotate(${index * 60}, ${cx}, ${cy})`}
                />
              );
            })}
            <circle
              cx="55"
              cy="44"
              fill="#ea836e"
              r="11.5"
              stroke="#17372b"
              strokeWidth="1.6"
            />
          </svg>
          <p className="petal-flower-card__label">
            剩余 {petalsLeft} / {PETAL_MAX_MISTAKES} 片花瓣
          </p>
        </div>

        <div
          aria-label="花瓣猜词键盘"
          className="petal-keyboard"
          role="group"
        >
          {PETAL_KEYBOARD_ROWS.map((row, rowIndex) => (
            <div
              className={`petal-keyboard-row petal-keyboard-row--${rowIndex + 1}`}
              key={rowIndex}
            >
              {row.map((letter) => {
                const isHit = hitLetters.has(letter);
                const isMiss = missLetters.has(letter);
                const isWrong = wrongKey === letter;
                return (
                  <button
                    aria-label={`猜字母 ${letter}`}
                    className={`petal-key ${
                      letter === "F" || letter === "J"
                        ? "key-button--home"
                        : ""
                    } ${isHit ? "petal-key--hit" : ""} ${
                      isMiss ? "petal-key--miss" : ""
                    } ${isWrong ? "petal-key--wrong" : ""}`.trim()}
                    data-petal-letter={letter}
                    disabled={disabled || isHit || isMiss}
                    key={letter}
                    onClick={(event) => {
                      if (event.detail > 0) {
                        event.currentTarget.blur();
                      }
                      onGuess(letter);
                    }}
                    type="button"
                  >
                    {letter}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>
      <p>不用按顺序，猜中一个字母会把词里相同位置一起翻开（也可用键盘）。</p>
    </div>
  );
}
