(function (root) {
  const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
  const DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;
  const TIME_ONLY = /^\d{1,2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/;

  function pad2(value) {
    return String(value).padStart(2, "0");
  }

  function queryValue(params, names) {
    for (const name of names) {
      const value = params.get(name);
      if (value && String(value).trim()) return String(value).trim();
    }
    return "";
  }

  function queryIsGiven(search) {
    return Boolean(search && search !== "?");
  }

  function remainingDurationLabel(duration) {
    if (!duration) return "";
    const days = Number(duration.days) || 0;
    if (days >= 1) return String(days);
    return `${pad2(Number(duration.hours) || 0)}H${pad2(Number(duration.minutes) || 0)}M`;
  }

  const DEFAULT_PAGE_TITLE = "Notion Countdown Widget | Free Live Timer";

  function formatPageTitle(remaining, title) {
    const label = String(remaining || "").trim();
    const name = String(title || "").trim();
    if (!label) return name || "Countdown";
    return name ? `${label}: ${name}` : label;
  }

  function localDate(year, month, day, hours, minutes, seconds) {
    return new Date(year, month, day, hours, minutes, seconds, 0);
  }

  function parseDay(raw) {
    const match = String(raw || "").match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (!match) return null;
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
    };
  }

  function parseClock(raw) {
    const match = String(raw || "").match(/^(\d{1,2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?$/);
    if (!match) return null;
    return {
      hours: Number(match[1]),
      minutes: Number(match[2]),
      seconds: Number(match[3] || 0),
    };
  }

  function atClock(day, clock) {
    return localDate(day.year, day.month, day.day, clock.hours, clock.minutes, clock.seconds);
  }

  function nextTimeTarget(clock, now) {
    const today = localDate(now.getFullYear(), now.getMonth(), now.getDate(), clock.hours, clock.minutes, clock.seconds);
    if (today > now) return today;
    return localDate(now.getFullYear(), now.getMonth(), now.getDate() + 1, clock.hours, clock.minutes, clock.seconds);
  }

  function bootTarget(search, now) {
    const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
    const rawDate = queryValue(params, ["date", "day", "until", "from"]);
    const rawTime = queryValue(params, ["time"]);

    if (rawTime === "0") {
      const day = parseDay(rawDate);
      return day ? atClock(day, { hours: 0, minutes: 0, seconds: 0 }) : null;
    }

    if (rawDate && TIME_ONLY.test(rawDate) && !rawTime) {
      const clock = parseClock(rawDate);
      return clock ? nextTimeTarget(clock, now) : null;
    }

    if (!rawDate && rawTime) {
      const clock = parseClock(rawTime);
      return clock ? nextTimeTarget(clock, now) : null;
    }

    if (rawDate && rawTime) {
      const day = parseDay(rawDate);
      const clock = parseClock(rawTime);
      return day && clock ? atClock(day, clock) : null;
    }

    if (DATE_ONLY.test(rawDate)) {
      const day = parseDay(rawDate);
      return day ? atClock(day, { hours: 0, minutes: 0, seconds: 0 }) : null;
    }

    if (DATE_TIME.test(rawDate)) {
      const day = parseDay(rawDate);
      const clock = parseClock(rawDate.slice(11));
      return day && clock ? atClock(day, clock) : null;
    }

    const parsed = Date.parse(rawDate);
    return Number.isFinite(parsed) ? new Date(parsed) : null;
  }

  function addCalendarDays(date, days) {
    return localDate(
      date.getFullYear(),
      date.getMonth(),
      date.getDate() + days,
      date.getHours(),
      date.getMinutes(),
      date.getSeconds(),
    );
  }

  function durationUntil(target, now) {
    if (!(target instanceof Date) || Number.isNaN(target.getTime()) || target <= now) {
      return { days: 0, hours: 0, minutes: 0, seconds: 0 };
    }

    let days = 0;
    let cursor = new Date(now.getTime());
    while (addCalendarDays(cursor, 1) <= target) {
      cursor = addCalendarDays(cursor, 1);
      days += 1;
    }

    let remainMs = target.getTime() - cursor.getTime();
    const hours = Math.floor(remainMs / 3600000);
    remainMs -= hours * 3600000;
    const minutes = Math.floor(remainMs / 60000);
    remainMs -= minutes * 60000;
    const seconds = Math.floor(remainMs / 1000);
    return { days, hours, minutes, seconds };
  }

  function bootDurationFromSearch(search, now = new Date()) {
    if (!queryIsGiven(search)) return null;
    const target = bootTarget(search, now);
    if (!target) return null;
    return durationUntil(target, now);
  }

  function pageTitleFromSearch(search, now = new Date()) {
    const params = new URLSearchParams(String(search || "").replace(/^\?/, ""));
    const title = queryValue(params, ["title", "name"]);
    if (!queryIsGiven(search)) return title || DEFAULT_PAGE_TITLE;
    const duration = bootDurationFromSearch(search, now);
    return formatPageTitle(remainingDurationLabel(duration), title);
  }

  root.CountdownTitle = {
    DEFAULT_PAGE_TITLE,
    queryIsGiven,
    remainingDurationLabel,
    formatPageTitle,
    bootDurationFromSearch,
    pageTitleFromSearch,
  };
})(globalThis);
