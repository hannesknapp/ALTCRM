import { expect, test, type Page } from "@playwright/test";

const HANNES = "hannes@play-brief.com";
const ZAID = "zaid@play-brief.com";
const RAPHAEL = "raphael@play-brief.com";

async function signIn(page: Page, email: string, next = "/") {
  await page.goto(`/dev/login?email=${encodeURIComponent(email)}&next=${encodeURIComponent(next)}`);
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
  return errors;
}

test.beforeAll(async ({ request }) => {
  const res = await request.post("/dev/seed");
  expect(res.ok()).toBeTruthy();
});

test("home shows the day at a glance", async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page, HANNES);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hannes");
  await expect(page.getByText("Pipeline", { exact: false }).first()).toBeVisible();
  await expect(page.getByText("AI activity").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("every screen renders without errors", async ({ page }) => {
  const errors = collectErrors(page);
  await signIn(page, HANNES);
  for (const [path, text] of [
    ["/tasks", "Overdue"],
    ["/pipeline", "Call booked"],
    ["/clients", "Storck"],
    ["/projects", "Alpenmilch recruiting game"],
    ["/content", "Unscheduled"],
    ["/ai", "Everything Claude did"],
    ["/settings/claude", "/mcp"],
  ] as const) {
    await page.goto(path);
    await expect(page.getByText(text).first(), path).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("quick add parses natural language", async ({ page }) => {
  await signIn(page, HANNES, "/tasks");
  await expect(page.getByText("Overdue").first()).toBeVisible();
  await page.keyboard.press("c");
  await page.keyboard.type("Smoke test deck friday @Zaid #Storck !high");
  await page.keyboard.press("Enter");
  const row = page.getByRole("button", { name: /Smoke test deck/ });
  await expect(row).toBeVisible();
  await expect(row).toContainText("Storck");
});

test("changes show up live in another browser within 2 seconds", async ({ browser, baseURL }) => {
  const a = await browser.newContext();
  const b = await browser.newContext();
  const pa = await a.newPage();
  const pb = await b.newPage();
  await signIn(pa, HANNES, "/");
  await signIn(pb, ZAID, "/tasks");
  await expect(pb.getByText("Overdue").first()).toBeVisible();
  await pb.waitForTimeout(500); // let the live socket connect

  const title = `Live sync check ${Date.now()}`;
  const res = await pa.request.post("/api/tasks", { data: { title, ownerId: "Zaid" }, headers: { Origin: baseURL! } });
  expect(res.ok()).toBeTruthy();
  await expect(pb.getByText(title)).toBeVisible({ timeout: 2_000 });
  await a.close();
  await b.close();
});

test("intro plays when HQ opens, a key skips it, and the tour waits for it", async ({ page, baseURL }) => {
  const errors = collectErrors(page);
  // The intro stays off in automated browsers; pretend to be a person for this test.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false }));
  const intro = page.getByTestId("intro");

  await signIn(page, RAPHAEL);
  await expect(intro).toBeVisible();
  await page.keyboard.press("k"); // skips, and does not reach the app underneath
  await expect(intro).toBeHidden({ timeout: 1500 });
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Once per tab: a reload does not replay it.
  await page.reload();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Raphael");
  await expect(intro).toHaveCount(0);

  // A new member's first open: intro first, then the welcome tour.
  const reset = await page.request.patch("/api/me", { data: { prefs: { tourDone: false } }, headers: { Origin: baseURL! } });
  expect(reset.ok()).toBeTruthy();
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  const tour = page.getByRole("region", { name: "Welcome tour" });
  await expect(intro).toBeVisible();
  await expect(tour).toHaveCount(0);
  await expect(intro).toBeHidden({ timeout: 8000 });
  await expect(tour).toContainText("Welcome to HQ, Raphael");
  await tour.getByRole("button", { name: "Skip tour" }).click();

  // Settings can replay it and turn it off.
  await page.goto("/settings");
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(intro).toBeVisible();
  await page.mouse.click(10, 10);
  await expect(intro).toBeHidden({ timeout: 1500 });
  const toggle = page.getByRole("switch", { name: "Play the intro when HQ opens" });
  await toggle.click();
  await page.evaluate(() => sessionStorage.clear());
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(intro).toHaveCount(0);
  await toggle.click();
  expect(errors).toEqual([]);
});

test("a page whose script fails to load reloads itself once", async ({ page }) => {
  await signIn(page, HANNES);
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hannes");
  const loadMissingScript = () =>
    page.evaluate(() => {
      (window as unknown as { marker?: boolean }).marker = true;
      const s = document.createElement("script");
      s.type = "module";
      s.src = `/assets/gone-${Date.now()}.js`;
      document.body.append(s);
    });

  // Like a page from before a deploy: the script is gone, so the page reloads.
  const reloaded = page.waitForEvent("framenavigated");
  await loadMissingScript();
  await reloaded;
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hannes");
  expect(await page.evaluate(() => (window as unknown as { marker?: boolean }).marker)).toBeUndefined();

  // It never loops: a second failure right after a reload does not reload again.
  await loadMissingScript();
  await page.waitForTimeout(800);
  expect(await page.evaluate(() => (window as unknown as { marker?: boolean }).marker)).toBe(true);
});

test("first visit shows the welcome tour once", async ({ page, baseURL }) => {
  const errors = collectErrors(page);
  await signIn(page, RAPHAEL, "/settings");
  const reset = await page.request.patch("/api/me", { data: { prefs: { tourDone: false } }, headers: { Origin: baseURL! } });
  expect(reset.ok()).toBeTruthy();
  await page.reload();

  const tour = page.getByRole("region", { name: "Welcome tour" });
  await expect(tour).toContainText("Welcome to HQ, Raphael");
  await tour.getByRole("button", { name: "Start tour" }).click();
  for (const [path, title] of [
    ["/", "Your day at a glance"],
    ["/tasks", "Add a task from anywhere"],
    ["/pipeline", "Deals move left to right"],
    ["/clients", "One page per client"],
    ["/ai", "Claude is on the team"],
  ] as const) {
    await expect(page, title).toHaveURL(new RegExp(`${path}$`));
    await expect(tour).toContainText(title);
    await tour.getByRole("button", { name: "Next" }).click();
  }
  await expect(tour).toContainText("Find anything, fast");
  await tour.getByRole("button", { name: "Done" }).click();
  await expect(tour).toBeHidden();

  // Finished is remembered: no tour on the next visit.
  await page.reload();
  await page.waitForTimeout(1_200);
  await expect(tour).toBeHidden();
  expect(errors).toEqual([]);
});

test("works on a phone", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  const errors = collectErrors(page);
  await signIn(page, HANNES, "/");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Hannes");
  await page.goto("/tasks");
  await expect(page.getByText("Overdue").first()).toBeVisible();
  await page.goto("/pipeline");
  await expect(page.getByText("Lead").first()).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  expect(errors).toEqual([]);
  await ctx.close();
});
