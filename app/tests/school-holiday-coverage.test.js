import test from "node:test";
import assert from "node:assert/strict";
import { evaluateGoldReadiness } from "../scripts/lib/gold-readiness.mjs";
import { nodeHolidayRepository } from "../scripts/lib/node-data-repository.mjs";
import { getSchoolHolidayYearCoverage } from "../src/domain/school-holiday-coverage.js";
import { STATES } from "../scripts/lib/site-config.mjs";

test("the published 2030 summer schedule is included for all 16 states", () => {
  // KMK long-term schedule, checked 2026-12-01:
  // https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/Sommerferienregelung_2025-2030_2022-09-21.pdf
  for (const [, , , code] of STATES) {
    const dataset = nodeHolidayRepository.loadSchoolHolidayDataset(code);
    const summer = dataset.holidays.find((event) =>
      event.type === "summer" && event.startDate.startsWith("2030-"));
    assert.ok(summer, `${code}: officially published summer 2030 is missing`);
    assert.equal(summer.includeInDefaultCalendar, true);
    if (code === "RP") {
      assert.equal(summer.startDate, "2030-07-22");
      assert.equal(summer.endDate, "2030-08-30");
    }
  }
});

test("browser coverage agrees with publication readiness for all 80 calendars", () => {
  for (const year of [2026, 2027, 2028, 2029, 2030]) {
    const publication = evaluateGoldReadiness(year);
    for (const state of publication.results) {
      const meta = nodeHolidayRepository.findSchoolHolidayDatasetMeta(state.code);
      const dataset = nodeHolidayRepository.loadSchoolHolidayDatasetByMeta(meta);
      const coverage = getSchoolHolidayYearCoverage(dataset, year);
      assert.deepEqual(coverage.results, [state], `${state.code} ${year}`);
      assert.equal(coverage.isReady, state.blockers.length === 0);
    }
    assert.equal(publication.readyCount, year === 2030 ? 1 : 16);
  }
});

test("missing data and invalid years have unknown coverage", () => {
  assert.equal(getSchoolHolidayYearCoverage(null, 2030), null);
  assert.equal(getSchoolHolidayYearCoverage({}, "invalid"), null);
  assert.equal(getSchoolHolidayYearCoverage({}, 2030.5), null);
});

test("empty and unverified calendars never appear complete", () => {
  assert.equal(getSchoolHolidayYearCoverage({}, 2030).isReady, false);
  const meta = nodeHolidayRepository.findSchoolHolidayDatasetMeta("SH");
  const original = nodeHolidayRepository.loadSchoolHolidayDatasetByMeta(meta);
  const dataset = structuredClone(original);
  const event = dataset.holidays.find((item) => item.startDate.startsWith("2030"));
  event.status = "partial";
  const coverage = getSchoolHolidayYearCoverage(dataset, 2030);
  assert.equal(coverage.isReady, false);
  assert.ok(coverage.results[0].blockers.some((item) => item.startsWith("Termin nicht verified:")));
});
