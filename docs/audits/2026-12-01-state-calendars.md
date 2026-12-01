# State calendar audit — 2026-12-01

## Result and scope

The reviewed default-calendar data now match **474 independently checked date intervals across all 16 German states**, including **110 intervals overlapping calendar year 2027**. The audit found one missing published interval: Rheinland-Pfalz summer 2030. That interval has been added. Regional wording, school-choice explanations and calendar interaction issues were also corrected.

The [machine-readable audit fixture](2026-12-01-state-calendars.json) contains independently transcribed expected start/end pairs and official source URLs. Assertions compare these dates with both the canonical data/holidays datasets and their app/public/data/holidays mirrors. All 16 date lists match.

The overlap window is **2026-01-01 through 2030-12-31**, inclusive. Cross-year holidays retain their original bounds. Each date pair is counted once within its state across the five years; identical dates in different states count separately. The 2027 column below is a subset, not an additional set of records.

The scope covers published statewide/general-school holidays and fixed school-free dates used by the default calendar, with regional and school-choice qualifications. It is not a complete audit of every statutory public holiday, vocational-school calendar or individual school's movable days. **The window does not imply complete 2030 coverage:** Schleswig-Holstein has verified schedules for both school years touching 2030; the other 15 states retain partial coverage. Missing dates do not mean that no holidays occur.

## State-by-state date reconciliation

