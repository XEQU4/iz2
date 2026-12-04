"""Blinded model-review sheet: grouping, blinding, failures and scoring."""
import unittest

from scripts.model_review_sheet import build, render, score


def entry(item, paragraph, check='Check it.'):
    return {'item': item, 'findings': [{'id': 'f1', 'title': 'Shared address', 'points': 2}],
            'paragraphs': [{'finding_id': 'f1', 'text': paragraph}],
            'checks': [{'finding_id': 'f1', 'text': check}]}


def texts(model, *items):
    return {'model': model, 'resolved_model_digest': None, 'set_sha256': 'abc', 'items': list(items)}


class ReviewSheetTests(unittest.TestCase):
    def setUp(self):
        self.texts = [texts('m1', entry(1, 'Same <b>.'), entry(2, 'One.')),
                      texts('m2', entry(1, 'Same <b>.'), entry(2, 'Two.')),
                      texts('m3', entry(1, 'Same <b>.'))]

    def test_identical_selections_are_one_candidate_and_failures_are_counted(self):
        items, key, models = build(self.texts, seed=1)
        self.assertEqual(models, ['m1', 'm2', 'm3'])
        self.assertEqual(len(items[0]['candidates']), 1)
        self.assertEqual(key['1:A'], ['m1', 'm2', 'm3'])
        self.assertEqual(len(items[1]['candidates']), 2)
        self.assertEqual(items[1]['failed_models'], 1)
        self.assertEqual(key['2:failed'], ['m3'])
        # Blinding is seeded: the same seed gives the same labels.
        self.assertEqual(build(self.texts, seed=1)[1], key)
        page = render(items, models)
        self.assertIn('Same &lt;b&gt;.', page)
        self.assertNotIn('m1', page)

    def test_mixed_sets_and_duplicate_models_are_refused(self):
        with self.assertRaises(SystemExit):
            build([texts('m1'), {**texts('m2'), 'set_sha256': 'other'}], seed=1)
        with self.assertRaises(SystemExit):
            build([texts('m1'), texts('m1')], seed=1)

    def test_score_credits_shared_candidates_and_keeps_blanks_out(self):
        _, key, _ = build(self.texts, seed=1)
        two = {label: owners for label, owners in key.items() if label.startswith('2:') and ':failed' not in label}
        m1_label = next(label for label, owners in two.items() if owners == ['m1']).split(':')[1]
        m2_label = next(label for label, owners in two.items() if owners == ['m2']).split(':')[1]
        labels = [
            {'item': '1', 'candidate': 'A', 'focus': '2', 'checks': '2', 'readability': '1',
             'faithfulness_issue': '', 'overall': '4', 'note': ''},
            {'item': '2', 'candidate': m1_label, 'focus': '0', 'checks': '', 'readability': '2',
             'faithfulness_issue': 'yes', 'overall': '2', 'note': ''},
            {'item': '2', 'candidate': m2_label, 'focus': '', 'checks': '', 'readability': '',
             'faithfulness_issue': '', 'overall': '', 'note': 'not scored'},
        ]
        result = score(labels, key)['models']
        self.assertEqual(result['m1']['focus'], {'mean': 1, 'n': 2})
        self.assertEqual(result['m1']['checks'], {'mean': 2, 'n': 1})
        self.assertEqual(result['m1']['faithfulness_issues'], 1)
        self.assertEqual(result['m2']['scored_items'], 1)
        self.assertEqual(result['m3']['failed_items'], 1)
        self.assertEqual(result['m3']['overall'], {'mean': 4, 'n': 1})
        with self.assertRaises(SystemExit):
            score([{**labels[0], 'focus': '3'}], key)
        with self.assertRaises(SystemExit):
            score([{**labels[0], 'candidate': 'Z'}], key)
