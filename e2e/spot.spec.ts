import { type Browser, type BrowserContext, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";
import { placeFor } from "../shared/src/spot.ts";

// Every window a test opens is closed when it ends; a game left running would slow the tests after it.
const opened: BrowserContext[] = [];
test.afterEach(async () => {
  for (const context of opened.splice(0)) await context.close();
});

const newCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(Math.random() * 23)]).join("");

async function open(browser: Browser, name: string, code: string, options?: BrowserContextOptions) {
  const context = await browser.newContext(options);
  opened.push(context);
  await context.addInitScript((n) => localStorage.setItem("frenzy:name", JSON.stringify(n)), name);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`/?room=${code}`);
  return { page, errors };
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });
const canvas = (page: Page) => page.locator('.osh[data-game="spot"] canvas');
/** The place a stage is played on, worked out from the seed the page was sent. */
async function placeOn(page: Page, stage: number) {
  await expect(page.locator(".osh-clock")).toBeVisible({ timeout: 15_000 });
  const seed = Number(await canvas(page).getAttribute("data-seed"));
  return placeFor(stage, seed);
}
/** Where a thing is on the page, in the second copy. */
const where = (page: Page, thing: number) => canvas(page).evaluate((el, i) => (el as unknown as { locate(i: number): [number, number] }).locate(i), thing);
async function tap(page: Page, thing: number) {
  const [x, y] = await where(page, thing);
  await page.mouse.click(x, y);
}

test("two phones hunt through five stages, with a leaderboard after each", async ({ browser }) => {
  test.setTimeout(180_000);
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(budi.page.locator(".seat:not(.is-empty)")).toHaveCount(2);

  // The game is for people only: the host is offered no bots.
  await ana.page.locator(".card-open", { hasText: "Cari Bedanya" }).click();
  await expect(ana.page.locator("dialog.sheet:not(.settings) .bots")).toHaveCount(0);
  await ana.page.getByRole("button", { name: "Mulai" }).click();
  for (const { page } of [ana, budi]) {
    await expect(canvas(page)).toBeVisible();
    await expect(page.locator(".osh-place")).toHaveText("Ronde 1/5 · Kota Tua");
    await expect(page.locator(".osh-dash")).toHaveCount(0);
  }

  const first = await placeOn(ana.page, 0);
  await expect(ana.page.locator(".osh-meter")).toContainText("Ketemu 0/10");
  await shot(ana.page, "spot-start");

  // Ana taps a difference: both phones see it found, and only she scores.
  const [one, two] = first.differences;
  await tap(ana.page, one.thing);
  for (const { page } of [ana, budi]) await expect(page.locator(".osh-meter")).toContainText("Ketemu 1/10");
  await expect(ana.page.locator(".osh-scores li", { hasText: "Ana" }).locator("strong")).toHaveText(String(one.points));
  // Budi taps the same one too late: nothing happens to him. Then something that is not a difference: he has to wait.
  await tap(budi.page, one.thing);
  await expect(budi.page.locator(".osh-centre")).not.toContainText("Salah");
  const plain = first.things.findIndex((_, i) => !first.differences.some((d) => d.thing === i));
  await tap(budi.page, plain);
  await expect(budi.page.locator(".osh-centre")).toContainText("Salah! Tunggu");
  await shot(budi.page, "spot-wrong");
  await expect(budi.page.locator(".osh-centre")).not.toContainText("Salah", { timeout: 5000 });
  await tap(budi.page, two.thing);
  for (const { page } of [ana, budi]) await expect(page.locator(".osh-meter")).toContainText("Ketemu 2/10");
  await shot(ana.page, "spot-two-found");

  // Ana finds the rest of every stage; after each one both phones show the standings so far.
  let [anaTotal, budiTotal] = [one.points, two.points];
  for (let stage = 0; stage < 5; stage++) {
    const place = stage ? await placeOn(ana.page, stage) : first;
    if (stage) await shot(ana.page, `spot-stage-${stage + 1}`);
    for (const d of place.differences.slice(stage ? 0 : 2)) {
      await tap(ana.page, d.thing);
      anaTotal += d.points;
    }
    for (const { page } of [ana, budi]) {
      await expect(page.locator(".osh-card h2")).toHaveText(stage < 4 ? `Ronde ${stage + 1} selesai` : /Ronde 5 selesai|Hasil akhir/, { timeout: 10_000 });
      await expect(page.locator(".osh-card li").first()).toContainText("Ana");
      await expect(page.locator(".osh-card li").first().locator("strong")).toHaveText(`${anaTotal} poin`);
      await expect(page.locator(".osh-card li").nth(1).locator("strong")).toHaveText(`${budiTotal} poin`);
    }
    if (stage === 0) await shot(budi.page, "spot-leaderboard");
    if (stage < 4) await expect(ana.page.locator(".osh-place")).toContainText(`Ronde ${stage + 2}/5`, { timeout: 15_000 });
  }
  for (const { page } of [ana, budi]) {
    await expect(page.locator(".osh-card h2")).toHaveText("Hasil akhir", { timeout: 10_000 });
    await expect(page.locator(".osh-card li.is-best")).toContainText("Ana");
  }
  await shot(ana.page, "spot-final");
  expect([...ana.errors, ...budi.errors]).toEqual([]);
});

