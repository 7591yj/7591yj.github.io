import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

const withoutSpeculation = async (page: Page) => {
  const html = await readFile("dist/index.html", "utf8");
  const body = html.replace("speculationrules", "application/json");
  await page.addInitScript(() => {
    Reflect.deleteProperty(Document.prototype, "prerendering");
  });
  await page.route("/", (route) =>
    route.fulfill({ body, contentType: "text/html" }),
  );
};

test("pill destinations are interactive on arrival", async ({ page }) => {
  await page.goto("/");
  for (const [path, selector] of [
    ["/blog/", "[data-writing-list] a"],
    ["/about/", ".profile-statement"],
    ["/", "[data-layer].is-active"],
  ]) {
    await page.locator(`.shell-nav a[href="${path}"]`).click();
    await page.waitForURL(path);
    const ready = await page
      .locator(selector)
      .first()
      .evaluate(async (el) => {
        await new Promise(requestAnimationFrame);
        const box = el.getBoundingClientRect();
        const hit = document.elementFromPoint(
          box.x + box.width / 2,
          box.y + box.height / 2,
        );
        return (
          box.width > 0 &&
          el.contains(hit) &&
          !document.documentElement.matches(":active-view-transition")
        );
      });
    expect(ready, path).toBe(true);
  }
});

test("Back restores the selected project and dock geometry", async ({
  page,
}) => {
  await page.goto("/");
  await page.locator(".field.is-ready").waitFor();
  await page.evaluate(() => document.fonts.ready);
  const nav = page.locator(".shell-nav");
  const before = await nav.boundingBox();
  await page.keyboard.press("ArrowDown");
  const layer = page.locator('[data-layer="1"].is-active');
  await layer.waitFor();
  const path = await layer.getAttribute("href");
  if (!path || !before) throw new Error("Missing project link or dock");
  await page.keyboard.press("Enter");
  await page.waitForURL(path);
  const after = await nav.boundingBox();
  expect(after?.x).toBeCloseTo(before.x, 0);
  expect(after?.y).toBeCloseTo(before.y, 0);
  await page.mouse.move(612, 424);
  await page.goBack({ waitUntil: "commit" });
  await expect(layer).toBeVisible();
  await expect(page.locator("[data-shell-cursor]")).not.toHaveAttribute(
    "data-state",
    "hidden",
  );
});

test("aborted project navigation releases the field", async ({ page }) => {
  await withoutSpeculation(page);
  await page.goto("/");
  await page.locator(".field.is-ready").waitFor();
  await page.route("**/projects/**", (route) => route.abort("aborted"));
  const failed = page.waitForEvent("requestfailed", (request) =>
    request.isNavigationRequest(),
  );
  await page.keyboard.press("Enter");
  await failed;
  await page.locator('[data-view-btn="list"]').click();
  await expect(page.locator(".field")).toHaveAttribute("data-view", "list");
  await expect(page.locator("[data-field-index]")).not.toHaveAttribute("inert");
});

test("a dive lands on the project and Back restores the stack", async ({
  page,
}) => {
  await page.goto("/ja/");
  await page.locator(".field.is-live").waitFor();
  const layer = page.locator("[data-layer].is-active");
  const href = await layer.getAttribute("href");
  if (!href) throw new Error("Missing project link");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(href);
  await expect(page.locator("html")).toHaveClass(/arrive-dive/);
  await page.goBack();
  await expect(page.locator(".field")).not.toHaveClass(/is-leaving/);
  await expect(layer).toHaveAttribute("href", href);
});

