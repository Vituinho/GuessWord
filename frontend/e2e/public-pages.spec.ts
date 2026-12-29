import { expect, test } from "@playwright/test";

const pages = [["/privacidade", "Política de privacidade"], ["/excluir-conta", "Como excluir sua conta"]];

for (const width of [360, 1280]) {
  test(`public pages open without an account and fit ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    for (const [path, title] of pages) {
      await page.getByRole("navigation", { name: "Informações legais" }).locator(`a[href="${path}"]`).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator("body")).not.toContainText(/a confirmar|a definir|pendente|\bnull\b|\bundefined\b/i);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test("public pages have no broken links and the removed ones are gone", async ({ page, request }) => {
  const targets = new Set<string>();
  for (const path of ["/login", "/cadastro", "/recuperar", ...pages.map(([path]) => path)]) {
    await page.goto(path);
    for (const href of await page.locator('a[href^="/"]').evaluateAll(links => links.map(link => link.getAttribute("href")!))) {
      targets.add(href.split("#")[0]);
    }
  }
  for (const target of targets) expect((await request.get(target)).status(), target).toBe(200);
  for (const removed of ["/termos", "/contato"]) {
    expect([...targets]).not.toContain(removed);
    expect((await request.get(removed)).status(), removed).toBe(404);
  }
});

test("responses carry the browser protections", async ({ request }) => {
  const headers = (await request.get("/login")).headers();
  for (const rule of ["frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"]) {
    expect(headers["content-security-policy"]).toContain(rule);
  }
  expect(headers["x-content-type-options"]).toBe("nosniff");
});
