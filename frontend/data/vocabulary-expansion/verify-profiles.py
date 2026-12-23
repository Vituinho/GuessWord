"""Check source-listed headwords against the two pinned upstream CSV files."""

import argparse
import csv
import hashlib
import json
from pathlib import Path


PROFILES = {
    "cefr-j-1.5": (
        "cefrj-vocabulary-profile-1.5.csv",
        "b0dd3c635f1c9a4fdf1490c7e5b7c48e8bbe55b652ad0c9860a95f98e10ae498",
    ),
    "octanove-1.0": (
        "octanove-vocabulary-profile-c1c2-1.0.csv",
        "18c33a407f2f89f7b8de9671c6d45fe3ea0bce45e7d2d7dcaab48d73e0f7b380",
    ),
}


def read_profile(directory, filename, fingerprint):
    path = directory / filename
    if hashlib.sha256(path.read_bytes()).hexdigest() != fingerprint:
        raise SystemExit(f"Unexpected upstream version: {filename}")
    with path.open(encoding="utf-8-sig", newline="") as file:
        return {(r["headword"], r["pos"], r["CEFR"]) for r in csv.DictReader(file)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("profiles", type=Path, help="Directory containing both upstream CSVs")
    args = parser.parse_args()
    profiles = {
        source: read_profile(args.profiles, *details)
        for source, details in PROFILES.items()
    }
    for batch in sorted(Path(__file__).parent.glob("batch-*.json")):
        checked = 0
        for entry in json.loads(batch.read_text(encoding="utf-8")):
            classification = entry["classification"]
            if classification["confidence"] != "source-listed":
                continue
            key = (entry["word"], entry["part_of_speech"], entry["level"])
            if key not in profiles.get(classification["source"], set()):
                raise SystemExit(f"{batch.name}: source tuple missing for {entry['word']}")
            checked += 1
        print(f"{batch.name}: {checked} classifications matched")


if __name__ == "__main__":
    main()
