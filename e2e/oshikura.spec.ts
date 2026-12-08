import { type Browser, type Page, expect, test } from "@playwright/test";

const newCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(Math.random() * 23)]).join("");

async function open(browser: Browser, name: string, code: string) {
  const context = await browser.newContext();
  await context.addInitScript((n) => localStorage.setItem("frenzy:name", JSON.stringify(n)), name);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(`/?room=${code}`);
  return { page, errors };
}

const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });

async function start(host: Page) {
  await host.locator(".card-open", { hasText: "Oshikura" }).click();
  await host.getByRole("button", { name: "Mulai" }).click();
}

test("two phones play a whole match of Oshikura and return to the lobby", async ({ browser }) => {
  test.setTimeout(120_000);
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(budi.page.locator(".seat:not(.is-empty)")).toHaveCount(2);

  // Only the host can start.
  await budi.page.locator(".card-open", { hasText: "Oshikura" }).click();
  await expect(budi.page.getByRole("button", { name: "Tunggu host mulai" })).toBeDisabled();
  await budi.page.keyboard.press("Escape");

  // Count the splashes each page plays; only a fall uses a noise burst.
  for (const { page } of [ana, budi]) {
    await page.evaluate(() => {
      const make = AudioContext.prototype.createBufferSource;
      (window as any).splashes = 0;
      AudioContext.prototype.createBufferSource = function () {
        (window as any).splashes++;
        return make.call(this);
      };
    });
  }

  await start(ana.page);
  for (const { page } of [ana, budi]) {
    await expect(page.locator(".osh canvas")).toBeVisible();
    await expect(page.locator(".osh-scores li")).toHaveCount(2);
    await expect(page.locator(".osh-top")).toContainText("Ronde 1/3");
  }
  await shot(ana.page, "oshikura-countdown");

  // Budi steers one way without stopping, so somebody leaves the ring every round.
  await budi.page.keyboard.down("ArrowRight");
  for (let round = 1; round <= 3; round++) {
    await expect(ana.page.locator(".osh-top")).toContainText(`Ronde ${round}/3`, { timeout: 20_000 });
    await expect(ana.page.locator(".osh-clock")).toBeVisible({ timeout: 10_000 });
    if (round === 1) {
      await ana.page.waitForTimeout(700);
      await shot(ana.page, "oshikura-play-ana");
      await shot(budi.page, "oshikura-play-budi");
    }
    for (const { page } of [ana, budi]) {
      await expect(page.locator(".osh-scores li.is-out")).toHaveCount(1, { timeout: 20_000 });
      await expect(page.locator(".osh-card h2")).toHaveText(round < 3 ? `Ronde ${round} selesai` : /Ronde 3 selesai|Hasil akhir/, { timeout: 10_000 });
    }
    if (round === 1) await shot(ana.page, "oshikura-round-result");
    // Every fall is heard on both phones, once.
    for (const { page } of [ana, budi]) expect(await page.evaluate(() => (window as any).splashes)).toBe(round);
  }

  for (const { page } of [ana, budi]) {
    await expect(page.locator(".osh-card h2")).toHaveText("Hasil akhir", { timeout: 10_000 });
    await expect(page.locator(".osh-card li.is-best")).not.toHaveCount(0);
  }
  // Both phones agree on the final scores, which only the server decides.
  const scores = (page: Page) => page.locator(".osh-card li strong").allTextContents();
  expect(await scores(ana.page)).toEqual(await scores(budi.page));
  // Best first, with the place shown.
  await expect(ana.page.locator(".osh-card li i")).toHaveText(await ana.page.locator(".osh-card li i").allTextContents().then((p) => [...p].sort()));
  await expect(ana.page.locator(".osh-card li.is-best i")).toHaveText(Array(await ana.page.locator(".osh-card li.is-best").count()).fill("1"));
  await shot(ana.page, "oshikura-podium");

  await budi.page.keyboard.up("ArrowRight");
  for (const { page } of [ana, budi]) {
    await expect(page.locator(".seat:not(.is-empty)")).toHaveCount(2, { timeout: 20_000 });
    await expect(page.locator(".osh")).toHaveCount(0);
  }
  expect([...ana.errors, ...budi.errors]).toEqual([]);
});

test("one person plays against a bot, by touch", async ({ browser }) => {
  const { page, errors } = await open(browser, "Ana", newCode());
  const music = page.waitForResponse(/audio\/oshikura\.m4a/);
  await start(page);
  // The match brings its music, and the player can turn sound off.
  expect((await music).ok()).toBe(true);
  await expect(page.getByRole("button", { name: "Suara" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Suara" }).click();
  await expect(page.getByRole("button", { name: "Suara" })).toHaveAttribute("aria-pressed", "false");
  expect(await page.evaluate(() => localStorage.getItem("frenzy:sound"))).toBe("false");
  await expect(page.locator(".osh-scores")).toContainText("Bot 1");
  await expect(page.locator(".osh-clock")).toBeVisible({ timeout: 10_000 });

  // Drag to steer: the stick appears under the thumb. Then dash from the button.
  await page.mouse.move(120, 600);
  await page.mouse.down();
  await page.mouse.move(150, 570, { steps: 4 });
  await expect(page.locator(".osh-stick")).toBeVisible();
  await page.waitForTimeout(400);
  await shot(page, "oshikura-solo-touch");
  await page.mouse.up();
  await expect(page.locator(".osh-stick")).toBeHidden();

  // After a dash the button is off until the dash has recharged.
  await page.locator(".osh-dash").dispatchEvent("pointerdown");
  await expect(page.locator(".osh-dash")).toBeDisabled();
  expect(errors).toEqual([]);
});

test("it also fits a laptop, with the keyboard", async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  await context.addInitScript(() => localStorage.setItem("frenzy:name", JSON.stringify("Ana")));
  const page = await context.newPage();
  await page.goto(`/?room=${newCode()}`);
  await start(page);
  await expect(page.locator(".osh-centre")).toContainText("Panah atau WASD");
  await expect(page.locator(".osh-clock")).toBeVisible({ timeout: 10_000 });
  await page.keyboard.down("KeyW");
  await page.keyboard.press("Space");
  await expect(page.locator(".osh-dash")).toBeDisabled();
  await page.waitForTimeout(500);
  await shot(page, "oshikura-desktop");
});

test("a bump makes a sound on both phones", async ({ browser }) => {
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(budi.page.locator(".seat:not(.is-empty)")).toHaveCount(2);
  // Count the tones each page plays.
  for (const { page } of [ana, budi]) {
    await page.evaluate(() => {
      const make = AudioContext.prototype.createOscillator;
      (window as any).tones = 0;
      AudioContext.prototype.createOscillator = function () {
        (window as any).tones++;
        return make.call(this);
      };
    });
  }
  await start(ana.page);
  // In round one the two start on opposite sides, so steering inward is a head-on bump.
  // Keys only count once the game is on screen.
  for (const { page } of [ana, budi]) await expect(page.locator(".osh-scores li")).toHaveCount(2);
  await ana.page.keyboard.down("ArrowLeft");
  await budi.page.keyboard.down("ArrowRight");
  for (const { page } of [ana, budi]) {
    await expect.poll(() => page.evaluate(() => (window as any).tones), { timeout: 15_000 }).toBeGreaterThan(0);
  }
});
