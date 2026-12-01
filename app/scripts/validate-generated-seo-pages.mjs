import fs from "node:fs";
import path from "node:path";

import {
  STATES,
  YEARS,
} from "./lib/site-config.mjs";
import {
  evaluateGoldReadiness,
} from "./lib/gold-readiness.mjs";
import {
  nodeHolidayRepository,
} from "./lib/node-data-repository.mjs";

const publicDir = path.join(process.cwd(), "public");
const sitemapPath = path.join(publicDir, "sitemap.xml");
const plannerYears = YEARS;

const requiredFiles = [
  "sitemap.xml",
  "seo-pages.css",
  "klaree-mascot.webp",
  "klaree-walk.webp",
  "klaree-calendar.webp",
  "klaree-rest.webp",
  "urlaubsplaner.css",
  "widget.html",
  "widget-demo.js",
  ...plannerYears.map((year) => `urlaubsplaner-${year}.html`),
  "schulferien-2026.html",
  "schulferien-bayern.html",
  "schulferien-bayern-2026.html",
  "schulferien-bayern-2027.html",
  "jahreskalender.css",
  "downloads/jahreskalender-bayern-2027.html",
  "downloads/schulferien-bayern-2027.ics",
];

const htmlFiles = fs
  .readdirSync(publicDir)
  .filter((file) => file.endsWith(".html"))
  .filter((file) => {
    return (
      file.startsWith("schulferien-") ||
      file.startsWith("urlaubsplaner-")
    );
  });

const errors = [];

const staticCanonicalPages = [
  ["ferienplanung.html", "https://www.schulferienklar.de/ferienplanung.html"],
  [
    "datenquellen.html",
    "https://www.schulferienklar.de/datenquellen.html",
  ],
  [
    "datenschutz.html",
    "https://www.schulferienklar.de/datenschutz.html",
  ],
  [
    "impressum.html",
    "https://www.schulferienklar.de/impressum.html",
  ],
  [
    "support.html",
    "https://www.schulferienklar.de/support.html",
  ],
  [
    "ueber-uns.html",
    "https://www.schulferienklar.de/ueber-uns.html",
  ],
];

for (const [
  file,
  canonical,
] of staticCanonicalPages) {
  const fullPath = path.join(
    publicDir,
    file,
  );

  if (!fs.existsSync(fullPath)) {
    errors.push(
      `Missing static page: ${file}`,
    );
    continue;
  }

  const html = fs.readFileSync(
    fullPath,
    "utf8",
  );

  const canonicalTag =
    `<link rel="canonical" href="${canonical}" />`;

  if (!html.includes(canonicalTag)) {
    errors.push(
      `${file}: missing self-canonical`,
    );
  }
}


for (const file of requiredFiles) {
  const fullPath = path.join(publicDir, file);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing required file: ${file}`);
  }
}

if (!fs.existsSync(sitemapPath)) {
  errors.push("Missing sitemap.xml");
} else {
  const sitemap = fs.readFileSync(sitemapPath, "utf8");

  for (const file of htmlFiles) {
    const expectedUrl = `https://www.schulferienklar.de/${file}`;
    if (!sitemap.includes(expectedUrl)) {
      errors.push(`Missing sitemap URL: ${expectedUrl}`);
    }
  }
}

for (const file of htmlFiles) {
  const fullPath = path.join(publicDir, file);
  const html = fs.readFileSync(fullPath, "utf8");

  const checks = [
    ["title", /<title>.+<\/title>/s],
    ["meta description", /<meta name="description" content="[^"]+"/],
    [
      "canonical",
      /<link\b(?=[^>]*\brel="canonical")(?=[^>]*\bhref="https:\/\/www\.schulferienklar\.de\/[^"]+")[^>]*>/,
    ],
    ["shared stylesheet", /<link rel="stylesheet" href="\/seo-pages\.css" \/>/],
    ["h1", /<h1>.+<\/h1>/s],
  ];

  for (const [label, pattern] of checks) {
    if (!pattern.test(html)) {
      errors.push(`${file}: missing ${label}`);
    }
  }
}


const schoolHolidayHtmlFiles = htmlFiles.filter((file) => {
  return file.startsWith("schulferien-");
});

const stateYearPages = new Map(STATES.flatMap(([slug, , , code]) =>
  YEARS.map((year) => [`schulferien-${slug}-${year}.html`, { slug, code, year }]),
));

