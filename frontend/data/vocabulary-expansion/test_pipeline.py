import unittest
from dataclasses import replace
from pathlib import Path
from tempfile import TemporaryDirectory

from build_milestone import exact_total, legacy_plan

from pipeline import Candidate, classify_exclusion, inventory, verify_file, sql_rows, wordstudy
from review_catalog import export_queues, validate_review


class InventoryTests(unittest.TestCase):
    def test_excludes_baseline_phrases_unlabeled_and_inflection_only_entries(self):
        row = Candidate("walk", "A1", "verb", "cefr-j-1.5", "3")
        self.assertEqual(classify_exclusion(row, {"walk": {}}, set(), {}), "already-in-catalog")
        self.assertTrue(classify_exclusion(replace(row, word="a phrase"), {}, set(), {}))
        self.assertTrue(classify_exclusion(replace(row, level=""), {}, set(), {}))
        inflected = replace(row, word="walked")
        self.assertEqual(classify_exclusion(inflected, {}, {"walk"}, {"walked": {"walk"}}), "wordnet-inflection")
        self.assertEqual(classify_exclusion(inflected, {}, {"walked"}, {"walked": {"walk"}}), "")

    def test_dedup_and_source_evidence_priority(self):
        row = Candidate("walk", "A1", "verb", "cefr-j-1.5", "3")
        guessed = replace(row, source="openjam", level="B1", confidence="estimated-low")
        report, picks, groups = inventory(
            {"cefr-j-1.5": [row, row], "openjam": [guessed]}, {}, set(), {}, collections_options(),
        )
        self.assertEqual(report["unique_proposals"], 1)
        self.assertEqual(report["cross_source_conflicts"], 1)
        self.assertEqual(picks["walk"].level, "A1")
        self.assertEqual(len(groups["walk"]), 3)
        self.assertEqual(report["source_backed_coverage"]["A1"]["gap_after_candidates"], 1999)

    def test_sql_is_parsed_only_as_data_and_hash_is_checked(self):
        with TemporaryDirectory() as folder:
            path = Path(folder) / "fixture.sql"
            path.write_text("INSERT INTO words (a,b,c) VALUES\n ('don''t',NULL,8)\nON CONFLICT DO NOTHING;\n")
            self.assertEqual(list(sql_rows(path)), [("words", ["don't", None, 8])])
            self.assertFalse(verify_file(path, "invalid"))

    def test_wordstudy_uses_estimated_levels_and_csv_line_attribution(self):
        with TemporaryDirectory() as folder:
            cache = Path(folder)
            (cache / "wordstudy-a1-a2.csv").write_text(
                "# WordStudy A1–A2 English word list\nword,cefr_level,definition\ncat,A1,a pet\n", encoding="utf8"
            )
            row, = wordstudy(cache)
            self.assertEqual((row.word, row.confidence, row.source_id, row.pos), ("cat", "estimated-low", "3", ""))


def collections_options():
    from collections import defaultdict
    return defaultdict(list)


