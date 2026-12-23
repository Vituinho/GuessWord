"""Offline vocabulary inventory and review queues. No application or database credentials."""
import argparse
import collections
import csv
import gzip
import hashlib
import json
import re
import shutil
import sqlite3
import tempfile
import unicodedata
import urllib.request
import zipfile
from dataclasses import asdict, dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
LEVELS = ("A1", "A2", "B1", "B2", "C1", "C2")
TARGET = 2000
PARTS = {
    "n": "noun", "v": "verb", "adj": "adjective", "a": "adjective", "s": "adjective",
    "adv": "adverb", "r": "adverb", "prep": "preposition", "conj": "conjunction",
    "pron": "pronoun", "det": "determiner", "interj": "interjection", "num": "numeral",
}
VALID_POS = set(PARTS.values())
SOURCES = {
    "cefr-j-1.5": ("CEFR-J 1.5, Yukio Tono / TUFS", "CEFR-J citation terms", "cefrj.csv", 0),
    "octanove-1.0": ("Octanove Vocabulary Profile 1.0, Octanove Labs", "CC BY-SA 4.0", "octanove.csv", 0),
    "englishcue": ("EnglishCue (englishcue.app)", "CC BY 4.0", "englishcue.json", 1),
    "wortuniversum": ("WortUniversum (CrispStrobe) and upstream contributors", "CC BY-SA 4.0 with upstream notices", "wort.db.gz", 2),
    "word-atlas": ("Word Atlas contributors", "CC BY 4.0", "word-atlas.json", 3),
    "openjam": ("OpenJam and Princeton WordNet contributors", "MIT; retain WordNet notices where applicable", "openjam-words.sql", 4),
    "wordstudy-a1-a2": ("WordStudy (wordsstudy.com)", "CC BY 4.0", "wordstudy-a1-a2.csv", 5),
}
SOFTWARE = {
    "openjam-generator.py": "generate_seed.py",
    "openjam-fa.sql": "translations_fa.sql",
}


def read_json(path):
    return json.loads(path.read_text(encoding="utf-8-sig"))


def key(text):
    return unicodedata.normalize("NFKC", text).strip().casefold()


def part(value):
    value = value.strip().lower().rstrip(".")
    return PARTS.get(value, value if value in VALID_POS else "")


def verify_file(path, digest):
    return path.is_file() and hashlib.sha256(path.read_bytes()).hexdigest() == digest


def acquire(cache, offline, include_wordstudy=False):
    lock = read_json(HERE / "sources.lock.json")
    if include_wordstudy:
        lock.update(read_json(HERE / "editorial/sources.lock.json"))
    cache.mkdir(parents=True, exist_ok=True)
    for name, details in lock.items():
        path = cache / name
        if verify_file(path, details["sha256"]):
            continue
        previous = cache / SOFTWARE.get(name, name)
        if path != previous and verify_file(previous, details["sha256"]):
            shutil.copyfile(previous, path)
            continue
        if offline:
            raise ValueError(f"Missing or altered pinned file: {name}")
        with urllib.request.urlopen(details["url"], timeout=60) as response:
            data = response.read(64 * 1024 * 1024 + 1)
        if hashlib.sha256(data).hexdigest() != details["sha256"]:
            raise ValueError(f"Upstream version does not match lock: {name}")
        path.write_bytes(data)
    return lock


@dataclass(frozen=True)
class Candidate:
    word: str
    level: str
    pos: str
    source: str
    source_id: str
    confidence: str = "source-listed"
    definition: str = ""
    example: str = ""
    translation: str = ""
    estimate_basis: str = ""
    screen: str = ""


def profile(cache, source):
    with (cache / SOURCES[source][2]).open(encoding="utf-8-sig", newline="") as file:
        for index, row in enumerate(csv.DictReader(file), 2):
            yield Candidate(row["headword"], row["CEFR"], part(row["pos"]), source, str(index))


def wordstudy(cache):
    with (cache / SOURCES["wordstudy-a1-a2"][2]).open(encoding="utf-8-sig", newline="") as file:
        if not file.readline().startswith("# WordStudy A1–A2 English word list"):
            raise ValueError("Unexpected WordStudy snapshot")
        for index, row in enumerate(csv.DictReader(file), 3):
            level = row["cefr_level"]
            if level not in ("A1", "A2"):
                raise ValueError(f"Unexpected WordStudy level on line {index}")
            yield Candidate(
                row["word"], level, "", "wordstudy-a1-a2", str(index), "estimated-low",
                definition=row["definition"],
                estimate_basis="Publisher grading without POS or a reproducible sense-level rating; editorial verification required.",
            )