for (const file of schoolHolidayHtmlFiles) {
  const html = fs.readFileSync(
    path.join(publicDir, file),
    "utf8",
  );

  const stateYear = stateYearPages.get(file);
  if (stateYear) {
    const { slug, code, year } = stateYear;
    const marker = `data-state-year-actions="${code}-${year}"`;
    if (html.split(marker).length - 1 !== 1) {
      errors.push(`${file}: expected one calendar/download navigation`);
    }
    const actions = html.match(/<nav\b[^>]*data-state-year-actions="[^"]+"[^>]*>[\s\S]*?<\/nav>/)?.[0] || "";
    for (const href of [
      `/?state=${code}&year=${year}`,
      `/downloads/schulferien-${slug}-${year}.pdf`,
      `/downloads/schulferien-${slug}-${year}.ics`,
    ]) {
      if (!actions.includes(`href="${href}"`)) {
        errors.push(`${file}: missing direct action ${href}`);
      }
      if (href.startsWith("/downloads/") && !fs.existsSync(path.join(publicDir, href.slice(1)))) {
        errors.push(`${file}: unavailable download ${href}`);
      }
    }
    // Share prompts must be intentional, outside ad blocks, and localized.
    if (html.split('class="sf-share-klaree"').length - 1 !== 1 ||
        !html.includes('src="/klaree-rest.webp"')) {
      errors.push(`${file}: missing voluntary share feedback art`);
    }
    if (html.split('class="sf-share-prompt"').length - 1 !== 1 ||
        !html.includes('class="sf-share-button"') ||
        !html.includes('src="/calendar-share.js"')) {
      errors.push(`${file}: missing optional share control`);
    }
    // Annual calendars must offer a reusable state-specific return URL.
    // A year-scoped page should never be presented as the permanent bookmark.
    if (html.split('class="sf-year-save"').length - 1 !== 1 ||
        !html.includes(`href="/?state=${code}"`) ||
        !html.includes(`Schulferienklar für `)) {
      errors.push(`${file}: missing year-independent branded return link`);
    }
    if (html.split('class="sf-year-klaree-calendar"').length - 1 !== 1 ||
        !html.includes('src="/klaree-calendar.webp"')) {
      errors.push(`${file}: missing calendar-checking Klaree`);
    }
    if (html.split('class="sf-year-klaree"').length - 1 !== 1 ||
        !html.includes('src="/klaree-mascot.webp"') ||
        !html.includes('Klarees Tipp:')) {
      errors.push(`${file}: missing Klaree bookmark companion`);
    }
    // Native iPhone widget discovery is a secondary action, not the
    // separate embeddable website widget at /widget.html.
    if (html.split('class="sf-year-ios-link"').length - 1 !== 1 ||
        !html.includes('href="https://apps.apple.com/de/app/schulferienklar/id6811993088"') ||
        !html.includes('iPhone-App mit Home-Bildschirm-Widgets')) {
      errors.push(`${file}: missing native iPhone widget discovery link`);
    }
    if (html.includes('class="intro-card intro-card-visual"')) {
      errors.push(`${file}: generic promo precedes state/year planning content`);
    }
    continue;
  }

  if (!html.includes('class="intro-card intro-card-visual"')) {
    errors.push(`${file}: missing calendar promo card`);
  }

  if (!html.includes('class="intro-card-image-link"')) {
    errors.push(`${file}: missing calendar promo image link`);
  }

  if (!html.includes('class="intro-card-link"')) {
    errors.push(`${file}: missing calendar promo CTA`);
  }
}


function validateOverviewCoverage(file, combinations) {
  const fullPath = path.join(publicDir, file);
  if (!fs.existsSync(fullPath)) {
    errors.push(`Missing overview: ${file}`);
    return;
  }

  const html = fs.readFileSync(fullPath, "utf8");
  const rows = html.match(/<li\b[^>]*>[\s\S]*?<\/li>/g) || [];
  let partialCount = 0;

  for (const { slug, code, year } of combinations) {
    const href = `href="/schulferien-${slug}-${year}.html"`;
    const matchingRows = rows.filter((row) => row.includes(href));
    if (matchingRows.length !== 1) {
      errors.push(`${file}: expected one overview row for ${code} ${year}`);
      continue;
    }

    const partial = !evaluateGoldReadiness(year, {
      states: STATES.filter((state) => state[3] === code),
    }).isReady;
    partialCount += Number(partial);
    const row = matchingRows[0];
    if (partial) {
      if (!row.includes('data-year-coverage="partial"') ||
          !row.includes("Teilübersicht: Ferien noch nicht vollständig erfasst und geprüft.")) {
        errors.push(`${file}: partial coverage not explained for ${code} ${year}`);
      }
    } else if (row.includes('data-year-coverage="partial"')) {
      errors.push(`${file}: complete coverage incorrectly marked partial for ${code} ${year}`);
    }
  }

  if (partialCount > 0) {
    if (!html.includes('data-hub-coverage="partial"') ||
        !html.includes("Fehlende Termine bedeuten nicht, dass keine Ferien stattfinden.")) {
      errors.push(`${file}: missing overview coverage explanation`);
    }
  } else if (html.includes('data-hub-coverage="partial"')) {
    errors.push(`${file}: complete overview incorrectly marked partial`);
  }

  if (/Besonders (?:häufig gesucht|gesucht)/.test(html)) {
    errors.push(`${file}: search-query filler in overview`);
  }
}

for (const [slug, , , code] of STATES) {
  validateOverviewCoverage(`schulferien-${slug}.html`,
    YEARS.map((year) => ({ slug, code, year })));
}

for (const year of YEARS) {
  validateOverviewCoverage(`schulferien-${year}.html`,
    STATES.map(([slug, , , code]) => ({ slug, code, year })));
}

for (const year of YEARS) {
  const yearHubFile = `schulferien-${year}.html`;
  const yearHubPath = path.join(
    publicDir,
    yearHubFile,
  );

  if (!fs.existsSync(yearHubPath)) {
    continue;
  }

  const yearHubHtml = fs.readFileSync(
    yearHubPath,
    "utf8",
  );

  // Nationwide hubs share their canonical year page, not a generic root.
  if (!yearHubHtml.includes('class="sf-share-prompt"') ||
      !yearHubHtml.includes('src="/calendar-share.js"')) {
    errors.push(`${yearHubFile}: missing optional share control`);
  }

  const plannerHref =
    `/urlaubsplaner-${year}.html`;

  if (
    !yearHubHtml.includes(
      `href="${plannerHref}"`,
    )
  ) {
    errors.push(
      `${yearHubFile}: missing Urlaubsplaner link`,
    );
  }
}