class ReviewTests(unittest.TestCase):
    def setUp(self):
        self.record = {
            "word": "walk", "level": "A1", "pos": "verb", "definition": "To move on foot.",
            "meaning_pt_br": "andar", "example": "We walk to work every day.", "example_word_form": "walk",
            "reviewer": "editor", "sense_notes": "Moving on foot.",
            "classification": {"source": "cefr-j-1.5", "confidence": "source-listed"},
            "content_sources": dict.fromkeys(("definition", "meaning_pt_br", "example"), "guessword-editorial"),
        }
        self.queue = {"walk": {"sources": [{"source": "cefr-j-1.5", "level": "A1", "pos": "verb",
                                           "confidence": "source-listed"}], "bilingual_sense_options": []}}

    def test_records_approval_and_rejects_duplicate_incomplete_or_unbacked_release(self):
        self.assertEqual(validate_review([self.record], self.queue, {})["counts"]["A1"], 1)
        for decisions, existing, complete in (
            ([self.record], {"walk": {"level": "A1"}}, False),
            ([self.record], {}, True),
            ([{**self.record, "level": "B1"}], {}, False),
            ([{**self.record, "meaning_pt_br": ""}], {}, False),
            ([{**self.record, "example_word_form": "ran"}], {}, False),
        ):
            with self.assertRaises(ValueError):
                validate_review(decisions, self.queue, existing, complete)

    def test_requires_rationale_and_evidence_for_estimates(self):
        estimate = {"source": "guessword-editorial", "confidence": "estimated-medium"}
        with self.assertRaises(ValueError):
            validate_review([{**self.record, "classification": estimate}], self.queue, {})
        estimate.update(rationale="Reviewed learner use in a familiar context.", supporting_sources=["cefr-j-1.5"])
        self.assertEqual(validate_review([{**self.record, "classification": estimate}], self.queue, {})["approved_new"], 1)

    def test_rejected_and_held_decisions_do_not_count_as_approved(self):
        claim = self.queue["walk"]["sources"][0]
        attribution = {"source_id": "3", "attribution": "Test publisher", "license": "Test license", "url": "https://example.org"}
        claim.update(attribution)
        row = {**self.record, "status": "rejected", "attribution": attribution, "reason": "duplicate-spelling"}
        result = validate_review([row], self.queue, {})
        self.assertEqual(result["gaps"]["A1"], 2000)
        self.assertEqual(result["reasons"]["rejected"], {"duplicate-spelling": 1})
        with self.assertRaisesRegex(ValueError, "attribution"):
            validate_review([{**row, "attribution": {}}], self.queue, {})

    def test_advanced_low_confidence_stays_out_of_active_queue(self):
        queue = {"walk": {**self.queue["walk"], "word": "walk", "proposed_level": "C2", "confidence": "estimated-low"}}
        with TemporaryDirectory() as folder:
            out = Path(folder) / "queues"
            report = {}
            export_queues(out, queue, [], report)
            self.assertEqual(report["quarantine"]["C2"], 1)
            self.assertEqual(report["pending"]["C2"], 0)
            self.assertTrue((out / "quarantine-C2.jsonl").is_file())
        estimate = {"source": "guessword-editorial", "confidence": "estimated-low"}
        with self.assertRaisesRegex(ValueError, "low-confidence"):
            validate_review([{**self.record, "level": "C2", "classification": estimate}], queue, {})


class MilestoneTests(unittest.TestCase):
    def setUp(self):
        words = ("chair", "parrot", "chimney", "inspector", "adversary", "antithesis")
        self.rows = [
            {
                "headword": word, "word_key": word, "pos": "noun", "level": level,
                "meaning_pt_br": "glosa", "definition": "A fixture definition.",
                "example": f"We talked about the {word}.", "example_word_form": word,
                "classification": {"source": "fixture", "confidence": "source-listed"},
                "attribution": dict.fromkeys(("attribution", "license", "source_id", "url"), "fixture"),
            }
            for level, word in zip(("A1", "A2", "B1", "B2", "C1", "C2"), words)
        ]

    def test_total_is_exact_and_every_level_is_represented(self):
        self.assertEqual(sum(exact_total(self.rows, 6).values()), 6)
        for target in (5, 7):
            with self.assertRaisesRegex(ValueError, "Expected exactly"):
                exact_total(self.rows, target)

    def test_normalized_headword_controls_dedup_even_if_storage_key_differs(self):
        self.rows[-1].update(headword=" CHAIR ", word_key="chairs")
        with self.assertRaisesRegex(ValueError, "Duplicate"):
            exact_total(self.rows, 6)

    def test_missing_meaning_and_low_confidence_are_rejected(self):
        self.rows[-1]["meaning_pt_br"] = ""
        with self.assertRaisesRegex(ValueError, "empty content"):
            exact_total(self.rows, 6)
        self.rows[-1]["classification"]["confidence"] = "estimated-low"
        with self.assertRaisesRegex(ValueError, "insufficient classification"):
            exact_total(self.rows, 6)

    def test_conflicting_legacy_decisions_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "Repeated legacy decision"):
            legacy_plan({"A1": {"one": "chair"}, "A2": {"two": "chair"}})


if __name__ == "__main__":
    unittest.main()

