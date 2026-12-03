"""Boundary checks for the separate exact comparison instrument."""
import copy
import unittest
from compare_r4 import exact, unique


class ComparisonBoundaries(unittest.TestCase):
    def test_small_float_difference_is_not_tolerated(self):
        self.assertFalse(exact({'metric': 0.5}, {'metric': 0.5000000000000001}))

    def test_null_is_not_zero(self):
        self.assertFalse(exact({'value': None}, {'value': 0}))

    def test_null_reason_and_denominator_are_not_dropped(self):
        a = {'value': None, 'denominator': 0, 'undefined_reason': 'empty_pair_union'}
        for field, value in [('denominator', 1), ('undefined_reason', 'empty_reference_pairs')]:
            b = copy.deepcopy(a)
            b[field] = value
            self.assertFalse(exact(a, b))

    def test_dictionary_order_does_not_change_result(self):
        self.assertTrue(exact({'a': [1, 2], 'b': None}, {'b': None, 'a': [1, 2]}))

    def test_isolates_cannot_disappear(self):
        self.assertFalse(exact([[1, 2], [3]], [[1, 2]]))

    def test_duplicate_or_missing_evaluations_remain_visible(self):
        with self.assertRaises(ValueError):
            unique([{'id': 'same'}, {'id': 'same'}], 'id')
        a = unique([{'id': 'first'}, {'id': 'second'}], 'id')
        b = unique([{'id': 'first'}], 'id')
        self.assertEqual(len(a.keys() - b.keys()), 1)


if __name__ == '__main__':
    unittest.main()
