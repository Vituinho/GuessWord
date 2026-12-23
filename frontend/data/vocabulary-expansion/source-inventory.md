# GuessWord vocabulary source inventory

The baseline contains the 600 published entries and all 90 prepared entries. The 61 generated review queues contain 15,151 additional distinct headwords. All 15,151 are pending editorial review. The pipeline uses local files and public downloads.

## Dataset snapshots and rights

The [source lock](sources.lock.json) records exact download URLs and SHA-256 hashes for the files and licensing notices. Sources without a dataset version use the commit as the version. The inventory uses the following downloadable snapshots.

| Source | Download inspected | Published terms and use in this audit |
| --- | --- | --- |
| [CEFR-J](https://github.com/openlanguageprofiles/olp-en-cefrj) | Wordlist 1.5 CSV, commit `d4e45b75`, 7,799 rows | Cite *The CEFR-J Wordlist Version 1.5*, compiled by Yukio Tono at Tokyo University of Foreign Studies. The producer permits research and commercial use with citation. Classification and grammatical class only. |
| [Octanove](https://github.com/openlanguageprofiles/olp-en-cefrj) | Vocabulary Profile C1/C2 1.0 CSV, same commit, 2,136 rows | CC BY-SA 4.0. Credit Octanove Labs, link the license and identify changes. Share adapted classification data under compatible terms. |
| [EnglishCue](https://github.com/agnremote-code/english-teaching-datasets) | Topic vocabulary JSON, commit `83953692`, 2,525 rows | CC BY 4.0. Credit EnglishCue, link its dataset and license, and indicate changes. The download contains A1–B2, although the website describes coverage through C1. Levels are published teaching labels and some entries are phrases. |
| [Word Atlas](https://github.com/designfuchen/word-atlas/blob/main/CONTENT_LICENSE.md) | Vocabulary JSON, commit `c54bb96e`, 7,298 rows | Vocabulary content CC BY 4.0. Credit Word Atlas contributors, link the license and indicate changes. The producer describes AI-generated text with automated checks. The pipeline records the levels as low-confidence estimates. |
| [WortUniversum](https://github.com/CrispStrobe/words-universe/blob/main/DATA_LICENSE.md) | English SQLite asset, commit `1a22b8ef`, 11,539 rows | The data license identifies this specific English asset as CC BY-SA 4.0. Preserve author and upstream notices and mark changes. Only levels independently matched to a word, part of speech and level in CEFR-J are admitted. UK school grades, YLE tags and unattributed CEFR labels are excluded from classification. |
| [OpenJam](https://github.com/amirj4m/openjam/blob/main/ATTRIBUTION.md) | English words and senses SQL, commit `e0562266`, 20,602 words. Schema metadata says dataset 0.1.0, so the commit identifies the actual snapshot | The repository declares MIT. Keep its MIT notice and the Princeton WordNet notice for reused senses. The pinned generator assigns CEFR by frequency-rank cutoffs. The pipeline records these as low-confidence estimates and screens ranks above 30,000. The `wordfreq` data source separately documents CC BY-SA 4.0 and upstream credits. Resolve those obligations before redistributing OpenJam rank-derived data. The Persian translation dump provides no Brazilian Portuguese enrichment. [wordfreq data terms](https://github.com/rspeer/wordfreq#license) |

English and Brazilian Portuguese sense suggestions come from Princeton WordNet 3.0 and the OpenWN-PT snapshot in OMW 1.4. They are joined on the same synset ID. The pinned archive bundles the Princeton WordNet license and a CC BY-SA 3.0 notice for the Brazilian Portuguese snapshot. Retain these notices and verify the terms for any published derivative. The queues keep the suggested sense and its example together. They never graft that translation onto the definition from another source. [Open Multilingual Wordnet](https://omwn.org/omw1.html) · [Princeton WordNet terms](https://wordnet.princeton.edu/license-and-commercial-use)

All 20,602 OpenJam labels matched the rank cutoffs in its pinned generator. All 35,203 rows in the pinned translation dump use Persian (`fa`).

## Candidate counts

A usable candidate here means a single lowercase headword or hyphenated compound, a recognised level and a headword that passes the morphology and source screens. It still requires editorial review. Counts exclude all 690 baseline words, deduplicate within each source across levels, and use one level per headword. The same word can appear in several source rows below. Multiword phrases are excluded and examples remain attached to the supplying entry. Independent headwords such as the adjective *left* survive the inflection screen.

| Source | A1 | A2 | B1 | B2 | C1 | C2 | Unique | Missing EN definition | Missing pt-BR | Missing POS | Missing EN example |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| CEFR-J | 794 | 1,062 | 1,944 | 2,226 | 0 | 0 | 6,026 | 6,026 | 6,026 | 47 | 6,026 |
| Octanove | 0 | 0 | 0 | 0 | 942 | 866 | 1,808 | 1,808 | 1,808 | 1 | 1,808 |
| EnglishCue | 338 | 382 | 323 | 320 | 0 | 0 | 1,363 | 0 | 1,363 | 1 | 0 |
| Word Atlas | 552 | 912 | 1,380 | 2,002 | 1,532 | 269 | 6,647 | 0 | 6,647 | 6 | 0 |
| WortUniversum | 659 | 943 | 1,824 | 2,123 | 0 | 0 | 5,549 | 1 | 5,549 | 0 | 3,298 |
| OpenJam | 240 | 571 | 832 | 1,132 | 1,058 | 8,148 | 11,981 | 0 | 11,981 | 0 | 0 |

The deduplicated union prefers CEFR-J and Octanove, then EnglishCue and corroborated WortUniversum. Where only estimates exist, it prefers the Word Atlas estimate before OpenJam's frequency band. Disagreements remain attached to each candidate. It provisionally selects the lower level when a single preferred source lists more than one, and places that case in the review queue. The approved gap shows what remains after the 690 baseline entries. The last two columns are mechanical coverage projections.

| Level | Baseline | Approved gap | Source-listed candidates | Estimated candidates | Gap using source-listed candidates | Gap including estimates |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| A1 | 120 | 1,880 | 816 | 22 | 1,064 | 1,042 |
| A2 | 114 | 1,886 | 1,099 | 134 | 787 | 653 |
| B1 | 112 | 1,888 | 2,051 | 247 | 0 | 0 |
| B2 | 114 | 1,886 | 2,439 | 785 | 0 | 0 |
| C1 | 115 | 1,885 | 858 | 1,221 | 1,027 | 0 |
| C2 | 115 | 1,885 | 808 | 4,671 | 1,077 | 0 |
| **Total** | **690** | **11,310** | **8,071** | **7,080** | **3,955** | **1,695** |

Of the 15,151 candidates, 6,528 have level disagreements between sources and 6,544 have multiple levels including disagreements within one source. The pipeline found 12,969 headwords with Brazilian Portuguese synset options. This counts suggested senses rather than verified translations. The automatic counts do not certify natural examples, lexical independence for every headword, or QA acceptance.

## Linguistic sample and delivery sequence

- **present** appears as an A1 noun, B1 adjective and B2 verb in CEFR-J. Review the intended sense before choosing the example. The noun senses “gift” and “current time” require different translations.
- **lead** appears as an A2 noun and a B1 verb. The Word Atlas verb example cannot automatically complete the A2 noun. Even within the noun, the metal and the position of being ahead are different senses.
- **lie** can involve telling an untruth or being in a horizontal position. WordNet returns different synsets with the same English verb form. Each translation stays with its own synset.
- **seal** has noun and verb evidence, including animal, stamp and closure senses. Review one sense and its usage before approval.
- **ashamed** has an upstream example but no OpenWN-PT option in the audit. It remains a translation task. **infrastructure** has Brazilian Portuguese synset options, but the matched WordNet records lack a sentence containing the exact headword. Review the EnglishCue example against the chosen sense.
- **left** has an independently listed directional adjective and is also an inflection of *leave*. Retain only a reviewed independent use. Future synonym, spelling and inflection review applies across batches.

Work in review files of up to 250 candidates. Review A1 and A2 coverage first, using additional openly licensed learner materials and independently justified estimates where appropriate. Keep B1/B2 surplus in reserve for quality rejections. For C1/C2, prioritise Octanove and use estimated candidates only with a reviewed usage rationale. The candidate's frequency is a screening signal, and an OpenJam rank alone is insufficient for approval.

The next import plan is an offline approval and count check, then an identity-preserving dry run in a separate authorised step. Build an insert-only plan for new normalized keys and compare snapshots of the original IDs, keys, levels and learning records before and after the transaction. A mismatch or any level count other than 2,000 blocks publication. Continue to use the 80% progression rule. With 2,000 entries, that means 1,600 known words for a new unlock. Retain recorded unlocks.

## Reproduce on a local checkout

From `frontend`, with Python 3.10 or later and a cache and output directory outside the repository:

```powershell
python data/vocabulary-expansion/pipeline.py --cache <cache> --out <new-output-directory>
python data/vocabulary-expansion/pipeline.py --offline --cache <cache> --out <another-new-output-directory>
python -m unittest discover -s data/vocabulary-expansion -p test_pipeline.py
python data/vocabulary-expansion/review_catalog.py --inventory <output> --decisions <editorial-decisions.jsonl>
```

The first command acquires and verifies pinned data. The second reproduces the result offline. Each review batch is hashed. A decision is one JSON object per line with `word`, `level`, `pos`, `definition`, `meaning_pt_br`, `example`, `example_word_form`, `reviewer`, `sense_notes`, `classification` and `content_sources`. Example forms document the actual inflected token in the sentence. `classification` records `source` and `confidence`, and editorial estimates also require `rationale` and `supporting_sources`. `content_sources` names the origin of each of the three text fields. WordNet reuse requires a matching `synset`. Add `--require-complete` to check readiness for the 12,000-entry release. The reviewed-decision format is the editorial input to a future import adapter, kept separate from the published seed.

