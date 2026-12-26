import { expect, test } from "@playwright/test";

const pages = [["/termos", "Termos de uso"], ["/privacidade", "Política de privacidade"], ["/excluir-conta", "Como excluir sua conta"], ["/contato", "Contato"]];

for (const width of [360, 1280]) {
  test(`legal pages open without an account and fit ${width} pixels`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/login");
    for (const [path, title] of pages) {
      await page.getByRole("navigation", { name: "Informações legais" }).locator(`a[href="${path}"]`).click();
      await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
  });
}

test("responses carry the browser protections", async ({ request }) => {
  const headers = (await request.get("/login")).headers();
  for (const rule of ["frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'"]) {
    expect(headers["content-security-policy"]).toContain(rule);
  }
  expect(headers["x-content-type-options"]).toBe("nosniff");
});
