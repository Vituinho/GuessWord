# Editorial milestone: 1,000 vocabulary headwords

This editorial release contains exactly **1,000 vocabulary headwords**. It was later applied to the development database (see [the integration notes](../../../../docs/catalog-1000-compatibility.md)). The totals include the 600 published entries, all 90 previously prepared entries, 79 approvals from the first review, and 231 approvals from this review. The 2,000-per-level target remains a separate future milestone.

| CEFR level | New approvals this round | Complete editorial catalog |
| --- | ---: | ---: |
| A1 | 48 | 254 |
| A2 | 48 | 183 |
| B1 | 38 | 167 |
| B2 | 37 | 166 |
| C1 | 32 | 135 |
| C2 | 28 | 95 |
| **Total** | **231** | **1,000** |

## Editorial decisions

The [A1](review-A1.jsonl), [A2](review-A2.jsonl), [B1](review-B1.jsonl), [B2](review-B2.jsonl), [C1](review-C1.jsonl), and [C2](review-C2.jsonl) batches record author-written Brazilian Portuguese glosses, definitions and English example sentences for the specific sense taught. Seven additions from the WordStudy A1/A2 queue have an explicit medium-confidence estimate and a rationale tied to a routine learner context. Most additions use CEFR-J or Octanove. The source labels apply to the verified word and grammatical class and can cover more senses than the example illustrates.

All 90 prepared words were checked against their pinned source for the exact headword, grammatical class and level. Their content was reviewed for alignment among the sense, Portuguese gloss and example. Both original prepared batch files remain byte-identical. Their complete, source-attributed records are generated into the catalog with a separate cohort marker.

The 600 existing entries retain their original keys in the output, and the underlying application catalog files remain byte-identical. Of the 600, 446 have a source-listed level in the editorial export and 154 have an explicit medium-confidence editorial estimate. The [legacy level decisions](legacy-levels.json) record decisions for words whose original word, class and level combination lacked exact support in the pinned profiles or EnglishCue. The export carries both the historical level and the reviewed level for every legacy word. The two differ in 313 records. For example, the scientific noun *atom* has an A2 source label and retains C2 as its historical level. The reviewed levels are applied in the development database.

The legacy keys `columns`, `consoles` and `criteria` are preserved. Their editorial headwords are *column*, *console* and *criterion*, with singular glosses and definitions. The examples keep the original plural forms. Each lemma occupies one slot. The export carries the repository MIT notice for existing project text and verbatim copies no third-party reference-only annotations from the source catalog. Retain source-specific attribution and applicable share-alike notices when redistributing.

The [additional dispositions](review-other-dispositions.jsonl) reject three regular inflections. Across both editorial rounds, the separate export contains 15 rejected entries and four entries marked for follow-up. The active candidate queues and the low-confidence quarantines stay outside the 1,000. Quarantine counts remain 1,221 for C1 and 4,671 for C2.

The editorial pass is assisted and all approved text fields satisfy the structural checks. Estimates, especially at C1/C2, warrant an independent bilingual review before any future release. Applying it to any other database requires an explicit decision and a reviewed target.

`example-translations.json` holds the Brazilian Portuguese translations of the 400 examples added after the published 600. They were written by AI and have not had a human review. The loader merges them into the entries and leaves `approved.jsonl`, and its checksum, unchanged.

## Reproduce locally

From `frontend/`, use the existing checksum-verified source cache, a new inventory directory if needed, and a new output directory.

```powershell
$env:PYTHONDONTWRITEBYTECODE = '1'
python data/vocabulary-expansion/pipeline.py --offline --include-wordstudy --cache $cache --out $inventory
python data/vocabulary-expansion/build_milestone.py --cache $cache --inventory $inventory --out $output
python -m unittest discover -s data/vocabulary-expansion -p test_pipeline.py
npm test
```

The milestone command checks the four immutable baseline file hashes, the existing identity set, the source queue hashes, the prepared classifications, and exact uniqueness and completeness for the 1,000-word result. It writes `approved.jsonl`, `rejected.jsonl`, `needs-review.jsonl`, the level-specific candidate and quarantine files, and `summary.json`. It performs no network or database access.
