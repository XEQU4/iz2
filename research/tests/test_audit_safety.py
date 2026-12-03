"""Offline safety checks with invented configuration, without opening a database."""
import importlib.util
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

RESEARCH = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location('audit_r0', RESEARCH / 'scripts/audit_r0.py')
audit = importlib.util.module_from_spec(spec)
spec.loader.exec_module(audit)


class AuditSafetyTests(unittest.TestCase):
    def config(self, text):
        folder = audit.safe_path('tmp/tests')
        folder.mkdir(parents=True, exist_ok=True)
        with tempfile.TemporaryDirectory(dir=folder) as tmp:
            path = Path(tmp) / '.env'
            path.write_text(text, encoding='utf-8')
            return audit.read_config(path)

    def base(self):
        return {'DB_NAME': 'fixture', 'DB_USER': 'fixture', 'DB_PASSWORD': 'fixture-only', 'DB_HOST': '127.0.0.1'}

    def test_literal_quotes_and_unrelated_fields(self):
        self.assertEqual(self.config('DB_NAME="fixture" # comment\nUNRELATED=ignored'), {'DB_NAME': 'fixture'})

    def test_duplicate_database_key_rejected(self):
        with self.assertRaises(ValueError):
            self.config('DB_HOST=localhost\nDB_HOST=localhost')

    def test_expansion_rejected(self):
        with self.assertRaises(ValueError):
            self.config('DB_PASSWORD=${SECRET}')

    def test_remote_target_rejected(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(ValueError):
            audit.connection_env({**self.base(), 'DB_HOST': 'remote.invalid'})

    def test_incomplete_credentials_rejected(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(ValueError):
            audit.connection_env({**self.base(), 'DB_PASSWORD': ''})

    def test_connection_string_rejected(self):
        with patch.dict(os.environ, {}, clear=True), self.assertRaises(ValueError):
            audit.connection_env({**self.base(), 'DB_NAME': 'host=remote.invalid'})

    def test_environment_precedence_and_libpq_defaults(self):
        with patch.dict(os.environ, {'DB_NAME': 'environment_fixture', 'PGSERVICE': 'unsafe', 'PGOPTIONS': '-c default_transaction_read_only=off'}, clear=True):
            env = audit.connection_env(self.base())
        self.assertEqual(env['PGDATABASE'], 'environment_fixture')
        self.assertNotIn('PGSERVICE', env)
        self.assertIn('default_transaction_read_only=on', env['PGOPTIONS'])
        self.assertIn('statement_timeout=15000', env['PGOPTIONS'])

    def test_pg_name_precedence(self):
        with patch.dict(os.environ, {}, clear=True):
            env = audit.connection_env({**self.base(), 'PGDATABASE': 'pg_fixture'})
        self.assertEqual(env['PGDATABASE'], 'pg_fixture')

    def test_path_traversal_rejected(self):
        with self.assertRaises(ValueError):
            audit.safe_path('../outside.json')

    def test_path_inside_research(self):
        self.assertEqual(audit.safe_path('artifacts/example.json'), RESEARCH / 'artifacts/example.json')


if __name__ == '__main__':
    unittest.main()
