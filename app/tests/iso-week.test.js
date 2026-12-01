import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import process from "node:process";

import {
  getIsoWeekInfo,
  getMonthCalendarWeeks,
} from "../src/domain/iso-week.js";

test("ISO weeks retain their own year at December and January boundaries", () => {
  const cases = [
    ["2026-01-01", 2026, 1, "2025-12-29", "2026-01-04"],
    ["2026-01-04", 2026, 1, "2025-12-29", "2026-01-04"],
    ["2026-01-05", 2026, 2, "2026-01-05", "2026-01-11"],
    ["2026-12-28", 2026, 53, "2026-12-28", "2027-01-03"],
    ["2026-12-31", 2026, 53, "2026-12-28", "2027-01-03"],
    ["2027-01-01", 2026, 53, "2026-12-28", "2027-01-03"],
    ["2027-01-03", 2026, 53, "2026-12-28", "2027-01-03"],
    ["2027-01-04", 2027, 1, "2027-01-04", "2027-01-10"],
    ["2028-01-01", 2027, 52, "2027-12-27", "2028-01-02"],
    ["2028-01-03", 2028, 1, "2028-01-03", "2028-01-09"],
    ["2028-12-31", 2028, 52, "2028-12-25", "2028-12-31"],
    ["2029-01-01", 2029, 1, "2029-01-01", "2029-01-07"],
    ["2029-12-30", 2029, 52, "2029-12-24", "2029-12-30"],
    ["2029-12-31", 2030, 1, "2029-12-31", "2030-01-06"],
    ["2030-12-29", 2030, 52, "2030-12-23", "2030-12-29"],
    ["2030-12-30", 2031, 1, "2030-12-30", "2031-01-05"],
    ["2030-12-31", 2031, 1, "2030-12-30", "2031-01-05"],
  ];

  for (const [dateKey, weekYear, week, mondayDate, sundayDate] of cases) {
    assert.deepEqual(
      getIsoWeekInfo(dateKey),
      { week, weekYear, mondayDate, sundayDate },
      dateKey,
    );
  }
});

test("leap day stays in the week crossing February and March", () => {
  const expected = {
    week: 9,
    weekYear: 2028,
    mondayDate: "2028-02-28",
    sundayDate: "2028-03-05",
  };

  for (const dateKey of ["2028-02-28", "2028-02-29", "2028-03-01", "2028-03-05"]) {
    assert.deepEqual(getIsoWeekInfo(dateKey), expected);
  }

  assert.deepEqual(getMonthCalendarWeeks(2028, 2).at(-1), {
    ...expected,
    days: ["2028-02-28", "2028-02-29", null, null, null, null, null],
  });
});

test("invalid dates and noncanonical date keys are rejected", () => {
  const invalidKeys = [
    "2027-02-29", "2028-02-30", "2027-04-31", "2027-13-01", "2027-00-01",
    "2027-01-00", "2027-01-32", "2027-1-01", "27-01-01", "0000-01-01",
    "2027-01-01T00:00:00Z", "2027-01-01 ", "2027-01-01\n", "", null, undefined, 20270101,
    new Date("2027-01-01T00:00:00Z"), {},
  ];

  for (const value of invalidKeys) {
    assert.throws(() => getIsoWeekInfo(value), RangeError);
  }

  assert.equal(getIsoWeekInfo("0099-01-01").weekYear, 99);
  assert.throws(() => getIsoWeekInfo("9999-12-31"), /outside years/);
});

test("month rows carry adjacent ISO years and only include that month's days", () => {
  assert.deepEqual(getMonthCalendarWeeks(2027, 1)[0], {
    week: 53,
    weekYear: 2026,
    mondayDate: "2026-12-28",
    sundayDate: "2027-01-03",
    days: [null, null, null, null, "2027-01-01", "2027-01-02", "2027-01-03"],
  });

  assert.deepEqual(getMonthCalendarWeeks(2029, 12).at(-1), {
    week: 1,
    weekYear: 2030,
    mondayDate: "2029-12-31",
    sundayDate: "2030-01-06",
    days: ["2029-12-31", null, null, null, null, null, null],
  });

  assert.deepEqual(getMonthCalendarWeeks(2030, 12).at(-1), {
    week: 1,
    weekYear: 2031,
    mondayDate: "2030-12-30",
    sundayDate: "2031-01-05",
    days: ["2030-12-30", "2030-12-31", null, null, null, null, null],
  });
});

test("four-, five-, and six-week months have every date once and no empty row", () => {
  for (const [year, month, rowCount, dayCount] of [
    [2027, 2, 4, 28],
    [2028, 2, 5, 29],
    [2026, 8, 6, 31],
  ]) {
    const weeks = getMonthCalendarWeeks(year, month);

    assert.equal(weeks.length, rowCount);

    for (const row of weeks) {
      assert.equal(row.days.length, 7);
      assert.ok(row.days.some((dateKey) => dateKey !== null));
    }

    assert.deepEqual(
      weeks.flatMap((row) => row.days).filter((dateKey) => dateKey !== null),
      Array.from({ length: dayCount }, (_, index) =>
        `${year}-${String(month).padStart(2, "0")}-${String(index + 1).padStart(2, "0")}`,
      ),
    );
  }
});

test("invalid year and month arguments are rejected without coercion", () => {
  for (const year of [0, -1, 10000, 2027.5, "2027", NaN, Infinity, null]) {
    assert.throws(() => getMonthCalendarWeeks(year, 1), RangeError);
  }

  for (const month of [0, 13, -1, 1.5, "1", NaN, Infinity, null]) {
    assert.throws(() => getMonthCalendarWeeks(2027, month), RangeError);
  }
});

test("week calculations and monthly rows remain identical across DST time zones", () => {
  const helperUrl = new URL("../src/domain/iso-week.js", import.meta.url).href;
  const dateKeys = [
    "2027-01-01", "2027-03-27", "2027-03-28", "2027-03-29",
    "2027-10-30", "2027-10-31", "2027-11-01", "2028-02-29", "2029-12-31",
  ];
  const expected = {
    dates: dateKeys.map(getIsoWeekInfo),
    march: getMonthCalendarWeeks(2027, 3),
    october: getMonthCalendarWeeks(2027, 10),
  };
  const script = `
    import { getIsoWeekInfo, getMonthCalendarWeeks } from ${JSON.stringify(helperUrl)};
    console.log(JSON.stringify({
      dates: ${JSON.stringify(dateKeys)}.map(getIsoWeekInfo),
      march: getMonthCalendarWeeks(2027, 3),
      october: getMonthCalendarWeeks(2027, 10),
    }));
  `;

  for (const zone of ["UTC", "Europe/Berlin", "America/Los_Angeles", "Pacific/Kiritimati"]) {
    const actual = execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      encoding: "utf8",
      env: { ...process.env, TZ: zone },
    });

    assert.deepEqual(JSON.parse(actual), expected, zone);
  }
});