for (const year of plannerYears) {
  const plannerFile = `urlaubsplaner-${year}.html`;
  const plannerPath = path.join(
    publicDir,
    plannerFile,
  );

  if (!fs.existsSync(plannerPath)) {
    continue;
  }

  const plannerHtml = fs.readFileSync(
    plannerPath,
    "utf8",
  );

  const plannerChecks = [
    [
      "planner page marker",
      new RegExp(`data-page="urlaubsplaner-${year}"`),
    ],
    ["planner stylesheet", /href="\/urlaubsplaner\.css"/],
    [
      "planner canonical",
      new RegExp(
        `canonical[^>]+urlaubsplaner-${year}\\.html`,
      ),
    ],
    [
      "calculator anchor",
      new RegExp(
        `year=${year}&vacationDays=[1-5]#brueckentage`,
      ),
    ],
    ["budget 1 example", /data-budget="1"/],
    ["budget 5 example", /data-budget="5"/],
    ["scope limitation", /lokale Feiertage/i],
    ["FAQ structured data", /FAQPage/],
    ["breadcrumb structured data", /BreadcrumbList/],
    [
      "related planning tools",
      /class="planner-section planner-related-tools"/,
    ],
    [
      "Germany Travel Checker referral",
      new RegExp(
        `germanytravelchecker\\.com/\\?utm_source=schulferienklar&amp;utm_medium=referral&amp;utm_campaign=urlaubsplaner-${year}`,
      ),
    ],
  ];

  for (const [label, pattern] of plannerChecks) {
    if (!pattern.test(plannerHtml)) {
      errors.push(`${plannerFile}: missing ${label}`);
    }
  }

  const statePlannerLinks =
    plannerHtml.match(
      new RegExp(
        `/\\?state=[A-Z]{2}&year=${year}&vacationDays=4#brueckentage`,
        "g",
      ),
    ) || [];

  const uniqueStatePlannerLinks =
    new Set(statePlannerLinks);

  if (uniqueStatePlannerLinks.size < 16) {
    errors.push(
      `${plannerFile}: expected planner links for 16 states`,
    );
  }

  const plannerYearLinks =
    plannerHtml.match(
      /class="planner-year-link(?: is-current)?" href="\/urlaubsplaner-20(?:26|27|28|29|30)\.html"/g,
    ) || [];

  if (plannerYearLinks.length !== plannerYears.length) {
    errors.push(
      `${plannerFile}: expected links for all planner years`,
    );
  }

  const currentPlannerYearLink = new RegExp(
    `class="planner-year-link is-current" href="/urlaubsplaner-${year}\\.html" aria-current="page"`,
  );

  if (!currentPlannerYearLink.test(plannerHtml)) {
    errors.push(
      `${plannerFile}: missing current planner year marker`,
    );
  }
}


