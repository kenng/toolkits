const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const TIME_ONLY = /^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const MISSING_QUERY =
  "Add ?date=YYYY-MM-DD, ?day=YYYY-MM-DD, or ?time=HH:MM to start the countdown.";
const DEFAULT_PRIMARY = "#333232";
const DEFAULT_INK = "#edebeb";
const HEX_COLOR = /^#?([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const els = {
  timer: document.querySelector("#timer"),
  durationText: document.querySelector("#duration-text"),
  status: document.querySelector("#status"),
  heading: document.querySelector("#widget-title"),
  setup: document.querySelector("#setup"),
  setupTitle: document.querySelector("#setup-title-input"),
  setupDate: document.querySelector("#setup-date"),
  setupTime: document.querySelector("#setup-time"),
  setupDays: document.querySelector("#setup-days"),
  setupColor: document.querySelector("#setup-color"),
  setupTextColor: document.querySelector("#setup-text-color"),
  share: document.querySelector("#share"),
  shareUrl: document.querySelector("#share-url"),
  reset: document.querySelector("#reset"),
};

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
const copyTimers = new WeakMap();
let lastCopyMessage = "";

const state = {
  target: null,
  timeZone: "",
  timerId: 0,
  tick: null,
  days: 0,
  inkCustom: false,
};

function applyFlipStyle() {
  const duration = motionQuery.matches ? 1 : 800;
  const style = `flip-duration:${duration}`;
  for (const view of document.querySelectorAll('#timer [data-view="flip"]')) {
    view.dataset.style = style;
  }
}

const TICK_DIGIT_EM = 1.25;
const TICK_LINE_MARGIN_EM = 0.56;
const TICK_STACK_MARGIN_EM = 0.36;
const TICK_LABEL_EM = {
  days: 0.89,
  hours: 1.2,
  minutes: 1.54,
  seconds: 1.64,
};

function digitSlots(value) {
  return Math.max(2, String(Math.trunc(Math.abs(Number(value) || 0))).length);
}

function groupLineEm(digits, labelEm, marginEm) {
  return Math.max(digits * TICK_DIGIT_EM, labelEm) + marginEm;
}

function oneLineEm(days) {
  return (
    groupLineEm(digitSlots(days), TICK_LABEL_EM.days, TICK_LINE_MARGIN_EM) +
    groupLineEm(2, TICK_LABEL_EM.hours, TICK_LINE_MARGIN_EM) +
    groupLineEm(2, TICK_LABEL_EM.minutes, TICK_LINE_MARGIN_EM) +
    groupLineEm(2, TICK_LABEL_EM.seconds, TICK_LINE_MARGIN_EM)
  );
}

function mobileLineEm(days) {
  const daysLine = groupLineEm(digitSlots(days), TICK_LABEL_EM.days, TICK_STACK_MARGIN_EM);
  const timeLine =
    groupLineEm(2, TICK_LABEL_EM.hours, TICK_STACK_MARGIN_EM) +
    groupLineEm(2, TICK_LABEL_EM.minutes, TICK_STACK_MARGIN_EM) +
    groupLineEm(2, TICK_LABEL_EM.seconds, TICK_STACK_MARGIN_EM);
  return Math.max(daysLine, timeLine);
}

function probeFontSize() {
  const probe = document.querySelector(".tick-font-probe");
  if (probe) return Number.parseFloat(getComputedStyle(probe).fontSize) || 0;
  return Number.parseFloat(getComputedStyle(els.timer).fontSize) || 0;
}

function resetButtonWidth() {
  if (!els.reset || getComputedStyle(els.reset).display === "none") return 0;
  const stage = els.reset.parentElement;
  const gap = stage ? Number.parseFloat(getComputedStyle(stage).columnGap) || 0 : 0;
  return els.reset.offsetWidth + gap;
}

function availableTickWidth() {
  const widget = els.timer.closest(".widget") || document.documentElement;
  const style = getComputedStyle(widget);
  return (
    widget.clientWidth -
    Number.parseFloat(style.paddingLeft) -
    Number.parseFloat(style.paddingRight) -
    resetButtonWidth()
  );
}

