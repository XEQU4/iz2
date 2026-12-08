"""Offline Django tests: no dotenv, no production DB, Redis, or file logging."""

import os
from unittest.mock import patch

with patch.dict(os.environ, {
    "DJANGO_LOAD_DOTENV": "false",
    "SECRET_KEY": "offline-tests-only-key-never-use-in-deployment-0123456789",
    "GPG_DISABLE_LOGGING_INIT": "true",
}, clear=True):
    from .settings import *  # noqa: F403

DATABASES = {"default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}}
ADMIN_PATH = "admin"  # tests address the admin at its historical path
EMAIL_BACKEND = "django.core.mail.backends.locmem.EmailBackend"
GPG_DISABLE_LOGGING_INIT = True
ALLOWED_HOSTS = ["testserver", "localhost", "127.0.0.1"]
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
CELERY_BROKER_URL = "memory://"
CELERY_RESULT_BACKEND = "cache+memory://"
CELERY_TASK_ALWAYS_EAGER = True
CELERY_TASK_EAGER_PROPAGATES = True
ENABLE_SCHEDULED_IMPORT = False
CELERY_BEAT_SCHEDULE = {}
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.InMemoryStorage"},
    "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
}
LOGGING_CONFIG = "logging.config.dictConfig"
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "handlers": {"null": {"class": "logging.NullHandler"}},
    "root": {"handlers": ["null"], "level": "WARNING"},
}
# Per-account and per-address API quotas are tested with their own low rates;
# elsewhere they stay out of the way (SQLite reuses ids, so keys repeat across tests).
REST_FRAMEWORK = {**REST_FRAMEWORK, "DEFAULT_THROTTLE_RATES": {  # noqa: F405
    **REST_FRAMEWORK["DEFAULT_THROTTLE_RATES"],  # noqa: F405
    "api_data": "100000/min", "api_search": "100000/min", "api_anon": "100000/min"}}


# Email links start with the test client host, as request-built links did.
SITE_URL = "http://testserver"
