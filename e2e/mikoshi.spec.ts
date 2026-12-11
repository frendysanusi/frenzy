import { type Browser, type BrowserContext, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";

// Every window a test opens is closed when it ends; a game left running would slow the tests after it.
const opened: BrowserContext[] = [];
async function newContext(browser: Browser, options?: BrowserContextOptions) {
  const context = await browser.newContext(options);
  opened.push(context);
  return context;
}
test.afterEach(async () => {
  for (const context of opened.splice(0)) await context.close();
});

const newCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(Math.random() * 23)]).join("");

async function open(browser: Browser, name: string, code: string, options?: BrowserContextOptions) {
  const context = await newContext(browser, options);
  await context.addInitScript((n) => localStorage.setItem("frenzy:name", JSON.stringify(n)), name);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`/?room=${code}`);
  return { page, errors };
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });
const sheet = (page: Page) => page.locator("dialog.sheet:not(.settings)");
/** How far down the street a marker on the race bar is, from 0 to 1. */
const along = (page: Page, who: "us" | "rival" | "chaser") =>
  page.locator(`.osh-race .is-${who}`).evaluate((el) => Number.parseFloat(getComputedStyle(el).getPropertyValue("--at")));

test("two phones race the rival shrine together, and lose the stage when the oni catches them", async ({ browser }) => {
  test.setTimeout(90_000);
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(budi.page.locator(".seat:not(.is-empty)")).toHaveCount(2);

  await ana.page.locator(".card-open", { hasText: "Mikoshi" }).click();
  await sheet(ana.page).getByRole("button", { name: "Mulai" }).click();
  for (const { page } of [ana, budi]) {
    await expect(page.locator('.osh[data-game="mikoshi"] canvas')).toBeVisible();
    await expect(page.locator(".osh-team")).toContainText("Tim");
    await expect(page.locator(".osh-scores li:not(.osh-team)")).toHaveCount(2);
  }
  await expect(ana.page.locator(".osh-clock")).toBeVisible();
  await shot(ana.page, "mikoshi-start");

  // Pushing the same way carries the shrine down the street, on both phones.
  await ana.page.keyboard.down("ArrowUp");
  await budi.page.keyboard.down("ArrowUp");
  for (const { page } of [ana, budi]) await expect.poll(() => along(page, "us"), { timeout: 15_000 }).toBeGreaterThan(0.03);
  expect(await along(ana.page, "rival")).toBeGreaterThan(0);
  await shot(ana.page, "mikoshi-race-ana");
  await shot(budi.page, "mikoshi-race-budi");

  // Calling together is a heave, after which the button rests on both phones.
  await ana.page.keyboard.press("Space");
  await budi.page.keyboard.press("Space");
  await ana.page.waitForTimeout(1000);
  for (const { page } of [ana, budi]) await expect(page.getByRole("button", { name: "Wasshoi!" })).toBeDisabled();

  // Standing still lets the oni catch up, which loses the stage for the whole team.
  await ana.page.keyboard.up("ArrowUp");
  await budi.page.keyboard.up("ArrowUp");
  for (const { page } of [ana, budi]) await expect(page.locator(".osh-card")).toContainText("Kalah", { timeout: 40_000 });
  await shot(ana.page, "mikoshi-lost");
  expect([...ana.errors, ...budi.errors]).toEqual([]);
});