for (const [
  slug,
  name,
  ,
  code,
] of STATES) {
  for (const year of YEARS) {
    const file =
      `schulferien-${slug}-${year}.html`;

    const filePath = path.join(
      publicDir,
      file,
    );

    if (!fs.existsSync(filePath)) {
      errors.push(
        `${file}: missing state-year SEO page`,
      );
      continue;
    }

    const html = fs.readFileSync(
      filePath,
      "utf8",
    );


    // Visual calendar and English are generated from the same event index.
    const calendarPosition = html.indexOf('class="sf-year-visual"');
    const introPosition = html.indexOf('class="gold-page-intro"');
    const headingPosition = html.indexOf("<h1");
    if (calendarPosition < headingPosition || calendarPosition < 0 ||
        (introPosition >= 0 && calendarPosition > introPosition)) {
      errors.push(file + ": calendar must be directly after the page heading and before long-form intro");
    }
    const monthJumpLinks = html.match(/href="#sf-month-[0-9]{4}-[0-9]{1,2}"/g) || [];
    if (monthJumpLinks.length !== 12) {
      errors.push(file + ": expected 12 accessible month-selection links");
    }
    const monthBlocks = html.match(/<article class="sf-month"/g) || [];
    if (monthBlocks.length !== 12) {
      errors.push(file + ": expected exactly 12 calendar months");
    }
    const markedTargets = [
      ...html.matchAll(/class="sf-day sf-day-holiday" href="#(termin-[^"]+)"/g)
    ].map((match) => match[1]);
    for (const target of new Set(markedTargets)) {
      if (!html.includes('id="' + target + '"')) {
        errors.push(file + ": broken calendar day link #" + target);
      }
    }
    if (markedTargets.length > 0 && !html.includes('class="sf-year-visual"')) {
      errors.push(file + ": calendar summary missing");
    }

    const englishName = STATES.find((state) => state[0] === slug)?.[2];
    const englishSlug = String(englishName).toLowerCase().normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const englishFileName = "school-holidays-" + englishSlug + "-" + year + ".html";
    const englishUrl = "https://www.schulferienklar.de/en/" + englishFileName;
    const germanUrl = "https://www.schulferienklar.de/" + file;
    const englishPath = path.join(publicDir, "en", englishFileName);
    if (!fs.existsSync(englishPath)) {
      errors.push(englishFileName + ": missing English page");
    } else {
      const englishHtml = fs.readFileSync(englishPath, "utf8");
      const required = [
        '<html lang="en">',
        'rel="canonical" href="' + englishUrl + '"',
        'hreflang="en" href="' + englishUrl + '"',
        'hreflang="de" href="' + germanUrl + '"',
        'id="termine"',
        'id="source"',
        'class="sf-year-visual"',
        'class="sf-year-save"',
        'class="sf-year-klaree"',
        'class="sf-year-klaree-calendar"',
        'src="/klaree-calendar.webp"',
        'Klaree, the school holiday companion',
        'Klaree’s tip:',
        'src="/klaree-mascot.webp"',
        'class="sf-share-prompt"',
        'Share calendar',
        'class="sf-share-klaree"',
        'src="/klaree-rest.webp"',
        'src="/calendar-share.js"',
        'href="/en/calendar.html?state=' + code + '"',
        'Come back to Schulferienklar',
        'class="sf-year-ios-link"',
        'iPhone app with home-screen widgets',
        'href="https://apps.apple.com/de/app/schulferienklar/id6811993088"',
        'Germany Travel Checker',
        'School holiday dates',
        'href="/en/calendar.html?state=' + code + '&amp;year=' + year + '"',
      ];
      for (const item of required) {
        if (!englishHtml.includes(item)) {
          errors.push(englishFileName + ": missing " + item);
        }
      }
      const englishCalendarPosition = englishHtml.indexOf('class="sf-year-visual"');
      const englishHeadingPosition = englishHtml.indexOf("<h1");
      const englishIntroPosition = englishHtml.indexOf('class="gold-page-intro"');
      if (englishCalendarPosition < englishHeadingPosition ||
          englishCalendarPosition < 0 || englishCalendarPosition > englishIntroPosition) {
        errors.push(englishFileName + ": calendar is not the first content after heading");
      }
      const enMonthLinks = englishHtml.match(/href="#sf-month-[0-9]{4}-[0-9]{1,2}"/g) || [];
      if (enMonthLinks.length !== 12) {
        errors.push(englishFileName + ": expected 12 month-selection links");
      }
      const englishMonths = englishHtml.match(/<article class="sf-month"/g) || [];
      if (englishMonths.length !== 12) {
        errors.push(englishFileName + ": expected 12 English calendar months");
      }
      const enTargets = [
        ...englishHtml.matchAll(/class="sf-day sf-day-holiday" href="#(termin-[^"]+)"/g)
      ].map((match) => match[1]);
      for (const target of new Set(enTargets)) {
        if (!englishHtml.includes('id="' + target + '"')) {
          errors.push(englishFileName + ": broken English day link #" + target);
        }
      }
      if (year === 2030 && !englishHtml.includes("Partial coverage")) {
        errors.push(englishFileName + ": incomplete 2030 data warning missing");
      }
    }
    if (!html.includes('hreflang="en" href="' + englishUrl + '"') ||
        !html.includes('hreflang="de" href="' + germanUrl + '"') ||
        !html.includes('class="sf-lang-switch"')) {
      errors.push(file + ": missing reciprocal English language switch");
    }

    const normalizedCode =
      code.toLowerCase();

    const canonicalTag = html.match(/<link\b(?=[^>]*\brel="canonical")[^>]*>/)?.[0];
    const canonicalUrl = canonicalTag?.match(/\bhref="([^"]+)"/)?.[1];
    if (canonicalUrl !== `https://www.schulferienklar.de/${file}`) {
      errors.push(`${file}: missing or incorrect self-canonical`);
    }

    const checks = [
      ["official periods", "Offizieller Zeitraum"],
      ["calculated free periods", "Zusammenhängend frei"],
      ["official source section", 'id="quelle"'],
      ["source review date", "Zuletzt im Datensatz geprüft"],
      [
        "Jahreskalender section",
        'id="jahreskalender"',
      ],
      [
        "Jahreskalender heading",
        `Jahreskalender ${name} ${year}`,
      ],
      [
        "Jahreskalender preview link",
        `/downloads/jahreskalender-${slug}-${year}.html`,
      ],
      [
        "PDF download link",
        `/downloads/schulferien-${slug}-${year}.pdf`,
      ],
      [
        "yearly ICS download link",
        `/downloads/schulferien-${slug}-${year}.ics`,
      ],
      [
        "subscription link",
        `webcal://www.schulferienklar.de/calendar/${normalizedCode}.ics`,
      ],
      [
        "PDF button label",
        "PDF herunterladen",
      ],
      [
        "ICS button label",
        "ICS-Datei herunterladen",
      ],
      [
        "subscription button label",
        "Kalender abonnieren",
      ],
      [
        "Widget CTA",
        `/widget.html?state=${code}`,
      ],
      [
        "Widget heading",
        `Schulferien-Widget für ${name}`,
      ],
    ];

    for (const [label, value] of checks) {
      if (!html.includes(value)) {
        errors.push(
          `${file}: missing ${label}`,
        );
      }
    }

    // Every state's yearly page may have up to four data-driven seasonal
    // shortcuts. Check the generated HTML itself to catch broken fragment
    // targets, including custom Gold templates and partial 2030 pages.
    const seasonalNav = html.match(
      /<nav class="gold-search-highlights"[\s\S]*?<\/nav>/,
    )?.[0] || "";
    const seasonalTargets = [
      ...seasonalNav.matchAll(/href="#(termin-[^"]+)"/g),
    ].map((match) => match[1]);

    if (seasonalTargets.length > 4) {
      errors.push(`${file}: too many seasonal shortcuts`);
    }
    if (new Set(seasonalTargets).size !== seasonalTargets.length) {
      errors.push(`${file}: duplicate seasonal shortcut anchors`);
    }
    for (const target of seasonalTargets) {
      if (!html.includes(`id="${target}"`)) {
        errors.push(`${file}: seasonal shortcut #${target} has no target`);
      }
    }
    // Seasonal shortcuts must follow calendar order across every state/year.
    // Compare actual generated German dates, not type names or DOM layout.
    const shortcutStarts = [...seasonalNav.matchAll(
      /<strong>(\d{2})\.(\d{2})\.(\d{4})\s*[–-]/g,
    )].map((match) => `${match[3]}-${match[2]}-${match[1]}`);
    if (shortcutStarts.length !== seasonalTargets.length) {
      errors.push(`${file}: missing or unparsable seasonal shortcut dates`);
    }
    if (shortcutStarts.some((start, index) =>
      index > 0 && start < shortcutStarts[index - 1]
    )) {
      errors.push(`${file}: seasonal shortcuts are not chronological`);
    }
    if (seasonalNav && !seasonalNav.includes(`Ferienzeiten ${name} ${year} auf einen Blick`)) {
      errors.push(`${file}: seasonal shortcut heading names the wrong state or year`);
    }

    // The fallback must expose its actual data scope, even outside Gold years.
    if (!html.includes('data-gold-page="')) {
      const report = evaluateGoldReadiness(year, {
        states: STATES.filter((state) => state[3] === code),
      });
      const coverage = report.isReady ? "complete" : "partial";
      if (!html.includes(`data-year-coverage="${coverage}"`)) {
        errors.push(`${file}: incorrect or missing year coverage (${coverage})`);
      }
      if (
        !report.isReady &&
        !html.includes("Fehlende Termine bedeuten nicht")
      ) {
        errors.push(`${file}: missing explanation of incomplete data`);
      }
      if (!html.includes("PDF, ICS und Kalenderansicht verwenden denselben erfassten Datenstand")) {
        errors.push(`${file}: missing download data-scope explanation`);
      }
      const dataset = nodeHolidayRepository.loadSchoolHolidayDataset(code);
      const events = (dataset.holidays || dataset.events || []).filter((event) => {
        return event.startDate <= `${year}-12-31` && event.endDate >= `${year}-01-01`;
      });
      const periodCount = (html.match(/class="gold-period-row"/g) || []).length;
      if (periodCount !== events.length) {
        errors.push(`${file}: expected ${events.length} calculated periods, got ${periodCount}`);
      }
      if (events.some((event) => event.status === "partial") && !html.includes("Teilstand des Schuljahres")) {
        errors.push(`${file}: missing partial-school-year explanation`);
      }
      if (html.includes("gehören zu den wichtigsten Ferienzeiträumen")) {
        errors.push(`${file}: contains legacy filler instead of planning details`);
      }
    }
  }
}



