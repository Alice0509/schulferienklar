import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";
import "./home-refresh.css";
import "./mobile-flow.css";
import { getUiLocale, localizeTree, translateText } from "./home-i18n.js";
import { getKlareeMoment } from "./klaree-time.js";
import { couldHaveKlareeHoliday, getKlareeSeasonalMoment, getKlareeGreetingControls, isKlareeEasterEventDate } from "./klaree-seasonal.js";
import "./klaree-seasonal.css";
import KlareeHomeHunt from "./KlareeHomeHunt.jsx";
import {
  daysBetween,
  parseDateKey as parseDate,
  toDateKey,
} from "./domain/date.js";
import { getMonthCalendarWeeks } from "./domain/iso-week.js";
import { getBridgeDaySuggestions } from "./domain/bridge-days.js";
import { getVacationOptimizerSuggestions } from "./domain/vacation-optimizer.js";
import {
  getComparisonOverlapData,
  getOverlapMonthKeys,
} from "./domain/overlaps.js";
import {
  findCalendarPublicHolidayForDate,
  getEffectiveFreePeriod,
} from "./domain/periods.js";
import {
  getHolidaysForYear,
  getTravelPeriodMatches,
} from "./domain/travel-check.js";
import { holidayRepository } from "./data/holiday-repository.js";
import { getSchoolHolidayYearCoverage } from "./domain/school-holiday-coverage.js";
import { downloadIcsFile, generateIcsCalendar } from "./utils/ics";

const STORAGE_KEYS = {
  bundesland: "schulferienklar:selected-bundesland",
  year: "schulferienklar:selected-year",
  comparisonStates: "schulferienklar:comparison-states",
  comparisonYear: "schulferienklar:comparison-year",
  vacationBudget: "schulferienklar:vacation-budget",
};

const STATE_DOWNLOAD_SLUGS = Object.freeze({
  BW: "baden-wuerttemberg",
  BY: "bayern",
  BE: "berlin",
  BB: "brandenburg",
  HB: "bremen",
  HH: "hamburg",
  HE: "hessen",
  MV: "mecklenburg-vorpommern",
  NI: "niedersachsen",
  NW: "nordrhein-westfalen",
  RP: "rheinland-pfalz",
  SL: "saarland",
  SN: "sachsen",
  ST: "sachsen-anhalt",
  SH: "schleswig-holstein",
  TH: "thueringen",
});

const TODAY = new Date();
TODAY.setHours(0, 0, 0, 0);

const WEEKDAYS = ["Mo", "Di", "Mi", "Do", "Fr", "Sa", "So"];

const IN_CONTENT_AD_SLOT = "9291651091";
const CALENDAR_SIDEBAR_AD_SLOT = "9134196439";
const MOBILE_EXTRA_AD_SLOT = IN_CONTENT_AD_SLOT; // Reuse the existing approved display unit.

// The shared AdSense loader is already present in index.html.
// Only create the ad unit here, once, without a second loader.
function SchulferienklarInContentAd() {
  const adRef = useRef(null);
  const [adDiagnostic, setAdDiagnostic] = useState("");
  const isAdDebug = new URLSearchParams(window.location.search).get("ads_debug") === "1";

  useEffect(() => {
    const ad = adRef.current;
    if (!ad || window.innerWidth < 360 || ad.dataset.schulferienklarRequested) {
      return;
    }

    let requestError = "";
    // On-device diagnostics are visible only with ?ads_debug=1.
    const reportStatus = () => {
      if (!isAdDebug) return;
      const rect = ad.getBoundingClientRect();
      const adStatus = ad.getAttribute("data-ad-status") || "pending";
      const processing = ad.getAttribute("data-adsbygoogle-status") || "pending";
      const dimensions = `${Math.round(rect.width)}×${Math.round(rect.height)}px`;
      const slotCount = document.querySelectorAll("ins.adsbygoogle").length;
      setAdDiagnostic(`Ad: ${adStatus} · Processing: ${processing} · Size: ${dimensions} · Slots: ${slotCount}${requestError ? ` · Error: ${requestError}` : ""}`);
    };

    let observer;
    if (isAdDebug) {
      observer = new MutationObserver(reportStatus);
      observer.observe(ad, { attributes: true, attributeFilter: ["data-ad-status", "data-adsbygoogle-status", "style"] });
    }

    // Never request the same unit twice, including React StrictMode replay.
    ad.dataset.schulferienklarRequested = "true";
    try {
      (window.adsbygoogle = window.adsbygoogle || []).push({});
    } catch (error) {
      // Do not interrupt the calendar; surface the error only in debug mode.
      requestError = String(error?.message || error).slice(0, 150);
    }
    reportStatus();
    const followUp = isAdDebug ? window.setTimeout(reportStatus, 6000) : null;
    return () => {
      observer?.disconnect();
      if (followUp !== null) window.clearTimeout(followUp);
    };
  }, [isAdDebug]);

  return (
    <aside className={`schulferienklar-in-content-ad${isAdDebug ? " is-ad-debug" : ""}`} aria-label="Werbung">
      <span className="schulferienklar-in-content-label">Anzeige</span>
      <style>{`
        .schulferienklar-in-content-ad {
          display: grid;
          justify-items: center;
          gap: 6px;
          margin: 24px auto;
          min-width: 0;
        }
        .schulferienklar-in-content-label {
          font-size: 0.75rem;
          color: #66727d;
        }
        .schulferienklar-in-content-slot {
          display: block;
          width: 320px;
          height: 100px;
        }
        .schulferienklar-in-content-ad:not(.is-ad-debug):has(.schulferienklar-in-content-slot[data-ad-status="unfilled"]),
        .schulferienklar-in-content-ad:not(.is-ad-debug):has(.schulferienklar-in-content-slot[data-ad-status="unfill-optimized"]) {
          display: none;
        }
        .schulferienklar-ad-diagnostic {
          max-width: 100%;
          color: #405564;
          background: #eef3f6;
          font: 12px/1.5 ui-monospace, monospace;
          overflow-wrap: anywhere;
          padding: 6px 8px;
          border-radius: 5px;
        }
        @media (max-width: 359px) {
          .schulferienklar-in-content-ad { display: none; }
        }
        @media (min-width: 560px) {
          .schulferienklar-in-content-slot { width: 468px; height: 60px; }
        }
        @media (min-width: 800px) {
          .schulferienklar-in-content-slot { width: 728px; height: 90px; }
        }
      `}</style>
      <ins
        ref={adRef}
        className="adsbygoogle schulferienklar-in-content-slot"
        data-ad-client="ca-pub-8336348698974993"
        data-ad-slot={IN_CONTENT_AD_SLOT}
      />
      {isAdDebug && <code className="schulferienklar-ad-diagnostic" role="status">{adDiagnostic || "Checking AdSense status…"}</code>}
    </aside>
  );
}

function SchulferienklarCalendarSidebarAd() {
  const adRef = useRef(null);
  const [isWideDesktop, setIsWideDesktop] = useState(
    () => window.matchMedia("(min-width: 1160px)").matches
  );

  useEffect(() => {
    const desktopQuery = window.matchMedia("(min-width: 1160px)");
    const syncDesktop = () => setIsWideDesktop(desktopQuery.matches);
    desktopQuery.addEventListener("change", syncDesktop);
    syncDesktop();
    return () => desktopQuery.removeEventListener("change", syncDesktop);
  }, []);

  useEffect(() => {
    // Crucial: on mobile, the sidebar <ins class="adsbygoogle"> must
    // not exist in the DOM at all. A CSS-hidden preceding ad can intercept
    // the single adsbygoogle.push() intended for the visible homepage ad.
    if (!isWideDesktop) return;

    const ad = adRef.current;
    if (!ad || ad.dataset.schulferienklarRequested) return;

    // After browser layout, request only if the desktop slot is visible.
    // Scheduling here also handles React StrictMode effect replay safely.
    const frame = window.requestAnimationFrame(() => {
      if (!ad.isConnected || !ad.getClientRects().length ||
          ad.dataset.schulferienklarRequested) return;
      ad.dataset.schulferienklarRequested = "true";
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // An ad blocker or rejected request must never break the calendar.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isWideDesktop]);

  // Do not render even an uninitialized <ins> on mobile or small desktops.
  if (!isWideDesktop) return null;

  return (
    <div className="schulferienklar-calendar-sidebar-ad" aria-label="Werbung">
      <span className="schulferienklar-in-content-label">Anzeige</span>
      <style>{`
        .schulferienklar-calendar-sidebar-ad {
          display: grid;
          justify-items: center;
          gap: 6px;
          min-width: 0;
          margin-top: 22px;
          border-top: 1px solid #dfe5e8;
          padding-top: 22px;
        }
        .schulferienklar-calendar-sidebar-slot {
          display: block;
          width: 300px;
          height: 250px;
        }
      `}</style>
      <ins
        ref={adRef}
        className="adsbygoogle schulferienklar-calendar-sidebar-slot"
        data-ad-client="ca-pub-8336348698974993"
        data-ad-slot={CALENDAR_SIDEBAR_AD_SLOT}
      />
    </div>
  );
}

// Mobile-only additional units are mounted near the viewport, never as
// hidden <ins> tags. This avoids the earlier unprocessed-ad collision.
function SchulferienklarMobileExtraAd({ placement }) {
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia("(min-width: 360px) and (max-width: 760px)").matches
  );
  const [isNearViewport, setIsNearViewport] = useState(false);
  const containerRef = useRef(null);
  const adRef = useRef(null);

  useEffect(() => {
    const query = window.matchMedia("(min-width: 360px) and (max-width: 760px)");
    const update = () => setIsMobile(query.matches);
    query.addEventListener("change", update);
    update();
    return () => query.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!isMobile || isNearViewport) return;
    const container = containerRef.current;
    if (!container) return;
    if (!("IntersectionObserver" in window)) {
      setIsNearViewport(true);
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setIsNearViewport(true);
        observer.disconnect();
      }
    }, { rootMargin: "500px 0px" });
    observer.observe(container);
    return () => observer.disconnect();
  }, [isMobile, isNearViewport]);

  useEffect(() => {
    if (!isMobile || !isNearViewport) return;
    const ad = adRef.current;
    if (!ad || ad.dataset.schulferienklarRequested) return;
    const frame = window.requestAnimationFrame(() => {
      // The node must be genuinely mounted and laid out before asking AdSense.
      if (!ad.isConnected || !ad.getClientRects().length ||
          ad.dataset.schulferienklarRequested) return;
      ad.dataset.schulferienklarRequested = "true";
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch {
        // Never block calendar navigation if an ad is rejected or blocked.
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isMobile, isNearViewport]);

  // Critical: desktop must not contain any of these mobile-only <ins> nodes.
  if (!isMobile) return null;

  return (
    <aside
      ref={containerRef}
      className="schulferienklar-mobile-extra-ad"
      data-ad-placement={placement}
      aria-label="Werbung"
      aria-hidden={!isNearViewport}
    >
      <style>{`
        .schulferienklar-mobile-extra-ad {
          display: grid;
          justify-items: center;
          align-content: center;
          min-width: 0;
          min-height: 1px;
          margin: 24px auto;
          gap: 6px;
        }
        .schulferienklar-mobile-extra-slot {
          display: block;
          width: 320px;
          height: 100px;
        }
        .schulferienklar-mobile-extra-ad:has(.schulferienklar-mobile-extra-slot[data-ad-status="unfilled"]),
        .schulferienklar-mobile-extra-ad:has(.schulferienklar-mobile-extra-slot[data-ad-status="unfill-optimized"]) {
          display: none;
        }
      `}</style>
      {isNearViewport && (
        <>
          <span className="schulferienklar-in-content-label">Anzeige</span>
          <ins
            ref={adRef}
            className="adsbygoogle schulferienklar-mobile-extra-slot"
            data-ad-client="ca-pub-8336348698974993"
            data-ad-slot={MOBILE_EXTRA_AD_SLOT}
          />
        </>
      )}
    </aside>
  );
}

function getFreePeriodStatus(holiday, publicHolidays = []) {
  const period = getEffectiveFreePeriod(holiday, publicHolidays);

  if (!period) {
    return null;
  }

  const start = parseDate(period.startDate);
  const end = parseDate(period.endDate);

  if (start <= TODAY && TODAY <= end) {
    return {
      value: "Heute",
      label: "freie Zeit läuft",
      state: "active",
      period,
    };
  }

  const daysUntil = daysBetween(TODAY, start);

  if (daysUntil === 0) {
    return {
      value: "Heute",
      label: "freie Zeit startet",
      state: "today",
      period,
    };
  }

  return {
    value: String(daysUntil),
    label:
      daysUntil === 1 ? "Tag bis zur freien Zeit" : "Tage bis zur freien Zeit",
    state: "upcoming",
    period,
  };
}

function formatDate(value) {
  return new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(parseDate(value));
}

function formatCompactDateRange(startValue, endValue) {
  const startDate = parseDate(startValue);
  const endDate = parseDate(endValue);
  const sameMonth = startDate.getMonth() === endDate.getMonth();
  const sameYear = startDate.getFullYear() === endDate.getFullYear();

  if (sameMonth && sameYear) {
    const startDay = new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
      day: "2-digit",
    }).format(startDate);
    const endDateLabel = new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
      day: "2-digit",
      month: "short",
    }).format(endDate);

    return getUiLocale() === "en" ? `${startDay}–${endDateLabel}` : `${startDay}.–${endDateLabel}`;
  }

  return `${formatDate(startValue)} – ${formatDate(endValue)}`;
}

