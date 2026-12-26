import { describe, expect, it } from "vitest";

import { DEFAULT_READER_THEME, parseReaderTheme, READER_THEMES } from "./reader-themes";

describe("reader environments", () => {
  it("offers the named reading environments including alpine-frost", () => {
    expect(READER_THEMES.map(({ value }) => value)).toEqual([
      "alpine-frost",
      "aged-parchment",
      "rose-dusk",
      "dark-maroon",
      "listening-room",
      "muted-forest",
      "indigo-twilight",
    ]);
  });

  it("starts in Ember Charcoal (listening-room) by default", () => {
    expect(DEFAULT_READER_THEME).toBe("listening-room");
  });

  it("rejects unknown saved theme values", () => {
    expect(parseReaderTheme("violet-dream")).toBeNull();
  });

  it("parses classic as alpine-frost for backward compatibility", () => {
    expect(parseReaderTheme("classic")).toBe("alpine-frost");
  });
});