def englishcue(cache):
    file = read_json(cache / "englishcue.json")
    if "CC BY 4.0" not in file["license"]:
        raise ValueError("EnglishCue license changed")
    for index, row in enumerate(file["data"]):
        yield Candidate(row["word"], row["level"], part(row["part_of_speech"]), "englishcue",
                        str(index + 1), definition=row["meaning"], example=row["example"])


def word_atlas(cache):
    for index, row in enumerate(read_json(cache / "word-atlas.json")):
        senses = row.get("senses") or [{}]
        preferred = senses[0]
        examples = row.get("ex") or [{}]
        yield Candidate(row["w"], row["cefr"], part(preferred.get("pos", "")), "word-atlas",
                        str(row.get("id", index + 1)), "estimated-low", preferred.get("en", ""), examples[0].get("en", ""),
                        estimate_basis="Upstream AI-generated level; examples are linked at headword, not sense level")


def wortuniversum(cache, profiles):
    with tempfile.TemporaryDirectory(prefix="gw-wort-") as temp:
        local = Path(temp) / "snapshot.db"
        with gzip.open(cache / "wort.db.gz", "rb") as source, local.open("wb") as target:
            shutil.copyfileobj(source, target)
        db = sqlite3.connect(local.as_uri() + "?mode=ro&immutable=1", uri=True)
        try:
            sentences = dict(db.execute("select word_id, min(sentence) from examples where length(trim(sentence)) > 0 group by word_id"))
            translations = dict(db.execute(
                "select word_id,min(translation) from translations where lower(lang_code) in ('pt-br','pt_br') group by word_id"
            ))
            query = "select id,word,lemma,word_type,metadata_json,enrichment_json,frequency_json from words order by id"
            for id_, word, lemma, pos, meta, enrichment, frequency in db.execute(query):
                meta, enrichment = json.loads(meta or "{}"), json.loads(enrichment or "{}")
                pos = part(pos or "")
                level = meta.get("cefr_level") or ""
                backed = (key(word), level, pos) in profiles
                # Only importable CEFR evidence already present in the directly licensed
                # CEFR-J file. Other WortUniversum CEFR labels are counted for the audit.
                screen = ""
                if meta.get("historical"):
                    screen = "historical"
                elif lemma and key(word) != key(lemma):
                    screen = "noncanonical-lemma"
                elif not backed and level in LEVELS:
                    screen = "untraced-cefr"
                elif json.loads(frequency or "{}").get("zipf", 0) < 3 and not backed:
                    screen = "weak-frequency"
                definitions = enrichment.get("definitions") or [""]
                yield Candidate(word, level, pos, "wortuniversum", str(id_),
                                "source-listed" if backed else "estimated-low",
                                definitions[0], sentences.get(id_, ""), translations.get(id_, ""),
                                "Uncorroborated upstream label" if not backed else "", screen)
        finally:
            db.close()


SQL_ATOM = r"(?:'(?:[^']|'')*'|NULL|-?\d+)"
SQL_VALUES = re.compile(rf"\s*\(({SQL_ATOM}(?:,\s*{SQL_ATOM})*)\),?\s*")
SQL_TOKEN = re.compile(SQL_ATOM)


def sql_rows(file):
    """Read the pinned dump as data, without executing any SQL."""
    table = None
    with file.open(encoding="utf-8-sig") as stream:
        for line in stream:
            if line.startswith("INSERT INTO "):
                table = line.split()[2]
            elif line.startswith("ON CONFLICT"):
                table = None
            elif table and line.strip():
                if not (match := SQL_VALUES.fullmatch(line)):
                    raise ValueError(f"Unexpected SQL tuple in {file.name}, {table}")
                values = []
                for token in SQL_TOKEN.findall(match.group(1)):
                    if token.startswith("'"):
                        values.append(token[1:-1].replace("''", "'"))
                    else:
                        values.append(None if token == "NULL" else int(token))
                yield table, values


def openjam(cache):
    words, senses = {}, collections.defaultdict(list)
    for table, fields in sql_rows(cache / "openjam-words.sql"):
        if table == "words":
            id_, word, rank, level, _ = fields
            words[id_] = (word, rank, level or "")
        elif table == "word_senses":
            _, word_id, pos, order, definition, example = fields
            senses[word_id].append((order, pos, definition or "", example or ""))
        else:
            raise ValueError(f"Unexpected OpenJam table: {table}")
    cutoffs = tuple(zip((500, 1500, 3000, 5000, 7000), LEVELS))
    for id_, (word, rank, level) in words.items():
        estimated = next((label for limit, label in cutoffs if rank is not None and rank <= limit), "C2")
        if rank is None or level != estimated:
            raise ValueError("OpenJam ranks no longer agree with the pinned generator")
        _, pos, definition, example = min(senses[id_], default=(1, "", "", ""), key=lambda sense: (not bool(sense[3]), sense[0]))
        screen = "weak-frequency" if rank is None or rank > 30_000 else ""
        yield Candidate(word, level, part(pos), "openjam", id_, "estimated-low",
                        definition, example, estimate_basis=f"Upstream frequency threshold; rank {rank}", screen=screen)


