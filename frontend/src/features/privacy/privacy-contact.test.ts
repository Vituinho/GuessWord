import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { PrivacyContact } from "./privacy-contact";

const render = (contact: Parameters<typeof PrivacyContact>[0]["contact"]) => renderToStaticMarkup(createElement(PrivacyContact, { contact }));

it("shows nothing while the contact is not decided", () => {
  expect(render(null)).toBe("");
});

it("shows who is responsible and how to reach them once both are set", () => {
  const html = render({ controller: "Pessoa de Teste", email: "contato@example.com" });
  expect(html).toContain("Responsável e contato");
  expect(html).toContain("(controlador) é Pessoa de Teste.");
  expect(html).toContain('href="mailto:contato@example.com"');
});
