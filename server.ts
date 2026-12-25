import { resolve, sep } from "node:path";

const root = resolve(import.meta.dir);

function safePath(pathname: string): string | null {
  const decoded = decodeURIComponent(pathname);
  const relative = decoded === "/" ? "/index.html" : decoded;
  const resolved = resolve(root, `.${relative}`);
  if (resolved !== root && !resolved.startsWith(root + sep)) return null;
  return resolved;
}

async function listPages() {
  const pages: { file: string; href: string; title: string }[] = [];

  for await (const file of new Bun.Glob("*.html").scan({ cwd: root })) {
    if (file === "index.html") continue;
    const html = await Bun.file(resolve(root, file)).text();
    const title = html.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() || file;
    pages.push({ file, href: `./${file}`, title });
  }

  pages.sort((a, b) => a.file.localeCompare(b.file));
  return pages;
}

const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 4173),
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/pages.json") {
      return Response.json(await listPages());
    }

    const filePath = safePath(url.pathname);
    if (!filePath) return new Response("Bad request", { status: 400 });

    const file = Bun.file(filePath);
    if (await file.exists()) {
      return new Response(file);
    }

    return new Response("Not found", { status: 404 });
  },
});

console.log(
  `Toolkits: http://127.0.0.1:${server.port}/\nCountdown: http://127.0.0.1:${server.port}/countdown.html?date=2027-01-01\nWeeks of life: http://127.0.0.1:${server.port}/weeks_of_life.html?dob=1990-05-12&gender=Male&ethnicity=East%20Asian`,
);
