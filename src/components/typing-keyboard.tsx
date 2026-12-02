"use client";

const KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
] as const;

export function TypingKeyboard({
  disabled = false,
  onLetter,
  wrongKey,
}: {
  disabled?: boolean;
  onLetter: (letter: string) => void;
  wrongKey?: string | null;
}) {
  return (
    <div aria-label="字母键盘" className="typing-keyboard" role="group">
      {KEYBOARD_ROWS.map((row, rowIndex) => (
        <div
          className={`keyboard-row keyboard-row--${rowIndex + 1}`}
          key={rowIndex}
        >
          {row.map((letter) => (
            <button
              aria-label={`输入字母 ${letter}`}
              className={`key-button ${
                letter === "F" || letter === "J" ? "key-button--home" : ""
              } ${wrongKey === letter ? "key-button--wrong" : ""}`.trim()}
              disabled={disabled}
              key={letter}
              onClick={() => onLetter(letter)}
              type="button"
            >
              {letter}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}
