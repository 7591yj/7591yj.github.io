import { expect, test } from "@playwright/test";

test.use({
  hasTouch: true,
  isMobile: true,
  viewport: { width: 390, height: 844 },
});

test("Writing previews follow a mouse", async ({ page }) => {
  await page.goto("/blog/");
  const post = page.locator("[data-writing-list] a").first();
  const preview = page.locator("[data-writing-preview]");
  await expect(preview).toBeEmpty();
  await post.hover();
  await expect(preview).toHaveCSS("opacity", "1");
  await expect(preview).not.toBeEmpty();
  const href = await post.getAttribute("href");
  if (!href) throw new Error("Missing post link");
  await post.tap();
  await expect(page).toHaveURL(href);
});

test("text is on screen before any script loads", async ({ page }) => {
  await page.route("**/_astro/*.js", (route) => route.abort());
  for (const [path, selector] of [
    ["/about/", ".profile-facts"],
    ["/ja/about/", ".profile-statement"],
    ["/blog/", "[data-writing-list] li"],
    ["/blog/review-on-web-haptics/", ".entry-body"],
  ]) {
    await page.goto(path);
    const text = page.locator(selector).first();
    await expect(text).toBeInViewport();
    expect(
      await text.evaluate((el) => Number(getComputedStyle(el).opacity)),
      path,
    ).toBeGreaterThanOrEqual(0.5);
  }
});

test("pages only load their own Japanese glyphs", async ({ page }) => {
  for (const path of ["/ja/", "/ja/about/", "/ja/blog/migrating-to-nixos/"]) {
    await page.goto(path);
    const loaded = await page.evaluate(async () => {
      await document.fonts.ready;
      return [...document.fonts]
        .filter(({ status }) => status === "loaded")
        .map(({ unicodeRange }) => unicodeRange.toUpperCase());
    });
    expect(loaded, path).not.toEqual([]);
    expect(
      loaded.filter((range) => range.startsWith("U+3000-30FF")),
      path,
    ).toEqual([]);
  }
});

test("the demo reserves its space and defers media until near the viewport", async ({
  page,
}) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (/demo-poster|user-attachments|\.vtt$/.test(request.url()))
      requests.push(request.url());
  });
  await page.route("https://github.com/user-attachments/**", (route) =>
    route.abort(),
  );
  await page.goto("/projects/naedim/");
  const video = page.locator(".cv--enhanced video");
  await expect(video).toBeAttached();
  await expect(video).not.toBeInViewport();
  await expect(video).toHaveAttribute("preload", "none");
  await expect(video).not.toHaveAttribute("poster");
  const before = await video.boundingBox();
  if (!before) throw new Error("Missing demo player");
  expect(before.height).toBeGreaterThan(0);
  expect(requests).toEqual([]);

  await video.scrollIntoViewIfNeeded();
  await expect(video).toHaveAttribute("poster", /demo-poster/);
  await expect(video).toHaveAttribute("preload", "metadata");
  await expect
    .poll(() => requests.some((url) => url.endsWith(".vtt")))
    .toBe(true);
  expect((await video.boundingBox())?.height).toBeCloseTo(before.height, 0);
});
