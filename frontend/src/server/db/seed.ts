import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());

async function main(): Promise<void> {
  const [{ seedVocabulary, vocabularySeedSourceCount }, { pool }] = await Promise.all([
    import("@/server/db/seed-vocabulary"),
    import("@/server/db/client"),
  ]);

  try {
    const inserted = await seedVocabulary();
    console.info(JSON.stringify({ sourceRecords: vocabularySeedSourceCount, inserted }));
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Vocabulary seed failed.", error);
  process.exitCode = 1;
});
