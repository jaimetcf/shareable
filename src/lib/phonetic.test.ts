import { describe, expect, it } from "vitest";

import { consonantCount, soundKey } from "@/lib/phonetic";

describe("soundKey", () => {
  it.each([
    ["phone", "fone"],
    ["photo", "foto"],
    ["night", "nite"],
    ["knowledge", "nolej"],
    ["write", "rite"],
    ["quick", "kwik"],
    ["schedule", "skedule"],
    ["customer", "kustomer"],
    ["invoice", "invoise"],
    ["budget", "bujet"],
    ["report", "riport"],
    ["sales", "sails"],
    ["calendar", "calender"],
    ["success", "sukses"],
    ["station", "stashun"],
    ["technique", "teknik"],
    ["table", "tabel"],
    ["coffee", "coffy"],
    ["address", "adress"],
    ["john", "jon"],
  ])("gives %s and %s the same key", (a, b) => {
    expect(soundKey(a)).not.toBeNull();
    expect(soundKey(a)).toBe(soundKey(b));
  });

  it.each([
    ["data", "todo"],
    ["data", "date"],
    ["report", "repeat"],
    ["notes", "nodes"],
    ["phone", "bone"],
    ["sales", "shells"],
    ["budget", "bucket"],
  ])("gives %s and %s different keys", (a, b) => {
    expect(soundKey(a)).not.toBe(soundKey(b));
  });

  it.each([["html"], ["2026"], ["файл"], [""]])("has no key for '%s'", (word) => {
    expect(soundKey(word)).toBeNull();
  });
});

describe("consonantCount", () => {
  it("counts the consonant sounds, not the letters", () => {
    expect(consonantCount(soundKey("phone")!)).toBe(2);
    expect(consonantCount(soundKey("know")!)).toBe(1);
  });
});
