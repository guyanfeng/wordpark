import type { CatalogWord } from "@/lib/catalog/types";
import type { WordStatus } from "@/lib/progress/db";
import {
  DroopIcon,
  LeafStamp,
  SeedIcon,
  SproutIcon,
} from "@/components/icons";

export function Plant({
  status,
  size = 48,
  className = "",
}: {
  status: WordStatus;
  size?: number;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      className={`plant plant--${status} ${className}`.trim()}
      focusable="false"
      height={size}
      viewBox="0 0 48 48"
      width={size}
    >
      {status === "unseen" ? (
        <>
          <path
            d="M15 31c5-8 15-8 20-4-3 7-11 11-20 8Z"
            className="plant__fill"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path d="M16 35h17" stroke="currentColor" strokeWidth="2" />
        </>
      ) : null}
      {status === "practiced" ? (
        <>
          <path d="M24 40V22" stroke="currentColor" strokeWidth="2" />
          <path
            d="M24 29c-8 0-11-5-11-11 7 0 11 4 11 9 0-6 5-10 12-10 0 7-4 12-12 12Z"
            className="plant__fill"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path d="M16 40h16" stroke="currentColor" strokeWidth="2" />
        </>
      ) : null}
      {status === "wrong" ? (
        <>
          <path
            d="M24 40V25c0-7 6-10 12-8"
            stroke="currentColor"
            strokeWidth="2"
          />
          <path
            d="M35 17c5 5 4 12-4 15 1-6-1-10-7-12 3-4 7-6 11-3Z"
            className="plant__fill"
            stroke="currentColor"
            strokeLinejoin="round"
            strokeWidth="2"
          />
          <path d="M16 40h16" stroke="currentColor" strokeWidth="2" />
        </>
      ) : null}
    </svg>
  );
}

export function StatusGlyph({ status }: { status: WordStatus }) {
  if (status === "practiced") {
    return <SproutIcon />;
  }
  if (status === "wrong") {
    return <DroopIcon />;
  }
  return <SeedIcon />;
}

export function Gate({
  lit,
  unavailable = false,
  compact = false,
}: {
  lit: boolean;
  unavailable?: boolean;
  compact?: boolean;
}) {
  const label = unavailable
    ? "考试状态不可用"
    : lit
      ? "考试通过"
      : "考试还没通过";
  return (
    <div
      aria-label={label}
      className={`garden-gate ${lit ? "garden-gate--lit" : ""} ${
        compact ? "garden-gate--compact" : ""
      } ${unavailable ? "garden-gate--unavailable" : ""}`}
      role="img"
    >
      <svg
        aria-hidden="true"
        fill="none"
        focusable="false"
        viewBox="0 0 80 116"
      >
        <path d="M24 10v98M12 108h26" stroke="currentColor" strokeLinecap="round" strokeWidth="2.5" />
        <path
          className="gate-light"
          d="M24 14h42l-10 15 10 15H24z"
          stroke="currentColor"
          strokeLinejoin="round"
          strokeWidth="2.5"
        />
      </svg>
      <span>{label}</span>
    </div>
  );
}

export function FullBedStamp({
  size = "normal",
  celebrate = false,
}: {
  size?: "small" | "normal";
  celebrate?: boolean;
}) {
  return (
    <span
      className={`full-stamp full-stamp--${size} ${
        celebrate ? "full-stamp--celebrate" : ""
      }`}
    >
      <LeafStamp />
      <span>全部完成</span>
    </span>
  );
}

export function GardenBed({
  words,
  statuses,
  passed,
  completed,
  variant = "full",
  changedWordIds = [],
  unavailable = false,
  ariaLabel,
}: {
  words: CatalogWord[];
  statuses: Record<string, WordStatus>;
  passed: boolean;
  completed: boolean;
  variant?: "full" | "result";
  changedWordIds?: string[];
  unavailable?: boolean;
  ariaLabel?: string;
}) {
  const columnsPerRow = 6;
  const counts = words.reduce(
    (current, word) => {
      const status = statuses[word.id] ?? "unseen";
      current[status] += 1;
      return current;
    },
    { unseen: 0, practiced: 0, wrong: 0 },
  );
  const description = unavailable
    ? "花圃记录不可用"
    : `花圃共有 ${words.length} 个词：${counts.unseen} 个还没练，${counts.practiced} 个练过了，${counts.wrong} 个还要练`;
  const changed = new Set(changedWordIds);
  const gridWords = words.slice(0, columnsPerRow * 2);
  const rows = Array.from(
    { length: Math.ceil(gridWords.length / columnsPerRow) },
    (_, index) =>
      gridWords.slice(
        index * columnsPerRow,
        index * columnsPerRow + columnsPerRow,
      ),
  );

  const hasActivity =
    !unavailable && (passed || counts.practiced > 0 || counts.wrong > 0);
  const stateClass = completed
    ? "garden-bed--complete"
    : hasActivity
      ? "garden-bed--active"
      : "garden-bed--unstarted";

  return (
    <figure
      aria-label={ariaLabel ?? description}
      className={`garden-bed garden-bed--${variant} ${stateClass}`}
    >
      <div className="garden-bed__body">
        <Gate lit={passed} unavailable={unavailable} />
        <div className="garden-bed__plants">
          {rows.map((row, index) => (
            <PlantRow
              changed={changed}
              columns={columnsPerRow}
              key={index}
              row={row}
              statuses={statuses}
              unavailable={unavailable}
            />
          ))}
        </div>
      </div>
      <figcaption className="garden-foot">
        {(
          [
            ["unseen", counts.unseen, "还没练"],
            ["practiced", counts.practiced, "练过了"],
            ["wrong", counts.wrong, "还要练"],
          ] as const
        ).map(([status, count, label]) => (
          <span
            className={`garden-foot__item garden-foot__item--${status}`}
            key={status}
          >
            <span aria-hidden="true" className="garden-foot__icon">
              <Plant size={24} status={status} />
            </span>
            <span className="garden-foot__copy">
              <strong>{unavailable ? "—" : count}</strong>
              <span>{label}</span>
            </span>
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

function PlantRow({
  row,
  columns,
  statuses,
  changed,
  unavailable,
}: {
  row: CatalogWord[];
  columns: number;
  statuses: Record<string, WordStatus>;
  changed: Set<string>;
  unavailable: boolean;
}) {
  return (
    <div aria-hidden="true" className="plant-row">
      {Array.from({ length: columns }, (_, index) => {
        const word = row[index];
        if (!word) {
          return <span className="plant-slot plant-slot--empty" key={index} />;
        }
        if (unavailable) {
          return <span className="plant-slot plant-slot--empty" key={word.id} />;
        }
        return (
          <span
            className={`plant-slot ${
              changed.has(word.id) ? "plant-slot--changed" : ""
            }`}
            key={word.id}
          >
            <Plant size={48} status={statuses[word.id] ?? "unseen"} />
            {changed.has(word.id) ? <span className="change-dot" /> : null}
          </span>
        );
      })}
    </div>
  );
}
