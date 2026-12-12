import type { PageSummary } from "@/lib/page-types";
import { consonantCount, soundKey } from "@/lib/phonetic";

/** A part of a text, as slice() takes it: `end` is just after the last character. */
export type TextRange = { start: number; end: number };

/**
 * Text as it is compared in a search: case and accents don't matter, the same
 * as when sorting by file name. Splitting accented letters (NFD) also makes
 * names from macOS, which stores them split, match text typed elsewhere.
 *
 * This can change the length, so `origins` gives, for each character of the
 * result, where the character it came from starts in the original.
 */
function normalizeWithOrigins(original: string) {
  let text = "";
  const origins: number[] = [];
  let position = 0;
  for (const char of original) {
    const plain = char
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
    text += plain;
    for (let i = 0; i < plain.length; i += 1) origins.push(position);
    position += char.length;
  }
  return { text, origins };
}

const normalize = (text: string) => normalizeWithOrigins(text).text;

/** Every place where `original` contains `wanted`, which is already normalized. */
function findText(original: string, wanted: string): TextRange[] {
  const { text, origins } = normalizeWithOrigins(original);
  const ranges: TextRange[] = [];
  let at = text.indexOf(wanted);
  while (at !== -1) {
    const after = at + wanted.length;
    const lastOrigin = origins[after - 1];
    // Up to the next character, so accents stored separately are included.
    const end = origins.slice(after).find((origin) => origin > lastOrigin) ?? original.length;
    ranges.push({ start: origins[at], end });
    at = text.indexOf(wanted, after);
  }
  return ranges;
}

// Words with fewer consonant sounds than this are too short to compare by
// sound: "no" would find "new", "knee" and "now".
const MIN_CONSONANTS = 2;
// A word still being typed ("fonet") may match the start of a longer one
// ("phonetic"), but only once it says enough not to match by chance.
const MIN_CONSONANTS_FOR_START = 3;

type Word = TextRange & { original: string; text: string; sound: string | null };

/** "TeamReport-2026.html" gives team, report, 2026 and html. */
function toWords(text: string): Word[] {
  const words: Word[] = [];
  for (const run of text.matchAll(/\p{L}[\p{L}\p{M}]*|\p{N}+/gu)) {
    let start = run.index;
    // Also split "TeamReport", but not "iPhone".
    for (const original of run[0].split(/(?<=\p{Ll}\p{M}*\p{Ll}\p{M}*)(?=\p{Lu})/u)) {
      const plain = normalize(original);
      const sound = soundKey(plain);
      words.push({
        start,
        end: start + original.length,
        original,
        text: plain,
        sound: sound !== null && consonantCount(sound) >= MIN_CONSONANTS ? sound : null,
      });
      start += original.length;
    }
  }
  return words;
}

/** Where the match with `wanted` ends in the file name, or null if there is none. */
function matchWord(word: Word, wanted: Word, isLast: boolean): number | null {
  if (word.text === wanted.text) return word.end;
  if (isLast && word.text.startsWith(wanted.text)) {
    return word.start + findText(word.original, wanted.text)[0].end;
  }
  if (word.sound === null || wanted.sound === null) return null;
  const sameSound =
    word.sound === wanted.sound ||
    (isLast &&
      consonantCount(wanted.sound) >= MIN_CONSONANTS_FOR_START &&
      word.sound.startsWith(wanted.sound));
  // Sounds don't line up with letters, so the whole word counts as the match.
  return sameSound ? word.end : null;
}

/** Every place where the wanted words are, by sound, together and in order. */
function findSound(words: Word[], wanted: Word[]): TextRange[] {
  const ranges: TextRange[] = [];
  for (let first = 0; first + wanted.length <= words.length; first += 1) {
    let end: number | null = null;
    for (let i = 0; i < wanted.length; i += 1) {
      end = matchWord(words[first + i], wanted[i], i === wanted.length - 1);
      if (end === null) break;
    }
    if (end !== null) ranges.push({ start: words[first].start, end });
  }
  return ranges;
}

/** Sorts the ranges and joins those that overlap. */
function mergeRanges(ranges: TextRange[]): TextRange[] {
  const merged: TextRange[] = [];
  for (const { start, end } of [...ranges].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last && start < last.end) last.end = Math.max(last.end, end);
    else merged.push({ start, end });
  }
  return merged;
}

/**
 * The parts of `fileName` that match a search for `text`: those that contain
 * it, and the words that sound like it. They are in order and don't overlap.
 * Spaces around the text are ignored; with nothing left, nothing is matched.
 */
export function findMatches(fileName: string, text: string): TextRange[] {
  const wanted = normalize(text.trim());
  if (!wanted) return [];
  const wantedWords = toWords(text);
  // Text without a word to compare by sound, such as ".md", is only looked up as is.
  const bySound = wantedWords.some((word) => word.sound !== null);
  return mergeRanges([
    ...findText(fileName, wanted),
    ...(bySound ? findSound(toWords(fileName), wantedWords) : []),
  ]);
}

/**
 * The pages whose file name matches a search for `text` (see findMatches), in
 * the order they were given. Without any text, every page is kept.
 */
export function searchPages(pages: PageSummary[], text: string) {
  if (!normalize(text.trim())) return [...pages];
  return pages.filter((page) => findMatches(page.fileName, text).length > 0);
}