function setTickReference(lineMin, mobileMin) {
  const root = document.documentElement;
  root.style.setProperty("--tick-line-min", `${lineMin}px`);
  root.style.setProperty("--tick-mobile-min", `${mobileMin}px`);
}

function setTickStacked(stacked) {
  document.documentElement.classList.toggle("tick-stacked", stacked);
}

function syncTickLayout(days = state.days) {
  if (!els.timer) return;

  if (document.body.classList.contains("days-only")) {
    setTickStacked(false);
    return;
  }

  const lineFont = probeFontSize();
  const lineMin = oneLineEm(days) * lineFont;
  const stacked = lineMin > availableTickWidth() + 0.5;
  setTickStacked(stacked);
  const mobileFont = stacked
    ? Number.parseFloat(getComputedStyle(els.timer).fontSize) || lineFont
    : lineFont;
  setTickReference(lineMin, mobileLineEm(days) * mobileFont);
}

let tickLayoutBound = false;

function bindTickLayout() {
  if (tickLayoutBound) return;
  tickLayoutBound = true;

  const widget = document.querySelector(".widget");
  if (widget && "ResizeObserver" in window) {
    new ResizeObserver(() => syncTickLayout()).observe(widget);
  }
  window.addEventListener("resize", () => syncTickLayout());
}

async function ensureTemporal() {
  if (typeof Temporal !== "undefined") return;
  await import("./vendor/temporal-polyfill.js");
  if (typeof Temporal === "undefined") {
    throw new Error("Countdown is unavailable in this browser.");
  }
}

function queryValue(params, names) {
  for (const name of names) {
    const value = params.get(name);
    if (value && value.trim()) return value.trim();
  }
  return "";
}

function queryIsGiven() {
  return Boolean(window.location.search && window.location.search !== "?");
}

function resolveTimeZone(raw) {
  const zone = raw || Temporal.Now.timeZoneId();
  Temporal.Now.zonedDateTimeISO(zone);
  return zone;
}

function zonedDateTime(date, time, timeZone) {
  return Temporal.PlainDate.from(date).toZonedDateTime({
    timeZone,
    plainTime: Temporal.PlainTime.from(time),
  });
}

function nextTimeTarget(time, timeZone) {
  const now = Temporal.Now.zonedDateTimeISO(timeZone);
  const todayTarget = now.toPlainDate().toZonedDateTime({
    timeZone,
    plainTime: Temporal.PlainTime.from(time),
  });

  if (Temporal.ZonedDateTime.compare(now, todayTarget) < 0) {
    return todayTarget;
  }

  return now.toPlainDate().add({ days: 1 }).toZonedDateTime({
    timeZone,
    plainTime: Temporal.PlainTime.from(time),
  });
}

function parseTarget(rawDate, rawTime, timeZone) {
  if (rawTime === "0") {
    if (!rawDate) {
      throw new RangeError("Add ?date=YYYY-MM-DD with time=0 to show days.");
    }
    const day = DATE_ONLY.test(rawDate)
      ? rawDate
      : DATE_TIME.test(rawDate) || HAS_OFFSET.test(rawDate)
        ? rawDate.slice(0, 10)
        : "";
    if (!DATE_ONLY.test(day)) {
      throw new RangeError("Use a day such as 2027-01-01 with time=0.");
    }
    return zonedDateTime(day, "00:00:00", timeZone);
  }

  if (rawDate && TIME_ONLY.test(rawDate) && !rawTime) {
    return nextTimeTarget(rawDate, timeZone);
  }

  if (!rawDate && rawTime) {
    if (!TIME_ONLY.test(rawTime)) {
      throw new RangeError("Use a time such as 18:00 or 18:00:00.");
    }
    return nextTimeTarget(rawTime, timeZone);
  }

  if (rawDate && rawTime) {
    if (!DATE_ONLY.test(rawDate) && !DATE_TIME.test(rawDate)) {
      throw new RangeError("Use a day such as 2027-01-01 with time=HH:MM.");
    }
    if (!TIME_ONLY.test(rawTime)) {
      throw new RangeError("Use a time such as 18:00 or 18:00:00.");
    }
    const day = DATE_ONLY.test(rawDate) ? rawDate : rawDate.slice(0, 10);
    return zonedDateTime(day, rawTime, timeZone);
  }

  if (HAS_OFFSET.test(rawDate)) {
    return Temporal.Instant.from(rawDate).toZonedDateTimeISO(timeZone);
  }

  if (DATE_ONLY.test(rawDate)) {
    return zonedDateTime(rawDate, "00:00:00", timeZone);
  }

  if (DATE_TIME.test(rawDate)) {
    return Temporal.ZonedDateTime.from(`${rawDate}[${timeZone}]`, {
      disambiguation: "compatible",
    });
  }

  throw new RangeError(MISSING_QUERY);
}

