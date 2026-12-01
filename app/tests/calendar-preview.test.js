import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import test from "node:test";

const source = await readFile(
  new URL("../public/calendar-preview.js", import.meta.url),
  "utf8",
);

function calendarFixture({ supported = true, showFails = false, lang = "de" } = {}) {
  const calls = [];
  const listeners = new Map();

  // A small DOM fixture keeps the real delegated handler and event behavior
  // under test without requiring a browser or reproducing the handler itself.
  class Element {
    constructor(tagName, attributes = {}) {
      this.tagName = tagName;
      this.attributes = { ...attributes };
      this.parentElement = null;
      this.children = [];
      this.textContent = "";
      this.hidden = false;
      this.open = false;
      this.dataset = Object.fromEntries(
        Object.entries(attributes)
          .filter(([name]) => name.startsWith("data-"))
          .map(([name, value]) => [
            name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase()),
            value,
          ]),
      );
    }

    append(child) {
      child.parentElement = this;
      this.children.push(child);
      return child;
    }

    matches(selector) {
      return selector.split(",").some((part) => {
        const value = part.trim();
        if (value === ":popover-open") return this.open;
        if (value.startsWith(".")) {
          return (this.attributes.class || "").split(/\s+/).includes(value.slice(1));
        }
        const match = /^([a-z]+)?\[([^\]]+)\]$/.exec(value);
        return Boolean(match && (!match[1] || match[1] === this.tagName) &&
          Object.hasOwn(this.attributes, match[2]));
      });
    }

    closest(selector) {
      for (let element = this; element; element = element.parentElement) {
        if (element.matches(selector)) return element;
      }
      return null;
    }

    querySelector(selector) {
      for (const child of this.children) {
        if (child.matches(selector)) return child;
        const descendant = child.querySelector(selector);
        if (descendant) return descendant;
      }
      return null;
    }

    getAttribute(name) {
      return this.attributes[name] ?? null;
    }

    get href() {
      return this.attributes.href;
    }

    set href(value) {
      this.attributes.href = value;
    }

    hidePopover() {
      calls.push("hide");
      this.open = false;
    }
  }

  if (supported) {
    Element.prototype.showPopover = function showPopover() {
      calls.push("show");
      if (showFails) throw new Error("Popover unavailable");
      this.open = true;
    };
  }

  const calendar = new Element("section", { class: "sf-year-visual" });
  const preview = calendar.append(new Element("aside", {
    class: "sf-date-preview",
    popover: "auto",
  }));
  const fields = Object.fromEntries(
    ["date", "name", "range", "public"].map((name) => [
      name,
      preview.append(new Element("p", { class: `sf-preview-${name}` })),
    ]),
  );
  const details = preview.append(new Element("a", {
    class: "sf-preview-link",
    href: "#termine",
  }));
  const detailsText = details.append(new Element("span"));
  const close = preview.append(new Element("button", { class: "sf-preview-close" }));
  const date = calendar.append(new Element("a", {
    href: "#termin-ostern-2027",
    "data-sf-preview-date": "26. März 2027",
    "data-sf-preview-name": "Osterferien",
    "data-sf-preview-range": "22.03.2027 – 02.04.2027",
    "data-sf-preview-public": "Karfreitag",
  }));

  const document = {
    documentElement: { lang },
    addEventListener(name, callback) {
      const callbacks = listeners.get(name) || [];
      callbacks.push(callback);
      listeners.set(name, callbacks);
    },
  };
  runInNewContext(source, { HTMLElement: Element, document }, { timeout: 1000 });

  function click(target) {
    const event = {
      target,
      defaultPrevented: false,
      preventDefault() {
        calls.push("preventDefault");
        this.defaultPrevented = true;
      },
    };
    for (const listener of listeners.get("click") || []) listener(event);
    return event;
  }

  return { calls, click, date, details, detailsText, close, preview, fields };
}

test("date previews show the selected dates and detail target before consuming navigation", () => {
  for (const [lang, prefix] of [["de", "Feiertag: "], ["en", "Public holiday: "]]) {
    const fixture = calendarFixture({ lang });
    const event = fixture.click(fixture.date);
    assert.equal(fixture.preview.open, true);
    assert.equal(event.defaultPrevented, true);
    assert.deepEqual(fixture.calls, ["show", "preventDefault"]);
    assert.equal(fixture.fields.date.textContent, "26. März 2027");
    assert.equal(fixture.fields.name.textContent, "Osterferien");
    assert.equal(fixture.fields.range.textContent, "22.03.2027 – 02.04.2027");
    assert.equal(fixture.fields.public.textContent, `${prefix}Karfreitag`);
    assert.equal(fixture.fields.public.hidden, false);
    assert.equal(fixture.details.href, "#termin-ostern-2027");

    // Choosing another date must not leave the previous public-holiday label.
    fixture.date.dataset.sfPreviewPublic = "";
    fixture.click(fixture.date);
    assert.equal(fixture.fields.public.hidden, true);
    assert.equal(fixture.fields.public.textContent, "");
  }
});

test("following full details closes the preview while preserving the original anchor action", () => {
  const fixture = calendarFixture();
  fixture.click(fixture.date);
  fixture.calls.length = 0;
  const event = fixture.click(fixture.detailsText);
  assert.equal(fixture.preview.open, false);
  assert.deepEqual(fixture.calls, ["hide"]);
  assert.equal(event.defaultPrevented, false);
  assert.equal(fixture.details.href, "#termin-ostern-2027");
});

test("the close button dismisses an open date preview", () => {
  const fixture = calendarFixture();
  fixture.click(fixture.date);
  fixture.calls.length = 0;
  fixture.click(fixture.close);
  assert.equal(fixture.preview.open, false);
  assert.deepEqual(fixture.calls, ["hide"]);
});

test("a failed popover leaves the school holiday anchor usable", () => {
  const fixture = calendarFixture({ showFails: true });
  let event;
  assert.doesNotThrow(() => { event = fixture.click(fixture.date); });
  assert.equal(event.defaultPrevented, false);
  assert.equal(fixture.preview.open, false);
  assert.equal(fixture.date.href, "#termin-ostern-2027");
  assert.deepEqual(fixture.calls, ["show"]);
});

test("browsers without the popover API keep ordinary date-link navigation", () => {
  const fixture = calendarFixture({ supported: false });
  const event = fixture.click(fixture.date);
  assert.equal(event.defaultPrevented, false);
  assert.equal(fixture.date.href, "#termin-ostern-2027");
  assert.equal(fixture.preview.open, false);
  assert.deepEqual(fixture.calls, []);
});
