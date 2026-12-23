"""Assemble and verify the 1,000-headword editorial milestone offline."""
import argparse
import collections
import json
import re
from pathlib import Path

from pipeline import (
    HERE, LEVELS, SOURCES, VALID_POS, acquire, classify_exclusion, englishcue, key,
    load_baseline, profile, read_json, verify_file, wordnet_options,
)
from review_catalog import export_queues, load_jsonl, load_queues, validate_review


TOTAL = 1000
FRONTEND = HERE.parents[1]
MILESTONE = HERE / "editorial" / "1000"
LEGACY = FRONTEND / "src/lib/vocabulary-data-v2.json"
SOURCE = FRONTEND / "src/lib/vocabulary-data.json"
PREPARED = (HERE / "batch-01.json", HERE / "batch-02.json")
LEMMA = {
    "columns": ("column", "A vertical division of a page or text.", "coluna"),
    "consoles": ("console", "A device used to play video games.", "console de videogame"),
    "criteria": ("criterion", "A standard used to judge or decide something.", "critério"),
}
SOURCE_SPELLING = {
    "analyze": "analyse", "behavior": "behaviour", "candor": "candour", "catalog": "catalogue",
    "color": "colour", "defense": "defence", "emphasize": "emphasise", "recognize": "recognise",
}
EXAMPLE_FORM = {"amateur": "amateurs", "atom": "atoms", "conspire": "conspired", "consist": "consists"}


def exact_total(rows, target=TOTAL):
    words, keys = set(), set()
    counts = collections.Counter()
    for row in rows:
        word, legacy_key = key(row["headword"]), row["word_key"]
        if not word or word in words or legacy_key in keys:
            raise ValueError(f"Duplicate or missing headword/key: {word!r}, {legacy_key!r}")
        words.add(word)
        keys.add(legacy_key)
        if row["level"] not in LEVELS or row["pos"] not in VALID_POS:
            raise ValueError(f"{word}: invalid level or part of speech")
        if row["classification"]["confidence"] not in ("source-listed", "estimated-medium"):
            raise ValueError(f"{word}: insufficient classification confidence")
        if row["classification"]["confidence"] == "estimated-medium" and not row["classification"].get("rationale"):
            raise ValueError(f"{word}: estimated level requires a rationale")
        for value in (row["meaning_pt_br"], row["definition"], row["example"], row["classification"]["source"],
                      *(row["attribution"][field] for field in ("attribution", "license", "source_id", "url"))):
            if not isinstance(value, str) or not value.strip():
                raise ValueError(f"{word}: empty content or provenance")
        form = row["example_word_form"]
        if (not form or not re.search(rf"\b{re.escape(form)}\b", row["example"], re.I) or
                len(row["example"].split()) < 4 or not re.search(r'[.!?]["\x27]?$', row["example"])):
            raise ValueError(f"{word}: incomplete or mismatched example")
        counts[row["level"]] += 1
    if len(words) != target or set(counts) != set(LEVELS):
        raise ValueError(f"Expected exactly {target} headwords covering all six levels, found {len(words)}: {dict(counts)}")
    return {level: counts[level] for level in LEVELS}


def attribution(claim, lock):
    publisher, license_name, filename, _ = SOURCES[claim.source]
    return {
        "attribution": publisher, "license": license_name, "source_id": claim.source_id, "url": lock[filename]["url"],
    }


def legacy_plan(candidate):
    decisions = {}
    for level, groups in candidate.items():
        for rationale, words in groups.items():
            for word in words.split():
                if word in decisions:
                    raise ValueError(f"Repeated legacy decision: {word}")
                decisions[word] = (level, rationale)
    return decisions


def legacy_rows(records, claims, plan, lock):
    used = set()
    for index, row in enumerate(records, 1):
        word = key(row["word"])
        headword, definition, meaning_pt_br = LEMMA.get(word, (word, row["definition"], row["definition_pt"]))
        pos = row["part_of_speech"]
        evidence = [claim for variant in dict.fromkeys((headword, word, SOURCE_SPELLING.get(word, word)))
                    for claim in claims[variant] if claim.pos == pos]
        if word in plan:
            level, rationale = plan[word]
            used.add(word)
        else:
            level, rationale = row["level"], "Current level corroborated for this headword and part of speech."
        matched = next((claim for claim in evidence if claim.level == level), None)
        catalog_attribution = {
            "attribution": "GuessWord (Vituinho), legacy vocabulary and editorial catalog",
            "license": "MIT repository notice; preserve copyright and license notice",
            "source_id": str(index), "url": "frontend/src/lib/vocabulary-data-v2.json",
        }
        if matched:
            classification = {"source": matched.source, "confidence": "source-listed", "matched_headword": matched.word}
            evidence_attribution = attribution(matched, lock)
        else:
            if word not in plan:
                raise ValueError(f"{word}: legacy level needs an explicit editorial decision")
            classification = {
                "source": "guessword-editorial", "confidence": "estimated-medium",
                "rationale": f"Reviewed sense: {definition} Review criterion: {rationale}.",
                "alternative_source_levels": sorted({claim.level for claim in evidence}),
            }
            evidence_attribution = catalog_attribution
        yield {
            "word": row["word"], "word_key": word, "headword": headword,
            "level": level, "stored_level": row["level"], "pos": pos, "definition": definition,
            "meaning_pt_br": meaning_pt_br, "example": row["example"],
            "example_word_form": EXAMPLE_FORM.get(word, word), "status": "approved",
            "cohort": "published-legacy", "classification": classification, "attribution": evidence_attribution,
            "content_attribution": catalog_attribution,
        }
    if set(plan) != used:
        raise ValueError(f"Unknown legacy decisions: {sorted(set(plan) - used)}")


