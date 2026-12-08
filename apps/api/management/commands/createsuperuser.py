"""createsuperuser that always applies AUTH_PASSWORD_VALIDATORS.

Django's command lets an interactive user answer "y" to bypass the validators
and skips them entirely with --noinput and DJANGO_SUPERUSER_PASSWORD. Here the
bypass prompt always answers no (the password is asked again), and a
non-interactive password is validated before the account is created.
"""
import builtins
import os

from django.contrib.auth import get_user_model
from django.contrib.auth.management.commands import createsuperuser as base
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import CommandError


class Command(base.Command):
    help = base.Command.help + ' Password validators cannot be bypassed.'

    def handle(self, *args, **options):
        if not options['interactive'] and 'DJANGO_SUPERUSER_PASSWORD' in os.environ:
            User = get_user_model()
            username = options.get(User.USERNAME_FIELD) or os.environ.get(
                'DJANGO_SUPERUSER_' + User.USERNAME_FIELD.upper(), '')
            fields = {User.USERNAME_FIELD: username}
            if options.get('email'):
                fields['email'] = options['email']
            try:
                validate_password(os.environ['DJANGO_SUPERUSER_PASSWORD'], User(**fields))
            except ValidationError as error:
                raise CommandError('Password rejected: ' + ' '.join(error.messages)) from None

        def refuse_bypass(prompt=''):
            if prompt.startswith('Bypass password validation'):
                self.stderr.write('Password validation cannot be bypassed; choose another password.')
                return 'n'
            return builtins.input(prompt)

        base.input = refuse_bypass  # the module's bypass prompt looks up `input` here first
        try:
            return super().handle(*args, **options)
        finally:
            del base.input