function setStatus(message) {
  if (!message) {
    els.status.hidden = true;
    els.status.textContent = "";
    return;
  }
  els.status.hidden = false;
  els.status.textContent = message;
}

function renderUnits(duration) {
  const next = [duration.days, duration.hours, duration.minutes, duration.seconds];
  state.days = duration.days;

  if (state.tick) {
    state.tick.value = next;
  }

  els.timer.setAttribute(
    "aria-label",
    `${next[0]} days, ${next[1]} hours, ${next[2]} minutes, ${next[3]} seconds`,
  );
  els.durationText.textContent = document.body.classList.contains("days-only")
    ? `${duration.days} ${duration.days === 1 ? "day" : "days"}`
    : duration.toLocaleString(undefined, {
      style: "long",
    });
  syncTickLayout(duration.days);
}

function zeroDuration() {
  return Temporal.Duration.from({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
}

function stopCountdown() {
  window.clearTimeout(state.timerId);
  state.target = null;
  state.timerId = 0;
}

function tick() {
  if (!state.target) return;

  const now = Temporal.Now.zonedDateTimeISO(state.timeZone);
  const remaining =
    Temporal.ZonedDateTime.compare(now, state.target) < 0
      ? now.until(state.target, { largestUnit: "day", smallestUnit: "second" })
      : zeroDuration();

  renderUnits(remaining);

  if (remaining.sign === 0) {
    els.durationText.textContent = "Countdown complete";
    return;
  }

  scheduleTick();
}

function scheduleTick() {
  window.clearTimeout(state.timerId);
  const ms = Number(Temporal.Now.instant().epochMilliseconds) % 1000;
  state.timerId = window.setTimeout(tick, Math.max(50, 1000 - ms));
}

function startCountdown(rawDate, rawTime, rawTimeZone) {
  const timeZone = resolveTimeZone(rawTimeZone);
  state.target = parseTarget(rawDate, rawTime, timeZone);
  state.timeZone = timeZone;
  document.body.classList.toggle("days-only", rawTime === "0");
  setStatus("");
  tick();
}

function expandHex(hex) {
  if (hex.length === 3) {
    return hex.split("").map((part) => part + part).join("");
  }
  return hex.slice(0, 6);
}

function cssColorToHex(value) {
  const probe = document.createElement("span");
  probe.style.color = value;
  if (!probe.style.color) return "";
  document.body.append(probe);
  const computed = getComputedStyle(probe).color;
  probe.remove();
  const channels = computed.match(/[\d.]+/g);
  if (!channels || channels.length < 3) return "";
  return `#${channels
    .slice(0, 3)
    .map((channel) => Number(channel).toString(16).padStart(2, "0"))
    .join("")}`;
}

function parsePrimary(raw) {
  const value = String(raw || "").trim();
  if (!value) return "";
  if (HEX_COLOR.test(value)) {
    return `#${expandHex(value.replace(/^#/, "").toLowerCase())}`;
  }
  if (typeof CSS !== "undefined" && CSS.supports("color", value)) {
    return cssColorToHex(value);
  }
  return "";
}

function channelLuminance(channel) {
  const value = channel / 255;
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex) {
  const value = Number.parseInt(hex.slice(1), 16);
  return (
    0.2126 * channelLuminance((value >> 16) & 255) +
    0.7152 * channelLuminance((value >> 8) & 255) +
    0.0722 * channelLuminance(value & 255)
  );
}

function contrastRatio(first, second) {
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

function contrastInk(primary) {
  const background = relativeLuminance(primary);
  const light = contrastRatio(background, relativeLuminance(DEFAULT_INK));
  const dark = contrastRatio(background, relativeLuminance("#1c1c1c"));
  return light >= dark ? DEFAULT_INK : "#1c1c1c";
}

function applyCounterColors(primaryRaw, inkRaw) {
  const primary = parsePrimary(primaryRaw) || DEFAULT_PRIMARY;
  const customInk = parsePrimary(inkRaw);
  const ink = customInk || contrastInk(primary);
  document.documentElement.style.setProperty("--counter-primary", primary);
  document.documentElement.style.setProperty("--counter-ink", ink);
  if (els.setupColor) els.setupColor.value = primary;
  if (els.setupTextColor) els.setupTextColor.value = ink;
  return { primary, ink, customInk: Boolean(customInk) };
}

function applyTitle(raw) {
  const title = String(raw || "").trim();
  if (!title) {
    els.heading.textContent = "Countdown";
    els.heading.classList.add("visually-hidden");
    document.title = "Countdown";
    return;
  }

  els.heading.textContent = title;
  els.heading.classList.remove("visually-hidden");
  document.title = title;
}

function applyQuery() {
  const params = new URLSearchParams(window.location.search);
  const rawDate = queryValue(params, ["date", "day", "until", "from"]);
  const rawTime = queryValue(params, ["time"]);
  const timeZone = queryValue(params, ["tz", "timezone"]);

  applyTitle(queryValue(params, ["title", "name"]));
  const colors = applyCounterColors(
    queryValue(params, ["color", "colour", "primary"]),
    queryValue(params, ["text", "ink", "textcolor", "textcolour"]),
  );
  state.inkCustom = colors.customInk;

  if (!rawDate && !rawTime) {
    throw new RangeError(MISSING_QUERY);
  }

  startCountdown(rawDate, rawTime, timeZone);
}

function shareUrl(date, time, title, color, ink) {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  const parts = [];
  if (title) parts.push(`title=${encodeURIComponent(title)}`);
  if (date) parts.push(`date=${encodeURIComponent(date)}`);
  if (time) parts.push(`time=${encodeURIComponent(time).replaceAll("%3A", ":")}`);
  if (color && color !== DEFAULT_PRIMARY) {
    parts.push(`color=${encodeURIComponent(color.replace(/^#/, ""))}`);
  }
  if (ink && ink !== contrastInk(color || DEFAULT_PRIMARY)) {
    parts.push(`text=${encodeURIComponent(ink.replace(/^#/, ""))}`);
  }
  return `${url.origin}${url.pathname}${parts.length ? `?${parts.join("&")}` : ""}${url.hash}`;
}

function writeAppUrl(url) {
  const next = new URL(url, window.location.href);
  const target = `${next.pathname}${next.search}${next.hash}`;
  const current = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  if (target !== current) {
    window.history.replaceState(null, "", target);
  }
}

function hideShare() {
  els.share.hidden = true;
  els.shareUrl.textContent = "";
  if (!queryIsGiven() || document.body.classList.contains("setup-open")) {
    writeAppUrl(`${window.location.pathname}${window.location.hash}`);
  }
}

function showShare(url) {
  els.share.hidden = false;
  els.shareUrl.textContent = url;
  writeAppUrl(url);
}

function resetIdleCountdown() {
  stopCountdown();
  document.body.classList.remove("days-only");
  hideShare();
  try {
    renderUnits(zeroDuration());
  } catch {
    // Temporal may still be unavailable.
  }
}

function setupValues() {
  const title = els.setupTitle.value.trim();
  const date = els.setupDate.value.trim();
  const daysOnly = els.setupDays.checked;
  const time = daysOnly ? "0" : els.setupTime.value.trim();
  const colors = applyCounterColors(
    els.setupColor.value,
    state.inkCustom ? els.setupTextColor.value : "",
  );
  return { title, date, time, daysOnly, color: colors.primary, ink: colors.ink };
}

function syncSetup(event) {
  if (event?.target === els.setupTextColor) state.inkCustom = true;
  if (event?.target === els.setupColor && !state.inkCustom && els.setupTextColor) {
    els.setupTextColor.value = contrastInk(parsePrimary(els.setupColor.value) || DEFAULT_PRIMARY);
  }

  const { title, date, time, daysOnly, color, ink } = setupValues();
  els.setupTime.disabled = daysOnly;
  if (daysOnly) els.setupTime.value = "";
  applyTitle(title);

  if (daysOnly && !date) {
    resetIdleCountdown();
    applyTitle(title);
    setStatus("Choose a date to show days only.");
    return;
  }

  if (!date && !time) {
    resetIdleCountdown();
    applyTitle(title);
    setStatus("");
    return;
  }

  try {
    startCountdown(date, time, "");
    showShare(shareUrl(date, time, title, color, ink));
  } catch (error) {
    resetIdleCountdown();
    applyTitle(title);
    setStatus(error instanceof Error ? error.message : MISSING_QUERY);
  }
}

function showSetup() {
  document.documentElement.classList.remove("query-given");
  document.body.classList.add("setup-open");
  els.setup.hidden = false;
  syncTickLayout();
}

function hideSetup() {
  document.documentElement.classList.add("query-given");
  document.body.classList.remove("setup-open");
  els.setup.hidden = true;
  hideShare();
  syncTickLayout();
}

function setupDateValue(rawDate) {
  if (DATE_ONLY.test(rawDate)) return rawDate;
  if (/^\d{4}-\d{2}-\d{2}/.test(rawDate)) return rawDate.slice(0, 10);
  return "";
}

function setupTimeValue(rawTime) {
  if (!rawTime || rawTime === "0" || !TIME_ONLY.test(rawTime)) return "";
  const [hours, minutes] = rawTime.split(":");
  return `${hours.padStart(2, "0")}:${minutes.padStart(2, "0")}`;
}

function fillSetupFromLocation() {
  const params = new URLSearchParams(window.location.search);
  let rawDate = queryValue(params, ["date", "day", "until", "from"]);
  let rawTime = queryValue(params, ["time"]);
  const title = queryValue(params, ["title", "name"]);
  const color = queryValue(params, ["color", "colour", "primary"]);
  const ink = queryValue(params, ["text", "ink", "textcolor", "textcolour"]);

  if (rawDate && TIME_ONLY.test(rawDate) && !rawTime) {
    rawTime = rawDate;
    rawDate = "";
  } else if (DATE_TIME.test(rawDate) && !rawTime) {
    rawTime = rawDate.slice(11);
    rawDate = rawDate.slice(0, 10);
  }

  els.setupTitle.value = title;
  els.setupDate.value = setupDateValue(rawDate);
  els.setupDays.checked = rawTime === "0";
  els.setupTime.disabled = els.setupDays.checked;
  els.setupTime.value = setupTimeValue(rawTime);

  const colors = applyCounterColors(color, ink);
  state.inkCustom = colors.customInk;
}

function resetQueryCountdown() {
  fillSetupFromLocation();
  writeAppUrl(`${window.location.pathname}${window.location.hash}`);
  showSetup();
  bindSetup();
  syncSetup();
}

function legacyCopy(text) {
  const previousFocus = document.activeElement;
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;inset-block-start:0;opacity:0";
  document.body.append(field);
  field.select();
  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    previousFocus?.focus({ preventScroll: true });
  }
}

function reportCopy(button, ok) {
  const tip = button.nextElementSibling;
  window.clearTimeout(copyTimers.get(button));
  button.removeAttribute("data-copied");
  button.removeAttribute("data-failed");
  let message = ok ? "Copied" : "Copy failed";
  if (message === lastCopyMessage) message += "\u00A0";
  lastCopyMessage = message;
  if (tip) tip.textContent = "";
  void button.offsetWidth;
  button.setAttribute(ok ? "data-copied" : "data-failed", "");
  window.requestAnimationFrame(() => {
    if (tip) tip.textContent = message;
  });
  copyTimers.set(
    button,
    window.setTimeout(() => {
      button.removeAttribute("data-copied");
      button.removeAttribute("data-failed");
      if (tip) tip.textContent = "";
    }, 2000),
  );
}

async function copyShareUrl(button, target) {
  const text = target.matches("input, textarea")
    ? target.value
    : target.innerText.trim();
  if (!text) return;
  try {
    await navigator.clipboard.writeText(text);
    reportCopy(button, true);
  } catch {
    reportCopy(button, legacyCopy(text));
  }
}

let copyBound = false;
let setupBound = false;
let resetBound = false;

function bindCopyButton() {
  if (copyBound) return;
  copyBound = true;

  document.addEventListener(
    "command",
    (event) => {
      if (!event.command.startsWith("--copy")) return;
      copyShareUrl(event.source, event.target);
    },
    true,
  );

  if (!("CommandEvent" in window)) {
    document.addEventListener("click", (event) => {
      if (event.defaultPrevented) return;
      const button = event.target.closest('button[command^="--copy"]');
      if (!button) return;
      const target = document.getElementById(button.getAttribute("commandfor"));
      if (target) copyShareUrl(button, target);
    });
  }

  els.shareUrl.addEventListener("click", () => {
    const range = document.createRange();
    range.selectNodeContents(els.shareUrl);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
}

function bindSetup() {
  if (setupBound) return;
  setupBound = true;

  els.setup.addEventListener("submit", (event) => {
    event.preventDefault();
    syncSetup();
  });
  els.setup.addEventListener("input", syncSetup);
  els.setup.addEventListener("change", syncSetup);
}

function bindReset() {
  if (resetBound || !els.reset) return;
  resetBound = true;
  els.reset.addEventListener("click", resetQueryCountdown);
}

function whenTickReady() {
  return new Promise((resolve, reject) => {
    const started = Date.now();

    const check = () => {
      const Tick = window.Tick;
      if (Tick && Tick.supported === false) {
        reject(new Error("Flip animation is unavailable in this browser."));
        return;
      }

      const found = Tick && Tick.DOM.find(els.timer);
      if (found) {
        resolve(found);
        return;
      }

      if (Tick && els.timer) {
        resolve(
          Tick.DOM.create(els.timer, {
            credits: false,
            value: [0, 0, 0, 0],
          }),
        );
        return;
      }

      if (Date.now() - started > 4000) {
        reject(new Error("Flip animation failed to load."));
        return;
      }

      window.setTimeout(check, 20);
    };

    check();
  });
}

async function main() {
  try {
    state.tick = await whenTickReady();
    applyFlipStyle();
    motionQuery.addEventListener("change", applyFlipStyle);
    bindTickLayout();
    await ensureTemporal();
    bindCopyButton();
    bindReset();

    if (queryIsGiven()) {
      hideSetup();
      applyQuery();
      return;
    }

    applyCounterColors(DEFAULT_PRIMARY, "");

    showSetup();
    bindSetup();
    renderUnits(zeroDuration());
    syncSetup();
  } catch (error) {
    try {
      await ensureTemporal();
      renderUnits(zeroDuration());
    } catch {
      // Keep the zeroed Flip markup if Temporal is also unavailable.
    }

    bindTickLayout();

    bindReset();

    if (!queryIsGiven()) {
      showSetup();
      bindSetup();
      bindCopyButton();
      applyCounterColors(
        els.setupColor.value,
        state.inkCustom ? els.setupTextColor.value : "",
      );
    } else {
      hideSetup();
      const params = new URLSearchParams(window.location.search);
      applyCounterColors(
        queryValue(params, ["color", "colour", "primary"]),
        queryValue(params, ["text", "ink", "textcolor", "textcolour"]),
      );
    }

    setStatus(
      error instanceof Error
        ? error.message
        : MISSING_QUERY,
    );
  }
}

main();
