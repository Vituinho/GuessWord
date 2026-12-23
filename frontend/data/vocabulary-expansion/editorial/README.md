# Editorial review, round 1

The working baseline is 600 catalog entries plus 90 prepared candidates. The counts below also include the 79 new entries approved in this local editorial pass. The published catalog still contains 600 entries. All additions remain outside the seed and database. An assisted editorial pass checked meaning, grammatical class, level evidence, and usage. It does not stand in for an independent bilingual review before publication.

| Level | Baseline | Approved this round | Rejected | Needs review | Working total | Remaining to 2,000 | Active queue | Quarantine | Gap if all active entries pass |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| A1 | 120 | 13 | 4 | 0 | 133 | 1,867 | 871 | 0 | 996 |
| A2 | 114 | 13 | 4 | 2 | 127 | 1,873 | 1,860 | 0 | 13 |
| B1 | 112 | 6 | 0 | 0 | 118 | 1,882 | 2,292 | 0 | 0 |
| B2 | 114 | 8 | 0 | 0 | 122 | 1,878 | 3,216 | 0 | 0 |
| C1 | 115 | 19 | 2 | 1 | 134 | 1,866 | 837 | 1,221 | 1,029 |
| C2 | 115 | 20 | 2 | 1 | 135 | 1,865 | 786 | 4,671 | 1,079 |
| **Total** | **690** | **79** | **12** | **4** | **769** | **11,231** | **9,862** | **5,892** | **3,117** |

Active queue coverage is an upper bound. It includes starter estimates and the four entries held for follow-up. A C1 or C2 headword appears in quarantine when the inventory has only a low-confidence primary classification for it. Quarantined entries contribute nothing to active coverage. C1 and C2 require additional source evidence or a re-evaluation supported by new evidence before an entry can move out of quarantine.

## Decisions

- [C1 and C2](01-c1-c2.jsonl) records 39 approvals supported by Octanove. Each choice uses an explicit sense, a Brazilian Portuguese gloss, and an original example. For instance, *abject* is taught through the established collocation *abject poverty*.
- [A1 through B2](02-a1-a2-b1-b2.jsonl) records 34 approvals with listed levels. The B1/B2 selection reserves room for widely useful terms and avoids approving the large surplus just to fill slots.
- [Supplement and further decisions](03-supplement-and-dispositions.jsonl) records six A1/A2 approvals with medium-confidence editorial estimates, 12 rejections and four holds. The rejections cover five inflections, three nonstandard spellings, and four transparent derivatives. A derivative can remain a useful entry when it teaches distinct usage. For instance, *braces* is held because its lexicalized dental sense deserves separate consideration. Rejected rows retain a gloss when the intended sense is apparent. An example is left empty when it would teach the rejected form as standard.

## Additional A1/A2 sourcing

| Source | Evidence and license | Editorial use |
| --- | --- | --- |
| [WordStudy A1–A2](https://wordsstudy.com/dictionary) | Downloaded and pinned the 3,619-row CSV. Its header and the publisher page specify CC BY 4.0 with attribution to WordStudy. After the existing filters, 811 A1 and 2,271 A2 headwords remained within this source. Against all 61 original queues, 50 A1 and 644 A2 headwords were new. | The CSV provides level and definition. It provides no part of speech, pt-BR gloss or example. Its selections include inflections and nonstandard spellings, and the public method cannot reproduce a sense-level grade. The pipeline preserves the labels as low-confidence evidence. Six terms passed this round as medium-confidence editorial estimates based on their specific sense and use in beginner tasks. The approved text fields were written for GuessWord. Preserve WordStudy credit and indicate changes for any distributed adapted data. |
| [VOA Learning English Word Book](https://learningenglish.voanews.com/a/voa-word-book/6607229.html) | Verified the June 2022 PDF download with SHA-256 `63824b53549d50d01a889bcd3d74c69ef87f98b053405957ad2297cc5772b098`. VOA allows commercial reuse of its own Learning English text with credit. [VOA reuse terms](https://learningenglish.voanews.com/p/6861.html) | A reliable discovery source for American English in beginner and intermediate contexts. It supplies no per-headword CEFR labels. This round added no VOA rows. Use it as context for independent A1/A2 estimates after duplicate and sense review. |
| [EFLLex](https://cental.uclouvain.be/cefrlex/efllex/download/) | CC BY-NC-SA 4.0. Its CEFR columns measure occurrences in learner materials. | Excluded from the distributable candidate pool because commercial use is outside the published terms. |

Start the next sourcing pass with concrete A1 contexts such as navigation, family, meals and household routines. The mathematical A1 gap exceeds 990 even if every active candidate passes. The active A2 queue is also too small once expected quality rejections are included. Use licensed learner materials to corroborate senses and mark independent estimates explicitly. For C1/C2, exhaust suitable source-backed words before investigating quarantined entries. Keep each level capped at 2,000.

## Reproduce

From `frontend/`, use a source cache and two new output directories. The commands only read and write local catalog artifacts. Add `--offline` when the cache already contains all pinned downloads.

```powershell
python data/vocabulary-expansion/pipeline.py --include-wordstudy --cache $cache --out $inventory
$decisions = Get-ChildItem data/vocabulary-expansion/editorial/*.jsonl
python data/vocabulary-expansion/review_catalog.py --inventory $inventory --decisions $decisions.FullName --out $review
```

The default inventory command still reproduces the original 61 queues. Including WordStudy produces 64 queues. The validator checks the queue hashes, source row attribution, and the approved text structure. Its output has separate `quarantine-C1.jsonl` and `quarantine-C2.jsonl` files and a numerical `summary.json`. Use `--require-complete` only as a release gate. It currently fails with the gaps above.