test("the view turns all the way round and zooms, alone on a laptop", async ({ browser }) => {
  test.setTimeout(90_000);
  let music = 0;
  const { page, errors } = await open(browser, "Ana", newCode(), { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  page.on("request", (request) => void (music += request.url().includes("/audio/") ? 1 : 0));
  await page.locator(".card-open", { hasText: "Cari Bedanya" }).click();
  await page.getByRole("button", { name: "Mulai" }).click();
  await expect(page.locator(".osh-centre")).toContainText("roda untuk zoom");
  const place = await placeOn(page, 0);
  const thing = place.differences[0].thing;
  const before = await where(page, thing);
  await shot(page, "spot-desktop");

  // Dragging turns the view: the thing moves on screen, and a drag is not a tap.
  await page.mouse.move(300, 500);
  await page.mouse.down();
  await page.mouse.move(520, 470, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(600);
  const turned = await where(page, thing);
  expect(Math.hypot(turned[0] - before[0], turned[1] - before[1])).toBeGreaterThan(20);
  await expect(page.locator(".osh-meter")).toContainText("Ketemu 0/10");
  await expect(page.locator(".osh-centre")).not.toContainText("Salah");

  // The wheel zooms toward the pointer. Over the middle of a copy, the two things nearest the middle of the city spread apart.
  const middle = place.things.map((at, i) => ({ i, far: Math.hypot(at.x, at.y) })).sort((a, b) => a.far - b.far);
  const spread = async () => {
    const [a, b] = [await where(page, middle[0].i), await where(page, middle[1].i)];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };
  const wide = await spread();
  await page.mouse.move(960, 400);
  for (let n = 0; n < 4; n++) await page.mouse.wheel(0, -120);
  await expect.poll(spread, { timeout: 10_000 }).toBeGreaterThan(wide * 1.3);
  await shot(page, "spot-zoomed");

  // The keys turn it too, and after turning a difference can still be tapped.
  await page.keyboard.down("ArrowLeft");
  await page.waitForTimeout(400);
  await page.keyboard.up("ArrowLeft");
  for (let n = 0; n < 14; n++) await page.mouse.wheel(0, 120);
  await page.waitForTimeout(900);
  await tap(page, thing);
  await expect(page.locator(".osh-meter")).toContainText("Ketemu 1/10");
  // This game is played to its own sounds, with no music.
  expect(music).toBe(0);
  expect(errors).toEqual([]);
});

test("the clock is counted down at the end, then what was missed is shown before the leaderboard", async ({ browser }) => {
  test.setTimeout(180_000);
  const { page, errors } = await open(browser, "Ana", newCode());
  // Count the tones the page plays, to hear the clock ticking.
  await page.addInitScript(() => {
    const make = AudioContext.prototype.createOscillator;
    (window as any).tones = 0;
    AudioContext.prototype.createOscillator = function () {
      (window as any).tones++;
      return make.call(this);
    };
  });
  await page.reload();
  await page.locator(".card-open", { hasText: "Cari Bedanya" }).click();
  await page.getByRole("button", { name: "Mulai" }).click();
  const place = await placeOn(page, 0);
  await tap(page, place.differences[0].thing);
  await expect(page.locator(".osh-meter")).toContainText("Ketemu 1/10");

  // No warning while there is time; in the last fifteen seconds the clock turns, a count shows, and it ticks.
  await expect(page.locator(".osh-clock.is-late")).toHaveCount(0);
  await expect(page.locator(".osh-alarm")).toHaveCount(0);
  await expect(page.locator(".osh-clock.is-late")).toBeVisible({ timeout: 90_000 });
  await expect(page.locator(".osh-centre")).toContainText("Waktu hampir habis!");
  const quiet = await page.evaluate(() => (window as any).tones);
  await expect(page.locator(".osh-alarm")).toHaveText("10", { timeout: 10_000 });
  await shot(page, "spot-alarm");
  await expect(page.locator(".osh-alarm")).toHaveText("3", { timeout: 10_000 });
  expect(await page.evaluate(() => (window as any).tones)).toBeGreaterThan(quiet + 8);

  // Time up: the nine nobody found are shown one by one, and the leaderboard waits for that.
  await expect(page.locator(".osh-centre")).toContainText("Waktu habis! 9 yang terlewat", { timeout: 10_000 });
  await expect(page.locator(".osh-card")).toHaveCount(0);
  const far = await where(page, place.differences[1].thing);
  await page.waitForTimeout(3500);
  await shot(page, "spot-reveal");
  await expect(page.locator(".osh-card")).toHaveCount(0);
  // The view has moved in by itself.
  const near = await where(page, place.differences[1].thing);
  expect(Math.hypot(near[0] - far[0], near[1] - far[1])).toBeGreaterThan(30);
  await expect(page.locator(".osh-card h2")).toHaveText("Ronde 1 selesai", { timeout: 20_000 });
  await shot(page, "spot-after-reveal");
  await expect(page.locator(".osh-place")).toHaveText("Ronde 2/5 · Monas", { timeout: 15_000 });
  expect(errors).toEqual([]);
});
