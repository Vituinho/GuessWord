import { randomUUID } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { expect, test } from "@playwright/test";

test.skip(!process.env.GW_SCREENSHOTS, "Opt-in visual review");

test("capture learning journey at five widths", async ({ page, baseURL }) => {
  test.setTimeout(300_000);
  const folder = process.env.GW_SCREENSHOTS;
  const connectionString = process.env.DATABASE_URL;
  if (!folder || !connectionString || !new URL(connectionString).hostname.endsWith(".neon.tech") ||
      baseURL !== "http://127.0.0.1:3100") throw Error("Local app and development database required");
  const db = neon(connectionString);
  const email = "gw-review-" + randomUUID() + "@example.com";
  const widths = [1440, 1024, 768, 390, 360];
  const overflow: string[] = [];
  let safe = false;
  async function capture(name: string, selector?: string) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: width > 768 ? 940 : 844 });
      const target = selector ? page.locator(selector) : null;
      if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) overflow.push(name + width);
      if (name === "feedback" || name === "challenge") {
        const heights = await page.locator(".gw-study .gw-actions button").evaluateAll(buttons =>
          buttons.map(button => button.getBoundingClientRect().height));
        expect(heights.length).toBeGreaterThan(0);
        expect(Math.max(...heights)).toBeLessThan(60);
      }
      const path = folder + "/" + name + "-" + width + ".png";
      if (target) await target.screenshot({ path, animations: "disabled" });
      else await page.screenshot({ path, fullPage: true, animations: "disabled" });
    }
  }
  try {
    const [target] = await db.query("select current_database()='neondb' and current_setting('neon.branch_id',true)=$1 as ok", ["br-holy-shape-b6jokil2"]);
    expect(target.ok).toBe(true);
    safe = true;
    for (const route of ["login", "cadastro"]) {
      await page.goto("/" + route);
      await capture(route);
    }
    const signup = await page.request.post("/api/auth/sign-up/email", { headers: { origin: baseURL },
      data: { email, password: randomUUID(), name: "Marina Costa" } });
    expect(signup.ok()).toBeTruthy();
    await page.goto("/aprender");
    await capture("study");
    await page.getByRole("button", { name: "Digitação com dicas" }).click();
    await expect(page.getByLabel("Sua resposta")).toBeFocused();
    await capture("challenge");
    await page.getByLabel("Sua resposta").fill("guessword");
    await page.getByRole("button", { name: "Enviar resposta" }).click();
    await expect(page.locator(".gw-feedback")).toBeVisible();
    await capture("feedback");
    await expect(page.locator(".gw-study").getByText("guessword", { exact: true })).toBeVisible();
    for (const route of ["", "vocabulario", "listas", "configuracoes", "revisoes", "progresso"]) {
      await page.goto("/" + route);
      await page.locator("main h1").waitFor();
      if (!route) await page.locator(".gw-level").waitFor();
      if (route === "revisoes") await expect(page.getByText("Próxima revisão em", { exact: false })).toBeVisible();
      await capture(route || "dashboard");
      if (!route) await capture("efset", ".gw-certification");
      if (route === "vocabulario") {
        await page.getByRole("table").getByRole("link").first().click();
        await page.getByRole("heading", { name: "Pronúncia" }).waitFor();
        await capture("word");
      }
    }
    expect(overflow).toEqual([]);
  } finally {
    if (safe) {
      await db.query("delete from users where email=$1", [email]);
      expect(await db.query("select 1 from users where email=$1", [email])).toHaveLength(0);
    }
  }
});
