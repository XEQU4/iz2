from django.apps import AppConfig


class ApiConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.api'

    def ready(self):
        from . import checks  # noqa: F401
        from . import sessions  # noqa: F401  (records the device on sign-in)
