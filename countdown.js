const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const TIME_ONLY = /^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
const HAS_OFFSET = /(?:Z|[+-]\d{2}:?\d{2})$/i;
const MISSING_QUERY =
  "Add ?date=YYYY-MM-DD, ?day=YYYY-MM-DD, or ?time=HH:MM to start the countdown.";

const els = {
  days: document.querySelector("#days"),
  hours: document.querySelector("#hours"),
  minutes: document.querySelector("#minutes"),
  seconds: document.querySelector("#seconds"),
  durationText: document.querySelector("#duration-text"),
  status: document.querySelector("#status"),
};

const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");

class FlipUnit {
  constructor(unit) {
    this.card = unit.querySelector(".card");
    this.face = unit.querySelector(".face span");
    this.currents = unit.querySelectorAll(".curr");
    this.nexts = unit.querySelectorAll(".next");
    this.output = unit.querySelector(".value");
    this.value = this.output.textContent;
    this.pending = this.value;
    this.foldBottom = this.card.querySelector(".fold.bottom");
    this.foldBottom.addEventListener("animationend", (event) => {
      if (event.target !== this.foldBottom) return;
      this.finishFlip();
    });
  }

  watchSettle() {
    window.cancelAnimationFrame(this.settleFrame);
    const tick = () => {
      if (!this.card.classList.contains("flipping") || this.card.classList.contains("settling")) {
        return;
      }
      const animation = this.foldBottom.getAnimations()[0];
      if (animation && Number(animation.currentTime) >= 628) {
        this.paint(this.value, this.value);
        this.card.classList.add("settling");
        return;
      }
      this.settleFrame = window.requestAnimationFrame(tick);
    };
    this.settleFrame = window.requestAnimationFrame(tick);
  }

  paint(current, next) {
    this.face.textContent = current;
    for (const node of this.currents) node.textContent = current;
    for (const node of this.nexts) node.textContent = next;
  }

  finishFlip() {
    window.cancelAnimationFrame(this.settleFrame);
    this.paint(this.value, this.value);
    this.card.classList.remove("flipping", "settling");
    if (this.pending !== this.value) this.set(this.pending);
  }

  set(next, { animate = true } = {}) {
    this.output.textContent = next;
    this.pending = next;

    if (next === this.value) {
      this.paint(next, next);
      return;
    }

    if (!animate || motionQuery.matches) {
      this.value = next;
      window.cancelAnimationFrame(this.settleFrame);
      this.card.classList.remove("flipping", "settling");
      this.paint(next, next);
      return;
    }

    if (this.card.classList.contains("flipping")) {
      this.finishFlip();
    }

    this.paint(this.value, next);
    this.card.classList.remove("flipping", "settling");
    void this.card.offsetWidth;
    this.card.classList.add("flipping");
    this.value = next;
    this.watchSettle();
  }
}

const flips = {
  days: new FlipUnit(document.querySelector('[data-unit="days"]')),
  hours: new FlipUnit(document.querySelector('[data-unit="hours"]')),
  minutes: new FlipUnit(document.querySelector('[data-unit="minutes"]')),
  seconds: new FlipUnit(document.querySelector('[data-unit="seconds"]')),
};

const state = {
  target: null,
  timeZone: "",
  timerId: 0,
  started: false,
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

function renderUnits(duration, { animate = true } = {}) {
  flips.days.set(pad(duration.days), { animate });
  flips.hours.set(pad(duration.hours), { animate });
  flips.minutes.set(pad(duration.minutes), { animate });
  flips.seconds.set(pad(duration.seconds), { animate });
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

  renderUnits(remaining, { animate: state.started });
  state.started = true;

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
    renderUnits(zeroDuration(), { animate: false });
    setStatus(
      error instanceof Error
        ? error.message
        : MISSING_QUERY,
    );
  }
}

main();
