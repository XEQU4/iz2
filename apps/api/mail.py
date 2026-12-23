"""Account email in English, Russian or Kazakh: a plain-text body and a matching simple HTML part.

Sending never raises into a request: a failure (or missing SMTP settings) is logged
with a clear reason and no address, link or secret, and the caller answers as usual.
"""
import logging

from django.conf import settings
from django.core.mail import EmailMultiAlternatives
from django.utils.html import escape

log = logging.getLogger('iz2.mail')
# Languages a visitor can choose; without a choice a message goes out in DEFAULT_LANGUAGES.
LANGUAGES = ('en', 'ru', 'kk')
DEFAULT_LANGUAGES = ('en', 'ru')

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
        'kk': {
            'subject': 'IZ2 поштаңызды растаңыз',
            'lines': ['Сәлеметсіз бе, {username}!', 'IZ2 аккаунтыңыз дайын, сіз жүйеге кірдіңіз. '
                      'Бұл электрондық пошта мекенжайы сізге тиесілі екенін растаңыз:'],
            'button': 'Поштаны растау',
            'after': ['Сілтеме {days} күн жарамды. Егер сіз IZ2 аккаунтын жасамаған болсаңыз, бұл хатты елемеңіз.'],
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
        'kk': {
            'subject': 'Біреу сіздің поштаңызбен тіркелуге әрекет жасады',
            'lines': ['Біреу осы электрондық пошта мекенжайымен жаңа IZ2 аккаунтын жасауға әрекет жасады. '
                      'Аккаунт жасалмады.',
                      'Егер бұл сіз болсаңыз, бұрыннан бар аккаунтыңызбен кіріңіз немесе құпиясөзді қалпына келтіріңіз:'],
            'button': 'Құпиясөзді қалпына келтіру',
            'after': ['Егер бұл сіз болмасаңыз, бұл хатты елемеңіз.'],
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
        'kk': {
            'subject': 'IZ2 құпиясөзін қалпына келтіру',
            'lines': ['Сәлеметсіз бе, {username}!', 'IZ2 аккаунтыңыздың құпиясөзін қалпына келтіру сұралды. '
                      'Жаңа құпиясөз орнату үшін мына сілтемені ашыңыз:'],
            'button': 'Жаңа құпиясөз орнату',
            'after': ['Сілтеме бір рет қана жарамды және {minutes} минуттан кейін күшін жояды. '
                      'Егер сіз мұны сұрамаған болсаңыз, хатты елемеңіз: құпиясөзіңіз өзгермейді.'],
        },
    },
}
FOOTER = {'en': 'IZ2 · relationship review for Kazakhstan public procurement',
          'ru': 'IZ2 · анализ связей в госзакупках Казахстана',
          'kk': 'IZ2 · Қазақстанның мемлекеттік сатып алуларындағы байланыстарды талдау'}


def request_language(request):
    """The interface language the visitor chose, sent with the form; None when not chosen.

    Without an explicit choice the message goes out in English and Russian together, as before.
    """
    data = getattr(request, 'data', None)
    chosen = data.get('language') if hasattr(data, 'get') else None
    return chosen if chosen in LANGUAGES else None


# Site palette: graphite text, white card, the workspace's blue accent for the action.
# The button is a light blue with dark text and a darker blue border: it stays readable
# on a white card and when dark-mode clients (Gmail) darken the card around it.
BUTTON = ('<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:22px 0">'
          '<tr><td bgcolor="#8aabd6" style="background:#8aabd6;border:1px solid #4f78ad;border-radius:8px">'
          '<a href="{link}" style="display:inline-block;padding:12px 20px;font-size:15px;font-weight:600;'
          'color:#0b0d10;text-decoration:none;border-radius:8px">{label}</a></td></tr></table>')
PARAGRAPH = '<p style="margin:0 0 14px;color:{color};font-size:15px;line-height:1.6">{text}</p>'


def _section(text, link, values):
    lines = [line.format(**values) for line in text['lines']]
    after = [line.format(**values) for line in text['after']]
    plain = '\n\n'.join([*lines, link, *after])
    html = (''.join(PARAGRAPH.format(color='#2b2f36', text=escape(line)) for line in lines)
            + BUTTON.format(link=escape(link), label=escape(text['button']))
            + f'<p style="margin:0 0 14px;color:#4b515b;font-size:13px;line-height:1.6;word-break:break-all">'
              f'{escape(link)}</p>'
            + ''.join(PARAGRAPH.format(color='#4b515b', text=escape(line)) for line in after))
    return plain, html


def render(kind, language, link, **values):
    """Subject, plain text and HTML in one language, or English then Russian when None."""
    languages = [language] if language in LANGUAGES else list(DEFAULT_LANGUAGES)
    parts = [_section(MESSAGES[kind][code], link, values) for code in languages]
    subject = ' / '.join(MESSAGES[kind][code]['subject'] for code in languages)
    footer = ' · '.join(FOOTER[code] for code in languages)
    plain = '\n\n— — —\n\n'.join(plain for plain, _ in parts) + '\n\n—\n' + footer + '\n'
    divider = '<hr style="border:0;border-top:1px solid #d9dbe0;margin:26px 0">'
    html = (
        '<!doctype html><html><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width,initial-scale=1"></head>'
        '<body style="margin:0;background:#f4f4f1;padding:32px 12px;'
        'font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif">'
        '<table role="presentation" width="100%" style="max-width:520px;margin:0 auto;background:#ffffff;'
        'border:1px solid #d9dbe0;border-radius:14px"><tr><td style="padding:28px">'
        '<p style="margin:0 0 20px;font-size:22px;font-weight:700;color:#101113">IZ<sup style="color:#4f78ad">2</sup></p>'
        + divider.join(html for _, html in parts)
        + f'</td></tr></table><p style="text-align:center;color:#6b717b;font-size:12px;margin:16px 0 0">'
          f'{escape(footer)}</p></body></html>')
    return subject, plain, html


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
