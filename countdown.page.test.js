import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { existsSync } from "node:fs";

const chromePath = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 4183;
const origin = `http://127.0.0.1:${port}`;
let server;

async function waitForServer() {
  const started = Date.now();
  while (Date.now() - started < 5000) {
    try {
      const response = await fetch(`${origin}/countdown.html`);
      if (response.ok) return;
    } catch {
      // The test server is still starting.
    }
    await Bun.sleep(50);
  }
  throw new Error("Countdown test server did not start.");
}

async function dumpedTitle(path) {
  const proc = Bun.spawn(
    [
      chromePath,
      "--headless=new",
      "--disable-gpu",
      "--virtual-time-budget=8000",
      "--dump-dom",
      `${origin}${path}`,
    ],
    { stdout: "pipe", stderr: "pipe" },
  );
  const html = await new Response(proc.stdout).text();
  const code = await proc.exited;
  if (code !== 0) {
    throw new Error(`Chrome exited with ${code}`);
  }
  return html.match(/<title>([^<]*)<\/title>/i)?.[1] || "";
}

beforeAll(async () => {
  server = Bun.spawn(["bun", "server.ts"], {
    env: { ...process.env, PORT: String(port) },
    stdout: "pipe",
    stderr: "pipe",
  });
  await waitForServer();
});

afterAll(() => {
  server?.kill();
});

describe("countdown seo", () => {
  test("exposes Notion-focused metadata for the landing page", async () => {
    const html = await Bun.file(new URL("./countdown.html", import.meta.url)).text();
    expect(html).toContain("<title>Notion Countdown Widget | Free Live Timer</title>");
    expect(html).toContain('name="description"');
    expect(html).toContain("Notion countdown widget");
    expect(html).toContain('rel="canonical"');
    expect(html).toContain("https://kenng.github.io/toolkits/countdown.html");
    expect(html).toContain("application/ld+json");
    expect(html).toContain("/embed");
    expect(html.toLowerCase()).toContain("notion");
  });
});

describe("countdown page title", () => {
  test.skipIf(!existsSync(chromePath))(
    "shows remaining days for the reported query",
    async () => {
      const title = await dumpedTitle(
        "/countdown.html?date=2031-01-01&color=ffa200&text=ffffff",
      );
      expect(title).toMatch(/^\d+$/);
      expect(Number(title)).toBeGreaterThan(1);
    },
  );

  test.skipIf(!existsSync(chromePath))(
    "prefixes the remaining duration when a title is set",
    async () => {
      const title = await dumpedTitle(
        "/countdown.html?date=2031-01-01&title=Launch",
      );
      expect(title).toMatch(/^\d+: Launch$/);
    },
  );

  test.skipIf(!existsSync(chromePath))(
    "uses the Notion countdown title when no query is set",
    async () => {
      expect(await dumpedTitle("/countdown.html")).toBe("Notion Countdown Widget | Free Live Timer");
    },
  );
});
