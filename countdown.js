import Tick from "./vendor/flip.js";

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const TIME_ONLY = /^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const MISSING_QUERY =
  "Add ?date=YYYY-MM-DD, ?day=YYYY-MM-DD, or ?time=HH:MM to start the countdown.";
const ZERO = "00";

const els = {
  timer: document.querySelector("#timer"),
  days: document.querySelector("#days"),
  hours: document.querySelector("#hours"),
  minutes: document.querySelector("#minutes"),
  seconds: document.querySelector("#seconds"),
  durationText: document.querySelector("#duration-text"),
  status: document.querySelector("#status"),
};

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

function applyFlipStyle() {
  const duration = motionQuery.matches ? 1 : 450;
  const style = `rounded:0.28em;flip-duration:${duration}ms`;
  for (const view of document.querySelectorAll('.digits [data-view="flip"]')) {
    view.dataset.style = style;
  }
}

applyFlipStyle();

const counters = {
  days: Tick.DOM.create(document.querySelector('[data-unit="days"] .tick'), {
    credits: false,
    value: ZERO,
  }),
  hours: Tick.DOM.create(document.querySelector('[data-unit="hours"] .tick'), {
    credits: false,
    value: ZERO,
  }),
  minutes: Tick.DOM.create(document.querySelector('[data-unit="minutes"] .tick'), {
    credits: false,
    value: ZERO,
  }),
  seconds: Tick.DOM.create(document.querySelector('[data-unit="seconds"] .tick'), {
    credits: false,
    value: ZERO,
  }),
};

motionQuery.addEventListener("change", applyFlipStyle);

const state = {
  target: null,
  timeZone: "",
  timerId: 0,
};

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

function pad(value) {
  return String(value).padStart(2, "0");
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
  const next = {
    days: pad(duration.days),
    hours: pad(duration.hours),
    minutes: pad(duration.minutes),
    seconds: pad(duration.seconds),
  };

  els.days.textContent = next.days;
  els.hours.textContent = next.hours;
  els.minutes.textContent = next.minutes;
  els.seconds.textContent = next.seconds;
  counters.days.value = next.days;
  counters.hours.value = next.hours;
  counters.minutes.value = next.minutes;
  counters.seconds.value = next.seconds;
  els.timer.setAttribute(
    "aria-label",
    `${next.days} days, ${next.hours} hours, ${next.minutes} minutes, ${next.seconds} seconds`,
  );
  els.durationText.textContent = document.body.classList.contains("days-only")
    ? `${duration.days} ${duration.days === 1 ? "day" : "days"}`
    : duration.toLocaleString(undefined, {
      style: "long",
    });
}

function zeroDuration() {
  return Temporal.Duration.from({
    days: 0,
    hours: 0,
    minutes: 0,
    seconds: 0,
  });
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

function applyQuery() {
  const params = new URLSearchParams(window.location.search);
  const rawDate = queryValue(params, ["date", "day", "until", "from"]);
  const rawTime = queryValue(params, ["time"]);
  const timeZone = resolveTimeZone(queryValue(params, ["tz", "timezone"]));

  if (!rawDate && !rawTime) {
    throw new RangeError(MISSING_QUERY);
  }

  state.target = parseTarget(rawDate, rawTime, timeZone);
  state.timeZone = timeZone;
  document.body.classList.toggle("days-only", rawTime === "0");
  setStatus("");
  tick();
}

async function main() {
  try {
    await ensureTemporal();
    applyQuery();
  } catch (error) {
    renderUnits(zeroDuration());
    setStatus(
      error instanceof Error
        ? error.message
        : MISSING_QUERY,
    );
  }
}

main();
