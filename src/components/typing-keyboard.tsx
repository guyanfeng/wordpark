"use client";

const LETTERS = Array.from({ length: 26 }, (_, index) =>
  String.fromCharCode(65 + index),
);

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
      {LETTERS.map((letter) => (
        <button
          aria-label={`输入字母 ${letter}`}
          className={`key-button ${
            wrongKey === letter ? "key-button--wrong" : ""
          }`}
          disabled={disabled}
          key={letter}
          onClick={() => onLetter(letter)}
          type="button"
        >
          {letter}
        </button>
      ))}
    </div>
  );
}
