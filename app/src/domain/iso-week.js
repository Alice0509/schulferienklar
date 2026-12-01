const DATE_KEY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function utcDate(year, month, day) {
  const date = new Date(0);

  // setUTCFullYear preserves years 1–99 instead of mapping them to 1901–1999.
  date.setUTCFullYear(year, month - 1, day);

  return date;
}

function parseUtcDateKey(dateKey) {
  const match =
    typeof dateKey === "string" && dateKey.length === 10 && DATE_KEY_PATTERN.exec(dateKey);

  if (!match) {
    throw new RangeError("Invalid date key: expected YYYY-MM-DD");
  }

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = utcDate(year, month, day);

  if (
    year < 1 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    throw new RangeError(`Invalid date key: ${dateKey}`);
  }

  return date;
}

function toUtcDateKey(date) {
  if (date.getUTCFullYear() < 1 || date.getUTCFullYear() > 9999) {
    throw new RangeError("ISO week extends outside years 0001–9999");
  }

  return date.toISOString().slice(0, 10);
}

function weekInfoFromUtcDate(date) {
  const mondayOffset = (date.getUTCDay() + 6) % 7;
  const monday = new Date(date.getTime() - mondayOffset * MS_PER_DAY);
  const thursday = new Date(monday.getTime() + 3 * MS_PER_DAY);
  const weekYear = thursday.getUTCFullYear();
  const january4 = utcDate(weekYear, 1, 4);
  const firstMonday =
    january4.getTime() - ((january4.getUTCDay() + 6) % 7) * MS_PER_DAY;

  return {
    week: 1 + (monday.getTime() - firstMonday) / (7 * MS_PER_DAY),
    weekYear,
    mondayDate: toUtcDateKey(monday),
    sundayDate: toUtcDateKey(new Date(monday.getTime() + 6 * MS_PER_DAY)),
  };
}

/**
 * Return the ISO week containing a strict YYYY-MM-DD calendar date.
 * The ISO week-year can differ from the date's calendar year. Both week
 * boundaries must fit years 0001–9999. All calculations use UTC calendar days.
 */
export function getIsoWeekInfo(dateKey) {
  return weekInfoFromUtcDate(parseUtcDateKey(dateKey));
}

/**
 * Return only weeks intersecting a month (1–12), in Monday-to-Sunday order.
 * Each row's days contains this month's date keys, with null for other months.
 */
export function getMonthCalendarWeeks(year, month) {
  if (!Number.isInteger(year) || year < 1 || year > 9999) {
    throw new RangeError("Invalid calendar year: expected an integer from 1 to 9999");
  }

  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new RangeError("Invalid calendar month: expected an integer from 1 to 12");
  }

  const firstDate = utcDate(year, month, 1);
  const lastDate = utcDate(year, month + 1, 0);
  const firstMonday =
    firstDate.getTime() - ((firstDate.getUTCDay() + 6) % 7) * MS_PER_DAY;
  const weeks = [];

  for (
    let mondayTime = firstMonday;
    mondayTime <= lastDate.getTime();
    mondayTime += 7 * MS_PER_DAY
  ) {
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(mondayTime + index * MS_PER_DAY);

      return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1
        ? toUtcDateKey(date)
        : null;
    });

    weeks.push({
      ...weekInfoFromUtcDate(new Date(mondayTime)),
      days,
    });
  }

  return weeks;
}
