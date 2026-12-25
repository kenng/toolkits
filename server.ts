import { resolve, sep } from "node:path";

const root = resolve(import.meta.dir);

function safePath(pathname: string): string | null {
  const decoded = decodeURIComponent(pathname);
  const relative = decoded === "/" ? "/index.html" : decoded;
  const resolved = resolve(root, `.${relative}`);
  if (resolved !== root && !resolved.startsWith(root + sep)) return null;
  return resolved;
}

const server = Bun.serve({
  port: Number(Bun.env.PORT ?? 4173),
  async fetch(request) {
    const url = new URL(request.url);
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
  `Countdown widget: http://127.0.0.1:${server.port}/?date=2027-01-01\nWeeks of life: http://127.0.0.1:${server.port}/weeks_of_life.html?dob=1990-05-12&gender=Male&ethnicity=East%20Asian`,
);
