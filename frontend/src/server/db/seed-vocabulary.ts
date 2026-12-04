import legacyVocabulary from "@/lib/vocabulary-data.json";
import type { LegacyVocabularyRecord } from "@/domain/vocabulary/seed";
import { prepareVocabularySeed } from "@/domain/vocabulary/seed";
import { db } from "@/server/db/client";
import { words } from "@/server/db/schema";

const legacyRecords = legacyVocabulary as LegacyVocabularyRecord[];

export async function seedVocabulary(): Promise<number> {
  const prepared = prepareVocabularySeed(legacyRecords);
  let inserted = 0;

  await db.transaction(async (tx) => {
    for (let offset = 0; offset < prepared.length; offset += 100) {
      const batch = prepared.slice(offset, offset + 100);
      const rows = await tx
        .insert(words)
        .values(batch)
        .onConflictDoNothing({ target: words.wordKey })
        .returning({ id: words.id });
      inserted += rows.length;
    }
  });

  return inserted;
}

export const vocabularySeedSourceCount = legacyRecords.length;
