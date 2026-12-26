import { resolve, sep } from "node:path";

const root = resolve(import.meta.dir);

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".xml": "application/xml; charset=utf-8",
};

const PAGE_META: Record<
  string,
  { name: string; shortName: string; description: string; theme: string; background: string; icon: string }
> = {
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

function safePath(pathname: string): string | null {
  const decoded = decodeURIComponent(pathname);
  const relative = decoded === "/" ? "/index.html" : decoded;
  const resolved = resolve(root, `.${relative}`);
  if (resolved !== root && !resolved.startsWith(root + sep)) return null;
  return resolved;
}

function pageFile(name: string): string | null {
  const file = name.replace(/^.*[\\/]/, "");
  if (!/^[A-Za-z0-9._-]+\.html$/.test(file) || file === "index.html") return null;
  return file;
}

function shortName(value: string): string {
  const text = value.trim() || "App";
  return text.length <= 12 ? text : text.slice(0, 12).trim();
}

function canonicalSearch(params: URLSearchParams): string {
  const canonical = new URLSearchParams();
  for (const key of [...params.keys()].sort()) {
    const value = params.get(key);
    if (value) canonical.set(key, value);
  }
  const query = canonical.toString();
  return query ? `?${query}` : "";
}

async function iconPrefix(page: string): Promise<string> {
  const specific = page.replace(/\.html$/i, "");
  if (await Bun.file(resolve(root, `icons/${specific}-192.png`)).exists()) return specific;
  return PAGE_META[page]?.icon || "app";
}

async function htmlTitle(page: string): Promise<string> {
  const file = Bun.file(resolve(root, page));
  if (!(await file.exists())) return PAGE_META[page]?.name || page;
  const html = await file.text();
  return html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || PAGE_META[page]?.name || page;
}

async function pageManifest(page: string, params: URLSearchParams) {
  const meta = PAGE_META[page];
  const titleParam = params.get("title") || params.get("name") || "";
  const name = titleParam.trim() || (await htmlTitle(page));
  const icon = await iconPrefix(page);
  const search = params.toString() ? `?${params.toString()}` : "";
  const idSearch = canonicalSearch(params);

  return {
    id: `./${page}${idSearch}`,
    name,
    short_name: shortName(titleParam.trim() || meta?.shortName || name),
    description: meta?.description || name,
    lang: "en",
    start_url: `./${page}${search}`,
    scope: "./",
    display: "standalone",
    orientation: "any",
    background_color: meta?.background || "#161c28",
    theme_color: meta?.theme || "#161c28",
    icons: [
      { src: `./icons/${icon}-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `./icons/${icon}-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `./icons/${icon}-512-maskable.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}

async function listPages() {
  const pages: { file: string; href: string; title: string }[] = [];

  for await (const file of new Bun.Glob("*.html").scan({ cwd: root })) {
    if (file === "index.html") continue;
    const html = await Bun.file(resolve(root, file)).text();
    const heading = html.match(/<h1[^>]*>([^<]*)<\/h1>/i)?.[1]?.trim();
    const title = heading || html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || file;
    pages.push({ file, href: `./${file}`, title });
  }

  pages.sort((a, b) => a.file.localeCompare(b.file));
  return pages;
}

function fileResponse(filePath: string, file: ReturnType<typeof Bun.file>) {
  const ext = filePath.slice(filePath.lastIndexOf(".")).toLowerCase();
  const headers = new Headers();
  if (TYPES[ext]) headers.set("content-type", TYPES[ext]);
  if (filePath.endsWith(`${sep}sw.js`)) {
    headers.set("cache-control", "no-cache");
  }
  return new Response(file, { headers });
}

const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 4173),
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/pages.json") {
      return Response.json(await listPages());
    }

    if (url.pathname.endsWith(".webmanifest")) {
      const requested = url.pathname.slice(url.pathname.lastIndexOf("/") + 1).replace(/\.webmanifest$/i, ".html");
      const page = pageFile(requested);
      if (!page) return new Response("Bad request", { status: 400 });
      if (!(await Bun.file(resolve(root, page)).exists())) {
        return new Response("Not found", { status: 404 });
      }
      return new Response(JSON.stringify(await pageManifest(page, url.searchParams), null, 2), {
        headers: {
          "content-type": "application/manifest+json; charset=utf-8",
          "cache-control": "no-cache",
        },
      });
    }

    const filePath = safePath(url.pathname);
    if (!filePath) return new Response("Bad request", { status: 400 });

    const file = Bun.file(filePath);
    if (await file.exists()) {
      return fileResponse(filePath, file);
    }

    return new Response("Not found", { status: 404 });
  },
});

console.log(
  `Toolkits: http://127.0.0.1:${server.port}/\nCountdown: http://127.0.0.1:${server.port}/countdown.html?date=2027-01-01\nWeeks of life: http://127.0.0.1:${server.port}/weeks_of_life.html?dob=1990-05-12&gender=Male&ethnicity=East-Asian`,
);
