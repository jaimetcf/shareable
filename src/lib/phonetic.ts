/**
 * Spelling rules, applied in order, that bring English spellings of the same
 * sound together: "phone" and "fone", "night" and "nite". Capitals and 0 stand
 * for sounds that have no letter of their own: C (ch), X (sh) and 0 (th).
 */
const SOUND_RULES: [RegExp, string][] = [
  // Silent letters.
  [/^[kgp]n/, "n"], // knowledge, gnome, pneumatic
  [/^wr/, "r"], // write
  [/^ps/, "s"], // pseudo
  [/mb$/, "m"], // thumb
  [/^gh/, "g"], // ghost
  [/gh/g, ""], // night
  [/wh/g, "w"], // white
  // Letter groups with one sound.
  [/[tsc]ion/g, "Xon"], // station, version
  [/tch/g, "C"], // match
  [/sch/g, "sk"], // schedule
  [/ch(?=[rln])/g, "k"], // chrome, technical
  [/ch/g, "C"],
  [/sh/g, "X"],
  [/th/g, "0"],
  [/ph/g, "f"],
  [/d(?=j|g[eiy])/g, ""], // budget
  [/cc(?=[eiy])/g, "ks"], // success
  [/ee/g, "i"], // Keeps the end of "coffee" from counting as a silent e.
  [/(.)\1+/g, "$1"],
  // Letters that depend on the next one.
  [/ck/g, "k"],
  [/sc(?=[eiy])/g, "s"], // science
  [/c(?=[eiy])/g, "s"], // invoice
  [/g(?=[eiy])/g, "j"], // page
  [/c/g, "k"],
  [/que(?=s?$)/g, "k"], // technique
  [/qu/g, "kw"], // quick
  [/q/g, "k"],
  [/^x/, "s"],
  [/x/g, "ks"],
  [/z/g, "s"],
  // Endings.
  [/([^aeiouy])le(?=s?$)/, "$1el"], // table, like "tabel"
  [/([aeiouy].*)e(?=s?$)/, "$1"], // note, notes
  // w, y and h count only where they are heard as consonants.
  [/w(?![aeiouy])/g, ""], // knowledge
  [/(?!^)h/g, ""], // john
  [/^y(?=[aeiou])/, "Y"], // year
  // Vowels are what people misspell most, so any run of them is the same.
  [/[aeiouy]+/g, "a"],
  [/(.)\1+/g, "$1"],
];

/**
 * A key for how a lowercase word without accents sounds: words that sound
 * alike have the same key. Null when the word can't be compared by sound:
 * numbers, other alphabets, and abbreviations without vowels ("html").
 */
export function soundKey(word: string): string | null {
  if (!/^[a-z]+$/.test(word) || !/[aeiouy]/.test(word)) return null;
  return SOUND_RULES.reduce((key, [pattern, sound]) => key.replace(pattern, sound), word);
}

/** How many consonant sounds a key has. The fewer, the less it says. */
export function consonantCount(key: string) {
  return key.replaceAll("a", "").length;
}
