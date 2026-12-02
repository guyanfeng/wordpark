"use client";

interface WordRackProps {
  word: string;
  filledCount: number;
  answer?: string;
  revealed?: boolean;
  wrongCurrent?: boolean;
  revealedIndexes?: ReadonlySet<number>;
}

interface RackChar {
  char: string;
  letterIndex: number;
}

function isLetter(char: string): boolean {
  return /[A-Za-z]/.test(char);
}

export function splitWordLines(word: string): RackChar[][] {
  const chars = Array.from(word);
  const totalLetters = chars.filter(isLetter).length;
  if (totalLetters <= 20) {
    let letterIndex = 0;
    return [
      chars.map((char) => ({
        char,
        letterIndex: isLetter(char) ? letterIndex++ : -1,
      })),
    ];
  }

  let letterCount = 0;
  let hardBreak = chars.length;
  let preferredBreak = -1;
  const minimumFirstLine = totalLetters - 20;

  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    if (isLetter(char)) {
      letterCount += 1;
      if (letterCount === 20) {
        hardBreak = index + 1;
        let cursor = hardBreak;
        while (cursor < chars.length && !isLetter(chars[cursor])) {
          hardBreak += 1;
          cursor += 1;
        }
      }
    } else if (
      (char === " " || char === "-") &&
      letterCount >= minimumFirstLine &&
      letterCount <= 20 &&
      index + 1 < chars.length
    ) {
      preferredBreak = index + 1;
    }
  }

  const breakAt =
    preferredBreak > 0 && preferredBreak < chars.length
      ? preferredBreak
      : hardBreak;
  const toRack = (line: string[], offset: number): RackChar[] => {
    let letterIndex = offset;
    return line.map((char) => ({
      char,
      letterIndex: isLetter(char) ? letterIndex++ : -1,
    }));
  };
  const firstOffset = 0;
  const first = toRack(chars.slice(0, breakAt), firstOffset);
  const secondOffset = first.filter((char) => char.letterIndex >= 0).length;
  const second = toRack(chars.slice(breakAt), secondOffset);
  return [first, second];
}

export function WordRack({
  word,
  filledCount,
  answer = "",
  revealed = false,
  wrongCurrent = false,
  revealedIndexes,
}: WordRackProps) {
  const lines = splitWordLines(word);
  const totalLetters = Array.from(word).filter(isLetter).length;
  const filled = revealedIndexes
    ? Math.min(revealedIndexes.size, totalLetters)
    : Math.min(filledCount, totalLetters);
  const currentIndex =
    revealedIndexes || filled >= totalLetters ? -1 : filled;

  return (
    <div
      aria-label={`共 ${totalLetters} 个字母，已填 ${filled} 个`}
      className="word-rack"
      role="img"
      style={
        { "--letter-count": totalLetters } as React.CSSProperties
      }
    >
      {lines.map((line, lineIndex) => (
        <div
          className={`word-line ${
            lineIndex > 0 ? "word-line--continuation" : ""
          }`}
          key={lineIndex}
        >
          {lineIndex > 0 ? (
            <span aria-hidden="true" className="continuation-mark">
              ↳
            </span>
          ) : null}
          {line.map((item, itemIndex) => {
            if (!isLetter(item.char)) {
              const className =
                item.char === " "
                  ? "word-separator word-separator--space"
                  : item.char === "-"
                    ? "word-separator word-separator--hyphen"
                    : "word-separator word-separator--apostrophe";
              return (
                <span
                  aria-hidden="true"
                  className={className}
                  key={`${lineIndex}-${itemIndex}`}
                >
                  {item.char === " " ? "" : item.char}
                </span>
              );
            }
            const isCellFilled = revealedIndexes
              ? revealedIndexes.has(item.letterIndex)
              : item.letterIndex < filled;
            const value = revealed
              ? item.char
              : answer
                ? answer[item.letterIndex] ?? ""
                : isCellFilled
                  ? item.char
                  : "";
            const isCurrent = item.letterIndex === currentIndex;
            const classes = [
              "letter-cell",
              isCellFilled ? "letter-cell--filled" : "",
              isCurrent ? "letter-cell--current" : "",
              isCurrent && wrongCurrent ? "letter-cell--wrong" : "",
            ]
              .filter(Boolean)
              .join(" ");
            return (
              <span
                aria-hidden="true"
                className={classes}
                key={`${lineIndex}-${itemIndex}`}
              >
                {isCurrent ? <span className="letter-marker" /> : null}
                <span className="letter-cell__value">{value}</span>
              </span>
            );
          })}
        </div>
      ))}
    </div>
  );
}
