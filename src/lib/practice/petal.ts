import { extractLetters } from "@/lib/practice/balloons";

export const PETAL_MAX_MISTAKES = 6;

export const PETAL_KEYBOARD_ROWS = [
  ["Q", "W", "E", "R", "T", "Y", "U", "I", "O", "P"],
  ["A", "S", "D", "F", "G", "H", "J", "K", "L"],
  ["Z", "X", "C", "V", "B", "N", "M"],
] as const;

export function findLetterIndexes(word: string, rawLetter: string): number[] {
  const upper = rawLetter.toUpperCase();
  if (!/^[A-Z]$/.test(upper)) {
    return [];
  }
  const letters = extractLetters(word);
  return letters.flatMap((letter, index) => (letter === upper ? [index] : []));
}

export function nextUnrevealedLetter(
  word: string,
  revealed: ReadonlySet<number>,
): string | null {
  const letters = extractLetters(word);
  for (let index = 0; index < letters.length; index += 1) {
    if (!revealed.has(index)) {
      return letters[index];
    }
  }
  return null;
}
