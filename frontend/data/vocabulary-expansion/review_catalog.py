"""Validate editorial decisions against a generated inventory and preserve the baseline."""
import argparse
import collections
import json
import re
from pathlib import Path
from pipeline import LEVELS, SOURCES, TARGET, VALID_POS, key, load_baseline, read_json, verify_file


def quarantined(row):
    return row["proposed_level"] in ("C1", "C2") and row["confidence"] == "estimated-low"


def required_text(row, field):
    value = row.get(field)
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{row.get('word')}: missing {field}")
    return value.strip()


def validate_review(rows, queues, existing, complete=False):
    counts = collections.Counter(row["level"] for row in existing.values())
    seen = set(existing)
    dispositions = {status: collections.Counter() for status in ("approved", "rejected", "needs-review")}
    reasons = {status: collections.Counter() for status in ("rejected", "needs-review")}
    for decision in rows:
        word = required_text(decision, "word")
        if word != key(word) or word in seen or word not in queues:
            raise ValueError(f"Unknown, noncanonical, or duplicate candidate: {word}")
        level, pos = required_text(decision, "level"), required_text(decision, "pos")
        if level not in LEVELS or pos not in VALID_POS:
            raise ValueError(f"{word}: invalid level or part of speech")
        disposition = decision.get("status", "approved")
        if disposition not in dispositions:
            raise ValueError(f"{word}: unknown editorial status")
        evidence = queues[word].get("sources", [])
        classification = decision.get("classification", {})
        source, confidence = classification.get("source"), classification.get("confidence")
        supporting_sources = classification.get("supporting_sources", [])
        source_matches = [claim for claim in evidence if claim["source"] == source
                          and claim["confidence"] == confidence and claim["level"] == level]
        if "status" in decision:
            attribution = decision.get("attribution")
            claims = source_matches
            if source == "guessword-editorial":
                if not isinstance(supporting_sources, list):
                    raise ValueError(f"{word}: supporting_sources must be a list")
                claims = [claim for claim in evidence if claim["source"] in supporting_sources]
            elif confidence == "source-listed" and disposition == "approved":
                claims = [claim for claim in claims if claim["pos"] == pos]
            if not any(attribution == {field: claim[field] for field in
                       ("source_id", "attribution", "license", "url")} for claim in claims):
                raise ValueError(f"{word}: attribution must match a pinned source row")
        dispositions[disposition][level] += 1
        seen.add(word)
        if disposition != "approved":
            reasons[disposition][required_text(decision, "reason")] += 1
            required_text(decision, "reviewer")
            required_text(decision, "sense_notes")
            continue
        if (quarantined({"proposed_level": level, "confidence": confidence}) or
                ("status" in decision and quarantined(queues[word]) and confidence != "source-listed")):
            raise ValueError(f"{word}: advanced low-confidence entries require source-backed evidence for approval")
        required_text(decision, "definition")
        required_text(decision, "meaning_pt_br")
        example = required_text(decision, "example")
        if len(example.split()) < 4 or not re.search(r'[.!?]["\x27]?$', example):
            raise ValueError(f"{word}: expected an example sentence")
        form = required_text(decision, "example_word_form")
        if not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", form) or not re.search(rf"\b{re.escape(form)}\b", example, re.I):
            raise ValueError(f"{word}: the declared word form must appear in the example")
        required_text(decision, "reviewer")
        required_text(decision, "sense_notes")
        if confidence == "source-listed":
            if not any(claim["pos"] == pos for claim in source_matches):
                raise ValueError(f"{word}: source, grammatical class, and level must match the pinned evidence")
        elif source != "guessword-editorial" or confidence not in ("estimated-medium", "estimated-low"):
            raise ValueError(f"{word}: unsupported classification")
        else:
            required_text(classification, "rationale")
            if not isinstance(supporting_sources, list) or not supporting_sources or any(
                reference not in {claim["source"] for claim in evidence} for reference in supporting_sources
            ):
                raise ValueError(f"{word}: editorial estimate needs candidate evidence")
        # Reviewers either author the final text or identify the source used for each copied/adapted field.
        content = decision.get("content_sources")
        fields = {"definition", "meaning_pt_br", "example"}
        if not isinstance(content, dict) or set(content) != fields:
            raise ValueError(f"{word}: each text field needs explicit provenance")
        for field, origin in content.items():
            if origin == "guessword-editorial":
                continue
            if field == "meaning_pt_br" and origin == "openwn-pt-omw-1.4":
                continue
            if field != "meaning_pt_br" and (origin == "princeton-wordnet-3.0" or
                (origin in SOURCES and any(claim["source"] == origin and claim.get(field) for claim in evidence))):
                continue
            raise ValueError(f"{word}: the source does not supply {field}")
        if "openwn-pt-omw-1.4" in content.values() or "princeton-wordnet-3.0" in content.values():
            if not any(sense["synset"] == decision.get("synset") and sense["pos"] == pos
                       for sense in queues[word]["bilingual_sense_options"]):
                raise ValueError(f"{word}: WordNet-derived content needs a matching reviewed sense")
        counts[level] += 1
        if counts[level] > TARGET:
            raise ValueError(f"{word}: too many entries in {level}")
    gaps = {level: TARGET - counts[level] for level in LEVELS}
    if complete and any(gaps.values()):
        raise ValueError(f"Catalog remains incomplete: {gaps}")
    return {
        "counts": {level: counts[level] for level in LEVELS},
        "gaps": gaps,
        "approved_new": sum(dispositions["approved"].values()),
        "decisions": {status: {level: counter[level] for level in LEVELS}
                      for status, counter in dispositions.items()},
        "reasons": {status: dict(counter) for status, counter in reasons.items()},
    }


