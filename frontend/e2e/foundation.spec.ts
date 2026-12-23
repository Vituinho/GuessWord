import { expect, test } from "@playwright/test";

test("protected home redirects to the responsive login and registration pages", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page).toHaveTitle("Entrar · GuessWord");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Bem-vindo de volta" })).toBeVisible();
  await expect(page.getByLabel("E-mail")).toBeVisible();
  const password = page.getByLabel("Senha", { exact: true });
  await password.fill("apenas-teste");
  await page.getByRole("button", { name: "Mostrar senha" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Ocultar senha" }).click();
  await expect(password).toHaveAttribute("type", "password");
  await expect(password).toHaveValue("apenas-teste");
  await expect(page.locator("form").getByRole("alert")).toHaveCount(0);
  await page.getByRole("link", { name: "Crie sua conta" }).click();
  await expect(page.getByRole("heading", { name: "Crie sua conta" })).toBeVisible();
  await page.getByLabel("Nome", { exact: true }).fill("Teste");
  await page.getByLabel("E-mail").fill("test@example.com");
  await page.getByLabel("Senha", { exact: true }).fill("long-password");
  await page.getByLabel("Confirme a senha").fill("does-not-match");
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.locator("form").getByRole("alert")).toHaveText("As senhas precisam ser iguais.");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("study rejects requests without an authenticated session", async ({ request }) => {
  const response = await request.post("/api/study/challenges", {
    data: { mode: "typed_without_hints" },
  });
  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({ error: "unauthorized" });
});
