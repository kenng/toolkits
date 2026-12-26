import { describe, expect, test } from "bun:test";
import "./countdown-title.js";

const titleApi = globalThis.CountdownTitle;
const now = new Date(2026, 11, 25, 16, 46, 0);

describe("remainingDurationLabel", () => {
  test("uses the days count when at least one day remains", () => {
    expect(titleApi.remainingDurationLabel({ days: 1467, hours: 7, minutes: 12 })).toBe("1467");
    expect(titleApi.remainingDurationLabel({ days: 1, hours: 0, minutes: 0 })).toBe("1");
  });

  test("uses XXHYYM when less than one day remains", () => {
    expect(titleApi.remainingDurationLabel({ days: 0, hours: 3, minutes: 4 })).toBe("03H04M");
    expect(titleApi.remainingDurationLabel({ days: 0, hours: 0, minutes: 0 })).toBe("00H00M");
  });
});

describe("formatPageTitle", () => {
  test("appends the query title when it is set", () => {
    expect(titleApi.formatPageTitle("1467", "Launch")).toBe("1467: Launch");
    expect(titleApi.formatPageTitle("03H04M", "")).toBe("03H04M");
  });
});

describe("pageTitleFromSearch", () => {
  test("sets the remaining days for the reported GitHub Pages query", () => {
    expect(
      titleApi.pageTitleFromSearch("?date=2031-01-01&color=ffa200&text=ffffff", now),
    ).toBe("1467");
  });

  test("keeps the custom title after the remaining duration", () => {
    expect(
      titleApi.pageTitleFromSearch("?date=2031-01-01&title=Launch", now),
    ).toBe("1467: Launch");
  });

  test("uses XXHYYM for a same-day time query", () => {
    expect(
      titleApi.pageTitleFromSearch("?time=19:50&title=Dinner", now),
    ).toBe("03H04M: Dinner");
  });

  test("leaves the default title when no query is set", () => {
    expect(titleApi.pageTitleFromSearch("", now)).toBe("Notion Countdown Widget | Free Live Timer");
  });
});