const widgetPagePath = path.join(
  publicDir,
  "widget.html",
);

if (fs.existsSync(widgetPagePath)) {
  const widgetHtml = fs.readFileSync(
    widgetPagePath,
    "utf8",
  );

  if (
    !widgetHtml.includes(
      'data-analytics-action="copy-widget-code"',
    )
  ) {
    errors.push(
      "widget.html: missing consent-based copy tracking action",
    );
  }

  if (
    !widgetHtml.includes(
      'data-analytics-action="register-widget-website"',
    )
  ) {
    errors.push(
      "widget.html: missing website registration action",
    );
  }

  if (
    widgetHtml.includes(
      'data-analytics-action="request-widget-customization"',
    )
  ) {
    errors.push(
      "widget.html: unexpected commercial customization enquiry action",
    );
  }

  if (
    !widgetHtml.includes(
      'src="/privacy-analytics.js"',
    )
  ) {
    errors.push(
      "widget.html: missing privacy analytics script",
    );
  }
}

if (fs.existsSync(sitemapPath)) {
  const sitemap = fs.readFileSync(
    sitemapPath,
    "utf8",
  );

  if (
    !sitemap.includes(
      "https://www.schulferienklar.de/widget.html",
    )
  ) {
    errors.push(
      "sitemap.xml: missing widget.html URL",
    );
  }
}


const commonGoldPageChecks = [
  [
    "direct answer section",
    /id="termine"/,
  ],
  [
    "connected free-time explanation",
    /Zusammenhängend frei/,
  ],
  [
    "FAQ structured data",
    /FAQPage/,
  ],
  [
    "breadcrumb structured data",
    /BreadcrumbList/,
  ],
  [
    "visible FAQ section",
    /id="fragen"/,
  ],
  [
    "Jahreskalender section",
    /id="jahreskalender"/,
  ],
];