| State | Intervals overlapping 2027 | Unique intervals overlapping 2026–2030 | Result | Primary official source |
|---|---:|---:|---|---|
| Baden-Württemberg | 7 | 27 | Pass | [Official source](https://km.baden-wuerttemberg.de/de/service/ferien) |
| Bayern | 8 | 34 | Pass | [Official source](https://www.gesetze-bayern.de/Content/Document/BayVV_2230_1_1_0_K_13479/true) |
| Berlin | 8 | 36 | Pass | [Official source](https://www.berlin.de/sen/bjf/service/kalender/ferien/ferienordnung-des-landes-berlin-2024_2025-bis-2029_2030.pdf?ts=1778499519) |
| Brandenburg | 7 | 27 | Pass | [Official source](https://bravors.brandenburg.de/sixcms/media.php/66/VV-Schulbetrieb-Anlage-1.pdf) |
| Bremen | 8 | 37 | Dates pass; school-choice caveat added | [Official source](https://www.bildung.bremen.de/ferientermine-3404) |
| Hamburg | 7 | 31 | Pass | [Official source](https://www.hamburg.de/resource/blob/134372/5bc131bdd36a604f67b361d21f7df37e/ferienordnung-hamburg-2024-2030-data.pdf) |
| Hessen | 5 | 19 | Pass | [Official source](https://kultus.hessen.de/schulsystem/ferien/ferientermine) |
| Mecklenburg-Vorpommern | 8 | 41 | Pass | [Official source](https://land-mv.de/seite/ferientermine) |
| Niedersachsen | 8 | 37 | Pass | [Official source](https://www.mk.niedersachsen.de/download/97935/Ferienordnung_fuer_die_Schuljahre_2024_25_bis_2029_30.pdf) |
| Nordrhein-Westfalen | 6 | 22 | Pass | [Official source](https://www.schulministerium.nrw/service/ferienordnung-nrw-bis-2029-30) |
| Rheinland-Pfalz | 5 | 19 | Pass after summer 2030 addition | [Official source](https://bm.rlp.de/service/ferientermine/) |
| Saarland | 5 | 25 | Pass | [Official source](https://www.saarland.de/SharedDocs/Downloads/DE/mbk/Bildungsserver/allgemeine-informationen/ferienordnung_ab_2024_amtsblatt.pdf?__blob=publicationFile&v=1) |
| Sachsen | 8 | 32 | Pass | [Official source](https://www.schule.sachsen.de/schuljahrestermine-4793.html) |
| Sachsen-Anhalt | 7 | 32 | Pass | [Official source](https://mb.sachsen-anhalt.de/api/media/Ferientermine_2024_bis_2030.pdf?collection=document) |
| Schleswig-Holstein | 6 | 26 | Dates pass; regional wording corrected | [Official source](https://www.schleswig-holstein.de/DE/landesregierung/themen/bildung-hochschulen/ferientermine) |
| Thüringen | 7 | 29 | Pass | [Official source](https://bildung.thueringen.de/fileadmin/ministerium/amtsblatt/2022/Amtsblatt_12_2022.pdf) |
| **Total** | **110** | **474** | **All expected pairs match after changes** | |

The complete source lists and expected pairs are retained in the JSON fixture. Cross-checks also used the KMK calendars for [2025/26](https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/FER2025_26.pdf), [2026/27](https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/FER2026_27.pdf), [2027/28](https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/FER2027_28.pdf) and [2028/29](https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/FER2028_29.pdf). Applicable newer state publications take precedence over older aggregate snapshots.

## Changes included

| Area | Finding and change |
|---|---|
| Rheinland-Pfalz 2030 | Added summer **2030-07-22 to 2030-08-30**, inclusive, to canonical data, the application mirror and source CSV. The [KMK summer schedule](https://www.kmk.org/fileadmin/Dateien/pdf/Ferienkalender/Sommerferienregelung_2025-2030_2022-09-21.pdf) provides the dates. German and English source sections now expose that evidence and the **2026-12-01** verification date. Unverified autumn and Christmas dates were not inferred. |
| Schleswig-Holstein 2029 | Replaced the blanket “one week earlier” autumn wording with the exception for **Sylt, Föhr, Amrum, Helgoland and the Halligen**: **2029-09-28 to 2029-10-19**, while the standard state break starts **2029-10-08**. Standard date records were already correct. See the [state source](https://www.schleswig-holstein.de/DE/landesregierung/themen/bildung-hochschulen/ferientermine) and Ferienverordnung §1(5). |
| Bremen | Added a school-choice explanation near the affected day-after-Ascension rows. Under the [ordinance, §2](https://www.transparenz.bremen.de/metainformationen/verordnung-ueber-die-ferien-fuer-die-schulender-stadtgemeinden-bremen-und-bremerhaven-fuer-die-schuljahre-2024-2025-bis-2029-2030-vom-1-november-2022-186886?template=20_gp_ifg_meta_detail_d), the school conference may set movable days; the listed dates are defaults if no timely school decision is made. Affected dates: **2026-05-15, 2027-05-07, 2028-05-26, 2029-05-11 and 2030-05-31**. |
| Connected-free-time calculation | Made the **Monday–Friday school-week assumption** explicit so users can judge whether the calculation fits their school's timetable. |
| English permanent calendar links | Corrected links on all **80 English state/year pages** to open the English calendar. |
| Calendar popup | Fixed closing the calendar detail popup. |
| Calendar readability | Improved weekday and weekend label contrast, including holiday days on weekends. |

Bremen's caveat applies to the relevant dates, rather than every school-free record. Section 2 also lists **2028-10-02** and **2029-10-04** as fallback movable dates. Families should check their own school's decision.

## Special cases checked

These examples were already represented correctly in the date data and provide useful regression cases:

- **Baden-Württemberg:** **2027-03-25** is separately school-free; regular Easter holidays are **2027-03-30 to 2027-04-03**. **2028-04-13** is also a separate school-free day. See the official state source above.
- **Bayern:** **2027-11-17**, Buß- und Bettag, is school-free under [Article 4 of the Feiertagsgesetz](https://www.gesetze-bayern.de/Content/Document/BayFTG-4). Its school-free status must not be presented as a general statutory public holiday in Bayern.
- **Berlin and Brandenburg:** Berlin includes **2027-05-07** and the **2027-05-18 to 2027-05-19** Pentecost break. Brandenburg's school-specific movable treatment of **2027-05-07** is explained rather than treated as a uniform default holiday. See the respective official schedules above.
- **Hamburg and Hessen:** Hamburg includes the **2027-01-29** mid-year pause and **2027-05-07 to 2027-05-14** Himmelfahrt/Pfingsten interval. Hessen has no uniform winter or Pentecost holiday block; school-specific movable days are outside the default schedule.
- **Mecklenburg-Vorpommern:** General-school and vocational-school rules are distinct. Winter 2028 ends **2028-02-17**, followed by a separate school-free **2028-02-18**. The [2025 amendment](https://www.regierung-mv.de/serviceassistent/download?id=1681582#page=8) removes the former extra November dates in 2026/2027, adds **2029-03-09** and **2029-04-30**, and changes Easter 2030 to **2030-04-17 through 2030-04-26**. The [original ordinance](https://www.regierung-mv.de/serviceassistent/download?id=1650721#page=4) is used only together with that amendment.
- **Saarland:** Christmas 2026 ends **2026-12-31** in the official schedule. There is no Christmas carryover interval into January 2027 to add to that state's count.

## Source and coverage limitations

**Saarland:** the official Amtsblatt dated **2023-02-02**, page **159**, was available as indexed primary-source text. Direct access to its PDF returned **HTTP 403**. Expected dates use that official indexed text and applicable KMK cross-checks; successful direct PDF retrieval is not claimed.

**Thüringen:** the official **Amtsblatt 12/2022**, including the **2029/2030** section on page **7**, was checked through indexed primary-source text. Direct access was blocked by a CAPTCHA. Dates through summer 2029 were also checked against the KMK 2028/29 calendar.

**Schleswig-Holstein:** the latest reviewed state ordinance takes precedence over older aggregate snapshots. The specific 2029 island autumn rule is recorded explicitly instead of extrapolating a relative offset from another year.

**2030:** only published and verified dates are asserted. Schleswig-Holstein already includes autumn and Christmas 2030; the other 15 state calendars remain partial. The Rheinland-Pfalz summer addition does not justify estimating later holidays.

## Technical and UI verification

Public-site checks are a **baseline taken before these changes**. They establish the prior site's route and document health; they do not establish deployment of the current changes.

| Check | Result and boundary |
|---|---|
| Live state/year HTML | **160/160 HTTP success** across 16 states, five years and two languages; no structural errors found in the checked rules. |
| Live HTML structure | Self-canonical, German/English hreflang targets, one H1, title/description, 12 months, unique IDs, local anchors, parseable JSON-LD where present, and image alt/dimensions passed. All state/year URLs were present in the sitemap. |
| Additional live internal URLs | **301/301 HTTP success**, including **80 existing PDF responses** with application/pdf. This does not certify newly regenerated PDF contents. |
| Local data structure | **502 holiday records and 891 public-holiday records passed structural validation.** These counts are separate from the **474 intervals checked against official date sources**. The 891 public-holiday records were not all independently reconciled with official dates in this audit. |
| Node tests and lint | **114 tests passed; lint passed** locally. |
| Static API and subscriptions | **80 state/year API endpoints and 16 state subscription feeds passed** local validation. |
| Vite build and home-language checks | **Passed** locally. |
| English bookmark and popup close | **Passed** in a desktop browser. |
| Rheinland-Pfalz 2030 responsive interaction | **Passed** in a **390px-wide iframe in a desktop browser**, including click behavior. This is not an actual mobile-device test. |
| Full checked build and PDF-dependent validation | **Not completed locally.** PDF generation is blocked because the required Chromium executable is unavailable. The full build and PDF-dependent gates must be verified in **PR CI**. |

Date assertions cover canonical data and its application mirror after the changes. UI checks cover the stated scenarios, not every browser or physical mobile device. PR CI remains necessary before claiming that the full generated output, including newly produced PDFs, has passed.
