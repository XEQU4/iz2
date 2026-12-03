"""Run research unit tests; skip checks of private, Git-ignored artifacts when absent.

The frozen test files are part of hashed provenance and must not be edited, so the
skip is applied here. Local runs with the private snapshots behave exactly like
``python -m unittest discover -s research/tests``.

Usage: python -B research/tools/run_tests.py
"""
from pathlib import Path
import sys
import unittest

sys.dont_write_bytecode = True
RESEARCH = Path(__file__).resolve().parents[1]
TESTS = RESEARCH / 'tests'

# Test id suffix -> private file under research/ that the test reads.
PRIVATE = {
    'test_r2.PipelineTests.test_frozen_snapshot_and_R1_canonical':
        'artifacts/raw/r1-20261019T102140Z-3d2535f2/manifest.json',
    'test_r2.PipelineTests.test_existing_completed_run_cannot_be_overwritten':
        'results/m0-20261019T102346Z-39bab065/manifest.json',
    'test_r3.R3Tests.test_parent_freeze_and_archived_protocol':
        'reports/protocol_freeze_r2_v2.json',
}


def flatten(suite):
    for item in suite:
        if isinstance(item, unittest.TestSuite):
            yield from flatten(item)
        else:
            yield item


def guarded(suite):
    result = unittest.TestSuite()
    for test in flatten(suite):
        required = PRIVATE.get(test.id())
        if required and not (RESEARCH / required).is_file():
            reason = 'private research artifact is not present in this checkout'
            setattr(test, test._testMethodName, unittest.skip(reason)(getattr(test, test._testMethodName)))
        result.addTest(test)
    return result


def main():
    suite = unittest.defaultTestLoader.discover(str(TESTS), top_level_dir=str(TESTS))
    outcome = unittest.TextTestRunner(verbosity=1).run(guarded(suite))
    return 0 if outcome.wasSuccessful() else 1


if __name__ == '__main__':
    raise SystemExit(main())
