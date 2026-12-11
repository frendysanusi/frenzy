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
  await expect(budi.page.locator(".bots")).toHaveCount(0);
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

  // Held, the button winds a launch up; let go, it goes, and the button is off until it has rested.
  const charge = (await page.locator(".osh-dash").boundingBox())!;
  await page.mouse.move(charge.x + charge.width / 2, charge.y + charge.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(500);
  await expect(page.locator(".osh-dash")).toHaveAttribute("aria-disabled", "false");
  await shot(page, "oshikura-winding-up");
  await page.mouse.up();
  await expect(page.locator(".osh-dash")).toHaveAttribute("aria-disabled", "true");
  expect(errors).toEqual([]);
});

test("it also fits a laptop, with the keyboard", async ({ browser }) => {
  const context = await newContext(browser, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  await context.addInitScript(() => localStorage.setItem("frenzy:name", JSON.stringify("Ana")));
  const page = await context.newPage();
  await page.goto(`/?room=${newCode()}`);
  await start(page);
  await expect(page.locator(".osh-centre")).toContainText("Panah atau WASD");
  await expect(page.locator(".osh-clock")).toBeVisible({ timeout: 10_000 });
  await page.keyboard.down("KeyW");
  await page.keyboard.press("Space");
  await expect(page.locator(".osh-dash")).toHaveAttribute("aria-disabled", "true");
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

test("the host picks how many bots there are and how good each one is", async ({ browser }) => {
  const { page } = await open(browser, "Ana", newCode());
  const sheet = page.locator("dialog.sheet:not(.settings)");
  const pressed = () => sheet.locator('.bot [aria-pressed="true"]').allTextContents();
  await page.locator(".card-open", { hasText: "Oshikura" }).click();

  // Alone, the game needs one bot; it starts at the middle level and cannot be removed.
  expect(await pressed()).toEqual(["Biasa"]);
  await expect(sheet.getByRole("button", { name: "Kurangi bot" })).toBeDisabled();

  await sheet.getByRole("button", { name: "Tambah bot" }).click();
  await sheet.getByRole("button", { name: "Tambah bot" }).click();
  await sheet.getByRole("group", { name: "Bot 1" }).getByRole("button", { name: "Jago" }).click();
  await sheet.getByRole("group", { name: "Bot 3" }).getByRole("button", { name: "Santai" }).click();
  expect(await pressed()).toEqual(["Jago", "Biasa", "Santai"]);
  await expect(sheet.locator(".chips")).toContainText("+3 bot");
  await sheet.screenshot({ path: "test-results/shots/bot-setup.png" });

  // The setup is remembered.
  await page.reload();
  await page.locator(".card-open", { hasText: "Oshikura" }).click();
  expect(await pressed()).toEqual(["Jago", "Biasa", "Santai"]);

  // A full ring is one player and four bots.
  await sheet.getByRole("button", { name: "Tambah bot" }).click();
  await expect(sheet.getByRole("button", { name: "Tambah bot" })).toBeDisabled();
  await sheet.getByRole("button", { name: "Kurangi bot" }).click();

  await sheet.getByRole("button", { name: "Mulai" }).click();
  await expect(page.locator(".osh-scores li")).toHaveCount(4);
  for (const name of ["Ana", "Bot 1 · Jago", "Bot 2 · Biasa", "Bot 3 · Santai"]) await expect(page.locator(".osh-scores")).toContainText(name);
  await expect(page.locator(".osh-clock")).toBeVisible();
  await page.waitForTimeout(1500);
  await shot(page, "oshikura-four-dolls");
});

test("each round is fought on a different ring, and a guard is held and runs down", async ({ browser }) => {
  test.setTimeout(120_000);
  const { page, errors } = await open(browser, "Ana", newCode());
  await page.locator(".card-open", { hasText: "Oshikura" }).click();
  // Against the gentlest bot, which will not end a round before we have looked at it.
  await page.locator(".bot").getByRole("button", { name: "Santai" }).click();
  await page.getByRole("button", { name: "Mulai" }).click();
  const level = () => page.locator(".osh-meter i").evaluate((el) => Number.parseFloat(getComputedStyle(el).getPropertyValue("--level")));

  for (const [i, place] of ["Dohyō", "Dohyō Berputar", "Dohyō Miring"].entries()) {
    await expect(page.locator(".osh-place")).toHaveText(`Ronde ${i + 1}/3 · ${place}`, { timeout: 30_000 });
    await expect(page.locator(".osh-clock")).toBeVisible({ timeout: 10_000 });
    if (i === 0) {
      // Holding the guard spends it. This is done at once, while the bot is still across the ring:
      // a bot that charges a guard is thrown back, sometimes out, and that would end the round.
      await expect.poll(level).toBe(1);
      const guard = (await page.locator(".osh-use").boundingBox())!;
      await page.mouse.move(guard.x + guard.width / 2, guard.y + guard.height / 2);
      await page.mouse.down();
      await expect.poll(level).toBeLessThan(0.6);
      await shot(page, "oshikura-guard");
      await page.mouse.up();
    }
    await page.waitForTimeout(i ? 2000 : 300);
    await shot(page, `oshikura-ring-${i + 1}`);
    // Rolling off the edge ends the round.
    await page.keyboard.down("ArrowRight");
    await expect(page.locator(".osh-card")).toBeVisible({ timeout: 30_000 });
    await page.keyboard.up("ArrowRight");
  }
  expect(errors).toEqual([]);
});
