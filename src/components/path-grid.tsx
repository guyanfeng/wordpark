"use client";

import type { PathBoard, PathCell } from "@/lib/practice/path-grid";

interface PathGridProps {
  board: PathBoard;
  filledCount: number;
  wrongCellKey: string | null;
  disabled?: boolean;
  onStep: (cell: PathCell) => void;
}

export function PathGrid({
  board,
  filledCount,
  wrongCellKey,
  disabled = false,
  onStep,
}: PathGridProps) {
  const vinePoints =
    filledCount >= 2
      ? board.pathOrder
          .slice(0, filledCount)
          .map((coord) => `${coord.col * 100 + 50},${coord.row * 100 + 50}`)
          .join(" ")
      : "";

  return (
    <div className="path-zone">
      <div
        className="path-board"
        style={
          {
            "--path-cols": board.cols,
            "--path-rows": board.rows,
          } as React.CSSProperties
        }
      >
        <svg
          aria-hidden="true"
          className="path-board__vine"
          preserveAspectRatio="none"
          viewBox={`0 0 ${board.cols * 100} ${board.rows * 100}`}
        >
          {vinePoints ? (
            <polyline
              fill="none"
              points={vinePoints}
              stroke="#347354"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="12"
            />
          ) : null}
        </svg>

        <div aria-label="花径石板" className="path-cells" role="group">
          {board.cells.map((cell) => {
            const cellKey = `${cell.row}-${cell.col}`;
            const isStepped =
              cell.stepIndex >= 0 && cell.stepIndex < filledCount;
            const isStart = filledCount === 0 && cell.stepIndex === 0;
            const isWrong = wrongCellKey === cellKey;
            return (
              <button
                aria-label={`石板字母 ${cell.letter}`}
                className={`path-cell ${
                  isStepped ? "path-cell--stepped" : ""
                } ${isStart ? "path-cell--start" : ""} ${
                  isWrong ? "path-cell--wrong" : ""
                }`.trim()}
                data-path-letter={cell.letter}
                data-path-step={cell.stepIndex}
                disabled={disabled || isStepped}
                key={cellKey}
                onClick={(event) => {
                  if (event.detail > 0) {
                    event.currentTarget.blur();
                  }
                  onStep(cell);
                }}
                type="button"
              >
                <span className="path-cell__letter">{cell.letter}</span>
                {isStart ? (
                  <span aria-hidden="true" className="path-cell__badge">
                    起点
                  </span>
                ) : null}
                {isStepped ? (
                  <span aria-hidden="true" className="path-cell__bloom" />
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
      <p>从发光起点出发，沿上下左右相邻石板连出单词小径（也可用键盘）。</p>
    </div>
  );
}