def wordnet_options(cache):
    """Join English and Brazilian Portuguese by synset, never by headword alone."""
    with zipfile.ZipFile(cache / "omw.zip") as archive:
        translations = collections.defaultdict(set)
        for line in archive.read("omw-1.4/por/wn-data-por.tab").decode("utf8").splitlines():
            fields = line.split("\t")
            if len(fields) == 3 and fields[1] == "lemma":
                translations[fields[0]].add(fields[2])
    independent, inflected, options = set(), collections.defaultdict(set), collections.defaultdict(list)
    with zipfile.ZipFile(cache / "wordnet.zip") as archive:
        for label, kind in (("n", "noun"), ("v", "verb"), ("a", "adj"), ("r", "adv")):
            for line in archive.read(f"wordnet/{kind}.exc").decode("utf8").splitlines():
                form, *bases = line.split()
                inflected[form].update(bases)
            for line in archive.read(f"wordnet/data.{kind}").decode("utf8").splitlines():
                if not line or line[0].isspace():
                    continue
                header, _, gloss = line.partition("|")
                fields = header.split()
                synset = fields[0] + "-" + label
                definition, _, sample_text = gloss.strip().partition('; "')
                for index in range(int(fields[3], 16)):
                    word = key(fields[4 + 2 * index])
                    independent.add(word)
                    if synset in translations:
                        samples = re.findall(r'"([^"]+)"', '"' + sample_text) if sample_text else []
                        exact = next((s for s in samples if re.search(rf"\b{re.escape(word)}\b", s, re.I)), "")
                        options[word].append({"synset": synset, "pos": part(label), "definition": definition,
                                              "pt_candidates": sorted(translations[synset]), "example": exact})
    return independent, inflected, options


def classify_exclusion(row, existing, independent, inflected):
    word = key(row.word)
    if word in existing:
        return "already-in-catalog"
    if row.level not in LEVELS:
        return "no-cefr"
    if not re.fullmatch(r"[a-z]+(?:-[a-z]+)*", row.word.strip()):
        return "phrase-non-lowercase-or-non-headword"
    if row.screen:
        return row.screen
    if word in inflected and word not in independent:
        return "wordnet-inflection"
    return ""


def order(row):
    return (row.confidence != "source-listed", SOURCES[row.source][3], LEVELS.index(row.level),
            not bool(row.pos), not bool(row.example), row.source_id)


def coverage(rows, baseline):
    counts = collections.Counter(row.level for row in rows)
    return {level: {"candidates": counts[level], "gap_after_candidates": max(0, TARGET - baseline[level] - counts[level])}
            for level in LEVELS}


def choose_primary(rows):
    """Keep one candidate per headword and retain every conflicting label for review."""
    return min(rows, key=order)


def inventory(streams, existing, independent, inflected, options):
    baseline = collections.Counter(row["level"] for row in existing.values())
    per_source, grouped = {}, collections.defaultdict(list)
    for name, rows in streams.items():
        accepted, exclusions, raw_counts = collections.defaultdict(list), collections.Counter(), collections.Counter()
        total = 0
        for row in rows:
            total += 1
            raw_counts[row.level if row.level in LEVELS else "unlabelled"] += 1
            if reason := classify_exclusion(row, existing, independent, inflected):
                exclusions[reason] += 1
            else:
                accepted[key(row.word)].append(row)
        chosen = [choose_primary(records) for records in accepted.values()]
        per_source[name] = {
            "rows": total, "raw_rows_by_level": dict(raw_counts), "excluded_rows": dict(exclusions),
            "usable_unique": len(chosen),
            "by_level": {level: sum(row.level == level for row in chosen) for level in LEVELS},
            "classification": dict(collections.Counter(row.confidence for row in chosen)),
            "missing_native_fields": {
                field: sum(not getattr(row, field).strip() for row in chosen)
                for field in ("translation", "pos", "example", "definition")
            },
        }
        for word, records in accepted.items():
            grouped[word].extend(records)
    selected = {word: choose_primary(rows) for word, rows in grouped.items()}
    backed = {word: row for word, row in selected.items() if row.confidence == "source-listed"}
    report = {
        "baseline": dict(baseline),
        "approved_gap": {level: TARGET - baseline[level] for level in LEVELS},
        "sources": per_source, "unique_proposals": len(selected),
        "classification": dict(collections.Counter(row.confidence for row in selected.values())),
        "level_disagreements": sum(len({row.level for row in rows}) > 1 for rows in grouped.values()),
        "cross_source_conflicts": sum(
            len({row.source for row in rows}) > 1 and len({row.level for row in rows}) > 1
            for rows in grouped.values()
        ),
        "source_backed_coverage": coverage(backed.values(), baseline),
        "all_provisional_coverage": coverage(selected.values(), baseline),
        "english_pt_synset_options": sum(bool(options[word]) for word in selected),
    }
    return report, selected, grouped


