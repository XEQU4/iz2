"""Deployment-only checks for shared authentication and trusted TLS forwarding."""
from django.conf import settings
from django.core.checks import register, Tags, Warning


@register(Tags.security, deploy=True)
def authentication_deployment_checks(app_configs, **kwargs):
    messages = []
    if not settings.AUTH_THROTTLE_REDIS_URL:
        messages.append(Warning(
            'Authentication limits are process-local without AUTH_THROTTLE_REDIS_URL.',
            hint='Configure the shared Redis limiter before serving public requests.', id='iz2.W001'))
    if settings.SECURE_PROXY_SSL_HEADER and not settings.AUTH_TRUSTED_PROXY_CIDRS:
        messages.append(Warning(
            'Forwarded TLS headers are ignored without AUTH_TRUSTED_PROXY_CIDRS.',
            hint='Allow only the address of the reverse proxy that overwrites the forwarding headers.',
            id='iz2.W002'))
    if settings.EMAIL_BACKEND.endswith('console.EmailBackend'):
        messages.append(Warning(
            'Account email goes to the process log: confirmation and password-reset links '
            'would be readable by anyone with log access.',
            hint='Set EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD before opening registration.',
            id='iz2.W005'))
    return messages


@register(Tags.compatibility)
def email_checks(app_configs, **kwargs):
    # Mail falls back to files when SMTP is incomplete; say so at startup.
    if settings.EMAIL_BACKEND.endswith('filebased.EmailBackend') and not settings.EMAIL_SMTP_CONFIGURED:
        return [Warning(
            'Email is not configured: confirmation and password-reset messages are written to '
            f'{settings.EMAIL_FILE_PATH} instead of being sent.',
            hint='Set EMAIL_HOST, EMAIL_HOST_USER and EMAIL_HOST_PASSWORD in .env '
                 '(Gmail: smtp.gmail.com, port 587, TLS, an app password).',
            id='iz2.W003')]
    if not settings.DEBUG and not settings.SITE_URL:
        return [Warning('SITE_URL is not set: email links use the host of each request.',
                        hint='Set SITE_URL in .env (https://<domain> on a server).', id='iz2.W004')]
    return []