const goldPageValidations = [
  {
    file:
      "schulferien-schleswig-holstein-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="schleswig-holstein-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Frühjahr/Ostern",
        /Frühjahr\/Ostern/,
      ],
      [
        "Himmelfahrt school-free day",
        /7\. Mai 2027/,
      ],
      [
        "Himmelfahrt connected period",
        /6\. bis 9\. Mai 2027/,
      ],
      [
        "four connected Himmelfahrt days",
        /4 freie Tage/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "Weihnachtsferien",
        /Weihnachtsferien/,
      ],
      [
        "island locations",
        /Sylt[\s\S]*Föhr[\s\S]*Amrum[\s\S]*Helgoland[\s\S]*Halligen/,
      ],
      [
        "summer ends one week earlier",
        /Sommerferien[\s\S]*eine Woche früher/,
      ],
      [
        "autumn begins one week earlier",
        /Herbstferien[\s\S]*eine Woche früher/,
      ],
      [
        "two movable days 2026/27",
        /2026\/27[\s\S]*zwei/,
      ],
      [
        "one movable day 2027/28",
        /2027\/28[\s\S]*einen/,
      ],
      [
        "fallback February dates",
        /1\. und 2\. Februar 2027/,
      ],
      [
        "fallback is conditional",
        /Nur wenn keine rechtzeitige Einigung/,
      ],
      [
        "movable days excluded",
        /bewegliche Ferientage[\s\S]*nicht automatisch/,
      ],
      [
        "vocational school deviations",
        /berufsbildende Schulen/,
      ],
      [
        "official Schleswig-Holstein ministry",
        /Ministerium für Allgemeine und Berufliche Bildung/,
      ],
      [
        "official Schleswig-Holstein source",
        /schleswig-holstein\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-schleswig-holstein-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-schleswig-holstein-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-schleswig-holstein-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-saarland-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="saarland-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Fastnachtsferien",
        /Fastnachtsferien/,
      ],
      [
        "Fastnacht period",
        /8\. bis 12\. Februar/,
      ],
      [
        "nine connected Fastnacht days",
        /9 zusammenhängende[\s\S]*Kalendertage/,
      ],
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "no Pentecost holidays",
        /Keine eigenen Pfingstferien 2027/i,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "Weihnachtsferien",
        /Weihnachtsferien/,
      ],
      [
        "two movable days",
        /2026\/27[\s\S]*zwei[\s\S]*bewegliche Ferientage/i,
      ],
      [
        "one movable day",
        /2027\/28[\s\S]*einen[\s\S]*beweglichen Ferientag/i,
      ],
      [
        "movable days are school-specific",
        /schulabhängig/i,
      ],
      [
        "movable days excluded",
        /bewegliche Ferientage[\s\S]*nicht automatisch/i,
      ],
      [
        "official Saarland ministry",
        /Ministerium für Bildung und Kultur/,
      ],
      [
        "official Saarland source",
        /saarland\.de/,
      ],
      [
        "KMK source",
        /kmk\.org/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-saarland-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-saarland-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-saarland-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-mecklenburg-vorpommern-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="mecklenburg-vorpommern-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien",
        /Winterferien/,
      ],
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "additional fixed holiday",
        /zusätzlicher feststehender Ferientag/i,
      ],
      [
        "7 May fixed holiday",
        /7\. Mai 2027/,
      ],
      [
        "Himmelfahrt connected period",
        /6\. bis 9\. Mai 2027/,
      ],
      [
        "Pfingstferien",
        /Pfingstferien/,
      ],
      [
        "Pentecost period",
        /14\. bis 18\. Mai 2027/,
      ],
      [
        "five connected Pentecost days",
        /5 zusammenhängende[\s\S]*Kalendertage/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "general schools scope",
        /allgemein bildende[n]? Schulen/i,
      ],
      [
        "vocational school distinction",
        /berufliche[n]? Schulen/i,
      ],
      [
        "vocational exclusion",
        /berufliche[n]? Schulen[\s\S]*nicht[\s\S]*automatisch/i,
      ],
      [
        "official MV ministry",
        /Ministerium für Bildung und Kindertagesförderung/,
      ],
      [
        "official MV regulation link",
        /href="https:\/\/www\.landesrecht-mv\.de\/bsmv\/document\/jlr-NNLMV0000718C"/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-mecklenburg-vorpommern-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-mecklenburg-vorpommern-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-mecklenburg-vorpommern-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-bremen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="bremen-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Halbjahresferien",
        /Halbjahresferien/,
      ],
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "Tag nach Himmelfahrt",
        /Tag nach Himmelfahrt/,
      ],
      [
        "7 May date",
        /7\. Mai 2027/,
      ],
      [
        "Pfingsten",
        /Pfingsten/,
      ],
      [
        "18 May date",
        /18\. Mai 2027/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "movable holiday",
        /beweglichen? Ferientag/,
      ],
      [
        "school conference",
        /Schulkonferenz/,
      ],
      [
        "movable holiday fallback",
        /fehlender fristgerechter[\s\S]*7\. Mai 2027/,
      ],
      [
        "school-specific exclusion",
        /schulabhängiger[\s\S]*nicht automatisch/,
      ],
      [
        "school-free Saturdays",
        /unterrichtsfreie[\s\S]*Samstage/i,
      ],
      [
        "vocational schools",
        /berufsbildende Schulen/i,
      ],
      [
        "official Bremen source",
        /Der Senator für Kinder und Bildung Bremen/,
      ],
      [
        "Bremen transparency source link",
        /transparenz\.bremen\.de/,
      ],
      [
        "Bremen education source link",
        /bildung\.bremen\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-bremen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-bremen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-bremen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-brandenburg-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="brandenburg-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien",
        /Winterferien/,
      ],
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "Pfingsten",
        /Pfingsten/,
      ],
      [
        "Pentecost connected period",
        /15\. bis 18\. Mai 2027/,
      ],
      [
        "four connected Pentecost days",
        /insgesamt 4 Kalendertage/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "variable holiday",
        /variablen Ferientag/,
      ],
      [
        "variable holiday date",
        /7\. Mai 2027/,
      ],
      [
        "school conference limitation",
        /Schulkonferenz/,
      ],
      [
        "variable holiday exclusion",
        /nicht automatisch[\s\S]*landesweite Standardübersicht[\s\S]*eingerechnet/,
      ],
      [
        "official Brandenburg source",
        /Ministerium für Bildung, Jugend und Sport des Landes Brandenburg/,
      ],
      [
        "official Brandenburg source link",
        /bravors\.brandenburg\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-brandenburg-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-brandenburg-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-brandenburg-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-rheinland-pfalz-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="rheinland-pfalz-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "Easter connected period",
        /20\. März bis 4\. April 2027/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "Autumn connected period",
        /2\. bis 17\. Oktober 2027/,
      ],
      [
        "no uniform Winterferien",
        /keine landesweit[\s\S]*Winterferien/,
      ],
      [
        "no Pfingstferien",
        /Pfingstferien/,
      ],
      [
        "movable holidays",
        /bewegliche Ferientage/,
      ],
      [
        "six movable holidays",
        /sechs bewegliche[\s\S]*Ferientage/,
      ],
      [
        "movable holiday limitation",
        /konkreten Termine legt die[\s\S]*jeweilige Schule fest/,
      ],
      [
        "official Rheinland-Pfalz source",
        /Ministerium für Bildung Rheinland-Pfalz/,
      ],
      [
        "official source link",
        /bm\.rlp\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-rheinland-pfalz-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-rheinland-pfalz-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-rheinland-pfalz-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-hessen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="hessen-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "Easter connected period",
        /20\. März bis 4\. April 2027/,
      ],
      [
        "Sommerferien",
        /Sommerferien/,
      ],
      [
        "Herbstferien",
        /Herbstferien/,
      ],
      [
        "Autumn connected period",
        /2\. bis 17\. Oktober 2027/,
      ],
      [
        "no uniform winter holidays",
        /keine landesweit[\s\S]*Winterferien/,
      ],
      [
        "no uniform Pentecost holidays",
        /Pfingstferien/,
      ],
      [
        "movable holidays",
        /bewegliche Ferientage/,
      ],
      [
        "movable holiday limitation",
        /nicht landesweit einheitlich festgelegt/,
      ],
      [
        "official Hessen source",
        /Hessisches Ministerium für Kultus, Bildung und Chancen/,
      ],
      [
        "official Hessen source link",
        /kultus\.hessen\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-hessen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-hessen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-hessen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-hamburg-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="hamburg-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Halbjahrespause",
        /Halbjahrespause/,
      ],
      [
        "Halbjahrespause date",
        /29\. Januar 2027/,
      ],
      [
        "Halbjahrespause connected period",
        /29\. bis[\s\S]*31\. Januar 2027/,
      ],
      [
        "Frühjahrsferien",
        /Frühjahrsferien/,
      ],
      [
        "Himmelfahrt/Pfingsten",
        /Himmelfahrt\/Pfingsten/,
      ],
      [
        "Ascension Pentecost official dates",
        /7\. bis[\s\S]*14\. Mai 2027/,
      ],
      [
        "Ascension Pentecost connected period",
        /6\. bis[\s\S]*17\. Mai 2027/,
      ],
      [
        "12 connected days",
        /insgesamt 12 Tage/,
      ],
      [
        "official Hamburg source",
        /Behörde für Schule, Familie und Berufsbildung Hamburg/,
      ],
      [
        "official Hamburg source link",
        /hamburg\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-hamburg-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-hamburg-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-hamburg-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-sachsen-anhalt-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="sachsen-anhalt-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien",
        /Winterferien/,
      ],
      [
        "Osterferien",
        /Osterferien/,
      ],
      [
        "Easter connected period",
        /20\. bis[\s\S]*29\. März 2027/,
      ],
      [
        "Pfingstferien",
        /Pfingstferien/,
      ],
      [
        "movable holiday explanation",
        /Bewegliche Ferientage/,
      ],
      [
        "movable holiday limitation",
        /nicht landesweit festgelegt/,
      ],
      [
        "Epiphany",
        /Heilige Drei Könige/,
      ],
      [
        "Epiphany date",
        /6\. Januar 2027/,
      ],
      [
        "official Sachsen-Anhalt source",
        /Ministerium für Bildung des Landes Sachsen-Anhalt/,
      ],
      [
        "official source link",
        /mb\.sachsen-anhalt\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-sachsen-anhalt-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-sachsen-anhalt-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-sachsen-anhalt-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-thueringen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="thueringen-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien",
        /Winterferien/,
      ],
      [
        "school-free day",
        /Schulfreier Tag/,
      ],
      [
        "school-free date",
        /7\. Mai 2027/,
      ],
      [
        "Ascension connected period",
        /6\. bis[\s\S]*9\. Mai 2027/,
      ],
      [
        "free-disposition holiday explanation",
        /Ferientage zur freien Verfügung/,
      ],
      [
        "school conference limitation",
        /Schulkonferenz/,
      ],
      [
        "World Children's Day",
        /Weltkindertag/,
      ],
      [
        "World Children's Day date",
        /20\. September 2027/,
      ],
      [
        "regional Corpus Christi",
        /Fronleichnam/,
      ],
      [
        "Corpus Christi limitation",
        /nur in bestimmten Regionen/,
      ],
      [
        "official Thüringen source",
        /Thüringer Ministerium für Bildung, Wissenschaft und Kultur/,
      ],
      [
        "official Thüringen source link",
        /bildung\.thueringen\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-thueringen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-thueringen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-thueringen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-sachsen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="sachsen-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien",
        /Winterferien/,
      ],
      [
        "school-free day",
        /Unterrichtsfreier Tag/,
      ],
      [
        "school-free date",
        /7\. Mai 2027/,
      ],
      [
        "Ascension connected period",
        /6\. bis[\s\S]*9\. Mai 2027/,
      ],
      [
        "Pentecost holidays",
        /Pfingstferien/,
      ],
      [
        "movable holiday explanation",
        /frei beweglichen Ferientag/i,
      ],
      [
        "regional Corpus Christi",
        /Fronleichnam/,
      ],
      [
        "Corpus Christi limitation",
        /nur in bestimmten Regionen/,
      ],
      [
        "Repentance Day",
        /Buß- und Bettag/,
      ],
      [
        "official Sachsen source",
        /Sächsisches Staatsministerium für Kultus/,
      ],
      [
        "official Sachsen source link",
        /schule\.sachsen\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-sachsen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-sachsen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-sachsen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-berlin-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="berlin-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Winterferien terminology",
        /Winterferien/,
      ],
      [
        "AZVO school-free day",
        /Unterrichtsfreier Tag nach AZVO/,
      ],
      [
        "AZVO date",
        /7\. Mai 2027/,
      ],
      [
        "Ascension connected period",
        /6\. bis[\s\S]*9\. Mai 2027/,
      ],
      [
        "Pentecost holidays",
        /Pfingstferien/,
      ],
      [
        "Pentecost dates",
        /18\. und 19\. Mai 2027/,
      ],
      [
        "Pentecost connected period",
        /15\. bis[\s\S]*19\. Mai 2027/,
      ],
      [
        "International Women's Day",
        /Internationale(?:r)? Frauentag/,
      ],
      [
        "Women's Day date",
        /8\. März 2027/,
      ],
      [
        "special school exception",
        /John-F\.-Kennedy-Schule/,
      ],
      [
        "religious exemption limitation",
        /religiöse Unterrichtsbefreiungen/,
      ],
      [
        "official Berlin source",
        /Senatsverwaltung für Bildung, Jugend und Familie Berlin/,
      ],
      [
        "official Berlin source link",
        /berlin\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-berlin-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-berlin-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-berlin-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-bayern-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="bayern-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Faschingsferien terminology",
        /Faschingsferien/,
      ],
      [
        "Allerheiligen terminology",
        /unterrichtsfreie Tage um Allerheiligen/,
      ],
      [
        "official Bayern source",
        /Bayerisches Staatsministerium/,
      ],
      [
        "Bayern.Recht source link",
        /gesetze-bayern\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-bayern-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-bayern-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-bayern-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-niedersachsen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="ni-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Halbjahresferien terminology",
        /Halbjahresferien/,
      ],
      [
        "Ascension school-free day",
        /Tag nach Himmelfahrt/,
      ],
      [
        "Ascension school-free date",
        /7\. Mai 2027/,
      ],
      [
        "Ascension connected period",
        /6\. bis[\s\S]*9\. Mai 2027/,
      ],
      [
        "Pentecost date",
        /18\. Mai 2027/,
      ],
      [
        "Pentecost connected period",
        /15\. bis[\s\S]*18\. Mai 2027/,
      ],
      [
        "school exception explanation",
        /Ostfriesischen Inseln/,
      ],
      [
        "official Niedersachsen source",
        /Niedersächsisches Kultusministerium/,
      ],
      [
        "official Niedersachsen source link",
        /mk\.niedersachsen\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-niedersachsen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-niedersachsen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-niedersachsen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-nordrhein-westfalen-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="nrw-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "movable holiday explanation",
        /bewegliche Ferientage/i,
      ],
      [
        "Rosenmontag limitation",
        /Rosenmontag ist kein landesweit einheitlicher Ferientermin/,
      ],
      [
        "Pfingsten terminology",
        /Pfingsten 2027/,
      ],
      [
        "official NRW ministry source",
        /Ministerium für Schule und Bildung/,
      ],
      [
        "official NRW source link",
        /schulministerium\.nrw/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-nordrhein-westfalen-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-nordrhein-westfalen-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-nordrhein-westfalen-2027\.ics/,
      ],
    ],
  },
  {
    file:
      "schulferien-baden-wuerttemberg-2027.html",
    checks: [
      [
        "Gold Page marker",
        /data-gold-page="bw-2027"/,
      ],
      ...commonGoldPageChecks,
      [
        "Maundy Thursday school-free date",
        /25\. März 2027/,
      ],
      [
        "Maundy Thursday terminology",
        /Gründonnerstag/,
      ],
      [
        "connected Easter period",
        /25\. März bis 4\. April 2027/,
      ],
      [
        "Pentecost holidays",
        /Pfingstferien/,
      ],
      [
        "movable holiday limitation",
        /Bewegliche Ferientage/,
      ],
      [
        "school-free Saturdays limitation",
        /unterrichtsfreie Samstage/,
      ],
      [
        "official ministry source",
        /Ministerium für Kultus, Jugend und Sport/,
      ],
      [
        "official ministry source link",
        /km\.baden-wuerttemberg\.de/,
      ],
      [
        "Jahreskalender preview link",
        /downloads\/jahreskalender-baden-wuerttemberg-2027\.html/,
      ],
      [
        "Jahreskalender PDF link",
        /downloads\/schulferien-baden-wuerttemberg-2027\.pdf/,
      ],
      [
        "Jahreskalender ICS link",
        /downloads\/schulferien-baden-wuerttemberg-2027\.ics/,
      ],
    ],
  },
];

for (
  const {
    file,
    checks,
  } of goldPageValidations
) {
  const fullPath =
    path.join(
      publicDir,
      file,
    );

  if (!fs.existsSync(fullPath)) {
    continue;
  }

  const html =
    fs.readFileSync(
      fullPath,
      "utf8",
    );

  for (
    const [label, pattern]
    of checks
  ) {
    if (!pattern.test(html)) {
      errors.push(
        `${file}: missing ${label}`,
      );
    }
  }
}

console.log(`Checked ${htmlFiles.length} generated SEO HTML files.`);

if (errors.length > 0) {
  console.error("\nGenerated SEO validation failed:");
  for (const error of errors) {
    console.error(`- ${error}`);
  }
  process.exit(1);
}

console.log("✅ Generated SEO validation passed.");
