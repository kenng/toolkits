const EXAMPLES = {
  "countdown.html": "./countdown.html?date=2027-01-01",
};

const list = document.querySelector("#pages");
const status = document.querySelector("#status");

function pageHref(file, href) {
  return EXAMPLES[file] || href || `./${file}`;
}

function render(pages) {
  list.replaceChildren(
    ...pages.map((page) => {
      const item = document.createElement("li");
      const link = document.createElement("a");
      link.className = "page";
      link.href = pageHref(page.file, page.href);

      const file = document.createElement("span");
      file.className = "file";
      file.textContent = page.file;

      const title = document.createElement("span");
      title.className = "title";
      title.textContent = page.title || page.file;

      link.append(file, title);
      item.append(link);
      return item;
    }),
  );
}

function setStatus(message) {
  if (!message) {
    status.hidden = true;
    status.textContent = "";
    return;
  }
  status.hidden = false;
  status.textContent = message;
}

async function loadPages() {
  const response = await fetch("./pages.json", { headers: { accept: "application/json" } });
  if (!response.ok) {
    throw new Error("Page list is unavailable.");
  }
  const pages = await response.json();
  if (!Array.isArray(pages)) {
    throw new Error("Page list is unavailable.");
  }
  return pages.filter((page) => page && page.file && page.file !== "index.html");
}

try {
  const pages = await loadPages();
  if (pages.length) {
    render(pages);
    setStatus("");
  } else {
    setStatus("No HTML pages found.");
  }
} catch {
  setStatus("");
}
