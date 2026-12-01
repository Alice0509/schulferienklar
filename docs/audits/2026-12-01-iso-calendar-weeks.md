# ISO calendar weeks and calendar entry points

## Scope and finding

Reviewed Schulferienklar's published 2026–2030 calendars for all 16 German
states. The web calendars had weekday columns but no calendar-week column.
The printable calendars already calculated correct ISO week numbers, but their
fixed six-row loop also labelled 768 rows containing no dates across 80 files.

An ISO week-year contains 52 or 53 weeks, beginning on Monday. Week 1 is the
week containing the year's first Thursday. Its week-year can therefore differ
from an individual date's calendar year. Reference:
[Python's ISO calendar definition](https://docs.python.org/3/library/datetime.html#datetime.date.isocalendar).

| Calendar dates | ISO week |
| --- | --- |
| 28 December 2026 – 3 January 2027 | 2026-W53 |
| 4–10 January 2027 | 2027-W01 |
| 1–2 January 2028 | 2027-W52 |
| 31 December 2029 | 2030-W01 |
| 30–31 December 2030 | 2031-W01 |

## Changes

- Added a strict UTC date-key helper shared by React, state/year HTML and
  printable calendar generators. Month rows contain only weeks intersecting
  that month; days outside the month remain empty cells.
- Added KW / Wk columns to the home preview, interactive annual calendar,
  state comparison calendar and all 160 German/English state/year pages.
- Added ISO week-years to accessible week labels and tooltips. Removed empty
  printable week rows, preserving the existing A4 month height and date styling.
- Moved the existing calendar/PDF/ICS actions above the visual calendar on
  the German Bayern and Berlin 2027 pages. Made their primary action explicitly
  name the state and year. Refined those two descriptions while preserving titles.
- Connected permanent-calendar and share-intent clicks to the existing
  consent-gated analytics handler. These events measure link/button clicks,
  not successful browser bookmarking or completed sharing. Download links use
  the existing download-event convention. Consent behavior is unchanged.
- Fixed a narrow-screen English navigation overlap observed during browser QA.

## Verification

| Check | Result |
| --- | --- |
| Full Node regression suite | 121 tests passed |
| ESLint and Vite production compilation | Passed |
| Independent Python date comparison, 2026–2030 | 1,826 dates; zero mismatches |
| Independent Python month-row comparison | 60 months / 312 rows; zero mismatches |
| UTC, Europe/Berlin, America/Los_Angeles, Pacific/Kiritimati | Identical ISO results |
| Same-data static date markup comparison | 58,432 date cells unchanged across 160 pages |
| Same-data React rendered date comparison | 3,652 date buttons unchanged across DE/EN and five years |
| Same-data print date markup comparison | 29,216 date cells unchanged across 80 calendars |
| Generated-output ISO gate | 240 calendars / 2,880 months / 14,976 rows / 87,648 dates passed |
| Browser checks | 320px and 390px content widths, localized labels, date selection and detail navigation |

The generated-output gate uses an independent Thursday/ordinal formula, explicit
year-boundary fixtures and date coverage checks; it does not import the production
helper. It also checks that no wholly empty week is labelled, every date appears
once in its proper weekday column, and the intended entry links keep their
language, state and year semantics.

`validate:calendar-weeks` runs in both checked generation and checked production
builds. CI also runs the ISO helper regression tests and the existing PDF,
holiday-data, API, subscription and regional-parity gates. PDF generation is
verified in the existing Ubuntu CI environment because the local preview
environment has no working Chromium executable.

Search snippets remain Google's choice; a description update does not guarantee
that exact text is displayed. Reference:
[Google Search Central: snippets](https://developers.google.com/search/docs/appearance/snippet).
