"""Account email in English or Russian: a plain-text body and a matching simple HTML part.

Sending never raises into a request: a failure (or missing SMTP settings) is logged
with a clear reason and no address, link or secret, and the caller answers as usual.
"""
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils.html import escape

log = logging.getLogger('iz2.mail')
LANGUAGES = ('en', 'ru')

MESSAGES = {
    'confirm': {
        'en': {
            'subject': 'Confirm your IZ2 email',
            'lines': ['Hello {username},', 'Your IZ2 account is ready and you are signed in. '
                      'Confirm that this email address belongs to you:'],
            'button': 'Confirm email',
            'after': ['The link works for {days} days. If you did not create an IZ2 account, ignore this message.'],
        },
        'ru': {
            'subject': 'Подтвердите почту в IZ2',
            'lines': ['Здравствуйте, {username}!', 'Аккаунт IZ2 создан, вы уже вошли. '
                      'Подтвердите, что этот адрес принадлежит вам:'],
            'button': 'Подтвердить почту',
            'after': ['Ссылка действует {days} дн. Если вы не создавали аккаунт в IZ2, просто проигнорируйте письмо.'],
        },
    },
    'address_in_use': {
        'en': {
            'subject': 'Someone tried to register with your email',
            'lines': ['Someone tried to create a new IZ2 account with this email address. No account was created.',
                      'If it was you, sign in with your existing account or reset your password:'],
            'button': 'Reset password',
            'after': ['If it was not you, ignore this message.'],
        },
        'ru': {
            'subject': 'Кто-то пытался зарегистрироваться с вашей почтой',
            'lines': ['Кто-то пытался создать новый аккаунт IZ2 с этим адресом. Аккаунт не создан.',
                      'Если это были вы, войдите в существующий аккаунт или сбросьте пароль:'],
            'button': 'Сбросить пароль',
            'after': ['Если это были не вы, просто проигнорируйте письмо.'],
        },
    },
    'reset': {
        'en': {
            'subject': 'Reset your IZ2 password',
            'lines': ['Hello {username},', 'Someone asked to reset the password of your IZ2 account. '
                      'To choose a new password, open this link:'],
            'button': 'Choose a new password',
            'after': ['The link works once and expires in {minutes} minutes. '
                      'If you did not ask for this, ignore this message; your password stays the same.'],
        },
        'ru': {
            'subject': 'Сброс пароля IZ2',
            'lines': ['Здравствуйте, {username}!', 'Поступил запрос на сброс пароля вашего аккаунта IZ2. '
                      'Чтобы задать новый пароль, откройте ссылку:'],
            'button': 'Задать новый пароль',
            'after': ['Ссылка одноразовая и действует {minutes} мин. '
                      'Если вы не запрашивали сброс, проигнорируйте письмо: пароль не изменится.'],
        },
    },
}
FOOTER = {'en': 'IZ2 · relationship review for Kazakhstan public procurement',
          'ru': 'IZ2 · анализ связей в госзакупках Казахстана'}


def request_language(request):
    """The interface language sent with the form, else the browser's preference."""
    data = getattr(request, 'data', None)
    chosen = data.get('language') if hasattr(data, 'get') else None
    if chosen in LANGUAGES:
        return chosen
    accept = request.META.get('HTTP_ACCEPT_LANGUAGE', '').lower()
    return 'ru' if accept.startswith(('ru', 'kk')) else 'en'


def render(kind, language, link, **values):
    text = MESSAGES[kind][language if language in LANGUAGES else 'en']
    lines = [line.format(**values) for line in text['lines']]
    after = [line.format(**values) for line in text['after']]
    plain = '\n\n'.join([*lines, link, *after, '—\n' + FOOTER[language]]) + '\n'
    paragraph = '<p style="margin:0 0 14px;color:#2b2f36;font-size:15px;line-height:1.6">{}</p>'
    html = (
        '<!doctype html><html><body style="margin:0;background:#f4f4f1;padding:32px 12px;'
        'font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">'
        '<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;'
        'border:1px solid #d9dbe0;border-radius:14px"><tr><td style="padding:28px">'
        '<p style="margin:0 0 20px;font-size:22px;font-weight:700;color:#101113">IZ<sup style="color:#2f5f9e">2</sup></p>'
        + ''.join(paragraph.format(escape(line)) for line in lines)
        + f'<p style="margin:22px 0"><a href="{escape(link)}" style="display:inline-block;background:#101113;'
          f'color:#ffffff;text-decoration:none;padding:11px 18px;border-radius:8px;font-size:15px">'
          f'{escape(text["button"])}</a></p>'
        + f'<p style="margin:0 0 14px;color:#4b515b;font-size:13px;line-height:1.6;word-break:break-all">{escape(link)}</p>'
        + ''.join(paragraph.format(escape(line)).replace('#2b2f36', '#4b515b') for line in after)
        + f'</td></tr></table><p style="text-align:center;color:#6b717b;font-size:12px;margin:16px 0 0">'
          f'{escape(FOOTER[language])}</p></body></html>')
    return text['subject'], plain, html


def send(kind, to, language, link, **values):
    """Send one account message; True when the backend accepted it."""
    if settings.EMAIL_BACKEND.endswith('filebased.EmailBackend') and not settings.EMAIL_SMTP_CONFIGURED:
        log.warning('email_not_configured kind=%s: written to %s; set EMAIL_HOST, EMAIL_HOST_USER and '
                    'EMAIL_HOST_PASSWORD to send it', kind, settings.EMAIL_FILE_PATH)
    subject, plain, html = render(kind, language, link, **values)
    message = EmailMultiAlternatives(subject, plain, settings.DEFAULT_FROM_EMAIL, [to])
    message.attach_alternative(html, 'text/html')
    try:
        message.send(fail_silently=False)
    except Exception as error:  # noqa: BLE001 - logged without the address or link
        log.error('email_send_failed kind=%s reason=%s: check the EMAIL_* settings in .env',
                  kind, type(error).__name__)
        return False
    return True
