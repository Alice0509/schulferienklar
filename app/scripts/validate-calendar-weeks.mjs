import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { STATES, YEARS } from "./lib/site-config.mjs";

const DAY_MS = 86_400_000;
const VOID_ELEMENTS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img",
  "input", "link", "meta", "param", "source", "track", "wbr",
]);

// Independent oracle: move to the week's Thursday, then count its ordinal
// position in that calendar year. Do not import the production ISO helper.
function referenceIsoWeek(dateKey) {
  const date = new Date(dateKey + "T00:00:00.000Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey) ||
      Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== dateKey) {
    throw new Error("Invalid date: " + dateKey);
  }
  const weekday = (date.getUTCDay() + 6) % 7;
  const thursday = new Date(date);
  thursday.setUTCDate(date.getUTCDate() + 3 - weekday);
  const weekYear = thursday.getUTCFullYear();
  const ordinal = (thursday.getTime() - Date.UTC(weekYear, 0, 1)) / DAY_MS + 1;
  const week = Math.ceil(ordinal / 7);
  return {
    key: String(weekYear) + "-W" + String(week).padStart(2, "0"),
    weekYear,
    week,
    weekday,
  };
}

function checkReferenceFixtures() {
  // Explicit boundaries independently cross-checked with date.isocalendar().
  for (const [dateKey, expected] of [
    ["2025-12-29", "2026-W01"],
    ["2026-01-01", "2026-W01"],
    ["2026-12-31", "2026-W53"],
    ["2027-01-01", "2026-W53"],
    ["2027-01-03", "2026-W53"],
    ["2027-01-04", "2027-W01"],
    ["2028-01-01", "2027-W52"],
    ["2028-02-29", "2028-W09"],
    ["2029-12-31", "2030-W01"],
    ["2030-12-30", "2031-W01"],
    ["2030-12-31", "2031-W01"],
  ]) {
    assert.equal(referenceIsoWeek(dateKey).key, expected, dateKey);
  }
}

function expectedMonthRows(year, month) {
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const rows = new Map();
  for (let day = 1; day <= count; day += 1) {
    const key = String(year) + "-" + String(month).padStart(2, "0") +
      "-" + String(day).padStart(2, "0");
    const info = referenceIsoWeek(key);
    if (!rows.has(info.key)) {
      rows.set(info.key, { ...info, days: Array(7).fill(null) });
    }
    rows.get(info.key).days[info.weekday] = key;
  }
  return [...rows.values()];
}

function decodeHtml(value) {
  const named = { amp: "&", quot: '"', apos: "'", lt: "<", gt: ">", nbsp: " " };
  return value.replace(/&(#x[\da-f]+|#\d+|amp|quot|apos|lt|gt|nbsp);/gi, (_, entity) => {
    if (entity[0] !== "#") return named[entity.toLowerCase()];
    const hexadecimal = entity[1].toLowerCase() === "x";
    return String.fromCodePoint(parseInt(entity.slice(hexadecimal ? 2 : 1), hexadecimal ? 16 : 10));
  });
}

// Small dependency-free reader for the generated, explicitly closed HTML.
// Script/style bodies are not markup. Attribute values and text are decoded.
function readHtml(html) {
  const source = html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, "");
  const root = { tag: "#root", attrs: {}, children: [], text: "", position: -1 };
  const stack = [root];
  const tokens = /<![^>]*>|<\/?[a-z][^>"']*(?:(?:"[^"]*"|'[^']*')[^>"']*)*>|[^<]+/gi;
  for (const token of source.matchAll(tokens)) {
    const raw = token[0];
    if (raw.startsWith("<!")) continue;
    if (raw.startsWith("</")) {
      const tag = /^<\/([^\s>]+)/.exec(raw)?.[1].toLowerCase();
      const index = stack.findLastIndex((node) => node.tag === tag);
      if (index > 0) stack.length = index;
      continue;
    }
    if (raw.startsWith("<")) {
      const tagMatch = /^<([^\s/>]+)/.exec(raw);
      if (!tagMatch) continue;
      const tag = tagMatch[1].toLowerCase();
      const attrs = {};
      const attributeText = raw.slice(tagMatch[0].length, -1).replace(/\/\s*$/, "");
      const attributes = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
      for (const match of attributeText.matchAll(attributes)) {
        attrs[match[1].toLowerCase()] = decodeHtml(match[2] ?? match[3] ?? match[4] ?? "");
      }
      const node = { tag, attrs, children: [], text: "", position: token.index };
      stack.at(-1).children.push(node);
      if (!VOID_ELEMENTS.has(tag) && !/\/\s*>$/.test(raw)) stack.push(node);
    } else {
      stack.at(-1).text += decodeHtml(raw);
    }
  }
  return root;
}

