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

// A new room per test, so seats held from an earlier run never leak in.
const newCode = () => Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ"[Math.floor(Math.random() * 23)]).join("");

/** Opens the lobby as a returning player on their own phone. */
async function open(browser: Browser, name: string, code: string) {
  const context = await newContext(browser);
  await context.addInitScript((n) => localStorage.setItem("frenzy:name", JSON.stringify(n)), name);
  const page = await context.newPage();
  await page.goto(`/?room=${code}`);
  return page;
}

const names = (page: Page) => page.locator(".seat:not(.is-empty) .seat-name");
const shot = (page: Page, name: string) => page.screenshot({ path: `test-results/shots/${name}.png` });

test("two phones on one link see each other, their votes and a rename", async ({ browser }) => {
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  await expect(names(ana)).toHaveText(["Ana"]);
  const budi = await open(browser, "Budi", code);

  await expect(names(ana)).toHaveText(["Ana", "Budi"]);
  await expect(names(budi)).toHaveText(["Ana", "Budi"]);
  await expect(ana.locator(".seat-host")).toHaveCount(1);
  await expect(budi.locator(".seat.is-me .seat-name")).toHaveText("Budi");
  await expect(budi.locator(".conn")).toHaveText("Terhubung");

  await budi.getByRole("button", { name: /^Pilih Mikoshi/ }).click();
  const top = ana.locator(".card").first();
  await expect(top.locator(".card-title")).toHaveText("Mikoshi");
  await expect(top.locator(".vote-n")).toHaveText("1");
  await expect(top.locator(".vote")).toHaveAttribute("aria-pressed", "false");
  await expect(budi.locator(".card").first().locator(".vote")).toHaveAttribute("aria-pressed", "true");

  await top.locator(".vote").click();
  await expect(budi.locator(".card").first().locator(".vote-n")).toHaveText("2");

  await budi.locator(".profile").click();
  await budi.locator("#name-input").fill("Budiman");
  await budi.locator(".settings .btn.primary").click();
  await expect(names(ana)).toHaveText(["Ana", "Budiman"]);

  await shot(ana, "two-phones-ana");
  await shot(budi, "two-phones-budi");
});

test("a sixth person is told the room is full", async ({ browser }) => {
  const code = newCode();
  const first = await open(browser, "P1", code);
  for (const n of ["P2", "P3", "P4", "P5"]) await open(browser, n, code);
  await expect(names(first)).toHaveCount(5);

  const sixth = await open(browser, "P6", code);
  await expect(sixth.locator(".notice")).toContainText(`Ruang ${code} sudah penuh`);
  await expect(names(first)).toHaveCount(5);
  await shot(sixth, "sixth-refused");
  await shot(first, "five-in-room");
});

test("a reload keeps the seat and the votes, without a duplicate player", async ({ browser }) => {
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await ana.getByRole("button", { name: /^Pilih Oshikura/ }).click();
  await expect(budi.locator(".vote-n")).toHaveText("1");

  await ana.reload();
  await expect(ana.locator(".conn")).toHaveText("Terhubung");
  await expect(names(ana)).toHaveText(["Ana", "Budi"]);
  await expect(names(budi)).toHaveText(["Ana", "Budi"]);
  await expect(budi.locator(".seat.is-away")).toHaveCount(0);
  await expect(ana.locator(".card").first().locator(".vote")).toHaveAttribute("aria-pressed", "true");
  await expect(ana.locator(".seat-host")).toHaveCount(1);
});

test("a dropped phone is shown as away, then comes back by itself", async ({ browser }) => {
  const code = newCode();
  const ana = await open(browser, "Ana", code);
  const budi = await open(browser, "Budi", code);
  await expect(names(ana)).toHaveCount(2);
  // Colyseus only reconnects by itself once a connection has lasted five seconds.
  await budi.waitForTimeout(5200);

  await budi.context().setOffline(true);
  await expect(ana.locator(".seat.is-away .seat-name")).toHaveText("Budi");
  await expect(budi.locator(".conn")).toHaveText("Menyambung ulang…");
  await shot(ana, "budi-away-seen-by-ana");
  await shot(budi, "budi-reconnecting");

  await budi.context().setOffline(false);
  await expect(ana.locator(".seat.is-away")).toHaveCount(0, { timeout: 15_000 });
  await expect(budi.locator(".conn")).toHaveText("Terhubung");
  await expect(names(ana)).toHaveText(["Ana", "Budi"]);
});

test("the lobby still opens and says so when the game server is unreachable", async ({ browser }) => {
  const context = await newContext(browser);
  await context.addInitScript(() => localStorage.setItem("frenzy:name", JSON.stringify("Ana")));
  await context.route(/:2567\//, (route) => route.abort());
  const page = await context.newPage();
  await page.goto(`/?room=${newCode()}`);

  await expect(page.locator(".conn")).toHaveText("Server game tidak terjangkau. Mencoba lagi…");
  await expect(page.locator(".card")).toHaveCount(2);
  await expect(page.locator(".card .vote").first()).toBeDisabled();
  await shot(page, "server-unreachable");
});
