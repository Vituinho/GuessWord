import { expect, test } from "@playwright/test";

test("existing application shell serves successfully", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle("GuessWord");
  await expect(page.getByRole("heading", { name: "Vocabulary" })).toBeVisible();
});

test("study rejects requests without an authenticated session", async ({ request }) => {
  const response = await request.post("/api/study/challenges", {
    data: { mode: "typed_without_hints" },
  });
  expect(response.status()).toBe(401);
  expect(await response.json()).toMatchObject({ error: "unauthorized" });
});
