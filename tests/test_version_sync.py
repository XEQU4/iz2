"""The release version lives in frontend/package.json; pyproject.toml must mirror it."""
import json
import tomllib
from pathlib import Path

from django.test import SimpleTestCase

ROOT = Path(__file__).resolve().parent.parent


class ReleaseVersionTests(SimpleTestCase):
    def test_pyproject_mirrors_the_frontend_package_version(self):
        package = json.loads((ROOT / 'frontend' / 'package.json').read_text(encoding='utf-8'))
        project = tomllib.loads((ROOT / 'pyproject.toml').read_text(encoding='utf-8'))
        self.assertEqual(project['project']['version'], package['version'])

    def test_package_lock_matches_the_package_version(self):
        package = json.loads((ROOT / 'frontend' / 'package.json').read_text(encoding='utf-8'))
        lock = json.loads((ROOT / 'frontend' / 'package-lock.json').read_text(encoding='utf-8'))
        self.assertEqual(lock['version'], package['version'])
        self.assertEqual(lock['packages']['']['version'], package['version'])
