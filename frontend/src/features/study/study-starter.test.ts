import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudyStarter } from "./study-starter";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

it("renders each server-provided pool count beside its source, including zero", () => {
  const html = renderToStaticMarkup(createElement(StudyStarter, {
    queue: "current_level",
    availability: { current_level: 254, known_words: 0, missed_words: 2 },
  }));

  expect(html).toMatch(/value="current_level"[^>]*>Continuar no nível atual \(254\)<\/option>/);
  expect(html).toMatch(/value="known_words"[^>]*>Palavras conhecidas \(0\)<\/option>/);
  expect(html).toMatch(/value="missed_words"[^>]*>Palavras que errei \(2\)<\/option>/);
});