test("rapid view changes settle on the last one chosen", async ({ page }) => {
  await page.goto("/");
  await page.locator(".field.is-live").waitFor();
  for (const view of ["list", "field", "list"])
    await page.locator(`[data-view-btn="${view}"]`).click();
  const field = page.locator(".field");
  await expect(field).not.toHaveClass(/is-swapping/);
  await expect(field).toHaveAttribute("data-view", "list");
  await expect(page.locator(".field-ghost")).toHaveCount(0);
  await page.locator("[data-field-index] a").first().click();
  await expect(page).toHaveURL(/\/projects\//);
});

for (const [first, wait] of [
  ["project", 100],
  ["project", 1500],
  ["language", 100],
  ["language", 1000],
] as const)
  test(`the list wins over a ${first} chosen ${wait} ms earlier`, async ({
    page,
  }) => {
    await withoutSpeculation(page);
    await page.goto("/");
    await page.locator(".field.is-live").waitFor();
    await page.route(/\/(ja|projects\/[^/]+)\/$/, async (route) => {
      if (route.request().isNavigationRequest())
        await new Promise((resolve) => setTimeout(resolve, 2000));
      await route.continue().catch(() => undefined);
    });
    await page.evaluate(
      async ([first, wait]) => {
        const click = (selector: string) =>
          document.querySelector<HTMLElement>(selector)!.click();
        click(
          first === "project"
            ? "[data-layer].is-active"
            : '.shell-lang__option[lang="ja"]',
        );
        await new Promise((resolve) => setTimeout(resolve, wait));
        click('[data-view-btn="list"]');
      },
      [first, wait] as const,
    );
    await page.waitForTimeout(2500);
    await expect(page).toHaveURL("/");
    await expect(page.locator(".field")).toHaveAttribute("data-view", "list");
    await expect(page.locator(".shell-lang__reel")).toHaveCount(0);
  });

test("Tab reveals offscreen writing links", async ({ page, browserName }) => {
  await page.setViewportSize({ width: 844, height: 320 });
  await page.goto("/blog/");
  const posts = page.locator("[data-writing-list] a");
  await posts.first().focus();
  const optionTab = browserName === "webkit" && process.platform === "darwin";
  await page.keyboard.press(optionTab ? "Alt+Tab" : "Tab");
  await expect(posts.nth(1)).toBeFocused();
  await expect(posts.nth(1).locator("..")).toHaveCSS("opacity", "1");
});

test.describe("small screens with reduced motion", () => {
  test.use({
    hasTouch: true,
    reducedMotion: "reduce",
    viewport: { width: 360, height: 360 },
  });
  test("double tapping a tile opens the project once", async ({ page }) => {
    await withoutSpeculation(page);
    await page.goto("/");
    const layer = page.locator("[data-layer].is-active");
    const box = await layer.boundingBox();
    const path = await layer.getAttribute("href");
    if (!box || !path) throw new Error("Missing project");
    let requests = 0;
    const gate = Promise.withResolvers<void>();
    await page.route("**/projects/**", async (route) => {
      if (!route.request().isNavigationRequest()) return route.abort();
      requests++;
      await gate.promise;
      await route.continue();
    });
    const tap = () =>
      page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    const opening = page.waitForRequest((request) =>
      request.isNavigationRequest(),
    );
    try {
      await tap();
      await opening;
      await tap();
    } finally {
      gate.resolve();
    }
    await expect(page).toHaveURL(path);
    expect(requests).toBe(1);
  });

  test("stack fits and opening the language menu keeps the locale", async ({
    page,
  }) => {
    await page.goto("/");
    const box = await page.locator("[data-layer].is-active").boundingBox();
    expect(box?.width).toBeGreaterThan(50);
    await page.locator('[hreflang="en"]').tap();
    await expect(page.locator("[data-lang-switch]")).toHaveClass(/is-open/);
    await expect(page).toHaveURL("/");
    await page.locator('[hreflang="ja"]').tap();
    await expect(page).toHaveURL("/ja/");
  });
});

test("the contents marker follows native fragment jumps and large scrolls", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/blog/review-on-web-haptics/");
  const link = page.locator('.toc__link[href="#touch-first-interactions"]');
  await link.click();
  await expect(link).toHaveAttribute("aria-current", "location");
  await expect(page.locator("#touch-first-interactions")).toBeFocused();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight),
  );
  await expect(page.locator(".toc__link").last()).toHaveAttribute(
    "aria-current",
    "location",
  );
});

test("header stays interactive during article entry", async ({ page }) => {
  await page.goto("/blog/");
  const theme = page.locator("#theme-toggle");
  const box = await theme.boundingBox();
  if (!box) throw new Error("Missing theme toggle");
  const initial = await page.locator("html").getAttribute("data-theme");
  await page.locator("[data-writing-list] a").first().click();
  await page.waitForURL("**/blog/*/");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("html")).toHaveAttribute(
    "data-theme",
    initial === "dark" ? "light" : "dark",
  );
});

test("missing modules leave a native pointer and usable project links", async ({
  page,
}) => {
  await page.goto("/about/");
  await page.route("**/_astro/*.js", (route) => route.abort());
  await page.locator('.shell-nav a[href="/"]').click();
  await page.waitForURL("/");
  await page.mouse.move(300, 300);
  await expect(page.locator("body")).not.toHaveCSS("cursor", "none");
  const project = page.locator("[data-field-index] a").first();
  await expect(project).toBeInViewport();
  await project.click();
  await expect(page).toHaveURL(/\/projects\/[^/]+\/$/);
});

test("Back restores a scrolled article beneath the live header", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/blog/");
  await page.locator("[data-writing-list] a").first().click();
  await page.waitForURL("**/blog/*/");
  const article = page.url();
  await page.waitForFunction(
    () => !document.documentElement.matches(":active-view-transition"),
  );
  await page.evaluate(() =>
    window.scrollTo({ top: 1400, behavior: "instant" }),
  );
  await page.locator('.shell-nav a[href="/blog/"]').click();
  await page.waitForURL("/blog/");
  await page.goBack({ waitUntil: "commit" });
  await page.waitForFunction((url) => location.href === url, article);
  await page.waitForFunction(() => window.scrollY > 1000);
  const covered = await page.evaluate(async () => {
    await new Promise(requestAnimationFrame);
    return document.documentElement.matches(":active-view-transition");
  });
  expect(covered).toBe(false);
  await expect(page.locator(".shell-logo")).toBeInViewport();
});