def prepared_rows(records, claims, lock, independent, inflected):
    for row in records:
        word, pos, level = key(row["word"]), row["part_of_speech"], row["level"]
        classification = row["classification"]
        cited = next(
            (claim for claim in claims[word] if claim.source == classification["source"]
             and claim.level == level and claim.pos == pos and claim.confidence == classification["confidence"]), None,
        )
        if not cited or classification["level"] != level or classify_exclusion(cited, {}, independent, inflected):
            raise ValueError(f"{word}: prepared entry failed lexical or classification audit")
        yield {
            "word": word, "word_key": word, "headword": word, "level": level, "pos": pos,
            "definition": row["definition"], "meaning_pt_br": row["definition_pt"], "example": row["example"],
            "example_word_form": word, "status": "approved", "cohort": "previously-prepared",
            "classification": classification, "attribution": attribution(cited, lock),
            "content_sources": dict.fromkeys(("definition", "meaning_pt_br", "example"), "guessword-editorial"),
        }


def build(cache, inventory):
    lock = acquire(cache, offline=True, include_wordstudy=True)
    pins = read_json(MILESTONE / "baseline.lock.json")
    for file in (LEGACY, SOURCE, *PREPARED):
        if not verify_file(file, pins[file.relative_to(FRONTEND).as_posix()]):
            raise ValueError(f"Preserved baseline file changed: {file.name}")
    original = read_json(SOURCE)
    legacy = read_json(LEGACY)
    if len(legacy) != 600 or {row["word"] for row in original} != {row["word"] for row in legacy}:
        raise ValueError("Published catalog must preserve exactly the 600 original word identities")
    claims = collections.defaultdict(list)
    for stream in (profile(cache, "cefr-j-1.5"), profile(cache, "octanove-1.0"), englishcue(cache)):
        for claim in stream:
            claims[key(claim.word)].append(claim)
    baseline = load_baseline()
    independent, inflected, _ = wordnet_options(cache)
    prepared = list(prepared_rows([row for file in PREPARED for row in read_json(file)], claims, lock, independent, inflected))
    queues = load_queues(inventory)
    round_one = list(load_jsonl(sorted(MILESTONE.parent.glob("0[1-3]*.jsonl"))))
    round_two = list(load_jsonl(sorted(MILESTONE.glob("review-*.jsonl"))))
    decisions = round_one + round_two
    report = validate_review(decisions, queues, baseline)
    legacy_export = list(legacy_rows(legacy, claims, legacy_plan(read_json(MILESTONE / "legacy-levels.json")), lock))
    new = [
        {**row, "word_key": row["word"], "headword": row["word"], "cohort": cohort}
        for cohort, batch in (("editorial-round-one", round_one), ("editorial-round-two", round_two))
        for row in batch if row["status"] == "approved"
    ]
    rows = [*legacy_export, *prepared, *new]
    counts = exact_total(rows)
    report = {
        "target_total": TOTAL, "approved_complete": len(rows), "counts": counts,
        "decisions": report["decisions"], "reasons": report["reasons"],
        "cohorts": dict(collections.Counter(row["cohort"] for row in rows)),
        "confidence": dict(collections.Counter(row["classification"]["confidence"] for row in rows)),
        "legacy_confidence": dict(collections.Counter(row["classification"]["confidence"] for row in legacy_export)),
        "legacy_editorial_level_changes": sum(row["level"] != row["stored_level"] for row in legacy_export),
        "legacy_lemmas_with_preserved_keys": {word: values[0] for word, values in LEMMA.items()},
        "baseline_sha256": pins,
    }
    return rows, queues, decisions, report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--inventory", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    args = parser.parse_args()
    try:
        if args.out.exists():
            raise ValueError("--out must be a new directory")
        rows, queues, decisions, report = build(args.cache, args.inventory)
        export_queues(args.out, queues, decisions, report)
        rejected = (row for row in decisions if row["status"] == "rejected")
        held = (row for row in decisions if row["status"] == "needs-review")
        for filename, records in (("approved.jsonl", rows), ("rejected.jsonl", rejected), ("needs-review.jsonl", held)):
            with (args.out / filename).open("w", encoding="utf8", newline="\n") as stream:
                for row in records:
                    stream.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(report, sort_keys=True))


if __name__ == "__main__":
    main()