function hasClass(node, name) {
  return (node.attrs.class || "").split(/\s+/).includes(name);
}

function descendants(node, predicate) {
  const result = [];
  function visit(parent) {
    for (const child of parent.children) {
      if (predicate(child)) result.push(child);
      visit(child);
    }
  }
  visit(node);
  return result;
}

function textContent(node) {
  return (node.text + " " + node.children.map(textContent).join(" ")).replace(/\s+/g, " ").trim();
}

function hasNumber(text, number) {
  return (text.match(/\d+/g) || []).some((value) => Number(value) === number);
}

function validateEntryPoints(tree, { code, slug, year, locale }, fail) {
  const permanentAction = "klaree-open-permanent-calendar-" + code.toLowerCase() + "-" + locale;
  const saveBlocks = descendants(tree, (node) => hasClass(node, "sf-year-save"));
  const permanentLinks = descendants(tree, (node) => node.attrs["data-analytics-action"] === permanentAction);
  if (saveBlocks.length !== 1 || permanentLinks.length !== 1 ||
      !descendants(saveBlocks[0] || tree, (node) => node === permanentLinks[0]).length) {
    fail("expected one tracked Klaree permanent-calendar link in its save block");
  } else {
    const expectedHref = (locale === "en" ? "/en/calendar.html" : "/") + "?state=" + code;
    if (permanentLinks[0].tag !== "a" || permanentLinks[0].attrs.href !== expectedHref) {
      fail("Klaree permanent-calendar link has the wrong locale or year-independent URL");
    }
  }
  const shareButtons = descendants(tree, (node) => hasClass(node, "sf-share-button"));
  if (shareButtons.length !== 1 ||
      shareButtons[0].attrs["data-analytics-action"] !== "klaree-share-intent-" + locale) {
    fail("expected one tracked Klaree share-intent button");
  }

  if (locale !== "de" || year !== 2027 || !["BY", "BE"].includes(code)) return;
  const marker = code + "-" + year;
  const actions = descendants(tree, (node) => node.attrs["data-state-year-actions"] === marker);
  const calendars = descendants(tree, (node) => hasClass(node, "sf-year-visual"));
  if (actions.length !== 1 || calendars.length !== 1) {
    fail("expected one state/year quick-actions block and one visual calendar");
    return;
  }
  if (actions[0].position >= calendars[0].position) {
    fail("state/year quick actions must precede the visual calendar");
  }
  const primaryLinks = descendants(actions[0], (node) => hasClass(node, "gold-calendar-action"));
  const expectedAction = "calendar-open-" + code.toLowerCase() + "-" + year + "-de";
  if (primaryLinks.length !== 1 || primaryLinks[0].tag !== "a" ||
      primaryLinks[0].attrs.href !== "/?state=" + code + "&year=" + year ||
      primaryLinks[0].attrs["data-analytics-action"] !== expectedAction) {
    fail("expected one tracked primary calendar action preserving state and year");
  }
  for (const extension of ["pdf", "ics"]) {
    const href = "/downloads/schulferien-" + slug + "-" + year + "." + extension;
    const links = descendants(actions[0], (node) => node.tag === "a" && node.attrs.href === href);
    if (links.length !== 1 ||
        links[0].attrs["data-download-action"] !== "download-" + extension + "-" + slug + "-" + year) {
      fail("expected one tracked " + extension.toUpperCase() + " quick action");
    }
  }
}