test("the host sets the rival's level, and can play alone", async ({ browser }) => {
  const { page, errors } = await open(browser, "Ana", newCode());
  await page.locator(".card-open", { hasText: "Mikoshi" }).click();

  // Alone is fine: there is always the rival to race, so no bot is needed on our side.
  await expect(sheet(page).locator(".chips")).not.toContainText("bot");
  await expect(sheet(page).getByRole("button", { name: "Kurangi bot" })).toBeDisabled();
  await expect(sheet(page).getByRole("group", { name: "Lawan" }).getByRole("button", { name: "Biasa" })).toHaveAttribute("aria-pressed", "true");
  await sheet(page).getByRole("group", { name: "Lawan" }).getByRole("button", { name: "Santai" }).click();
  expect(await page.evaluate(() => localStorage.getItem("frenzy:rival"))).toBe('"easy"');
  await sheet(page).screenshot({ path: "test-results/shots/mikoshi-sheet.png" });

  await sheet(page).getByRole("button", { name: "Mulai" }).click();
  await expect(page.locator(".osh-scores li:not(.osh-team)")).toHaveCount(1);
  await expect(page.locator(".osh-clock")).toBeVisible();
  await page.keyboard.down("ArrowUp");
  await expect.poll(() => along(page, "us"), { timeout: 15_000 }).toBeGreaterThan(0.08);
  expect(await along(page, "chaser")).toBeLessThan(await along(page, "us"));
  await shot(page, "mikoshi-solo");
  expect(errors).toEqual([]);
});

test("it also fits a laptop", async ({ browser }) => {
  const { page } = await open(browser, "Ana", newCode(), { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  await page.locator(".card-open", { hasText: "Mikoshi" }).click();
  await sheet(page).getByRole("button", { name: "Mulai" }).click();
  await expect(page.locator(".osh-centre")).toContainText("E untuk jurus");
  await expect(page.locator(".osh-clock")).toBeVisible();
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(4000);
  await shot(page, "mikoshi-desktop");
});

test("each stage is a different place", async ({ browser }) => {
  test.setTimeout(90_000);
  const { page, errors } = await open(browser, "Ana", newCode());
  await page.locator(".card-open", { hasText: "Mikoshi" }).click();
  await sheet(page).getByRole("button", { name: "Mulai" }).click();

  // Standing still loses each stage to the oni within seconds, which is a quick way through all three.
  for (const [i, place] of ["Jalan Festival", "Hutan Rusa", "Lereng Gunung"].entries()) {
    await expect(page.locator(".osh-place")).toContainText(`Ronde ${i + 1}/3 · ${place}`, { timeout: 30_000 });
    await expect(page.locator(".osh-clock")).toBeVisible();
    await page.keyboard.down("ArrowUp");
    await page.waitForTimeout(2500);
    await page.keyboard.up("ArrowUp");
    await shot(page, `mikoshi-stage-${i + 1}`);
    await expect(page.locator(".osh-card")).toContainText("Kalah", { timeout: 40_000 });
  }
  await expect(page.locator(".osh-card")).toContainText("Kalah 0–3", { timeout: 15_000 });
  expect(errors).toEqual([]);
});

test("a power is pulled back like a sling and thrown when let go", async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, errors } = await open(browser, "Ana", newCode());
  await page.locator(".card-open", { hasText: "Mikoshi" }).click();
  // Two bots carry with us: they know the way to the gift boxes.
  await sheet(page).getByRole("button", { name: "Tambah bot" }).click();
  await sheet(page).getByRole("button", { name: "Tambah bot" }).click();
  await sheet(page).getByRole("group", { name: "Lawan" }).getByRole("button", { name: "Santai" }).click();
  await sheet(page).getByRole("button", { name: "Mulai" }).click();
  await expect(page.locator(".osh-clock")).toBeVisible();
  await page.keyboard.down("ArrowUp");

  // Powers that work at once are used up with a tap, until the team holds one that is thrown.
  const power = page.locator(".osh-use");
  await expect(async () => {
    await expect(power).toBeVisible({ timeout: 30_000 });
    if (!(await power.locator("small").count())) await power.click({ timeout: 1000 });
    await expect(power.locator("small")).toHaveText("Tarik & lepas", { timeout: 500 });
  }).toPass({ timeout: 70_000 });
  const box = (await power.boundingBox())!;
  const [x, y] = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 12, y + 50, { steps: 4 });
  await page.mouse.move(x - 18, y + 95, { steps: 4 });
  await page.waitForTimeout(150);
  await shot(page, "mikoshi-aim");
  await page.mouse.up();
  // Let go, and the power has left our hands.
  await expect(power).toHaveCount(0, { timeout: 5000 });
  await page.waitForTimeout(700);
  await shot(page, "mikoshi-thrown");
  expect(errors).toEqual([]);
});
