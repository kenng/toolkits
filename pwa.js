(function () {
  const PAGE_META = {
    "countdown.html": {
      name: "Countdown",
      shortName: "Countdown",
      description: "Free Notion countdown widget with a live flip clock.",
      theme: "#333232",
      background: "#1c1b1a",
      icon: "countdown",
    },
    "weeks_of_life.html": {
      name: "My Life in Weeks",
      shortName: "Life Weeks",
      description: "Visualize a lifetime as weeks.",
      theme: "#c0392b",
      background: "#fefefe",
      icon: "weeks_of_life",
    },
  };

  const page = pageFile();
  if (!page || page === "index.html") return;

  const meta = PAGE_META[page] || {
    name: document.title || page.replace(/\.html$/i, ""),
    shortName: shortName(document.title || page),
    description: "",
    theme: "#161c28",
    background: "#161c28",
    icon: "app",
  };

  const manifestLink = ensureLink("manifest", manifestHref());
  let deferredPrompt = null;
  let syncTimer = 0;

  markStandalone();
  ensureInstallTags();
  syncManifest();
  registerWorker();
  bindInstallUi();
  observeAppState();

  function pageFile() {
    const file = decodeURIComponent(location.pathname.split("/").pop() || "");
    if (!file) return "";
    return file.endsWith(".html") ? file : "";
  }

  function shortName(value) {
    const text = String(value || "App").trim() || "App";
    return text.length <= 12 ? text : text.slice(0, 12).trim();
  }

  function baseUrl() {
    return new URL(".", location.href);
  }

  function abs(path) {
    return new URL(path, baseUrl()).href;
  }

  function manifestName() {
    return page.replace(/\.html$/i, ".webmanifest");
  }

  function manifestHref() {
    const url = new URL(manifestName(), baseUrl());
    url.search = location.search;
    return url.href;
  }

  function currentStartUrl() {
    return location.origin + location.pathname + location.search;
  }

  function appId() {
    const params = new URLSearchParams(location.search);
    const keys = [...params.keys()].sort();
    const canonical = new URLSearchParams();
    for (const key of keys) {
      const value = params.get(key);
      if (value) canonical.set(key, value);
    }
    const query = canonical.toString();
    return abs(page) + (query ? `?${query}` : "");
  }

  function appName() {
    const params = new URLSearchParams(location.search);
    const custom = String(params.get("title") || params.get("name") || "").trim();
    if (custom) return custom;
    if (!location.search || location.search === "?") return meta.name;
    return document.title.trim() || meta.name;
  }

  function iconSet() {
    const prefix = meta.icon || "app";
    return [
      { src: abs(`./icons/${prefix}-192.png`), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: abs(`./icons/${prefix}-512.png`), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: abs(`./icons/${prefix}-512-maskable.png`), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ];
  }

  function buildManifest() {
    return {
      id: appId(),
      name: appName(),
      short_name: shortName(appName()),
      description: meta.description,
      lang: document.documentElement.lang || "en",
      start_url: currentStartUrl(),
      scope: baseUrl().href,
      display: "standalone",
      orientation: "any",
      background_color: meta.background,
      theme_color: meta.theme,
      icons: iconSet(),
    };
  }

  function ensureMeta(name, content) {
    let node = document.head.querySelector(`meta[name="${name}"]`);
    if (!node) {
      node = document.createElement("meta");
      node.setAttribute("name", name);
      document.head.append(node);
    }
    if (content) node.setAttribute("content", content);
    return node;
  }

  function ensureLink(rel, href) {
    let node = document.head.querySelector(`link[rel="${rel}"]`);
    if (!node) {
      node = document.createElement("link");
      node.setAttribute("rel", rel);
      document.head.append(node);
    }
    if (href) node.setAttribute("href", href);
    return node;
  }

  function ensureInstallTags() {
    const viewport = document.head.querySelector('meta[name="viewport"]');
    if (viewport && !/viewport-fit\s*=\s*cover/.test(viewport.getAttribute("content") || "")) {
      viewport.setAttribute(
        "content",
        `${viewport.getAttribute("content") || "width=device-width, initial-scale=1"}, viewport-fit=cover`,
      );
    }

    ensureMeta("theme-color", meta.theme);
    ensureMeta("mobile-web-app-capable", "yes");
    ensureMeta("apple-mobile-web-app-capable", "yes");
    ensureMeta("apple-mobile-web-app-status-bar-style", "default");
    ensureMeta("apple-mobile-web-app-title", shortName(appName()));
    ensureLink("apple-touch-icon", abs(`./icons/${meta.icon}-180.png`));
    ensureLink("icon", abs(`./icons/${meta.icon}-192.png`));
    if (!document.head.querySelector('link[rel="stylesheet"][href$="pwa.css"]')) {
      const css = document.createElement("link");
      css.rel = "stylesheet";
      css.href = abs("./pwa.css");
      document.head.append(css);
    }
  }

  function markStandalone() {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.matchMedia("(display-mode: fullscreen)").matches ||
      window.navigator.standalone === true;
    document.documentElement.classList.toggle("pwa-standalone", standalone);
  }

  function dataManifestUrl(manifest) {
    return `data:application/manifest+json;charset=utf-8,${encodeURIComponent(JSON.stringify(manifest))}`;
  }

  function sameSearch(left, right) {
    const a = new URLSearchParams(left);
    const b = new URLSearchParams(right);
    const keys = new Set([...a.keys(), ...b.keys()]);
    for (const key of keys) {
      if ((a.get(key) || "") !== (b.get(key) || "")) return false;
    }
    return true;
  }

  function startUrlMatches(startUrl, manifestUrl) {
    try {
      const resolved = new URL(startUrl, manifestUrl);
      return resolved.pathname === location.pathname && sameSearch(resolved.search, location.search);
    } catch {
      return false;
    }
  }

  async function syncManifest() {
    const httpUrl = manifestHref();
    const desired = buildManifest();
    ensureMeta("apple-mobile-web-app-title", shortName(appName()));

    try {
      const response = await fetch(httpUrl, {
        cache: "no-store",
        headers: { accept: "application/manifest+json, application/json" },
      });
      if (response.ok) {
        const remote = await response.json();
        if (remote && startUrlMatches(remote.start_url, httpUrl)) {
          manifestLink.href = httpUrl;
          return;
        }
      }
    } catch {
      // Fall through to a generated manifest so query-based pages still install.
    }

    manifestLink.href = dataManifestUrl(desired);
  }

  function queueManifestSync() {
    window.clearTimeout(syncTimer);
    syncTimer = window.setTimeout(syncManifest, 40);
  }

  function registerWorker() {
    if (!("serviceWorker" in navigator)) return;
    if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      return;
    }
    navigator.serviceWorker.register(abs("./sw.js"), { scope: baseUrl().pathname }).catch(() => { });
  }

  function isIos() {
    return (
      /iPad|iPhone|iPod/.test(navigator.userAgent) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
    );
  }

  function isStandalone() {
    return document.documentElement.classList.contains("pwa-standalone");
  }

  function dismissedKey() {
    return `pwa-install-dismissed:${page}`;
  }

  function bindInstallUi() {
    if (isStandalone()) return;

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
      showInstallChip("install");
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      hideInstallChip();
    });

    if (isIos() && !sessionStorage.getItem(dismissedKey())) {
      showInstallChip("ios");
    }
  }

  function hideInstallChip() {
    const chip = document.querySelector(".pwa-install");
    if (chip) chip.hidden = true;
  }

  function showInstallChip(mode) {
    if (isStandalone() || sessionStorage.getItem(dismissedKey())) return;

    let chip = document.querySelector(".pwa-install");
    if (!chip) {
      chip = document.createElement("div");
      chip.className = "pwa-install";
      chip.setAttribute("role", "dialog");
      chip.setAttribute("aria-label", "Install app");
      document.body.append(chip);
    }

    chip.hidden = false;
    chip.replaceChildren();

    const copy = document.createElement("p");
    copy.textContent =
      mode === "ios"
        ? "Install this page: tap Share, then Add to Home Screen."
        : "Install this page as an app on your home screen.";

    const actions = document.createElement("div");
    actions.className = "pwa-install-actions";

    if (mode === "install") {
      const install = document.createElement("button");
      install.type = "button";
      install.dataset.install = "";
      install.textContent = "Install";
      install.addEventListener("click", async () => {
        if (!deferredPrompt) return;
        deferredPrompt.prompt();
        try {
          await deferredPrompt.userChoice;
        } catch {
          // The browser prompt can be dismissed without a result.
        }
        deferredPrompt = null;
        hideInstallChip();
      });
      actions.append(install);
    }

    const dismiss = document.createElement("button");
    dismiss.type = "button";
    dismiss.textContent = "Not now";
    dismiss.addEventListener("click", () => {
      sessionStorage.setItem(dismissedKey(), "1");
      hideInstallChip();
    });
    actions.append(dismiss);

    chip.append(copy, actions);
  }

  function observeAppState() {
    const title = document.querySelector("title");
    if (title) {
      new MutationObserver(queueManifestSync).observe(title, { childList: true, characterData: true, subtree: true });
    }

    const wrap = (method) => {
      const original = history[method].bind(history);
      history[method] = function (...args) {
        const result = original(...args);
        queueManifestSync();
        return result;
      };
    };
    wrap("pushState");
    wrap("replaceState");
    window.addEventListener("popstate", queueManifestSync);
    window.matchMedia("(display-mode: standalone)").addEventListener("change", markStandalone);
  }
})();