def load_jsonl(paths):
    for path in paths:
        with path.open(encoding="utf-8-sig") as stream:
            for line in stream:
                if line.strip():
                    yield json.loads(line)


def load_queues(inventory):
    proof = read_json(inventory / "inventory.json")
    paths = []
    for batch in proof["review_batches"]:
        path = inventory / "review" / batch["file"]
        if not verify_file(path, batch["sha256"]):
            raise ValueError(f"Review queue changed: {path.name}")
        paths.append(path)
    queues = {row["word"]: row for row in load_jsonl(paths)}
    if len(queues) != proof["unique_proposals"]:
        raise ValueError("Duplicate or missing review entries")
    return queues


def export_queues(out, queues, decisions, report):
    decided = {row["word"]: row for row in decisions}
    out.mkdir(parents=True)
    for level in LEVELS:
        pending, quarantine = [], []
        for row in queues.values():
            decision = decided.get(row["word"])
            if row["proposed_level"] != level or (decision and decision.get("status", "approved") != "needs-review"):
                continue
            if decision:
                row = {**row, "review_status": "needs-review", "editorial_decision": decision}
            (quarantine if quarantined(row) else pending).append(row)
        for label, records in (("pending", pending), ("quarantine", quarantine)):
            report.setdefault(label, {})[level] = len(records)
            if records:
                with (out / f"{label}-{level}.jsonl").open("w", encoding="utf8", newline="\n") as stream:
                    for row in records:
                        stream.write(json.dumps(row, ensure_ascii=False, sort_keys=True) + "\n")
    if "gaps" in report:
        report["gap_if_all_active_pass"] = {
            level: max(0, report["gaps"][level] - report["pending"][level]) for level in LEVELS
        }
    (out / "summary.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf8")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--inventory", required=True, type=Path)
    parser.add_argument("--decisions", required=True, type=Path, nargs="+")
    parser.add_argument("--require-complete", action="store_true")
    parser.add_argument("--out", type=Path, help="New output directory for the pending and quarantine queues")
    args = parser.parse_args()
    try:
        queues = load_queues(args.inventory)
        rows = list(load_jsonl(args.decisions))
        result = validate_review(rows, queues, load_baseline(), args.require_complete)
        if args.out:
            if args.out.exists():
                raise ValueError("--out must be a new directory")
            export_queues(args.out, queues, rows, result)
    except ValueError as error:
        parser.error(str(error))
    print(json.dumps(result, sort_keys=True))


if __name__ == "__main__":
    main()