function formatWeekdayDate(value) {
  return new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parseDate(value));
}

function formatWeekdayCompactDateRange(startValue, endValue) {
  const startDate = parseDate(startValue);
  const endDate = parseDate(endValue);
  const sameYear = startDate.getFullYear() === endDate.getFullYear();

  const startLabel = new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(startDate);

  const endLabel = new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(endDate);

  return `${startLabel} – ${endLabel}`;
}

function formatMonth(year, monthIndex) {
  return new Intl.DateTimeFormat(getUiLocale() === "en" ? "en-GB" : "de-DE", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, monthIndex, 1));
}

function getHolidayDuration(holiday) {
  return (
    daysBetween(parseDate(holiday.startDate), parseDate(holiday.endDate)) + 1
  );
}

function getDaysUntil(holiday) {
  return daysBetween(TODAY, parseDate(holiday.startDate));
}

function formatDayCount(count, singular = getUiLocale() === "en" ? "day" : "Tag", plural = getUiLocale() === "en" ? "days" : "Tage") {
  return `${count} ${count === 1 ? singular : plural}`;
}

function getHolidayLabel(holiday) {
  if (getUiLocale() === "en") {
    return holiday?.name?.en ||
      translateText(holiday?.name?.de || holiday?.type || "Ferien", "en");
  }
  return holiday?.name?.de || holiday?.type || "Ferien";
}

function getPublicHolidayName(holiday) {
  if (getUiLocale() === "en") {
    return holiday?.name?.en ||
      translateText(holiday?.name?.de || holiday?.name || "Feiertag", "en");
  }
  return holiday?.name?.de || holiday?.name || "Feiertag";
}

function isLimitedScopePublicHoliday(holiday) {
  return (
    (holiday?.category === "public_holiday" ||
      holiday?.type === "public_holiday") &&
    (holiday.scope === "regional" || holiday.scope === "local")
  );
}

function getPublicHolidayScopeText(holiday) {
  if (holiday?.scope === "regional") {
    return "regional (gilt nur in bestimmten Gemeinden)";
  }

  if (holiday?.scope === "local") {
    return "nur lokal";
  }

  return "";
}

function getCalendarHolidayLabel(holiday) {
  const label = getHolidayLabel(holiday);

  if (!isLimitedScopePublicHoliday(holiday)) {
    return label;
  }

  return `${label} · ${translateText(getPublicHolidayScopeText(holiday))}`;
}

function getNextHoliday(holidays) {
  return holidays
    .filter((holiday) => parseDate(holiday.endDate) >= TODAY)
    .sort((a, b) => parseDate(a.startDate) - parseDate(b.startDate))[0];
}

function getHeroPattern(code) {
  const patterns = {
    BY: "mountains",
    BE: "city",
    HH: "water",
    SH: "waves",
    MV: "coast",
    BB: "forest",
    BW: "hills",
    NW: "parks",
  };

  return patterns[code] || "calendar";
}

function getHolidayTone(holiday) {
  if (!holiday) return "";

  if (holiday.category === "public_holiday") {
    return "public";
  }

  if (holiday.category === "state_school_free_day") {
    return "special";
  }

  const type = holiday.type || "";

  if (type.includes("summer")) return "summer";
  if (type.includes("christmas")) return "christmas";
  if (type.includes("easter")) return "easter";
  if (type.includes("autumn")) return "autumn";
  if (type.includes("winter") || type.includes("spring")) return "spring";

  return "holiday";
}

function getCalendarMonthKeys(calendarYear) {
  return Array.from({ length: 12 }, (_, index) => {
    return `${calendarYear}-${String(index + 1).padStart(2, "0")}`;
  });
}

function CalendarWeekHeading() {
  const english = getUiLocale() === "en";
  const label = english ? "ISO calendar week" : "ISO-Kalenderwoche";

  return (
    <span className="calendar-week-heading" title={label} aria-label={label}>
      {english ? "Wk" : "KW"}
    </span>
  );
}

function CalendarWeekNumber({ week, weekYear }) {
  const label = getUiLocale() === "en"
    ? `ISO week ${week}, ${weekYear}`
    : `Kalenderwoche ${week}, ${weekYear}`;

  return (
    <span className="calendar-week-number" role="note" title={label} aria-label={label}>
      {week}
    </span>
  );
}

function findHolidayForDate(date, holidays, publicHolidays = []) {
  const key = toDateKey(date);

  const publicHoliday = findCalendarPublicHolidayForDate(
    date,
    publicHolidays,
  );

  if (publicHoliday) {
    return {
      ...publicHoliday,
      category: "public_holiday",
      startDate: publicHoliday.date,
      endDate: publicHoliday.date,
    };
  }

  const schoolHoliday = holidays.find((holiday) => {
    return holiday.startDate <= key && key <= holiday.endDate;
  });

  if (schoolHoliday) {
    return schoolHoliday;
  }

  return null;
}

function findFreePeriodForDate(date, holidays, publicHolidays = []) {
  const key = toDateKey(date);

  return holidays.find((holiday) => {
    const period = getEffectiveFreePeriod(holiday, publicHolidays);

    if (!period) {
      return false;
    }

    return period.startDate <= key && key <= period.endDate;
  });
}