export function validateCalendarHtml(html, options) {
  const { year, locale = "de", kind = "static", file = "(HTML)" } = options;
  const errors = [];
  const fail = (message) => errors.push(file + ": " + message);
  const tree = readHtml(html);
  const visual = descendants(tree, (node) => hasClass(node, "sf-year-visual"));
  if (kind === "static" && visual.length !== 1) fail("expected exactly one visual calendar");
  const scope = kind === "static" && visual.length === 1 ? visual[0] : tree;
  const monthClass = kind === "print" ? "month" : "sf-month";
  const dayClass = kind === "print" ? "day" : "sf-day";
  const weekClass = kind === "print" ? "week-number" : "sf-week-number";
  const headingClass = kind === "print" ? "week-heading" : "sf-weekday-weeknumber";
  const months = descendants(scope, (node) => hasClass(node, monthClass));
  const allRows = descendants(scope, (node) => Object.hasOwn(node.attrs, "data-iso-week"));
  const allDates = descendants(scope, (node) => Object.hasOwn(node.attrs, "data-date"));
  const visitedRows = new Set();
  const visitedDates = new Set();
  if (months.length !== 12) fail("expected 12 month calendars; found " + months.length);

  for (let monthIndex = 0; monthIndex < months.length; monthIndex += 1) {
    const month = monthIndex + 1;
    const monthNode = months[monthIndex];
    const prefix = "month " + month + ": ";
    const headers = descendants(monthNode, (node) => hasClass(node, headingClass));
    if (headers.length !== 1 || textContent(headers[0]) !== (locale === "en" ? "Wk" : "KW")) {
      fail(prefix + "expected one localized KW/Wk column heading");
    } else {
      const headerRow = descendants(monthNode, (node) => node.children.includes(headers[0]))[0];
      const expectedHeadings = locale === "en"
        ? ["Wk", "Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]
        : ["KW", "Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];
      const headings = headerRow?.children.map(textContent) || [];
      if (headings.join("|") !== expectedHeadings.join("|")) {
        fail(prefix + "week/date column headings must run KW/Wk, Monday through Sunday");
      }
    }
    const rows = descendants(monthNode, (node) => Object.hasOwn(node.attrs, "data-iso-week"));
    const expected = month <= 12 ? expectedMonthRows(year, month) : [];
    if (rows.length !== expected.length) {
      fail(prefix + "expected " + expected.length + " nonempty week rows; found " + rows.length);
    }
    for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
      const row = rows[rowIndex];
      visitedRows.add(row);
      const rowPrefix = prefix + "row " + (rowIndex + 1) + ": ";
      const rowKey = row.attrs["data-iso-week"];
      const match = /^(\d{4})-W(\d{2})$/.exec(rowKey);
      if (!match || Number(match[2]) < 1 || Number(match[2]) > 53) {
        fail(rowPrefix + "invalid ISO week label " + rowKey);
      }
      const reference = expected[rowIndex];
      if (reference && rowKey !== reference.key) {
        fail(rowPrefix + "expected ISO week " + reference.key + "; found " + rowKey);
      }
      const cells = row.children.filter((node) => hasClass(node, dayClass));
      const labels = descendants(row, (node) => hasClass(node, weekClass));
      if (cells.length !== 7) fail(rowPrefix + "expected seven Monday–Sunday date cells");
      if (!cells.some((cell) => Object.hasOwn(cell.attrs, "data-date"))) {
        fail(rowPrefix + "fully empty date row");
      }
      if (labels.length !== 1) {
        fail(rowPrefix + "expected one week-number label");
      } else if (reference) {
        const label = labels[0];
        const labelText = textContent(label);
        const accessible = [label.attrs["aria-label"], label.attrs.title, labelText].filter(Boolean).join(" ");
        if (!hasNumber(labelText, reference.week)) fail(rowPrefix + "week-number text does not match the row");
        if (!hasNumber(accessible, reference.weekYear)) fail(rowPrefix + "week label does not expose its ISO week-year");
      }
      for (let weekday = 0; weekday < cells.length; weekday += 1) {
        const cell = cells[weekday];
        const dateKey = cell.attrs["data-date"] ?? null;
        if (reference && dateKey !== reference.days[weekday]) {
          fail(rowPrefix + "weekday " + (weekday + 1) + " expected " +
            (reference.days[weekday] ?? "empty") + "; found " + (dateKey ?? "empty"));
        }
        if (dateKey === null) {
          if (textContent(cell)) fail(rowPrefix + "empty date cell contains visible text");
          continue;
        }
        visitedDates.add(cell);
        try {
          const dateInfo = referenceIsoWeek(dateKey);
          if (dateInfo.key !== rowKey || dateInfo.weekday !== weekday) {
            fail(rowPrefix + dateKey + " is in the wrong ISO week or weekday column");
          }
          if (textContent(cell) !== String(Number(dateKey.slice(-2)))) {
            fail(rowPrefix + dateKey + " has the wrong displayed day number");
          }
        } catch {
          fail(rowPrefix + "invalid date attribute " + dateKey);
        }
      }
    }
  }

  if (visitedRows.size !== allRows.length) fail("week rows exist outside the twelve month calendars");
  if (visitedDates.size !== allDates.length) fail("dated cells exist outside the seven-cell week rows");
  const counts = new Map();
  for (const node of allDates) {
    const key = node.attrs["data-date"];
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const expectedDates = new Set();
  for (let month = 1; month <= 12; month += 1) {
    for (const row of expectedMonthRows(year, month)) {
      for (const key of row.days) if (key) expectedDates.add(key);
    }
  }
  const wrongCounts = [...expectedDates].filter((key) => counts.get(key) !== 1);
  const unexpected = [...counts.keys()].filter((key) => !expectedDates.has(key));
  if (wrongCounts.length || unexpected.length) {
    fail("each real date must appear exactly once: " + wrongCounts.length +
      " missing/duplicated expected dates, " + unexpected.length + " out-of-year/invalid dates" +
      (wrongCounts.length ? " (first: " + wrongCounts.slice(0, 4).join(", ") + ")" : ""));
  }
  if (kind === "static") validateEntryPoints(tree, options, fail);
  return { errors, months: months.length, rows: allRows.length, dates: allDates.length };
}

export function validateGeneratedCalendarWeeks(publicDir = path.resolve("public")) {
  checkReferenceFixtures();
  const result = { errors: [], staticPages: 0, printPages: 0, months: 0, rows: 0, dates: 0 };
  for (const [slug, , englishName, code] of STATES) {
    const englishSlug = englishName.toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    for (const year of YEARS) {
      const pages = [
        { file: "schulferien-" + slug + "-" + year + ".html", kind: "static", locale: "de" },
        { file: "en/school-holidays-" + englishSlug + "-" + year + ".html", kind: "static", locale: "en" },
        { file: "downloads/jahreskalender-" + slug + "-" + year + ".html", kind: "print", locale: "de" },
      ];
      for (const page of pages) {
        const filePath = path.join(publicDir, page.file);
        if (!fs.existsSync(filePath)) {
          result.errors.push(page.file + ": missing generated file");
          continue;
        }
        const checked = validateCalendarHtml(fs.readFileSync(filePath, "utf8"), {
          ...page, slug, code, year,
        });
        result.errors.push(...checked.errors);
        result[page.kind === "print" ? "printPages" : "staticPages"] += 1;
        for (const key of ["months", "rows", "dates"]) result[key] += checked[key];
      }
    }
  }
  return result;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = validateGeneratedCalendarWeeks();
  if (result.errors.length) {
    console.error("ISO calendar-week validation failed (" + result.errors.length + " errors):");
    for (const error of result.errors.slice(0, 40)) console.error("- " + error);
    if (result.errors.length > 40) console.error("... " + (result.errors.length - 40) + " further errors");
    process.exitCode = 1;
  } else {
    console.log("ISO calendar weeks passed: " + result.staticPages + " DE/EN state-year pages, " +
      result.printPages + " print calendars, " + result.months + " months, " +
      result.rows + " week rows, " + result.dates + " dated cells.");
    console.log("Localized week labels, ISO year boundaries, date coverage, Klaree tracking and BY/BE 2027 entry points passed.");
  }
}
