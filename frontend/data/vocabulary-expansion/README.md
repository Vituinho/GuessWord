# GuessWord vocabulary expansion

The [1,000-headword milestone](editorial/1000/README.md) contains the current editorial decisions and offline export instructions.

The [source inventory and acquisition pipeline](source-inventory.md) describe the pinned datasets, current coverage, and commands for reproducing the local review queues. The pipeline keeps those queues separate from the seed.

Batch 01 contains 60 new headwords, with 10 in each level. Batch 02 adds 30, with five in each level. The definitions, Brazilian Portuguese meanings, and examples were written for GuessWord. The source labels apply to the headword and grammatical class. They do not certify the editorial example or claim that every possible meaning has the same level.

The batches are separate from the published 600 entries. To audit them against the development database, run `npm run db:seed -- --expansion-preview`. This runs a read-only transaction. It reports the proposed counts and refuses to accept any edit to an existing row. Run `npm run db:seed -- --expansion-check` for the final check, which requires exactly 2,000 per level and runs offline.

| Catalog | A1 | A2 | B1 | B2 | C1 | C2 | Total |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Published | 105 | 99 | 97 | 99 | 100 | 100 | 600 |
| After batch 01 | 115 | 109 | 107 | 109 | 110 | 110 | 660 |
| After batch 02 | 120 | 114 | 112 | 114 | 115 | 115 | 690 |

## Classification sources

The 90 headword, part-of-speech, and level tuples were checked against the following pinned upstream files. [Open Language Profiles source files and terms](https://github.com/openlanguageprofiles/olp-en-cefrj)

- **CEFR-J Wordlist Version 1.5.** Compiled by Yukio Tono, Tokyo University of Foreign Studies. `cefrj-vocabulary-profile-1.5.csv`, SHA-256 `b0dd3c635f1c9a4fdf1490c7e5b7c48e8bbe55b652ad0c9860a95f98e10ae498`. The published terms permit use with attribution.
- **Octanove Vocabulary Profile C1/C2 Version 1.0.** Octanove Labs. `octanove-vocabulary-profile-c1c2-1.0.csv`, SHA-256 `18c33a407f2f89f7b8de9671c6d45fe3ea0bce45e7d2d7dcaab48d73e0f7b380`. The extracted C1/C2 classification data is distributed under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

Both batches contain source-listed classifications. The validator accepts future editorial estimates when the confidence and rationale are explicit. New batches need a check for competing senses, look-alike translations, simple inflections, and example naturalness. The structural checks do not replace linguistic review.

To reproduce the source verification, download the two CSV files above into one directory under their original names. From `frontend`, run `python data/vocabulary-expansion/verify-profiles.py <directory>`. The verifier checks the source hashes and each claimed headword, part of speech, and level.

## Coverage audit

A temporary cross-match between Princeton WordNet 3.0 and the Brazilian Portuguese OpenWN-PT snapshot in OMW 1.4 found 6,783 distinct English headwords with a linked Portuguese sense and an English example of at least five words containing the exact headword. Across the two level profiles, the corresponding raw counts were A1 445, A2 611, B1 940, B2 832, C1 239 and C2 152, after excluding published words but before cross-level deduplication. None of those automatic matches was imported. This coverage does not support publishing 12,000 curated entries without additional sources and editorial work. [Princeton WordNet](https://wordnet.princeton.edu/license-and-commercial-use) · [Open Multilingual Wordnet](https://omwn.org/omw1.html)

The [first editorial round](editorial/README.md) records reviewed decisions, current gaps, the supplemental A1–A2 source, and separate C1 and C2 quarantine queues.

