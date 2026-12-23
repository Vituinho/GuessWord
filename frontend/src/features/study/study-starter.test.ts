import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { StudyStarter, toDeviceClock } from "./study-starter";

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

it("moves the server deadline onto a device clock that is noticeably wrong", () => {
  const expiresAt = "2026-01-01T00:00:20.000Z";
  const serverDate = "Thu, 01 Jan 2026 00:00:00 GMT";
  const serverNow = Date.parse(serverDate);

  expect(toDeviceClock(expiresAt, serverDate, serverNow + 60_000)).toBe("2026-01-01T00:01:20.000Z");
  expect(toDeviceClock(expiresAt, serverDate, serverNow - 60_000)).toBe("2025-12-31T23:59:20.000Z");
  expect(toDeviceClock(expiresAt, serverDate, serverNow + 900)).toBe(expiresAt);
  expect(toDeviceClock(expiresAt, null, serverNow + 60_000)).toBe(expiresAt);
});