function HolidayCalendar({
  holidays,
  publicHolidays = [],
  selectedYear,
  customMonthKeys = null,
  showLegend = true,
}) {
  const monthKeys = useMemo(() => {
    return customMonthKeys || getCalendarMonthKeys(selectedYear);
  }, [customMonthKeys, selectedYear]);

  const [selectedDayDetail, setSelectedDayDetail] = useState(null);

  useEffect(() => {
    setSelectedDayDetail(null);
  }, [selectedYear, customMonthKeys]);

  if (monthKeys.length === 0) {
    return (
      <p className="empty-state">
        Keine kommenden Ferien für die Kalenderansicht gefunden.
      </p>
    );
  }

  return localizeTree((
    <div className="calendar-view">
      {showLegend && (
        <div className="calendar-legend">
          <span>
            <i className="legend-swatch legend-holiday" /> Ferien
          </span>
          <span>
            <i className="legend-swatch legend-public" /> Feiertag
          </span>
          <span>
            <i className="legend-swatch legend-public legend-limited" /> regional/lokal
          </span>
          <span>
            <i className="legend-swatch legend-special" /> Unterrichtsfrei
          </span>
          <span>
            <i className="legend-outline" /> freie Zeit rund um Ferien
          </span>
        </div>
      )}

      <div className="calendar-grid">
        {monthKeys.map((key) => {
          const [yearText, monthText] = key.split("-");
          const year = Number(yearText);
          const monthIndex = Number(monthText) - 1;
          const weeks = getMonthCalendarWeeks(year, monthIndex + 1);

          return (
            <section className="month-card" key={key}>
              <h3>{formatMonth(year, monthIndex)}</h3>

              <div className="weekday-row">
                <CalendarWeekHeading />
                {(getUiLocale() === "en" ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] : WEEKDAYS).map((day) => (
                  <span key={day}>{day}</span>
                ))}
              </div>

              <div className="month-days">
                {weeks.map(({ week, weekYear, mondayDate, days }) => (
                  <div
                    className="calendar-week-row"
                    key={mondayDate}
                    data-iso-week={`${weekYear}-W${String(week).padStart(2, "0")}`}
                  >
                    <CalendarWeekNumber week={week} weekYear={weekYear} />
                    {days.map((dayKey, index) => {
                      if (!dayKey) {
                        return (
                          <span
                            className="calendar-day empty"
                            key={`empty-${index}`}
                            aria-hidden="true"
                          />
                        );
                      }

                      const date = parseDate(dayKey);
                      const holiday = findHolidayForDate(
                        date,
                        holidays,
                        publicHolidays,
                      );
                      const freePeriodHoliday = findFreePeriodForDate(
                        date,
                        holidays,
                        publicHolidays,
                      );
                      const tone = getHolidayTone(holiday);
                      const isToday = toDateKey(date) === toDateKey(TODAY);
                      const isSaturday = date.getDay() === 6;
                      const isSunday = date.getDay() === 0;
                      const isFreePeriodOnly =
                        Boolean(freePeriodHoliday) && !holiday;

                      const holidayLabel = holiday
                        ? getCalendarHolidayLabel(holiday)
                        : "";
                      const freePeriodLabel =
                        isFreePeriodOnly && freePeriodHoliday
                          ? `Freie Zeit rund um ${getHolidayLabel(freePeriodHoliday)}`
                          : "";
                      const dayDetailLabel = holidayLabel || freePeriodLabel;

                      return (
                        <button
                          className={[
                            "calendar-day",
                            isSaturday ? "is-saturday" : "",
                            isSunday ? "is-sunday" : "",
                            isFreePeriodOnly ? "is-free-period" : "",
                            holiday ? "is-highlighted" : "",
                            tone ? `tone-${tone}` : "",
                            isLimitedScopePublicHoliday(holiday)
                              ? "is-limited-scope"
                              : "",
                            isToday ? "is-today" : "",
                            dayDetailLabel ? "has-day-detail" : "",
                            selectedDayDetail?.dateKey === dayKey
                              ? "is-selected-detail"
                              : "",
                          ].join(" ")}
                          key={dayKey}
                          type="button"
                          data-date={dayKey}
                          title={dayDetailLabel}
                          aria-label={
                            dayDetailLabel
                              ? `${formatDate(dayKey)}: ${dayDetailLabel}`
                              : formatDate(dayKey)
                          }
                          onClick={() => {
                            if (!dayDetailLabel) {
                              setSelectedDayDetail(null);
                              return;
                            }

                            setSelectedDayDetail({
                              dateKey: dayKey,
                              label: dayDetailLabel,
                            });
                          }}
                        >
                          <span>{date.getDate()}</span>
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
      </div>

      {selectedDayDetail && (
        <div className="calendar-day-detail" role="status" aria-live="polite">
          <strong>{formatDate(selectedDayDetail.dateKey)}</strong>
          <span>{selectedDayDetail.label}</span>
        </div>
      )}
    </div>
  ), getUiLocale());
}

function MobileActiveMonthCalendar({
  holidays,
  publicHolidays = [],
  selectedYear,
}) {
  const monthKeys = useMemo(
    () => getCalendarMonthKeys(selectedYear),
    [selectedYear],
  );

  const initialMonthIndex = useMemo(() => {
    const currentMonthKey = toDateKey(TODAY).slice(0, 7);
    const currentIndex = monthKeys.indexOf(currentMonthKey);
    return currentIndex >= 0 ? currentIndex : 0;
  }, [monthKeys]);

  const [activeMonthIndex, setActiveMonthIndex] = useState(initialMonthIndex);
  const pointerStartRef = useRef(null);

  useEffect(() => {
    setActiveMonthIndex(initialMonthIndex);
  }, [initialMonthIndex]);

  if (monthKeys.length === 0) {
    return null;
  }

  const safeActiveMonthIndex = Math.min(activeMonthIndex, monthKeys.length - 1);
  const activeMonthKey = monthKeys[safeActiveMonthIndex];
  const [yearText, monthText] = activeMonthKey.split("-");
  const activeMonthLabel = formatMonth(Number(yearText), Number(monthText) - 1);
  const isCurrentYear = selectedYear === TODAY.getFullYear();
  const isViewingCurrentMonth =
    isCurrentYear && safeActiveMonthIndex === initialMonthIndex;
  const currentYearUrl = `${getUiLocale() === "en" ? "/en/calendar.html" : "/"}?year=${TODAY.getFullYear()}#ferienkalender`;

  const goToCurrentMonth = () => {
    setActiveMonthIndex(initialMonthIndex);
  };

  const goToPreviousMonth = () => {
    setActiveMonthIndex((current) => Math.max(0, current - 1));
  };

  const goToNextMonth = () => {
    setActiveMonthIndex((current) =>
      Math.min(monthKeys.length - 1, current + 1),
    );
  };

  const handlePointerDown = (event) => {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }

    pointerStartRef.current = {
      x: event.clientX,
      y: event.clientY,
      time: Date.now(),
    };
  };

  const handlePointerUp = (event) => {
    const pointerStart = pointerStartRef.current;

    if (!pointerStart) {
      return;
    }

    const deltaX = event.clientX - pointerStart.x;
    const deltaY = event.clientY - pointerStart.y;
    const elapsed = Date.now() - pointerStart.time;

    pointerStartRef.current = null;

    const isHorizontalSwipe =
      Math.abs(deltaX) >= 44 &&
      Math.abs(deltaX) > Math.abs(deltaY) * 1.25 &&
      elapsed <= 1000;

    if (!isHorizontalSwipe) {
      return;
    }

    if (deltaX < 0) {
      goToNextMonth();
    } else {
      goToPreviousMonth();
    }
  };

  const handlePointerCancel = () => {
    pointerStartRef.current = null;
  };

  return localizeTree((
    <section
      className="panel mobile-active-month-calendar"
      aria-labelledby="mobile-month-title"
      onPointerDown={handlePointerDown}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerCancel}
    >
      <div className="section-header mobile-month-header">
        <div>
          <p className="eyebrow">Heute im Blick</p>
          <h3 id="mobile-month-title">
            {isCurrentYear ? "Aktueller Monat" : "Monatsansicht"}
          </h3>
        </div>
        <span className="small-pill">Wischen oder tippen</span>
      </div>

      {!isCurrentYear && (
        <a
          className="current-year-link"
          href={currentYearUrl}
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();

            localStorage.setItem(
              STORAGE_KEYS.year,
              String(TODAY.getFullYear()),
            );
            window.location.assign(currentYearUrl);
          }}
        >
          Aktuelles Jahr anzeigen
        </a>
      )}

      {isCurrentYear && !isViewingCurrentMonth && (
        <button
          className="current-year-link"
          type="button"
          onPointerDown={(event) => {
            event.stopPropagation();
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
          }}
          onClick={(event) => {
            event.stopPropagation();
            goToCurrentMonth();
          }}
        >
          Aktueller Monat anzeigen
        </button>
      )}

      <div
        className="mobile-month-controls compact-month-controls"
        aria-label="Monat wechseln"
      >
        <button
          className="month-nav-button"
          type="button"
          onClick={goToPreviousMonth}
          disabled={safeActiveMonthIndex === 0}
          aria-label="Vorheriger Monat"
        >
          <span aria-hidden="true">‹</span>
        </button>

        <div className="mobile-month-current" aria-live="polite">
          <strong>{activeMonthLabel}</strong>
          <span>
            {safeActiveMonthIndex + 1} von {monthKeys.length} · wischen
          </span>
        </div>

        <button
          className="month-nav-button"
          type="button"
          onClick={goToNextMonth}
          disabled={safeActiveMonthIndex === monthKeys.length - 1}
          aria-label="Nächster Monat"
        >
          <span aria-hidden="true">›</span>
        </button>
      </div>

      <HolidayCalendar
        holidays={holidays}
        publicHolidays={publicHolidays}
        selectedYear={selectedYear}
        customMonthKeys={[activeMonthKey]}
        showLegend={false}
      />
    </section>
  ), getUiLocale());
}

function isStandaloneAppMode() {
  return (
    window.matchMedia?.("(display-mode: standalone)").matches === true ||
    window.navigator.standalone === true
  );
}

export default function App() {
  // Take a one-time snapshot: Klaree never jumps between poses while someone plans.
  const [klareeArrival] = useState(() => new Date());
  const [seasonalPublicHolidayDataset, setSeasonalPublicHolidayDataset] = useState(null);
  const [isKlareeBannerDismissed, setIsKlareeBannerDismissed] = useState(false);
  const klareeGreetingDialogRef = useRef(null);
  const [index, setIndex] = useState(null);
  const [selectedCode, setSelectedCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get("state") ||
      localStorage.getItem(STORAGE_KEYS.bundesland) ||
      "BY"
    );
  });
  const [selectedYear, setSelectedYear] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const queryYear = Number(params.get("year"));

    if (Number.isFinite(queryYear) && queryYear > 0) {
      return queryYear;
    }

    return TODAY.getFullYear();
  });
  const [availablePublicHolidayYears, setAvailablePublicHolidayYears] =
    useState([TODAY.getFullYear()]);
  const [viewMode, setViewMode] = useState("calendar");
  const [showAllStates, setShowAllStates] = useState(false);
  const [isStateMenuOpen, setIsStateMenuOpen] = useState(false);
  const [isSiteMenuOpen, setIsSiteMenuOpen] = useState(false);
  const [isFooterVisible, setIsFooterVisible] = useState(false);
  const [isTravelSectionOpen, setIsTravelSectionOpen] = useState(false);
  const [isBridgeControlsOpen, setIsBridgeControlsOpen] = useState(false);
  const [isComparisonSectionOpen, setIsComparisonSectionOpen] = useState(false);
  const [isComparisonPickerOpen, setIsComparisonPickerOpen] = useState(false);
  const [comparisonCodes, setComparisonCodes] = useState(() => {
    try {
      const storedCodes = JSON.parse(
        localStorage.getItem(STORAGE_KEYS.comparisonStates) || "[]",
      );

      return Array.isArray(storedCodes) ? storedCodes.slice(0, 4) : [];
    } catch {
      return [];
    }
  });
  const [comparisonDatasets, setComparisonDatasets] = useState({});
  const [activeOverlapMonthIndex, setActiveOverlapMonthIndex] = useState(0);
  const [showOverlapDetails, setShowOverlapDetails] = useState(false);
  const [travelCheckCode, setTravelCheckCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get("state") ||
      localStorage.getItem(STORAGE_KEYS.bundesland) ||
      "BY"
    );
  });
  const [travelStartDate, setTravelStartDate] = useState("");
  const [travelEndDate, setTravelEndDate] = useState("");
  const [travelDataset, setTravelDataset] = useState(null);
  const [travelPublicHolidayDataset, setTravelPublicHolidayDataset] =
    useState(null);
  const [travelDataLoading, setTravelDataLoading] = useState(false);
  const [bridgeDayCode, setBridgeDayCode] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return (
      params.get("state") ||
      localStorage.getItem(STORAGE_KEYS.bundesland) ||
      "BY"
    );
  });
  const [bridgeDayYear, setBridgeDayYear] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const queryYear = Number(params.get("year"));
    const storedYear = Number(localStorage.getItem(STORAGE_KEYS.year));

    if (Number.isInteger(queryYear) && queryYear > 0) {
      return queryYear;
    }

    return Number.isInteger(storedYear) && storedYear > 0
      ? storedYear
      : TODAY.getFullYear();
  });
  const [vacationDayBudget, setVacationDayBudget] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    const queryBudget = Number(params.get("vacationDays"));
    const storedBudget = Number(
      localStorage.getItem(STORAGE_KEYS.vacationBudget),
    );

    if (
      Number.isInteger(queryBudget) &&
      queryBudget >= 1 &&
      queryBudget <= 30
    ) {
      return queryBudget;
    }

    return Number.isInteger(storedBudget) &&
      storedBudget >= 1 &&
      storedBudget <= 30
      ? storedBudget
      : 4;
  });
  const [bridgeDayPublicHolidayDataset, setBridgeDayPublicHolidayDataset] =
    useState(null);
  const [bridgeDayLoading, setBridgeDayLoading] = useState(false);
  const [comparisonYear, setComparisonYear] = useState(() => {
    const storedYear = Number(
      localStorage.getItem(STORAGE_KEYS.comparisonYear),
    );

    return Number.isFinite(storedYear) && storedYear > 0
      ? storedYear
      : TODAY.getFullYear();
  });

  useEffect(() => {
    // The fixed mobile menu must not cover the footer's consent controls
    // or the Google-managed privacy strip at the bottom of the viewport.
    if (!("IntersectionObserver" in window)) return;
    const footer = document.querySelector("footer.site-footer");
    if (!footer) return;
    const observer = new IntersectionObserver(([entry]) => {
      setIsFooterVisible(Boolean(entry?.isIntersecting));
    });
    observer.observe(footer);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.bundesland, selectedCode);
  }, [selectedCode]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.year, String(selectedYear));
  }, [selectedYear]);

  useEffect(() => {
    setBridgeDayCode(selectedCode);
  }, [selectedCode]);

  useEffect(() => {
    setBridgeDayYear(selectedYear);
  }, [selectedYear]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.vacationBudget,
      String(vacationDayBudget),
    );
  }, [vacationDayBudget]);

  useEffect(() => {
    setComparisonCodes((currentCodes) => {
      const nextCodes = [
        selectedCode,
        ...currentCodes.filter((code) => code !== selectedCode),
      ].slice(0, 4);

      localStorage.setItem(
        STORAGE_KEYS.comparisonStates,
        JSON.stringify(nextCodes),
      );
      return nextCodes;
    });
  }, [selectedCode]);

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEYS.comparisonStates,
      JSON.stringify(comparisonCodes),
    );
  }, [comparisonCodes]);

  useEffect(() => {
    localStorage.setItem(STORAGE_KEYS.comparisonYear, String(comparisonYear));
  }, [comparisonYear]);
  useEffect(() => {
    if (window.location.hash !== "#ferienkalender") return;

    const scrollToCalendar = () => {
      document.getElementById("ferienkalender")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    };

    window.setTimeout(scrollToCalendar, 0);
    window.setTimeout(scrollToCalendar, 250);
  }, [selectedYear]);

  useEffect(() => {
    if (window.location.hash !== "#brueckentage") {
      return;
    }

    setIsBridgeControlsOpen(true);

    const scrollToPlanner = () => {
      document.getElementById("brueckentage")?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
    };

    window.setTimeout(scrollToPlanner, 0);
    window.setTimeout(scrollToPlanner, 250);
  }, []);

  const [dataset, setDataset] = useState(null);
  const [publicHolidayDataset, setPublicHolidayDataset] = useState(null);
  const [loading, setLoading] = useState(true);
  const [datasetLoading, setDatasetLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    async function loadIndex() {
      try {
        setLoading(true);
        const data = await holidayRepository.loadSchoolHolidayIndex();
        setIndex(data);

        const storedCode = localStorage.getItem(STORAGE_KEYS.bundesland);
        const hasStoredDataset = data.datasets?.some((item) => {
          return item.bundeslandCode === storedCode;
        });

        if (!hasStoredDataset && data.datasets?.length > 0) {
          const defaultDataset =
            data.datasets.find((item) => item.bundeslandCode === "BY") ||
            data.datasets[0];

          localStorage.setItem(
            STORAGE_KEYS.bundesland,
            defaultDataset.bundeslandCode,
          );
          setSelectedCode(defaultDataset.bundeslandCode);
        }
      } catch (err) {
        setError(err.message);
      } finally {
        setLoading(false);
      }
    }

    loadIndex();
  }, []);

  const selectedMeta = useMemo(() => {
    return index?.datasets?.find(
      (item) => item.bundeslandCode === selectedCode,
    );
  }, [index, selectedCode]);

  useEffect(() => {
    if (!index?.datasets || comparisonCodes.length === 0) {
      setComparisonDatasets({});
      return;
    }

    let isCancelled = false;

    async function loadComparisonDatasets() {
      const entries = await Promise.all(
        comparisonCodes.map(async (code) => {
          const meta = index.datasets.find(
            (item) => item.bundeslandCode === code,
          );

          if (!meta?.jsonFile) {
            return [code, null];
          }

          try {
            const data =
              await holidayRepository.loadSchoolHolidayDatasetByMeta(meta);

            return [code, data];
          } catch {
            return [code, null];
          }
        }),
      );

      if (!isCancelled) {
        setComparisonDatasets(Object.fromEntries(entries));
      }
    }

    loadComparisonDatasets();

    return () => {
      isCancelled = true;
    };
  }, [index, comparisonCodes]);

  useEffect(() => {
    async function loadDataset() {
      if (!selectedMeta) return;

      try {
        setDatasetLoading(true);
        const data =
          await holidayRepository.loadSchoolHolidayDatasetByMeta(selectedMeta);

        if (!data) {
          throw new Error(
            `${selectedMeta.jsonFile} konnte nicht geladen werden.`,
          );
        }
        setDataset(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setDatasetLoading(false);
      }
    }

    loadDataset();
  }, [selectedMeta]);

  useEffect(() => {
    async function loadPublicHolidays() {
      setPublicHolidayDataset(null);

      try {
        const publicHolidayIndex =
          await holidayRepository.loadPublicHolidayIndex();
        const years = Array.from(
          new Set((publicHolidayIndex.datasets || []).map((item) => item.year)),
        ).sort();

        if (years.length > 0) {
          setAvailablePublicHolidayYears(years);

          if (!years.includes(selectedYear)) {
            setSelectedYear(years[0]);
            return;
          }
        }

        const matchingDataset = publicHolidayIndex.datasets?.find((item) => {
          return (
            item.bundeslandCode === selectedCode && item.year === selectedYear
          );
        });

        if (!matchingDataset) {
          return;
        }

        const data =
          await holidayRepository.loadPublicHolidayDatasetByMeta(
            matchingDataset,
          );

        if (!data) {
          return;
        }
        setPublicHolidayDataset(data);
      } catch {
        setPublicHolidayDataset(null);
      }
    }

    loadPublicHolidays();
  }, [selectedCode, selectedYear]);

  // The main planner can show a future year. Holiday greetings must use the
  // visitor's actual date and the currently selected STATE, never selectedYear.
  useEffect(() => {
    let isCancelled = false;
    if (!couldHaveKlareeHoliday(klareeArrival)) return undefined;

    async function loadGreetingCalendar() {
      try {
        const listing = await holidayRepository.loadPublicHolidayIndex();
        const matchingMeta = listing.datasets?.find((item) =>
          item.bundeslandCode === selectedCode && item.year === klareeArrival.getFullYear());
        if (!matchingMeta) return;
        const value = await holidayRepository.loadPublicHolidayDatasetByMeta(matchingMeta);
        if (!isCancelled) setSeasonalPublicHolidayDataset(value);
      } catch {
        if (!isCancelled) setSeasonalPublicHolidayDataset(null);
      }
    }
    loadGreetingCalendar();
    return () => { isCancelled = true; };
  }, [selectedCode, klareeArrival]);

  const holidays = useMemo(() => {
    return dataset?.holidays
      ? [...dataset.holidays].sort(
          (a, b) => parseDate(a.startDate) - parseDate(b.startDate),
        )
      : [];
  }, [dataset]);

  const selectedYearCoverage = useMemo(() => {
    if (
      datasetLoading ||
      dataset?.sources?.[0]?.bundeslandCode !== selectedCode
    ) {
      return null;
    }

    return getSchoolHolidayYearCoverage(dataset, selectedYear);
  }, [dataset, datasetLoading, selectedCode, selectedYear]);

  const nextHoliday = useMemo(() => getNextHoliday(holidays), [holidays]);

  const upcomingHolidays = useMemo(() => {
    return holidays
      .filter((holiday) => parseDate(holiday.endDate) >= TODAY)
      .slice(0, 8);
  }, [holidays]);

  const todayPublicHoliday = useMemo(() => {
    return findCalendarPublicHolidayForDate(
      TODAY,
      publicHolidayDataset?.holidays || [],
    );
  }, [publicHolidayDataset]);

  const nextHolidayFreeStatus = useMemo(() => {
    return getFreePeriodStatus(
      nextHoliday,
      publicHolidayDataset?.holidays || [],
    );
  }, [nextHoliday, publicHolidayDataset]);

  const bridgeDayDataReady =
    !bridgeDayLoading &&
    bridgeDayPublicHolidayDataset?.bundeslandCode === bridgeDayCode &&
    bridgeDayPublicHolidayDataset?.year === bridgeDayYear &&
    Array.isArray(bridgeDayPublicHolidayDataset?.holidays);

  const bridgeDaySuggestions = useMemo(() => {
    return getBridgeDaySuggestions(
      bridgeDayPublicHolidayDataset?.holidays || [],
      bridgeDayYear,
      TODAY,
    );
  }, [bridgeDayPublicHolidayDataset, bridgeDayYear]);

  const vacationOptimizerSuggestions = useMemo(() => {
    if (!bridgeDayPublicHolidayDataset) {
      return [];
    }

    const minStartDate =
      bridgeDayYear === TODAY.getFullYear() ? toDateKey(TODAY) : null;

    return getVacationOptimizerSuggestions(
      bridgeDayPublicHolidayDataset.holidays || [],
      bridgeDayYear,
      vacationDayBudget,
      {
        limit: 4,
        minStartDate,
      },
    );
  }, [bridgeDayPublicHolidayDataset, bridgeDayYear, vacationDayBudget]);

  useEffect(() => {
    let isCancelled = false;

    async function loadBridgeDayPublicHolidays() {
      setBridgeDayLoading(true);

      try {
        const publicHolidayIndex =
          await holidayRepository.loadPublicHolidayIndex();
        const matchingDataset = publicHolidayIndex.datasets.find((item) => {
          return (
            item.bundeslandCode === bridgeDayCode && item.year === bridgeDayYear
          );
        });

        if (!matchingDataset) {
          if (!isCancelled) {
            setBridgeDayPublicHolidayDataset(null);
          }
          return;
        }

        const data =
          await holidayRepository.loadPublicHolidayDatasetByMeta(
            matchingDataset,
          );

        if (!data) {
          throw new Error("Bridge day public holiday data could not be loaded");
        }

        if (!isCancelled) {
          setBridgeDayPublicHolidayDataset(data);
        }
      } catch {
        if (!isCancelled) {
          setBridgeDayPublicHolidayDataset(null);
        }
      } finally {
        if (!isCancelled) {
          setBridgeDayLoading(false);
        }
      }
    }

    loadBridgeDayPublicHolidays();

    return () => {
      isCancelled = true;
    };
  }, [bridgeDayCode, bridgeDayYear]);

  const travelCheckYear = travelStartDate
    ? Number(travelStartDate.slice(0, 4))
    : selectedYear;

  const travelCheckStates = useMemo(() => {
    const seenCodes = new Set();

    return (index?.datasets || [])
      .filter((item) => {
        if (seenCodes.has(item.bundeslandCode)) {
          return false;
        }

        seenCodes.add(item.bundeslandCode);
        return true;
      })
      .map((item) => {
        return {
          code: item.bundeslandCode,
          name: item.bundeslandName,
        };
      });
  }, [index]);

  const travelPeriodMatches = useMemo(() => {
    return getTravelPeriodMatches(
      travelStartDate,
      travelEndDate,
      travelDataset?.holidays || [],
      travelPublicHolidayDataset?.holidays || [],
    );
  }, [
    travelDataset,
    travelPublicHolidayDataset,
    travelStartDate,
    travelEndDate,
  ]);

  const hasTravelPeriodInput = Boolean(travelStartDate && travelEndDate);
  const isTravelPeriodInvalid =
    hasTravelPeriodInput && travelStartDate > travelEndDate;
  const hasTravelPeriodMatches =
    travelPeriodMatches.schoolHolidayMatches.length > 0 ||
    travelPeriodMatches.publicHolidayMatches.length > 0;

  const travelSchoolHolidayCoverage = useMemo(() => {
    if (
      travelDataLoading ||
      travelDataset?.sources?.[0]?.bundeslandCode !== travelCheckCode
    ) {
      return null;
    }

    return getSchoolHolidayYearCoverage(travelDataset, travelCheckYear);
  }, [travelDataset, travelCheckCode, travelCheckYear, travelDataLoading]);

  const hasTravelCheckData = Boolean(
    travelSchoolHolidayCoverage &&
      travelPublicHolidayDataset?.bundeslandCode === travelCheckCode &&
      travelPublicHolidayDataset?.year === travelCheckYear,
  );
  const isTravelCoveragePartial = travelSchoolHolidayCoverage?.isReady === false;

  useEffect(() => {
    let isCancelled = false;

    async function loadTravelCheckData() {
      if (!index || !Number.isFinite(travelCheckYear)) {
        setTravelDataset(null);
        setTravelPublicHolidayDataset(null);
        return;
      }

      setTravelDataLoading(true);

      try {
        const travelMeta = index.datasets.find((item) => {
          return item.bundeslandCode === travelCheckCode;
        });

        if (!travelMeta) {
          if (!isCancelled) {
            setTravelDataset(null);
            setTravelPublicHolidayDataset(null);
          }
          return;
        }

        const holidayData =
          await holidayRepository.loadSchoolHolidayDatasetByMeta(travelMeta);

        if (!holidayData) {
          throw new Error("Travel holiday data could not be loaded");
        }

        const publicHolidayIndex =
          await holidayRepository.loadPublicHolidayIndex();
        const publicHolidayMeta = publicHolidayIndex.datasets.find((item) => {
          return (
            item.bundeslandCode === travelCheckCode &&
            item.year === travelCheckYear
          );
        });

        let publicHolidayData = null;

        if (publicHolidayMeta) {
          publicHolidayData =
            await holidayRepository.loadPublicHolidayDatasetByMeta(
              publicHolidayMeta,
            );
        }

        if (!isCancelled) {
          setTravelDataset(holidayData);
          setTravelPublicHolidayDataset(publicHolidayData);
        }
      } catch {
        if (!isCancelled) {
          setTravelDataset(null);
          setTravelPublicHolidayDataset(null);
        }
      } finally {
        if (!isCancelled) {
          setTravelDataLoading(false);
        }
      }
    }

    loadTravelCheckData();

    return () => {
      isCancelled = true;
    };
  }, [index, travelCheckCode, travelCheckYear]);

  const selectedStateDataset = index?.datasets?.find((item) => {
    return item.bundeslandCode === selectedCode;
  });

  const comparisonSummaries = useMemo(() => {
    return comparisonCodes
      .map((code) => {
        const meta = index?.datasets?.find(
          (item) => item.bundeslandCode === code,
        );
        const stateHolidays = comparisonDatasets[code]?.holidays || [];
        const holidaysForYear = getHolidaysForYear(
          stateHolidays,
          comparisonYear,
        );

        if (!meta) {
          return null;
        }

        return {
          code,
          name: meta.bundeslandName,
          holidayCount: holidaysForYear.length,
          holidaysForYear,
        };
      })
      .filter(Boolean);
  }, [comparisonCodes, comparisonDatasets, comparisonYear, index]);

  const comparisonCoverage = useMemo(() => {
    return comparisonSummaries.map((summary) => {
      const stateDataset = comparisonDatasets[summary.code];
      const coverage =
        stateDataset?.sources?.[0]?.bundeslandCode === summary.code
          ? getSchoolHolidayYearCoverage(stateDataset, comparisonYear)
          : null;

      return {
        ...summary,
        coverage,
        isLoading: stateDataset === undefined,
      };
    });
  }, [comparisonSummaries, comparisonDatasets, comparisonYear]);

  const comparisonDataLoading = comparisonCoverage.some((item) => item.isLoading);
  const unavailableComparisonStates = comparisonCoverage.filter(
    (item) => !item.isLoading && !item.coverage,
  );
  const partialComparisonStates = comparisonCoverage.filter(
    (item) => item.coverage?.isReady === false,
  );
  const canShowComparisonResults =
    !comparisonDataLoading && unavailableComparisonStates.length === 0;

  const comparisonOverlapData = useMemo(() => {
    return getComparisonOverlapData(comparisonSummaries, comparisonYear, TODAY);
  }, [comparisonSummaries, comparisonYear]);

  const comparisonOverlapPeriods = comparisonOverlapData.periods.slice(0, 6);
  const comparisonOverlapMonthKeys = useMemo(() => {
    return getOverlapMonthKeys(comparisonOverlapData.dayMap);
  }, [comparisonOverlapData]);

  const safeActiveOverlapMonthIndex =
    comparisonOverlapMonthKeys.length > 0
      ? Math.min(activeOverlapMonthIndex, comparisonOverlapMonthKeys.length - 1)
      : 0;
  const activeOverlapMonthKey =
    comparisonOverlapMonthKeys[safeActiveOverlapMonthIndex];

  useEffect(() => {
    setActiveOverlapMonthIndex(0);
    setShowOverlapDetails(false);
  }, [comparisonCodes, comparisonYear]);

  const toggleComparisonCode = (code) => {
    setComparisonCodes((currentCodes) => {
      if (currentCodes.includes(code)) {
        if (code === selectedCode) {
          return currentCodes;
        }

        return currentCodes.filter((item) => item !== code);
      }

      return [...currentCodes, code].slice(0, 4);
    });
  };

  const visibleStateDatasets = showAllStates
    ? index?.datasets || []
    : selectedStateDataset
      ? [selectedStateDataset]
      : [];

  const selectBundesland = (nextCode) => {
    localStorage.setItem(STORAGE_KEYS.bundesland, nextCode);
    setSelectedCode(nextCode);
    setIsStateMenuOpen(false);
  };

  const currentMonthKey = `${TODAY.getFullYear()}-${String(
    TODAY.getMonth() + 1,
  ).padStart(2, "0")}`;

  const shouldShowCurrentMonthPreview = selectedYear === TODAY.getFullYear();

  const scrollToSection = (sectionId) => {
    if (sectionId === "reisezeit") {
      setIsTravelSectionOpen(true);
    }

    if (sectionId === "brueckentage") {
      setIsBridgeControlsOpen(true);
    }

    if (sectionId === "vergleich") {
      setIsComparisonSectionOpen(true);
    }

    const target = document.getElementById(sectionId);

    if (!target) {
      setIsSiteMenuOpen(false);
      return;
    }

    const offset = window.innerWidth >= 900 ? 96 : 72;
    const top = target.getBoundingClientRect().top + window.scrollY - offset;

    window.scrollTo({
      top: Math.max(top, 0),
      behavior: "smooth",
    });

    setIsSiteMenuOpen(false);
  };

  const handleDownloadIcs = () => {
    const content = generateIcsCalendar({
      holidays,
      publicHolidays: publicHolidayDataset?.holidays || [],
      selectedCode,
      selectedYear,
    });

    downloadIcsFile({
      content,
      selectedCode,
      selectedYear,
    });
  };

  const subscriptionCalendarUrl = `https://www.schulferienklar.de/calendar/${selectedCode.toLowerCase()}.ics`;
  const subscriptionCalendarWebcalUrl = subscriptionCalendarUrl.replace(
    /^https:/,
    "webcal:",
  );

  const selectedStateSlug = STATE_DOWNLOAD_SLUGS[selectedCode];
  const annualCalendarPdfUrl = selectedStateSlug
    ? `/downloads/schulferien-${selectedStateSlug}-${selectedYear}.pdf`
    : null;
  const annualCalendarPdfFileName = selectedStateSlug
    ? `schulferien-${selectedStateSlug}-${selectedYear}.pdf`
    : null;

  const [isStandaloneApp] = useState(isStandaloneAppMode);
  const [annualPdfShareFile, setAnnualPdfShareFile] = useState(null);
  const [annualPdfShareStatus, setAnnualPdfShareStatus] = useState("idle");
  const [annualPdfActionMessage, setAnnualPdfActionMessage] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    setAnnualPdfShareFile(null);
    setAnnualPdfShareStatus("idle");

    if (!isStandaloneApp) {
      return () => controller.abort();
    }

    if (
      !annualCalendarPdfUrl ||
      !annualCalendarPdfFileName ||
      typeof File !== "function" ||
      typeof navigator.share !== "function" ||
      typeof navigator.canShare !== "function"
    ) {
      setAnnualPdfShareStatus("unsupported");
      return () => controller.abort();
    }

    setAnnualPdfShareStatus("loading");

    fetch(annualCalendarPdfUrl, {
      cache: "force-cache",
      signal: controller.signal,
    })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`PDF request failed: ${response.status}`);
        }

        return response.blob();
      })
      .then((blob) => {
        const file = new File([blob], annualCalendarPdfFileName, {
          type: "application/pdf",
        });

        if (navigator.canShare({ files: [file] })) {
          setAnnualPdfShareFile(file);
          setAnnualPdfShareStatus("ready");
          return;
        }

        setAnnualPdfShareStatus("unsupported");
      })
      .catch((error) => {
        if (error.name !== "AbortError") {
          console.error("PDF preparation failed", error);
          setAnnualPdfShareStatus("error");
        }
      });

    return () => controller.abort();
  }, [
    annualCalendarPdfFileName,
    annualCalendarPdfUrl,
    isStandaloneApp,
  ]);

  const handleAnnualPdfClick = async (event) => {
    setIsSiteMenuOpen(false);

    if (!isStandaloneApp) {
      return;
    }

    event.preventDefault();

    if (
      annualPdfShareStatus === "unsupported" ||
      annualPdfShareStatus === "error"
    ) {
      setAnnualPdfActionMessage(
        "PDF-Dateien können in dieser installierten App nicht gespeichert werden. Öffne Schulferienklar bitte in Chrome.",
      );
      return;
    }

    if (
      annualPdfShareStatus !== "ready" ||
      !annualPdfShareFile ||
      typeof navigator.share !== "function" ||
      !navigator.canShare({ files: [annualPdfShareFile] })
    ) {
      setAnnualPdfActionMessage(
        "Die PDF wird vorbereitet. Bitte tippe gleich noch einmal auf „PDF speichern / teilen“.",
      );
      return;
    }

    try {
      setAnnualPdfActionMessage("");

      await navigator.share({
        files: [annualPdfShareFile],
      });
    } catch (error) {
      if (error?.name !== "AbortError") {
        console.error("PDF sharing failed", error);
        setAnnualPdfActionMessage(
          "Die PDF konnte in der installierten App nicht geteilt werden. Öffne Schulferienklar bitte einmal in Chrome.",
        );
      }
    }
  };

  const pattern = getHeroPattern(selectedCode);
  const locale = getUiLocale();
  const klareeMoment = getKlareeMoment(klareeArrival.getHours(), locale);
  const klareeSeasonalPreview = new URLSearchParams(window.location.search).get("klaree-preview");
  const klareeSeasonal = getKlareeSeasonalMoment({
    date: klareeArrival,
    stateCode: selectedCode,
    holidayDataset: seasonalPublicHolidayDataset,
    locale,
    preview: klareeSeasonalPreview,
  });
  // Every spring, Klaree visits automatically for the same Easter window as
  // her greeting (Easter Sunday -14 through +7 days). Preview stays available
  // year-round; all other seasons keep the ordinary calendar experience.
  const klareeHuntPreview = new URLSearchParams(window.location.search).get("klaree-hunt-preview") === "1";
  const isKlareeEasterSeason = isKlareeEasterEventDate(klareeArrival);
  const showKlareeHomeHunt = klareeHuntPreview || isKlareeEasterSeason;
  const klareeControls = getKlareeGreetingControls(locale);
  const showKlareeSeasonal = Boolean(klareeSeasonal && !isKlareeBannerDismissed);
  const openKlareeGreeting = () => {
    if (!klareeGreetingDialogRef.current?.open) {
      klareeGreetingDialogRef.current?.showModal();
    }
  };
  const targetLanguage = locale === "en" ? "de" : "en";
  const languageUrl = (targetLanguage === "en" ? "/en/calendar.html" : "/") +
    "?state=" + encodeURIComponent(selectedCode) +
    "&year=" + encodeURIComponent(selectedYear);

  return localizeTree((
    <main className="page">
      <button
        className={`floating-site-menu-button ${isSiteMenuOpen ? "is-open" : ""} ${isFooterVisible && !isSiteMenuOpen ? "is-footer-visible" : ""}`}
        type="button"
        aria-expanded={isSiteMenuOpen}
        aria-controls="site-menu"
        onClick={() => setIsSiteMenuOpen((isOpen) => !isOpen)}
      >
        {isSiteMenuOpen ? "× Schließen" : "☰ Menü"}
      </button>

      {annualPdfActionMessage && (
        <div className="pdf-action-toast" role="status">
          <span>{annualPdfActionMessage}</span>
          <button
            type="button"
            onClick={() => setAnnualPdfActionMessage("")}
          >
            Schließen
          </button>
        </div>
      )}

      <section className={`hero hero-${pattern}`}>
        <nav className="topbar">
          <a className="brand" href={locale === "en" ? "/en/calendar.html" : "/"} aria-label="Schulferienklar Startseite">
            <img
              className="brand-mark"
              src="/favicon.svg"
              alt=""
              aria-hidden="true"
              width="36"
              height="36"
            />
            <span>Schulferienklar</span>
          </a>

          <div className="topbar-actions">
            <a className="badge" href="/datenquellen.html">
              Datenquellen &amp; Prüfung
            </a>
            <a className="home-lang-switch" href={languageUrl}
               lang={targetLanguage} hrefLang={targetLanguage}
               aria-label={locale === "en" ? "Switch to German" : "Zur englischen Version wechseln"}>
              {locale === "en" ? "Deutsch" : "English"}
            </a>
            <button
              className="site-menu-button"
              type="button"
              aria-expanded={isSiteMenuOpen}
              aria-controls="site-menu"
              onClick={() => setIsSiteMenuOpen((isOpen) => !isOpen)}
            >
              ☰ Menü
            </button>
          </div>
        </nav>

        {isSiteMenuOpen && (
          <>
            <button
              className="site-menu-backdrop"
              type="button"
              aria-label="Menü schließen"
              onClick={() => setIsSiteMenuOpen(false)}
            />
            <div className="site-menu" id="site-menu">
              <button
                type="button"
                onClick={() => scrollToSection("bundesland-auswahl")}
              >
                Bundesland wählen
              </button>
              <button type="button" onClick={() => scrollToSection("kalender")}>
                Kalender
              </button>
              {annualCalendarPdfUrl && (
                <a
                  className="site-menu-download-link"
                  href={annualCalendarPdfUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  data-download-action={`download-pdf-${selectedStateSlug}-${selectedYear}`}
                  onClick={handleAnnualPdfClick}
                >
                  {isStandaloneApp
                    ? "Jahreskalender speichern / teilen"
                    : "Jahreskalender als PDF"}
                </a>
              )}
              <button
                type="button"
                onClick={() => scrollToSection("reisezeit")}
              >
                Reisezeit prüfen
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("brueckentage")}
              >
                Urlaubsplaner
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("vergleich")}
              >
                Vergleich
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("bundeslaender")}
              >
                Bundesländer
              </button>
              <button
                type="button"
                onClick={() => scrollToSection("app-speichern")}
              >
                App speichern
              </button>
              <a
                className="site-menu-widget-link"
                href={`/widget.html?state=${selectedCode}`}
                onClick={() => setIsSiteMenuOpen(false)}
              >
                Website-Widget erstellen
              </a>
              <a
                className="site-menu-external-link"
                href="https://germanytravelchecker.com/"
                target="_blank"
                rel="noreferrer"
              >
                Germany Travel Checker ↗
              </a>
            </div>
          </>
        )}

        <div className={`hero-grid${showKlareeSeasonal ? " hero-grid--seasonal" : ""}`}>
          <div className="hero-copy">
            <p className="eyebrow">Schulferien in Deutschland</p>
            <h1>Schulferien auf einen Blick.</h1>
            <p className="hero-text">
              Ferien, Feiertage und zusammenhängende freie Tage für dein
              Bundesland – übersichtlich und kostenlos im Kalender.
            </p>

            {showKlareeSeasonal ? (
              <section
                className={`klaree-event-banner klaree-event-banner--${klareeSeasonal.kind}`}
                aria-labelledby="klaree-event-title"
              >
                <div className="klaree-event-copy">
                  {klareeSeasonal.isPreview && (
                    <span className="klaree-event-preview">{klareeSeasonal.previewLabel}</span>
                  )}
                  <span className="klaree-event-kicker">{klareeSeasonal.kicker}</span>
                  <h2 id="klaree-event-title">{klareeSeasonal.title}</h2>
                  <p>{klareeSeasonal.teaser}</p>
                  <button
                    type="button"
                    className="klaree-event-cta"
                    aria-haspopup="dialog"
                    aria-controls="klaree-seasonal-dialog"
                    onClick={openKlareeGreeting}
                  >
                    {klareeControls.open}
                    <span aria-hidden="true">›</span>
                  </button>
                </div>
                <div className="klaree-event-scene" aria-hidden="true">
                  {klareeSeasonal.kind === "easter" && (
                    <>
                      <span className="klaree-event-egg klaree-event-egg--one" />
                      <span className="klaree-event-egg klaree-event-egg--two" />
                      <span className="klaree-event-blossom klaree-event-blossom--one">✿</span>
                      <span className="klaree-event-blossom klaree-event-blossom--two">✿</span>
                    </>
                  )}
                  {klareeSeasonal.kind === "summer" && (
                    <>
                      <span className="klaree-event-sun" />
                      <span className="klaree-event-summer-bloom klaree-event-summer-bloom--one">✿</span>
                      <span className="klaree-event-summer-bloom klaree-event-summer-bloom--two">✿</span>
                    </>
                  )}
                  {klareeSeasonal.kind === "autumn" && (
                    <>
                      <span className="klaree-event-leaf klaree-event-leaf--one" />
                      <span className="klaree-event-leaf klaree-event-leaf--two" />
                      <span className="klaree-event-leaf klaree-event-leaf--three" />
                    </>
                  )}
                  <img src={klareeSeasonal.image} alt="" decoding="async" width="320" height="170" />
                </div>
                <button
                  type="button"
                  className="klaree-event-dismiss"
                  aria-label={klareeControls.dismiss}
                  title={klareeControls.dismiss}
                  onClick={() => setIsKlareeBannerDismissed(true)}
                >
                  ×
                </button>
              </section>
            ) : (
              <div className="klaree-hero-appearance" data-klaree-moment={klareeMoment.key}>
                <span className="klaree-hero-stage">
                  <img
                    className="klaree-hero-figure"
                    src={klareeMoment.image}
                    width="112"
                    height="112"
                    decoding="async"
                    alt={klareeMoment.alt}
                  />
                </span>
                <div className="klaree-hero-copy">
                  <strong className="klaree-hero-name">Klaree</strong>
                  <span className="klaree-hero-line">{klareeMoment.line}</span>
                </div>
              </div>
            )}

            <div className="ios-app-promo" aria-label="Schulferienklar iPhone-App">
              <div className="ios-app-promo-copy">
                <span className="ios-app-promo-kicker">Neu · iPhone-App</span>
                <strong>Schulferienklar jetzt im App Store</strong>
                <span>
                  Ferien, Feiertage und Bundesländer vergleichen – mit
                  Home-Screen-Widget.
                </span>
              </div>
              <a
                className="ios-app-promo-link"
                href="https://apps.apple.com/de/app/schulferienklar/id6811993088"
                target="_blank"
                rel="noopener noreferrer"
              >
                Im App Store ansehen
              </a>
            </div>

            <div className="selector-card" id="bundesland-auswahl">
              <label htmlFor="bundesland">Bundesland auswählen</label>
              <div className="state-select-wrapper">
                <button
                  className="state-select-button"
                  type="button"
                  aria-haspopup="listbox"
                  aria-expanded={isStateMenuOpen}
                  onClick={() => setIsStateMenuOpen((current) => !current)}
                >
                  <span>
                    {selectedStateDataset?.bundeslandName ||
                      "Bundesland auswählen"}
                  </span>
                  <span aria-hidden="true">⌄</span>
                </button>

                {isStateMenuOpen && (
                  <div className="state-select-menu" role="listbox">
                    {index?.datasets?.map((item) => (
                      <button
                        className={`state-select-option ${
                          item.bundeslandCode === selectedCode ? "selected" : ""
                        }`}
                        key={item.bundeslandCode}
                        type="button"
                        role="option"
                        aria-selected={item.bundeslandCode === selectedCode}
                        onClick={() => selectBundesland(item.bundeslandCode)}
                      >
                        <span>{item.bundeslandName}</span>
                        <small>{item.bundeslandCode}</small>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="hero-actions">
              <button
                className="hero-primary-action"
                type="button"
                onClick={() => scrollToSection("kalender")}
              >
                Zum Ferienkalender
              </button>
              <a className="hero-source-link" href="/datenquellen.html">
                Datenquellen ansehen
              </a>
            </div>
          </div>

          <section
            className="hero-mobile-calendar-preview"
            aria-label={`Kalendervorschau ${
              selectedMeta?.bundeslandName || ""
            } ${selectedYear}`}
          >
            <div className="hero-calendar-preview-header">
              <div>
                <p className="card-label">Kalender im Blick</p>
                <h2>
                  {selectedMeta?.bundeslandName || "Bundesland"} {selectedYear}
                </h2>
              </div>

              <button
                className="hero-calendar-preview-action"
                type="button"
                onClick={() => scrollToSection("kalender")}
              >
                Alle Monate
              </button>
            </div>

            <HolidayCalendar
              holidays={holidays}
              publicHolidays={publicHolidayDataset?.holidays || []}
              selectedYear={selectedYear}
              customMonthKeys={[
                selectedYear === TODAY.getFullYear()
                  ? currentMonthKey
                  : `${selectedYear}-01`,
              ]}
              showLegend={false}
            />
          </section>

          <div className="next-card">
            <p className="card-label">Nächste Ferien</p>

            {loading || datasetLoading ? (
              <div className="skeleton">Daten werden geladen…</div>
            ) : nextHoliday ? (
              <>
                <h2>{getHolidayLabel(nextHoliday)}</h2>
                <p className="state-name">{selectedMeta?.bundeslandName}</p>

                <div className="metric-row">
                  <div>
                    <span className="metric-number metric-word">
                      {nextHolidayFreeStatus?.value ||
                        Math.max(getDaysUntil(nextHoliday), 0)}
                    </span>
                    <span className="metric-label">
                      {nextHolidayFreeStatus?.label ||
                        (Math.max(getDaysUntil(nextHoliday), 0) === 1
                          ? "Tag bis zum Start"
                          : "Tage bis zum Start")}
                    </span>
                  </div>
                  <div>
                    <span className="metric-number">
                      {getHolidayDuration(nextHoliday)}
                    </span>
                    <span className="metric-label">
                      {getHolidayDuration(nextHoliday) === 1
                        ? "Ferientag"
                        : "Ferientage"}
                    </span>
                  </div>
                </div>

                <p className="date-range">
                  Offizielle Ferien: {formatDate(nextHoliday.startDate)} –{" "}
                  {formatDate(nextHoliday.endDate)}
                </p>

                {nextHolidayFreeStatus?.period?.startsBeforeOfficialHoliday && (
                  <p className="free-period-note">
                    Freie Zeit:{" "}
                    {formatDate(nextHolidayFreeStatus.period.startDate)} –{" "}
                    {formatDate(nextHolidayFreeStatus.period.endDate)}
                  </p>
                )}

                {todayPublicHoliday && (
                  <p className="today-note">
                    {isLimitedScopePublicHoliday(todayPublicHoliday)
                      ? `Heute: ${getPublicHolidayName(todayPublicHoliday)} · ${getPublicHolidayScopeText(todayPublicHoliday)}`
                      : `Heute ist Feiertag: ${getPublicHolidayName(todayPublicHoliday)}`}
                  </p>
                )}
              </>
            ) : (
              <p>Keine kommenden Ferien gefunden.</p>
            )}
          </div>
        </div>
      </section>

      {showKlareeHomeHunt && (
        <KlareeHomeHunt locale={locale} preview={klareeHuntPreview && !isKlareeEasterSeason} />
      )}

      {klareeSeasonal && (
        <dialog
          id="klaree-seasonal-dialog"
          ref={klareeGreetingDialogRef}
          className={`klaree-greeting-dialog klaree-greeting-dialog--${klareeSeasonal.kind}`}
          aria-labelledby="klaree-dialog-title"
          aria-describedby="klaree-dialog-message"
          onClick={(event) => {
            if (event.target === klareeGreetingDialogRef.current) {
              klareeGreetingDialogRef.current?.close();
            }
          }}
        >
          <button
            type="button"
            className="klaree-dialog-close"
            aria-label={klareeControls.close}
            onClick={() => klareeGreetingDialogRef.current?.close()}
          >×</button>
          <img className="klaree-dialog-illustration" src={klareeSeasonal.image} alt={klareeSeasonal.alt} width="320" height="170" />
          {klareeSeasonal.isPreview && <p className="klaree-event-preview">{klareeSeasonal.previewLabel}</p>}
          <p className="klaree-event-kicker">{klareeSeasonal.kicker}</p>
          <h2 id="klaree-dialog-title">{klareeSeasonal.title}</h2>
          <p id="klaree-dialog-message">{klareeSeasonal.message}</p>
          <button
            type="button"
            className="klaree-event-cta klaree-dialog-done"
            onClick={() => klareeGreetingDialogRef.current?.close()}
          >{klareeControls.later}</button>
        </dialog>
      )}

      {error && <div className="error">{error}</div>}

      <section className="content-grid" id="kalender">
        <section className="panel">
          <div className="section-header overview-header">
            <div>
              <p className="eyebrow">Übersicht</p>
              <h2>
                {viewMode === "list"
                  ? "Alle kommenden Termine"
                  : `Kalender ${selectedYear}`}
              </h2>
            </div>

            <div className="view-controls">
              <label className="year-select">
                <span>Jahr</span>
                <select
                  value={selectedYear}
                  onChange={(event) => {
                    const nextYear = Number(event.target.value);
                    localStorage.setItem(STORAGE_KEYS.year, String(nextYear));
                    setSelectedYear(nextYear);
                  }}
                >
                  {availablePublicHolidayYears.map((year) => (
                    <option key={year} value={year}>
                      {year}
                    </option>
                  ))}
                </select>
              </label>

              <div className="view-toggle" aria-label="Ansicht wechseln">
                <button
                  className={viewMode === "list" ? "active" : ""}
                  onClick={() => setViewMode("list")}
                >
                  Liste
                </button>
                <button
                  className={viewMode === "calendar" ? "active" : ""}
                  onClick={() => setViewMode("calendar")}
                >
                  Kalender
                </button>
              </div>
              <span className="small-pill">
                {viewMode === "list"
                  ? `${upcomingHolidays.length} sichtbar`
                  : "markiert"}
              </span>

              <div className="ics-export-wrap">
                <div className="calendar-action-row">
                  {annualCalendarPdfUrl && (
                    <a
                      className="calendar-pdf-button"
                      href={annualCalendarPdfUrl}
                      download
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={`Jahreskalender ${selectedMeta?.bundeslandName || selectedCode} ${selectedYear} als PDF herunterladen`}
                      data-download-action={`download-pdf-${selectedStateSlug}-${selectedYear}`}
                      onClick={handleAnnualPdfClick}
                    >
                      {isStandaloneApp
                        ? "PDF speichern / teilen"
                        : "PDF herunterladen"}
                    </a>
                  )}

                  <button
                    className="ics-export-button"
                    type="button"
                    data-download-action={`download-ics-${selectedStateSlug}-${selectedYear}`}
                    onClick={handleDownloadIcs}
                  >
                    ICS herunterladen
                  </button>

                  <a
                    className="ics-subscribe-button"
                    href={subscriptionCalendarWebcalUrl}
                    data-download-action={`subscribe-calendar-${selectedCode.toLowerCase()}`}
                  >
                    Kalender abonnieren
                  </a>
                </div>

                <span className="ics-export-hint">
                  Download: nur {selectedYear}. Abo: 2026–2030 mit fester URL.
                </span>

                <details className="calendar-subscription-help">
                  <summary>Abo-Hilfe für Apple, Google und Outlook</summary>
                  <p>
                    Apple Kalender und Outlook können den Abo-Button direkt
                    öffnen. In Google Calendar unter „Weitere Kalender → Per
                    URL“ diesen Link einfügen:
                  </p>
                  <code>{subscriptionCalendarUrl}</code>
                </details>
              </div>
            </div>
          </div>

          {selectedYearCoverage?.isReady === false && (
            <aside
              className="calendar-coverage-note"
              data-calendar-coverage="partial"
              aria-live="polite"
            >
              <strong>
                Teilübersicht: Schulferien {selectedMeta?.bundeslandName}{" "}
                {selectedYear} sind noch nicht vollständig erfasst und geprüft.
              </strong>
              <p>
                Der Jahreskalender, PDF und ICS zeigen nur die erfassten Termine.
                Fehlende Ferienmarkierungen bedeuten nicht, dass Unterricht
                stattfindet.
              </p>
              <a href={`/schulferien-${selectedStateSlug}-${selectedYear}.html`}>
                Datenstand und Quellen für {selectedYear} ansehen
              </a>
            </aside>
          )}

          {viewMode === "list" ? (
            <div className="holiday-list">
              {upcomingHolidays.map((holiday) => {
                const daysUntil = getDaysUntil(holiday);
                const isActive =
                  parseDate(holiday.startDate) <= TODAY &&
                  parseDate(holiday.endDate) >= TODAY;

                return (
                  <article className="holiday-item" key={holiday.id}>
                    <div className="holiday-main">
                      <span className={`type-dot type-${holiday.category}`} />
                      <div>
                        <h3>{getHolidayLabel(holiday)}</h3>
                        <p>
                          {formatDate(holiday.startDate)} –{" "}
                          {formatDate(holiday.endDate)}
                        </p>
                      </div>
                    </div>

                    <div className="holiday-meta">
                      <span>{formatDayCount(getHolidayDuration(holiday))}</span>
                      <strong>
                        {(() => {
                          const freeStatus = getFreePeriodStatus(
                            holiday,
                            publicHolidayDataset?.holidays || [],
                          );

                          if (isActive || freeStatus?.state === "active") {
                            return "läuft jetzt";
                          }

                          if (freeStatus?.state === "today") {
                            return "startet heute";
                          }

                          return freeStatus?.value &&
                            Number.isFinite(Number(freeStatus.value))
                            ? `in ${freeStatus.value} Tagen`
                            : daysUntil === 0
                              ? "startet heute"
                              : `in ${daysUntil} Tagen`;
                        })()}
                      </strong>
                    </div>
                  </article>
                );
              })}
            </div>
          ) : (
            <>
              <div
                id="ferienkalender"
                className="calendar-anchor"
                aria-hidden="true"
              />
              <div className="desktop-calendar-stack">
                {shouldShowCurrentMonthPreview && (
                  <section className="current-month-preview" id="heute">
                    <div className="section-header">
                      <div>
                        <p className="eyebrow">Heute im Blick</p>
                        <h3>Aktueller Monat</h3>
                      </div>
                      <span className="small-pill">schneller Überblick</span>
                    </div>

                    <HolidayCalendar
                      holidays={holidays}
                      publicHolidays={publicHolidayDataset?.holidays || []}
                      selectedYear={selectedYear}
                      customMonthKeys={[currentMonthKey]}
                      showLegend={false}
                    />
                  </section>
                )}

                <HolidayCalendar
                  holidays={holidays}
                  publicHolidays={publicHolidayDataset?.holidays || []}
                  selectedYear={selectedYear}
                />
              </div>

              <MobileActiveMonthCalendar
                holidays={holidays}
                publicHolidays={publicHolidayDataset?.holidays || []}
                selectedYear={selectedYear}
              />
            </>
          )}
        </section>

        <aside className="panel side-panel">
          <p className="eyebrow">Gut vorbereitet</p>
          <h2>Mehr Überblick für freie Tage</h2>
          <p>
            Sieh Ferien frühzeitig und plane Betreuung, Reisen, Lernzeiten oder
            freie Tage entspannter. Schulferienklar hilft dir, den Überblick zu
            behalten.
          </p>

          <div className="feature-list">
            <span>✓ Für Schüler:innen & Familien</span>
            <span>✓ Ferien und Feiertage nach Bundesland</span>
            <span>✓ Kalenderexport und Planung</span>
          </div>
          <SchulferienklarCalendarSidebarAd />
        </aside>
      </section>

      <section
        className={`panel travel-check-section mobile-disclosure ${
          isTravelSectionOpen ? "is-mobile-open" : ""
        }`}
        id="reisezeit"
      >
        <div className="section-heading mobile-disclosure-heading">
          <div>
            <p className="eyebrow">Reisezeit prüfen</p>
            <h2>Passt dein Reisezeitraum?</h2>
          </div>
          <button
            className="mobile-disclosure-toggle"
            type="button"
            aria-expanded={isTravelSectionOpen}
            aria-controls="reisezeit-inhalt"
            onClick={() => setIsTravelSectionOpen((isOpen) => !isOpen)}
          >
            {isTravelSectionOpen ? "Schließen" : "Reisezeit prüfen"}
          </button>
        </div>

        <p className="section-copy">
          Wähle ein Bundesland und deinen Reisezeitraum. Schulferienklar prüft
          die passenden Schulferien und Feiertage für das Jahr deines
          Startdatums.
        </p>

        <div className="mobile-disclosure-body" id="reisezeit-inhalt">
          <div className="travel-check-form">
            <label>
              <span>Bundesland</span>
              <select
                value={travelCheckCode}
                onChange={(event) => setTravelCheckCode(event.target.value)}
              >
                {travelCheckStates.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Startdatum</span>
              <input
                type="date"
                value={travelStartDate}
                onChange={(event) => setTravelStartDate(event.target.value)}
              />
              <small className="date-input-hint">
                Datum antippen und auswählen
              </small>
            </label>

            <label>
              <span>Enddatum</span>
              <input
                type="date"
                value={travelEndDate}
                onChange={(event) => setTravelEndDate(event.target.value)}
              />
              <small className="date-input-hint">
                Datum antippen und auswählen
              </small>
            </label>
          </div>

          {isTravelPeriodInvalid && (
            <p className="travel-check-message warning">
              Das Enddatum muss nach dem Startdatum liegen.
            </p>
          )}

          {travelDataLoading &&
            hasTravelPeriodInput &&
            !isTravelPeriodInvalid && (
              <p className="travel-check-message">Daten werden geladen …</p>
            )}

          {hasTravelPeriodInput &&
            !isTravelPeriodInvalid &&
            !travelDataLoading &&
            !hasTravelCheckData && (
              <p
                className="travel-check-message warning"
                data-travel-coverage="unavailable"
                role="status"
              >
                Die Prüfung ist derzeit nicht möglich, weil die Daten für das
                Startjahr {travelCheckYear} nicht vollständig geladen werden
                konnten. Bitte prüfe den{" "}
                <a href="/datenquellen.html">Datenstand und die Quellen</a>.
              </p>
            )}

          {hasTravelPeriodInput &&
            !isTravelPeriodInvalid &&
            !travelDataLoading &&
            hasTravelCheckData &&
            isTravelCoveragePartial && (
              <aside
                className="calendar-coverage-note"
                data-travel-coverage="partial"
                aria-live="polite"
              >
                <strong>
                  Teilprüfung: Schulferien{" "}
                  {travelDataset.sources[0].bundeslandName} {travelCheckYear} sind
                  noch nicht vollständig erfasst und geprüft.
                </strong>
                <p>
                  Die Ergebnisse enthalten nur hinterlegte Termine. Ein fehlender
                  Treffer bestätigt keinen ferienfreien Reisezeitraum.
                </p>
                <a
                  href={`/schulferien-${STATE_DOWNLOAD_SLUGS[travelCheckCode]}-${travelCheckYear}.html`}
                >
                  Datenstand und Quellen für {travelCheckYear} ansehen
                </a>
              </aside>
            )}

          {hasTravelPeriodInput &&
            !isTravelPeriodInvalid &&
            !travelDataLoading &&
            hasTravelCheckData && (
              <div
                className={`travel-check-result ${hasTravelPeriodMatches ? "has-matches" : isTravelCoveragePartial ? "incomplete" : "quiet"}`}
              >
                <strong>
                  {hasTravelPeriodMatches
                    ? "Schulferien oder Feiertage im Zeitraum"
                    : isTravelCoveragePartial
                      ? "Keine Treffer in den bisher erfassten Terminen"
                      : "Keine Schulferien oder Feiertage gefunden"}
                </strong>
                <p>
                  {hasTravelPeriodMatches
                    ? "Im gewählten Zeitraum liegen Schulferien oder gesetzliche Feiertage. Das kann regional die Nachfrage erhöhen oder Öffnungszeiten beeinflussen. Prüfe aktuelle Verbindungen und Öffnungszeiten zusätzlich bei den jeweiligen Anbietern."
                    : "Für diesen Zeitraum sind im ausgewählten Bundesland keine Schulferien oder gesetzlichen Feiertage hinterlegt."}
                </p>
                {!hasTravelPeriodMatches && (
                  <p className="travel-check-detail-link">
                    Für eine detailliertere Reiseprüfung kannst du den{" "}
                    <a
                      href="https://germanytravelchecker.com/"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Germany Travel Checker
                    </a>{" "}
                    nutzen.
                  </p>
                )}

                {travelPeriodMatches.schoolHolidayMatches.length > 0 && (
                  <div className="travel-check-match-group">
                    <h3>Schulferien</h3>
                    <ul>
                      {travelPeriodMatches.schoolHolidayMatches.map(
                        (holiday) => (
                          <li key={holiday.id}>
                            <strong>{getHolidayLabel(holiday)}</strong>
                            <span>
                              {formatDate(holiday.startDate)} –{" "}
                              {formatDate(holiday.endDate)}
                            </span>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}

                {travelPeriodMatches.publicHolidayMatches.length > 0 && (
                  <div className="travel-check-match-group">
                    <h3>Feiertage</h3>
                    <ul>
                      {travelPeriodMatches.publicHolidayMatches.map(
                        (holiday) => (
                          <li key={holiday.id}>
                            <strong>{getPublicHolidayName(holiday)}</strong>
                            <span>{formatDate(holiday.date)}</span>
                          </li>
                        ),
                      )}
                    </ul>
                  </div>
                )}
              </div>
            )}
        </div>
      </section>

      <SchulferienklarInContentAd />

      <section className="panel bridge-days-section" id="brueckentage">
        <div className="section-header bridge-days-header">
          <div>
            <p className="eyebrow">Urlaubsplaner & Brückentage</p>
            <h2>Mehr freie Zeit mit wenig Urlaub</h2>
          </div>
        </div>

        <p className="section-copy">
          Wähle Bundesland, Jahr und verfügbare Urlaubstage. Schulferienklar
          sucht nach langen zusammenhängenden freien Zeiträumen und zeigt
          zusätzlich klassische Brückentage.
        </p>

        <div className="bridge-mobile-summary">
          <span>
            {bridgeDayCode} · {bridgeDayYear} · {vacationDayBudget}{" "}
            {vacationDayBudget === 1 ? "Urlaubstag" : "Urlaubstage"}
          </span>
          <button
            type="button"
            aria-expanded={isBridgeControlsOpen}
            aria-controls="brueckentage-auswahl"
            onClick={() => setIsBridgeControlsOpen((isOpen) => !isOpen)}
          >
            {isBridgeControlsOpen ? "Auswahl schließen" : "Planung ändern"}
          </button>
        </div>

        <div
          className={`bridge-controls-mobile ${
            isBridgeControlsOpen ? "is-mobile-open" : ""
          }`}
          id="brueckentage-auswahl"
        >
          <div className="bridge-day-controls">
            <label>
              <span>Bundesland</span>
              <select
                value={bridgeDayCode}
                onChange={(event) => {
                  const nextCode = event.target.value;

                  setBridgeDayCode(nextCode);
                  setSelectedCode(nextCode);
                }}
              >
                {travelCheckStates.map((item) => (
                  <option key={item.code} value={item.code}>
                    {item.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Jahr</span>
              <select
                value={bridgeDayYear}
                onChange={(event) => {
                  const nextYear = Number(event.target.value);

                  setBridgeDayYear(nextYear);
                  setSelectedYear(nextYear);
                }}
              >
                {availablePublicHolidayYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Verfügbare Urlaubstage</span>
              <select
                value={vacationDayBudget}
                onChange={(event) =>
                  setVacationDayBudget(Number(event.target.value))
                }
              >
                {Array.from(
                  {
                    length: 30,
                  },
                  (_, index) => index + 1,
                ).map((days) => (
                  <option key={days} value={days}>
                    {days} {days === 1 ? "Tag" : "Tage"}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {bridgeDayLoading && (
          <p
            className="travel-check-message"
            data-vacation-data="loading"
            role="status"
          >
            Urlaubsmöglichkeiten werden geladen …
          </p>
        )}

        {!bridgeDayLoading && !bridgeDayDataReady && (
          <p
            className="calendar-coverage-note"
            data-vacation-data="unavailable"
            role="status"
          >
            Feiertagsdaten für{" "}
            {travelCheckStates.find((item) => item.code === bridgeDayCode)?.name ||
              bridgeDayCode}{" "}
            {bridgeDayYear} sind derzeit nicht verfügbar. Urlaubsmöglichkeiten und Brückentage
            können deshalb nicht berechnet werden. Bitte versuche es später
            erneut oder wähle ein anderes Bundesland oder Jahr.
          </p>
        )}

        {bridgeDayDataReady && vacationOptimizerSuggestions.length > 0 && (
          <div className="vacation-optimizer-block">
            <div className="vacation-results-heading">
              <div>
                <p className="vacation-results-kicker">Beste Kombinationen</p>
                <h3>
                  Bis zu {vacationOptimizerSuggestions[0].freeDays} freie Tage
                </h3>
              </div>
              <span>
                mit höchstens {vacationDayBudget}{" "}
                {vacationDayBudget === 1 ? "Urlaubstag" : "Urlaubstagen"}
              </span>
            </div>

            <div className="vacation-optimizer-list">
              {vacationOptimizerSuggestions.map((item, index) => (
                <article
                  className={`vacation-optimizer-card ${
                    index === 0 ? "is-best" : ""
                  }`}
                  key={item.id}
                >
                  <header>
                    <div>
                      <span>
                        {index === 0 ? "Beste Option" : `Option ${index + 1}`}
                      </span>
                      <strong>{item.freeDays} Tage am Stück frei</strong>
                    </div>
                  </header>

                  <p className="vacation-optimizer-period">
                    {formatWeekdayCompactDateRange(
                      item.startDate,
                      item.endDate,
                    )}
                  </p>

                  <div className="vacation-optimizer-metrics">
                    <span>
                      <strong>{item.vacationDays}</strong>
                      {item.vacationDays === 1
                        ? "Urlaubstag einsetzen"
                        : "Urlaubstage einsetzen"}
                    </span>
                    <span>
                      <strong>{item.naturalFreeDays}</strong>
                      Wochenend- und Feiertage
                    </span>
                  </div>

                  <details>
                    <summary>Urlaubstage und Feiertage anzeigen</summary>

                    <div className="vacation-detail-group">
                      <strong>Urlaub eintragen</strong>
                      <ul className="vacation-date-list">
                        {item.vacationDates.map((date) => (
                          <li key={date}>{formatWeekdayDate(date)}</li>
                        ))}
                      </ul>
                    </div>

                    {item.publicHolidays.length > 0 && (
                      <div className="vacation-detail-group">
                        <strong>Enthaltene Feiertage</strong>
                        <ul className="vacation-holiday-list">
                          {item.publicHolidays.map((holiday) => (
                            <li key={holiday.id}>
                              <span>{holiday.name}</span>
                              <small>{formatWeekdayDate(holiday.date)}</small>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </details>
                </article>
              ))}
            </div>

            <p className="vacation-optimizer-swipe-hint">
              Seitlich wischen für weitere Kombinationen.
            </p>

            <p className="vacation-calculation-note">
              Berechnet mit Wochenenden und landesweiten gesetzlichen
              Feiertagen. Persönliche Arbeitszeiten, Betriebsferien und
              regionale Sonderregelungen sind nicht berücksichtigt.{" "}
              <a href={`/urlaubsplaner-${bridgeDayYear}.html`}>
                Urlaubsplaner {bridgeDayYear} für alle Bundesländer ansehen
              </a>
            </p>
          </div>
        )}

        {bridgeDayDataReady && vacationOptimizerSuggestions.length === 0 && (
          <p className="bridge-day-empty">
            Für diese Auswahl wurden keine passenden längeren freien Zeiträume
            gefunden.
          </p>
        )}

        <div className="classic-bridge-days">
          <div className="classic-bridge-heading">
            <h3>Klassische Brückentage</h3>
            <p>Einfache Empfehlungen rund um einzelne Feiertage.</p>
          </div>

          {bridgeDayDataReady && bridgeDaySuggestions.length > 0 ? (
            <>
              <div className="bridge-day-list">
                {bridgeDaySuggestions.map((item) => (
                  <article className="bridge-day-card" key={item.id}>
                    <div>
                      <strong>{formatDate(item.bridgeDate)}</strong>
                      <span>
                        {item.direction === "vor dem Feiertag"
                          ? "vor Feiertag"
                          : "nach Feiertag"}
                      </span>
                    </div>
                    <p>
                      {item.vacationDays}{" "}
                      {item.vacationDays === 1 ? "Urlaubstag" : "Urlaubstage"} →{" "}
                      {item.freeDays} freie Tage
                    </p>
                    <small>
                      {item.holidayName} · frei{" "}
                      {formatCompactDateRange(
                        item.freeStartDate,
                        item.freeEndDate,
                      )}
                    </small>
                  </article>
                ))}
              </div>
              <p className="bridge-day-swipe-hint">
                Seitlich wischen für weitere Brückentage.
              </p>
            </>
          ) : (
            bridgeDayDataReady && (
              <p className="bridge-day-empty">
                Für {bridgeDayYear} wurden keine klassischen Brückentage mit
                wenigen Urlaubstagen gefunden.
              </p>
            )
          )}
        </div>
      </section>

      <SchulferienklarMobileExtraAd placement="after-planner" />

      <section
        className={`comparison-section mobile-disclosure ${
          isComparisonSectionOpen ? "is-mobile-open" : ""
        }`}
        id="vergleich"
      >
        <div className="section-heading mobile-disclosure-heading">
          <div>
            <p className="eyebrow">Bundesländer vergleichen</p>
            <h2>Ferien in mehreren Bundesländern vergleichen</h2>
            <p>
              Wähle bis zu vier Bundesländer und sieh sofort, wann sich Ferien
              überschneiden.
            </p>
          </div>
          <button
            className="mobile-disclosure-toggle"
            type="button"
            aria-expanded={isComparisonSectionOpen}
            aria-controls="vergleich-inhalt"
            onClick={() => setIsComparisonSectionOpen((isOpen) => !isOpen)}
          >
            {isComparisonSectionOpen
              ? "Vergleich schließen"
              : "Vergleich öffnen"}
          </button>
        </div>

        <div className="mobile-disclosure-body" id="vergleich-inhalt">
          <div className="comparison-toolbar">
            <div
              className="comparison-selected-list"
              aria-label="Ausgewählte Bundesländer"
            >
              {comparisonSummaries.map((item, index) => (
                <button
                  className={`comparison-selected-pill comparison-color-${index % 4}`}
                  key={item.code}
                  type="button"
                  onClick={() => toggleComparisonCode(item.code)}
                  title={`${item.name} aus Vergleich entfernen`}
                >
                  <span>{item.code}</span>
                  {item.name}
                  {item.code !== selectedCode && (
                    <strong aria-hidden="true">×</strong>
                  )}
                </button>
              ))}
            </div>

            <div className="comparison-add-wrap">
              <button
                className="comparison-add-button"
                type="button"
                onClick={() => setIsComparisonPickerOpen((isOpen) => !isOpen)}
              >
                {isComparisonPickerOpen
                  ? "Auswahl schließen"
                  : comparisonCodes.length >= 4
                    ? "Auswahl bearbeiten"
                    : "+ Bundesland hinzufügen"}
              </button>
              {comparisonCodes.length >= 4 && (
                <span className="comparison-limit-note">
                  Maximal 4 Bundesländer gewählt
                </span>
              )}
            </div>

            <label className="comparison-year-select">
              <span>Vergleichsjahr</span>
              <select
                value={comparisonYear}
                onChange={(event) =>
                  setComparisonYear(Number(event.target.value))
                }
              >
                {availablePublicHolidayYears.map((year) => (
                  <option key={year} value={year}>
                    {year}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {isComparisonPickerOpen && (
            <div
              className="comparison-picker"
              aria-label="Bundesländer für Vergleich auswählen"
            >
              {(index?.datasets || []).map((item) => {
                const isSelected = comparisonCodes.includes(
                  item.bundeslandCode,
                );
                const selectedIndex = comparisonCodes.indexOf(
                  item.bundeslandCode,
                );
                const colorClass =
                  selectedIndex >= 0
                    ? `comparison-color-${selectedIndex % 4}`
                    : "";
                const isDisabled = !isSelected && comparisonCodes.length >= 4;

                return (
                  <button
                    className={`comparison-chip ${isSelected ? "selected" : ""} ${colorClass}`}
                    disabled={isDisabled}
                    key={item.bundeslandCode}
                    onClick={() => toggleComparisonCode(item.bundeslandCode)}
                    type="button"
                  >
                    <span>{item.bundeslandCode}</span>
                    <strong>{item.bundeslandName}</strong>
                  </button>
                );
              })}
            </div>
          )}

          <div className="overlap-panel">
            <h3>Gemeinsame Ferienzeiträume</h3>
            <p>
              Markierte Tage zeigen Überschneidungen von mindestens zwei
              ausgewählten Bundesländern.
            </p>

            {comparisonDataLoading && (
              <p data-comparison-coverage="loading" role="status">
                Vergleichsdaten werden geladen …
              </p>
            )}

            {!comparisonDataLoading && unavailableComparisonStates.length > 0 && (
              <aside
                className="calendar-coverage-note"
                data-comparison-coverage="unavailable"
                role="status"
              >
                <strong>Der Vergleich ist derzeit nicht möglich.</strong>
                <p>
                  Für {unavailableComparisonStates.map((item) => item.name).join(", ")}{" "}
                  fehlen geladene Schulferiendaten. Bitte prüfe den{" "}
                  <a href="/datenquellen.html">Datenstand und die Quellen</a>.
                </p>
              </aside>
            )}

            {canShowComparisonResults && partialComparisonStates.length > 0 && (
              <aside
                className="calendar-coverage-note"
                data-comparison-coverage="partial"
                aria-live="polite"
              >
                <strong>
                  Teilvergleich: Schulferien {comparisonYear} sind für{" "}
                  {partialComparisonStates.map((item) => item.name).join(", ")}{" "}
                  noch nicht vollständig erfasst und geprüft.
                </strong>
                <p>
                  Die Überschneidungen enthalten nur hinterlegte Termine.
                  Fehlende Markierungen bestätigen keine ferienfreien Tage.
                </p>
                <p>
                  Datenstand und Quellen:{" "}
                  {partialComparisonStates.map((item, index) => (
                    <span key={item.code}>
                      {index > 0 && ", "}
                      <a
                        href={`/schulferien-${STATE_DOWNLOAD_SLUGS[item.code]}-${comparisonYear}.html`}
                      >
                        {item.name} {comparisonYear}
                      </a>
                    </span>
                  ))}
                </p>
              </aside>
            )}

            {canShowComparisonResults && activeOverlapMonthKey &&
              (() => {
                const [yearValue, monthValue] = activeOverlapMonthKey
                  .split("-")
                  .map(Number);
                const monthWeeks = getMonthCalendarWeeks(yearValue, monthValue);

                return (
                  <div className="overlap-month-slider">
                    <div className="overlap-month-controls">
                      <button
                        type="button"
                        disabled={safeActiveOverlapMonthIndex === 0}
                        onClick={() =>
                          setActiveOverlapMonthIndex((current) =>
                            Math.max(0, current - 1),
                          )
                        }
                        aria-label="Vorherigen Overlap-Monat anzeigen"
                      >
                        ‹
                      </button>

                      <div>
                        <strong>
                          {formatMonth(yearValue, monthValue - 1)}
                        </strong>
                        <span>
                          {safeActiveOverlapMonthIndex + 1} von{" "}
                          {comparisonOverlapMonthKeys.length}
                        </span>
                      </div>

                      <button
                        type="button"
                        disabled={
                          safeActiveOverlapMonthIndex ===
                          comparisonOverlapMonthKeys.length - 1
                        }
                        onClick={() =>
                          setActiveOverlapMonthIndex((current) =>
                            Math.min(
                              comparisonOverlapMonthKeys.length - 1,
                              current + 1,
                            ),
                          )
                        }
                        aria-label="Nächsten Overlap-Monat anzeigen"
                      >
                        ›
                      </button>
                    </div>

                    <article
                      className="overlap-calendar"
                      key={activeOverlapMonthKey}
                    >
                      <div className="overlap-weekdays">
                        <CalendarWeekHeading />
                        {(getUiLocale() === "en" ? ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"] : WEEKDAYS).map((weekday) => (
                          <span key={weekday}>{weekday}</span>
                        ))}
                      </div>
                      <div className="overlap-days">
                        {monthWeeks.map(({ week, weekYear, mondayDate, days }) => (
                          <div
                            className="overlap-week-row"
                            key={mondayDate}
                            data-iso-week={`${weekYear}-W${String(week).padStart(2, "0")}`}
                          >
                            <CalendarWeekNumber week={week} weekYear={weekYear} />
                            {days.map((dateKey, index) => {
                              if (!dateKey) {
                                return (
                                  <span
                                    className="overlap-day empty"
                                    key={`empty-${index}`}
                                    aria-hidden="true"
                                  />
                                );
                              }

                              const date = parseDate(dateKey);
                              const states =
                                comparisonOverlapData.dayMap[dateKey] || [];
                              const level = Math.min(states.length, 4);

                              return (
                                <span
                                  className={`overlap-day ${level > 0 ? `level-${level}` : ""}`}
                                  key={dateKey}
                                  data-date={dateKey}
                                  title={
                                    states.length > 0
                                      ? `${states.length} Bundesländer: ${states
                                          .map((item) => item.name)
                                          .join(", ")}`
                                      : ""
                                  }
                                >
                                  <span>{date.getDate()}</span>
                                  {states.length > 0 && (
                                    <strong>{states.length}</strong>
                                  )}
                                </span>
                              );
                            })}
                          </div>
                        ))}
                      </div>
                    </article>
                  </div>
                );
              })()}

            {!canShowComparisonResults ? null : comparisonOverlapPeriods.length > 0 ? (
              <div className="overlap-details">
                <button
                  className="overlap-details-toggle"
                  type="button"
                  aria-expanded={showOverlapDetails}
                  onClick={() => setShowOverlapDetails((isOpen) => !isOpen)}
                >
                  {showOverlapDetails
                    ? "Details ausblenden"
                    : `${comparisonOverlapPeriods.length} gemeinsame Zeiträume anzeigen`}
                </button>

                {showOverlapDetails && (
                  <div className="overlap-list">
                    {comparisonOverlapPeriods.map((period) => (
                      <article
                        className="overlap-card"
                        key={`${period.startDate}-${period.endDate}-${period.states
                          .map((item) => item.code)
                          .join("-")}`}
                      >
                        <div className="overlap-card-header">
                          <span className="overlap-count">
                            {period.states.length}
                          </span>
                          <strong>
                            {period.states.length} Bundesländer gleichzeitig
                          </strong>
                        </div>
                        <p>
                          {formatDate(period.startDate)} bis{" "}
                          {formatDate(period.endDate)}
                        </p>
                        <div className="overlap-state-list">
                          {period.states.map((item) => {
                            const selectedIndex = comparisonCodes.indexOf(
                              item.code,
                            );
                            const colorClass =
                              selectedIndex >= 0
                                ? `comparison-color-${selectedIndex % 4}`
                                : "";

                            return (
                              <span
                                className={`overlap-state-pill ${colorClass}`}
                                key={item.code}
                              >
                                <small>{item.code}</small>
                                {item.name}
                              </span>
                            );
                          })}
                        </div>
                      </article>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <p className="overlap-empty">
                Für die aktuelle Auswahl wurden keine gemeinsamen
                Ferienzeiträume gefunden.
              </p>
            )}
          </div>
        </div>
      </section>

      <section className="states-section" id="bundeslaender">
        <div className="section-header">
          <div>
            <p className="eyebrow">Auswahl</p>
            <h2>Alle Bundesländer</h2>
          </div>
          <span className="small-pill">
            {index?.totalBundeslaender || 0} Bundesländer ·{" "}
            {index?.totalEvents || 0} Termine
          </span>
        </div>

        <div className="state-grid">
          {visibleStateDatasets.map((item) => (
            <button
              className={`state-card ${
                item.bundeslandCode === selectedCode ? "selected" : ""
              }`}
              key={item.bundeslandCode}
              onClick={() => selectBundesland(item.bundeslandCode)}
            >
              <span>{item.bundeslandCode}</span>
              <strong>{item.bundeslandName}</strong>
              <small>{item.eventCount} Termine</small>
            </button>
          ))}
        </div>

        <button
          className="state-toggle-button"
          type="button"
          onClick={() => setShowAllStates((current) => !current)}
        >
          {showAllStates
            ? "Bundesländer ausblenden"
            : "Alle Bundesländer anzeigen"}
        </button>
      </section>

      <SchulferienklarMobileExtraAd placement="after-states" />

      <section
        className="panel widget-discovery"
        aria-labelledby="widget-discovery-title"
      >
        <div>
          <p className="eyebrow">Kostenlos einbinden</p>
          <h2 id="widget-discovery-title">
            Schulferien auf deiner Website anzeigen
          </h2>
          <p>
            Erstelle ein Widget mit den nächsten Schulferien deines
            Bundeslands – für Schulen, Vereine, Unternehmen oder
            Familienseiten.
          </p>
        </div>

        <div className="widget-discovery-actions">
          <a
            className="widget-discovery-link"
            href={`/widget.html?state=${selectedCode}`}
          >
            Website-Widget erstellen
          </a>
          <small>
            Ohne Werbung, Cookies im eingebetteten Widget oder Nutzerkonto.
          </small>
        </div>
      </section>

      <section
        className="panel install-guide"
        id="app-speichern"
        aria-labelledby="install-guide-title"
      >
        <div className="klaree-bookmark-home">
          <img
            className="klaree-bookmark-home-image"
            src="/klaree-mascot.webp"
            width="110"
            height="105"
            loading="lazy"
            decoding="async"
            alt={locale === "en" ? "Klaree, the school holiday companion" : "Klaree, der Ferienbegleiter"}
          />
          <div className="klaree-bookmark-home-copy">
            <p className="eyebrow">{locale === "en" ? "Klaree's tip" : "Klarees Tipp"}</p>
            <h2 id="install-guide-title">{locale === "en" ? "Save your calendar for next time" : "Deinen Kalender fürs nächste Mal merken"}</h2>
            <p>
              {locale === "en"
                ? "Open your state's permanent calendar, then bookmark it in your browser. It always opens the current year."
                : "Öffne den dauerhaften Bundesland-Kalender und speichere ihn als Lesezeichen. So landest du immer beim aktuellen Jahr."}
            </p>
            <a
              className="klaree-bookmark-home-link"
              href={`${locale === "en" ? "/en/calendar.html" : "/"}?state=${selectedCode}`}
              data-analytics-action={`klaree-open-permanent-calendar-${selectedCode.toLowerCase()}-${locale}`}
            >
              {locale === "en" ? "Open permanent state calendar" : "Dauerhaften Bundesland-Kalender öffnen"}
            </a>
            <p className="klaree-bookmark-home-footnote">
              {locale === "en"
                ? "On iPhone: Share → Add Bookmark or Add to Home Screen. On desktop: use your browser's bookmark function."
                : "iPhone: Teilen → „Lesezeichen hinzufügen“ oder „Zum Home-Bildschirm“. Am Computer: Lesezeichen-Funktion des Browsers."}
            </p>
          </div>
        </div>
      </section>

      <footer className="footer site-footer">
        <p className="footer-copyright">
          © 2026 Joan — Alle Rechte vorbehalten.
        </p>

        <nav
          className="footer-links"
          aria-label="Rechtliche und weitere Informationen"
        >
          <a href="/ferienplanung.html">Ferienplanung: Anleitung</a>
          <a href="/datenquellen.html">Datenquellen</a>
          <a href="/datenschutz.html">Datenschutz</a>
          <a href="/impressum.html">Impressum</a>
          <a href="/support.html">Support</a>
          <a href="/ueber-uns.html">Über uns</a>
          <a className="footer-travel-link" href="/germany-travel-checker.html">
            Germany Travel Checker
          </a>
          <a href="/travel-germany-school-holidays.html">
            Reiseplanung (Englisch)
          </a>
        </nav>

        <p className="footer-credit">Gestaltung und Entwicklung: Joan.</p>
      </footer>
    </main>
  ), locale);
}
