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

async function open(browser: Browser, name: string, code: string) {
  const context = await newContext(browser);
  await context.addInitScript((n) => localStorage.setItem("frenzy:name", JSON.stringify(n)), name);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`/?room=${code}`);
  return { page, errors };
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });

async function start(host: Page) {
  await host.locator(".card-open", { hasText: "Mikoshi" }).click();
  await host.getByRole("button", { name: "Mulai" }).click();
}

/** Offerings collected so far, read from the "12/29" pill. */
const taken = async (page: Page) => Number.parseInt((await page.locator(".osh-tally").textContent()) ?? "-1");

test("two phones carry the shrine together", async ({ browser }) => {
  test.setTimeout(90_000);
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(budi.page.locator(".seat:not(.is-empty)")).toHaveCount(2);

  await start(ana.page);
  for (const { page } of [ana, budi]) {
    await expect(page.locator(".osh canvas")).toBeVisible();
    await expect(page.locator(".osh-team")).toContainText("Tim");
    await expect(page.locator(".osh-scores li:not(.osh-team)")).toHaveCount(2);
  }
  await shot(ana.page, "mikoshi-countdown");
  await expect(ana.page.locator(".osh-clock")).toBeVisible();
  await expect(ana.page.getByRole("meter", { name: "Miring" })).toHaveAttribute("aria-valuenow", "0");

  // Pushing the same way moves the shrine down the street and picks up offerings.
  await ana.page.keyboard.down("ArrowUp");
  await budi.page.keyboard.down("ArrowUp");
  for (const { page } of [ana, budi]) await expect.poll(() => taken(page), { timeout: 20_000 }).toBeGreaterThan(0);
  await shot(ana.page, "mikoshi-carry-ana");
  await shot(budi.page, "mikoshi-carry-budi");

  // Calling together is a heave, after which the button rests on both phones.
  await ana.page.keyboard.press("Space");
  await budi.page.keyboard.press("Space");
  await ana.page.waitForTimeout(1000);
  for (const { page } of [ana, budi]) await expect(page.getByRole("button", { name: "Wasshoi!" })).toBeDisabled();

  // Pulling apart tilts the shrine until it drops, and both phones say so.
  await ana.page.keyboard.up("ArrowUp");
  await budi.page.keyboard.up("ArrowUp");
  await ana.page.keyboard.down("ArrowLeft");
  await budi.page.keyboard.down("ArrowRight");
  for (const { page } of [ana, budi]) await expect(page.locator(".osh-centre")).toContainText("Jatuh! Angkat lagi", { timeout: 15_000 });
  await shot(ana.page, "mikoshi-dropped");
  expect([...ana.errors, ...budi.errors]).toEqual([]);
});

test("one person carries with a bot, which can be set like any other", async ({ browser }) => {
  const { page, errors } = await open(browser, "Ana", newCode());
  await page.locator(".card-open", { hasText: "Mikoshi" }).click();
  const sheet = page.locator("dialog.sheet:not(.settings)");
  await sheet.getByRole("group", { name: "Bot 1" }).getByRole("button", { name: "Jago" }).click();
  await sheet.getByRole("button", { name: "Mulai" }).click();

  await expect(page.locator(".osh-scores")).toContainText("Bot 1 · Jago");
  await expect(page.locator(".osh-clock")).toBeVisible();
  // The bot knows the way: even with the player doing nothing, the shrine moves on and offerings come in.
  await expect.poll(() => taken(page), { timeout: 30_000 }).toBeGreaterThan(1);
  await shot(page, "mikoshi-solo");
  expect(errors).toEqual([]);
});

test("it also fits a laptop", async ({ browser }) => {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  await context.addInitScript(() => localStorage.setItem("frenzy:name", JSON.stringify("Ana")));
  const page = await context.newPage();
  await page.goto(`/?room=${newCode()}`);
  await start(page);
  await expect(page.locator(".osh-centre")).toContainText("Spasi untuk Wasshoi!");
  await expect(page.locator(".osh-clock")).toBeVisible();
  await page.keyboard.down("KeyW");
  await page.waitForTimeout(3500);
  await shot(page, "mikoshi-desktop");
});
