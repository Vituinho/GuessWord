import { describe, expect, it } from "vitest";
import original from "@/lib/vocabulary-data.json";
import { loadEditorialCatalog } from "./editorial-catalog";
import { assertBranchArgument, assertConnection, assertTarget, DEVELOPMENT_BRANCH, numberCatalog, PRODUCTION_BRANCH, PROJECT } from "./production-target";

const branch = PRODUCTION_BRANCH;
const url = (host: string) => `postgresql://user:secret@${host}/neondb`;
const development = [url("ep-dev-pooler.region.aws.neon.tech"), url("ep-dev.region.aws.neon.tech")];

describe("production target", () => {
  it("refuses the development branch and anything that is not the production branch", () => {
    for (const value of [undefined, "", "production", "br-other", DEVELOPMENT_BRANCH]) expect(() => assertBranchArgument(value)).toThrow();
    expect(() => assertBranchArgument(branch)).not.toThrow();
  });

  it("refuses a missing, foreign, pooled or development connection without printing it", () => {
    for (const value of [undefined, "not a url", url("db.example.com"), url("ep-prod-pooler.region.aws.neon.tech"), development[1]]) {
      expect(() => assertConnection(value, development)).toThrow(/^(?!.*(secret|ep-|example\.com)).*$/);
    }
    // The pooled address alone is enough to recognise the development endpoint.
    expect(() => assertConnection(development[1], [development[0]])).toThrow("development");
    expect(() => assertConnection(url("ep-prod.region.aws.neon.tech"), development)).not.toThrow();
  });

  it("accepts only the project, branch and database that the server reports", () => {
    const target = { project: PROJECT, branch, database: "neondb" };
    expect(() => assertTarget(target, branch)).not.toThrow();
    for (const other of [undefined, { ...target, branch: "br-other" }, { ...target, branch: null },
      { ...target, project: "other" }, { ...target, database: "postgres" }]) {
      expect(() => assertTarget(other, branch)).toThrow("Refused");
    }
    expect(() => assertTarget({ ...target, branch: DEVELOPMENT_BRANCH }, DEVELOPMENT_BRANCH)).toThrow("development");
  });
});

it("numbers the catalog from 1 to 1000 and keeps the V1 numbers", () => {
  const numbered = numberCatalog(loadEditorialCatalog().entries);
  expect(numbered.map(row => row.id)).toEqual(Array.from({ length: 1000 }, (_, index) => index + 1));
  expect(numbered.slice(0, 600).map(row => row.word_key)).toEqual(original.map(row => row.word.trim().toLowerCase()));
});