def load_baseline():
    published = read_json(HERE.parents[1] / "src/lib/vocabulary-data-v2.json")
    prepared = [entry for name in ("batch-01.json", "batch-02.json") for entry in read_json(HERE / name)]
    existing = {key(row["word"]): row for row in [*published, *prepared]}
    if (len(published), len(prepared), len(existing)) != (600, 90, 690):
        raise ValueError("Baseline must preserve 600 published plus 90 prepared distinct headwords")
    return existing


def write_review_queues(output, selected, grouped, options, lock, size):
    # Keyed directory must be empty so stale batch files cannot survive a rerun.
    planned = sorted(selected.items(), key=lambda item: (LEVELS.index(item[1].level), order(item[1])[:2], item[0]))
    review_dir = output / "review"
    review_dir.mkdir()
    files = []
    for offset in range(0, len(planned), size):
        path = review_dir / f"queue-{offset // size + 1:03d}.jsonl"
        with path.open("w", encoding="utf8", newline="\n") as stream:
            for word, row in planned[offset:offset + size]:
                attributed = []
                for candidate in sorted(grouped[word], key=order):
                    publisher, rights, filename, _ = SOURCES[candidate.source]
                    attributed.append({**asdict(candidate), "attribution": publisher, "license": rights,
                                       "file": filename, "url": lock[filename]["url"]})
                senses = sorted(options[word], key=lambda item: (item["pos"] != row.pos, not item["example"], item["synset"]))[:4]
                record = {"word": word, "proposed_level": row.level, "confidence": row.confidence,
                          "review_status": "pending", "level_alternatives": sorted({x.level for x in grouped[word]}),
                          "sources": attributed, "bilingual_sense_options": senses}
                stream.write(json.dumps(record, ensure_ascii=False, sort_keys=True) + "\n")
        files.append({"file": path.name, "rows": min(size, len(planned) - offset),
                      "sha256": hashlib.sha256(path.read_bytes()).hexdigest()})
    return files


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--cache", required=True, type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--offline", action="store_true")
    parser.add_argument("--include-wordstudy", action="store_true")
    parser.add_argument("--batch-size", type=int, default=250)
    args = parser.parse_args()
    if not 20 <= args.batch_size <= 1000:
        parser.error("--batch-size must be between 20 and 1000")
    if args.out.exists():
        parser.error("--out must be a new directory")
    lock = acquire(args.cache, args.offline, args.include_wordstudy)
    j = list(profile(args.cache, "cefr-j-1.5"))
    o = list(profile(args.cache, "octanove-1.0"))
    profiles = {(key(row.word), row.level, row.pos) for row in j}
    streams = {"cefr-j-1.5": j, "octanove-1.0": o, "englishcue": englishcue(args.cache),
               "word-atlas": word_atlas(args.cache), "wortuniversum": wortuniversum(args.cache, profiles),
               "openjam": openjam(args.cache)}
    if args.include_wordstudy:
        streams["wordstudy-a1-a2"] = wordstudy(args.cache)
    independent, inflected, options = wordnet_options(args.cache)
    report, selected, grouped = inventory(streams, load_baseline(), independent, inflected, options)
    report["openjam_frequency_rule_verified"] = report["sources"]["openjam"]["rows"]
    report["openjam_translation_dump_languages"] = dict(collections.Counter(
        values[2] for table, values in sql_rows(args.cache / "openjam-fa.sql") if table == "sense_translations"
    ))
    args.out.mkdir(parents=True)
    report["review_batches"] = write_review_queues(args.out, selected, grouped, options, lock, args.batch_size)
    report["bilingual_options_license"] = {
        "english": "Princeton WordNet 3.0 license", "portuguese": "OpenWN-PT snapshot in OMW 1.4 (CC BY-SA 3.0 per bundled notice)",
        "files": [lock["wordnet.zip"], lock["omw.zip"]],
    }
    (args.out / "inventory.json").write_text(json.dumps(report, indent=2, sort_keys=True) + "\n", encoding="utf8")
    (args.out / "sources.lock.json").write_text(json.dumps(lock, indent=2, sort_keys=True) + "\n", encoding="utf8")
    print(f"Audited {len(selected)} candidates in {len(report['review_batches'])} pending batches")


if __name__ == "__main__":
    main()

