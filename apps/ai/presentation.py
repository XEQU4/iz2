"""Readable, evidence-bound documents saved alongside immutable explanation text.

Every prepared statement exists in English and Russian. Both languages are
rendered from the same saved facts and the same model choice (finding IDs and
variant indexes); the Russian text is a fixed catalogue entry, never a machine
translation. A wording without a Russian entry makes the Russian document
unavailable rather than mixing languages.
"""
from collections import Counter
from datetime import date
from decimal import Decimal, InvalidOperation
import re


DOCUMENT_VERSION = 'readable-explanation-5.7'
GROUNDING_POLICY = 'prepared-claims-1'
LANGUAGES = ('en', 'ru')
TITLES = {
    'shared_director': 'Shared director', 'shared_owner': 'Shared owner',
    'mixed_person_roles': 'Ownership and management connection',
    'shared_address': 'Shared address', 'shared_phone': 'Shared phone number',
    'shared_email': 'Shared email address', 'company_arrears': 'Reported company arrears',
    'company_zero_arrears': 'Dated zero-arrears result',
    'stored_contract_summary': 'Available procurement records',
    'restricted_participant': 'Register of unscrupulous participants',
    'shared_customer': 'Common procurement customer',
    'kgd_status_list': 'KGD lists of unreliable taxpayers',
}
TITLES_RU = {
    'shared_director': 'Общий руководитель', 'shared_owner': 'Общий владелец',
    'mixed_person_roles': 'Связь через владение и руководство',
    'shared_address': 'Общий адрес', 'shared_phone': 'Общий номер телефона',
    'shared_email': 'Общий адрес электронной почты', 'company_arrears': 'Задолженность компании по данным КГД',
    'company_zero_arrears': 'Датированный результат без задолженности',
    'stored_contract_summary': 'Доступные записи о закупках',
    'restricted_participant': 'Реестр недобросовестных участников',
    'shared_customer': 'Общий заказчик',
    'kgd_status_list': 'Списки КГД о неблагонадёжных налогоплательщиках',
}
STATUS_LABELS = {'false_enterprise': 'false enterprise', 'registration_invalid': 'registration declared invalid',
                 'reregistration_invalid': 're-registration declared invalid', 'inactive': 'inactive taxpayer',
                 'bankrupt': 'bankrupt'}
STATUS_LABELS_RU = {'false_enterprise': 'лжепредприятие', 'registration_invalid': 'регистрация признана недействительной',
                    'reregistration_invalid': 'перерегистрация признана недействительной',
                    'inactive': 'бездействующий налогоплательщик', 'bankrupt': 'банкрот'}
# Saved analyses store finding limitations in English (rules and graph evidence).
# Each known limitation has one fixed Russian entry; an unknown one makes the
# Russian document unavailable.
LIMITATIONS_RU = {
    'A common customer is ordinary in public procurement; it does not show that the companies competed or coordinated.':
        'Общий заказчик — обычное явление в госзакупках; это не показывает, что компании конкурировали или согласовывали действия.',
    'A register listing concerns the company; it is not a finding about a person or about collusion.':
        'Включение в реестр касается компании; это не вывод о физическом лице или о сговоре.',
    'A shared contact alone does not establish affiliation or a violation.':
        'Общий контакт сам по себе не устанавливает аффилированность или нарушение.',
    'Contracts alone do not establish coordinated bidding.':
        'Одни договоры не устанавливают согласованное участие в торгах.',
    'This retained result does not establish current arrears.':
        'Этот сохранённый результат не устанавливает текущую задолженность.',
    'Unknown legal period boundaries require confirmation.':
        'Неизвестные границы юридического периода требуют подтверждения.',
    'High-frequency contact excluded from group formation.':
        'Часто встречающийся контакт исключён из формирования групп.',
    'The latest source attempt was unsuccessful; the last success is retained.':
        'Последняя попытка обращения к источнику была неудачной; сохранён последний успешный результат.',
    'The latest register search was unsuccessful; the last successful result is retained.':
        'Последний поиск по реестру был неудачным; сохранён последний успешный результат.',
    'A KGD list entry concerns the company as a taxpayer; it is not a finding about a person or about collusion.':
        'Запись в списке КГД касается компании как налогоплательщика; это не вывод о физическом лице или о сговоре.',
    'Bankruptcy is insolvency; it is context for the ability to perform, not misconduct.':
        'Банкротство — это неплатёжеспособность; это контекст способности исполнить договор, а не нарушение.',
    'The latest KGD list search was unsuccessful; the last successful result is retained.':
        'Последний поиск по спискам КГД был неудачным; сохранён последний успешный результат.',
}


class TranslationUnavailable(ValueError):
    """The saved content has a statement without a prepared Russian entry."""


def _check_language(language):
    if language not in LANGUAGES:
        raise ValueError('language_unsupported')


def _pick(language, en, ru):
    return ru if language == 'ru' else en


def _ru_plural(count, one, few, many):
    count = abs(int(count))
    if count % 10 == 1 and count % 100 != 11:
        return one
    if 2 <= count % 10 <= 4 and not 12 <= count % 100 <= 14:
        return few
    return many


def _companies_ru(count, case='nom'):
    """Russian noun after a numeral: '3 компании', 'у 3 компаний', 'в 3 компаниях'."""
    forms = {'nom': ('компания', 'компании', 'компаний'), 'gen': ('компании', 'компаний', 'компаний'),
             'prep': ('компании', 'компаниях', 'компаниях'), 'acc': ('компанию', 'компании', 'компаний')}[case]
    return f'{count} {_ru_plural(count, *forms)}'


def _limitation(text, language):
    if language == 'en':
        return text
    if text not in LIMITATIONS_RU:
        raise TranslationUnavailable('translation_unavailable')
    return LIMITATIONS_RU[text]


def _status_fact(analysis, company_id, language='en'):
    fact = next((item for item in analysis.inputs.get('kgd_status_checks', [])
                 if item['company_id'] == company_id and item['status'] == 'listed'), None)
    if not fact or not fact.get('entries') or not fact.get('checked_on'):
        raise ValueError('grounding_status_check_missing')
    labels = STATUS_LABELS_RU if language == 'ru' else STATUS_LABELS
    try:
        checked = date.fromisoformat(fact['checked_on']).isoformat()
        names = [labels[name] for name in STATUS_LABELS
                 if name in {item['category'] for item in fact['entries']}]
    except (TypeError, ValueError, KeyError):
        raise ValueError('grounding_status_check_invalid') from None
    if not names:
        raise ValueError('grounding_status_check_invalid')
    return fact, checked, ', '.join(names)


def _common_customers(analysis, company_ids):
    """Customers with saved contracts from at least two of the finding's companies."""
    scope, buyers = set(company_ids), {}
    for item in analysis.inputs.get('contracts', []):
        if item.get('customer_bin') and item.get('company_id') in scope:
            buyers.setdefault(item['customer_bin'], set()).add(item['company_id'])
    common = [customer for customer, companies in buyers.items() if len(companies) > 1]
    if not common or set().union(*(buyers[customer] for customer in common)) != scope:
        raise ValueError('grounding_contract_scope_invalid')
    return len(common)


def _register_fact(analysis, company_id, language='en'):
    fact = next((item for item in analysis.inputs.get('restricted_checks', [])
                 if item['company_id'] == company_id and item['status'] == 'listed'), None)
    if not fact or not fact.get('entries') or not fact.get('checked_on'):
        raise ValueError('grounding_register_check_missing')
    try:
        checked = date.fromisoformat(fact['checked_on']).isoformat()
        included = sorted(date.fromisoformat(item['included_at']).isoformat()
                          for item in fact['entries'] if item.get('included_at'))
    except (TypeError, ValueError):
        raise ValueError('grounding_register_check_invalid') from None
    first = included[0] if included else _pick(language, 'not supplied', 'не указано')
    return fact, checked, first, len(fact['entries'])


def _role_period(analysis, finding, language='en'):
    edge_ids = {item['id'] for item in finding['evidence'] if item['kind'] == 'graph_edge'}
    edges = [edge for edge in analysis.inputs['graph']['links'] if edge['id'] in edge_ids]
    if edges and all(edge.get('valid_from') and edge.get('valid_until') for edge in edges):
        try:
            as_of = date.fromisoformat(analysis.inputs['graph_as_of'])
            applicable = all(date.fromisoformat(edge['valid_from']) <= as_of <
                             date.fromisoformat(edge['valid_until']) for edge in edges)
        except (TypeError, ValueError):
            applicable = False
        if applicable:
            return _pick(language, f"Recorded role dates cover {analysis.inputs['graph_as_of']}.",
                         f"Записанные даты ролей охватывают {analysis.inputs['graph_as_of']}.")
        return _pick(language, 'The recorded periods do not confirm simultaneous roles on the evidence date.',
                     'Записанные периоды не подтверждают одновременность ролей на дату сведений.')
    return _pick(language, 'The role dates are incomplete, so simultaneous roles still need confirmation.',
                 'Даты ролей неполные, поэтому одновременность ролей ещё требует подтверждения.')


def wording_variants(analysis, finding, language='en'):
    """Only prepared facts reach the model; company labels are inserted locally."""
    _check_language(language)
    ru = language == 'ru'
    code = finding.get('code', '')
    count = len(finding.get('company_ids', []))
    if code in {'shared_director', 'shared_owner'}:
        role = code.removeprefix('shared_')
        period = _role_period(analysis, finding, language)
        if ru:
            role_ru = {'director': 'руководитель', 'owner': 'владелец'}[role]
            return [f'У {_companies_ru(count, "gen")} указан один и тот же {role_ru}, сопоставленный по проверенному идентификатору. {period}',
                    f'Лицо, сопоставленное по проверенному идентификатору, указано как {role_ru} {_companies_ru(count, "gen")}. {period}']
        return [f'{count} companies list the same {role}, matched by a verified identifier. {period}',
                f'A person matched by a verified identifier is listed as {role} of {count} companies. {period}']
    if code == 'mixed_person_roles':
        if ru:
            return [f'В сохранённых записях одно лицо, сопоставленное по проверенному идентификатору, указано в ролях владельца и руководителя в {_companies_ru(count, "prep")}. Даты ролей нужно проверить по сведениям.',
                    f'У {_companies_ru(count, "gen")} записаны роли владения и руководства, связанные с одним и тем же проверенным лицом. Проверьте записанные даты ролей.']
        return [f'Saved records list one person, matched by a verified identifier, in ownership and management roles across {count} companies. Role dates need checking in the evidence.',
                f'{count} companies have recorded ownership and management roles linked to the same verified person. Check the recorded role dates.']
    if code in {'shared_address', 'shared_phone', 'shared_email'}:
        if ru:
            label = {'shared_address': 'адрес', 'shared_phone': 'номер телефона',
                     'shared_email': 'адрес электронной почты'}[code]
            return [f'У {_companies_ru(count, "gen")} один и тот же записанный {label}.',
                    f'Сохранённые записи показывают совпадающий {label} у {_companies_ru(count, "gen")}.']
        label = {'shared_address': 'address', 'shared_phone': 'phone number', 'shared_email': 'email address'}[code]
        return [f'{count} companies have the same recorded {label}.',
                f'The saved records show a matching {label} for {count} companies.']
    if code in {'company_arrears', 'company_zero_arrears'}:
        fact = next(item for item in analysis.inputs['company_checks'] if item['company_id'] == finding['company_ids'][0])
        values = fact['values']
        dates = ', '.join(values['kgd_reporting_dates']) or _pick(language, 'not supplied', 'не указаны')
        amount = values['kgd_total_arrears']
        if ru:
            return [f'Сохранённый результат КГД показывает совокупную задолженность компании {amount} тенге. Отчётные даты: {dates}.',
                    f'КГД зафиксировал совокупную задолженность компании в размере {amount} тенге. Отчётные даты: {dates}.']
        return [f'The saved KGD result reports {amount} KZT in aggregate company arrears. Reporting dates: {dates}.',
                f'KGD recorded aggregate company arrears of {amount} KZT. Reporting dates: {dates}.']
    if code == 'restricted_participant':
        _, checked, first, count = _register_fact(analysis, finding['company_ids'][0], language)
        if ru:
            entries = _ru_plural(count, 'запись', 'записи', 'записей')
            return [f'На проверке {checked} эта компания была в публичном реестре недобросовестных участников: {count} {entries}, самое раннее включение — {first}.',
                    f'При поиске по реестру {checked} у этой компании было {count} {entries} в реестре недобросовестных участников (самое раннее включение — {first}).']
        entries = 'entry' if count == 1 else 'entries'
        return [f'The public register of unscrupulous participants listed this company at the {checked} check: {count} {entries}, earliest inclusion {first}.',
                f'At the {checked} register search, this company had {count} {entries} in the register of unscrupulous participants (earliest inclusion {first}).']
    if code == 'kgd_status_list':
        _, checked, labels = _status_fact(analysis, finding['company_ids'][0], language)
        if ru:
            return [f'На проверке КГД {checked} эта компания была в списках неблагонадёжных налогоплательщиков: {labels}.',
                    f'Списки КГД о неблагонадёжных налогоплательщиках включали эту компанию на проверке {checked} ({labels}).']
        return [f'At the {checked} KGD check, this company was on the lists of unreliable taxpayers: {labels}.',
                f'KGD lists of unreliable taxpayers included this company at the {checked} check ({labels}).']
    if code == 'shared_customer':
        customers = _common_customers(analysis, finding['company_ids'])
        if ru:
            noun = _ru_plural(customers, 'общий заказчик', 'общих заказчика', 'общих заказчиков')
            return [f'У {_companies_ru(count, "gen")} есть сохранённые договоры с одним и тем же заказчиком ({customers} {noun}). Общий заказчик — обычное явление в госзакупках.',
                    f'Сохранённые договоры связывают {_companies_ru(count, "acc")} с общими заказчиками (всего: {customers}); само по себе это не показывает, что компании конкурировали.']
        noun = 'customer' if customers == 1 else 'customers'
        return [f'{count} companies hold saved contracts with the same customer ({customers} common {noun}). A common customer is ordinary in public procurement.',
                f'Saved contracts link {count} companies to {customers} common {noun}; this alone does not show that they competed.']
    if code == 'stored_contract_summary':
        metrics = analysis.metrics
        if ru:
            contracts = metrics['stored_contract_count']
            noun = _ru_plural(contracts, 'договор', 'договора', 'договоров')
            return [f"Сохранённые записи содержат {contracts} {noun} на общую сумму {metrics['stored_contract_amount']} тенге. Это объём договоров, а не оценка ущерба.",
                    f"Доступные договоры ({contracts}) в сумме составляют {metrics['stored_contract_amount']} тенге; это не доказательство ущерба."]
        return [f"Saved records contain {metrics['stored_contract_count']} contracts totalling {metrics['stored_contract_amount']} KZT. This is contract volume, not a loss estimate.",
                f"The available {metrics['stored_contract_count']} contracts total {metrics['stored_contract_amount']} KZT; this is not evidence of losses."]
    # Older/custom finding types remain readable through their saved wording,
    # which exists only in English.
    if ru:
        raise TranslationUnavailable('translation_unavailable')
    return finding['statements']


def _subject(names, language):
    """Company subject forms. Aliases are indeclinable; '4 companies' declines in Russian."""
    count = len(names)
    if language == 'ru':
        if count <= 3:
            joined = names[0] if count == 1 else ' и '.join(names) if count == 2 else ', '.join(names[:-1]) + ' и ' + names[-1]
            return {case: joined for case in ('nom', 'nom_lower', 'gen', 'dat')}
        return {'nom': f'Эти {_companies_ru(count)}', 'nom_lower': f'эти {_companies_ru(count)}',
                'gen': f'этих {count} компаний', 'dat': f'этим {count} компаниям'}
    subject = (names[0] if count == 1 else ' and '.join(names) if count == 2
               else ', '.join(names[:-1]) + ' and ' + names[-1] if count == 3
               else f'The {count} companies')
    return {'nom': subject, 'nom_lower': subject[0].lower() + subject[1:] if count > 3 else subject}


def grounded_wording(analysis, finding, language='en'):
    """A closed wording catalogue: model choices cannot introduce factual prose.

    The model always chooses among the English entries. The Russian catalogue has
    the same number and order of entries, so a saved choice renders in either.
    """
    _check_language(language)
    ru = language == 'ru'
    code = finding.get('code')
    if code not in TITLES:
        raise ValueError('grounding_finding_unsupported')
    nodes = sorted((node for node in analysis.inputs['graph']['nodes']
                    if node['kind'] == 'company'), key=lambda node: node['company_id'])
    aliases = {node['company_id']: '{{C' + str(index) + '}}'
               for index, node in enumerate(nodes, 1)}
    ids = finding.get('company_ids', [])
    if not ids or len(set(ids)) != len(ids) or any(pk not in aliases for pk in ids):
        raise ValueError('grounding_company_scope_invalid')
    names = [aliases[pk] for pk in ids]
    forms = _subject(names, language)
    subject, object_subject = forms['nom'], forms['nom_lower']
    if code.startswith('shared_') or code == 'mixed_person_roles':
        if len(ids) < 2:
            raise ValueError('grounding_company_scope_invalid')
    if code in {'shared_address', 'shared_phone', 'shared_email'}:
        if ru:
            label, ordinary_by, ordinary, action = {
                'shared_address': ('адрес', 'общим офисом или услугой регистрации юридического адреса',
                                   'общий офис или услуга регистрации юридического адреса',
                                   'является ли адрес общим офисом или услугой регистрации'),
                'shared_phone': ('номер телефона', 'общим администратором или поставщиком услуг',
                                 'общий администратор или поставщик услуг',
                                 'кто обслуживает этот номер телефона и принадлежит ли он общему сервису'),
                'shared_email': ('адрес электронной почты', 'общим администратором или поставщиком услуг',
                                 'общий администратор или поставщик услуг',
                                 'кто обслуживает этот адрес электронной почты и принадлежит ли он общему сервису'),
            }[code]
            paragraphs = [
                f'У {forms["gen"]} один и тот же записанный {label}. Совпадение может объясняться {ordinary_by}; оно не устанавливает общий контроль.',
                f'Совпадающий {label} связывает сохранённые записи {forms["gen"]}. Это слабый сигнал: его может объяснить {ordinary}.',
            ]
            checks = [f'Проверьте, {action}, прежде чем считать совпадение контакта признаком более тесной связи компаний.',
                      f'Выясните, {action}. Затем получите записи об участии в тендерах, чтобы оценить, конкурировали ли компании.']
        else:
            label, ordinary, action = {
                'shared_address': ('address', 'a shared office or registration service',
                                   'whether the address is a shared office or registration service'),
                'shared_phone': ('phone number', 'a shared administrator or service provider',
                                 'who maintains the phone number and whether it belongs to a shared service'),
                'shared_email': ('email address', 'a shared administrator or service provider',
                                 'who maintains the email address and whether it belongs to a shared service'),
            }[code]
            paragraphs = [
                f'{subject} have the same recorded {label}. The match could come from {ordinary}; it does not establish common control.',
                f'A matching {label} connects the saved records for {object_subject}. This is a weak signal because {ordinary} could explain it.',
            ]
            checks = [f'Check {action} before treating the contact match as evidence of a closer company relationship.',
                      f'Find out {action}. Then obtain tender participation records to assess whether the companies competed.']
    elif code in {'shared_director', 'shared_owner', 'mixed_person_roles'}:
        if code == 'mixed_person_roles':
            fact = _pick(language, f'Saved records for {object_subject} list the same verified person in ownership and management roles.',
                         f'В сохранённых записях {forms.get("gen")} одно и то же проверенное лицо указано в ролях владельца и руководителя.')
            alternative = _pick(language, f'The ownership and management records for {object_subject} refer to a person matched by a verified identifier.',
                                f'Записи о владении и руководстве {forms.get("gen")} относятся к лицу, сопоставленному по проверенному идентификатору.')
            period = _pick(language, 'The dates and scope of those roles still need checking.',
                           'Даты и объём этих ролей ещё нужно проверить.')
        else:
            role = code.removeprefix('shared_')
            if ru:
                role_ru = {'director': 'руководитель', 'owner': 'владелец'}[role]
                fact = f'В сохранённых записях {forms["gen"]} указан один и тот же {role_ru}, сопоставленный по проверенному идентификатору.'
                alternative = f'Лицо, сопоставленное по проверенному идентификатору, указано как {role_ru} в сохранённых записях {forms["gen"]}.'
            else:
                fact = f'Saved records for {object_subject} list the same {role}, matched by a verified identifier.'
                alternative = f'A person matched by a verified identifier is listed as {role} in the saved records for {object_subject}.'
            period = _role_period(analysis, finding, language)
        paragraphs = [_pick(language, f'{fact} {period} Tender decision-making authority needs separate evidence.',
                            f'{fact} {period} Полномочия по принятию решений о тендерах требуют отдельных доказательств.'),
                      _pick(language, f'{alternative} {period} This makes the scope of company control worth reviewing.',
                            f'{alternative} {period} Поэтому стоит проверить объём контроля над компаниями.')]
        checks = _pick(language,
                       ["Check the recorded role dates and whether this person had authority over tender decisions; then compare the firms' tender participation.",
                        'Obtain records of the role periods and bidding responsibilities. Check whether these companies participated in the same lots.'],
                       ['Проверьте записанные даты ролей и были ли у этого лица полномочия по решениям о тендерах; затем сравните участие компаний в тендерах.',
                        'Получите записи о периодах ролей и ответственности за подачу заявок. Проверьте, участвовали ли эти компании в одних и тех же лотах.'])
    elif code in {'company_arrears', 'company_zero_arrears'}:
        if len(ids) != 1:
            raise ValueError('grounding_company_scope_invalid')
        saved = next((item for item in analysis.inputs['company_checks'] if item['company_id'] == ids[0]), None)
        if not saved or not saved.get('values'):
            raise ValueError('grounding_company_check_missing')
        values = saved['values']
        try:
            amount = Decimal(str(values['kgd_total_arrears']))
            reporting = [date.fromisoformat(value).isoformat() for value in values['kgd_reporting_dates']]
            if not amount.is_finite() or amount < 0 or (code == 'company_zero_arrears') != (amount == 0):
                raise ValueError
        except (KeyError, TypeError, ValueError, InvalidOperation):
            raise ValueError('grounding_company_check_invalid') from None
        dates = ', '.join(reporting) or _pick(language, 'not supplied', 'не указаны')
        money = format(amount, 'f')
        fact = _pick(language, f'The saved KGD result for {subject} reports {money} KZT in aggregate company arrears. Reporting dates: {dates}.',
                     f'Сохранённый результат КГД для {subject} показывает совокупную задолженность компании {money} тенге. Отчётные даты: {dates}.')
        alternative = _pick(language, f'KGD recorded aggregate company arrears of {money} KZT for {subject}. Reporting dates: {dates}.',
                            f'КГД зафиксировал для {subject} совокупную задолженность компании в размере {money} тенге. Отчётные даты: {dates}.')
        if saved['status'] in {'stale', 'undated'} or not reporting:
            qualification = _pick(language, 'This older or undated result does not establish the present balance.',
                                  'Этот устаревший или недатированный результат не устанавливает текущий остаток.')
        elif saved['status'] == 'retained_fresh' or saved.get('latest_status', 'success') != 'success':
            qualification = _pick(language, 'The latest attempt was unsuccessful; this earlier result is retained.',
                                  'Последняя попытка была неудачной; сохранён этот более ранний результат.')
        else:
            qualification = _pick(language, 'This is a dated company result, not a finding about a person.',
                                  'Это датированный результат по компании, а не вывод о физическом лице.')
        if code == 'company_zero_arrears':
            qualification += _pick(language, ' Zero does not establish overall reliability.',
                                   ' Ноль не устанавливает общую надёжность.')
        paragraphs = [f'{fact} {qualification}', f'{alternative} {qualification}']
        checks = _pick(language,
                       [f'Obtain a newer dated arrears result for {subject} if a present-balance assessment is needed. Keep checks about people separate.',
                        f'Check the reporting dates and any later KGD result for {subject}; do not assign company arrears to a director or owner.'],
                       [f'Получите более новый датированный результат о задолженности для {subject}, если нужна оценка текущего остатка. Проверки физических лиц ведите отдельно.',
                        f'Проверьте отчётные даты и любой более поздний результат КГД для {subject}; не относите задолженность компании к руководителю или владельцу.'])
    elif code == 'restricted_participant':
        if len(ids) != 1:
            raise ValueError('grounding_company_scope_invalid')
        fact, checked, first, count = _register_fact(analysis, ids[0], language)
        unsuccessful = fact.get('latest_status', 'success') != 'success'
        if ru:
            entries = _ru_plural(count, 'запись', 'записи', 'записей')
            qualification = ('Последний поиск по реестру был неудачным; сохранён этот более ранний результат.' if unsuccessful else
                             'Это касается компании, а не физического лица, и не показывает сговор.')
            paragraphs = [f'На проверке {checked} публичный реестр недобросовестных участников содержал {subject}: {count} {entries} (самое раннее включение — {first}). {qualification}',
                          f'При поиске {checked} в реестре недобросовестных участников было {count} {entries} по {subject}; самое раннее включение — {first}. {qualification}']
            checks = [f'Откройте записи реестра по {subject}: проверьте, какой заказчик инициировал включение, номер решения и закончился ли срок нахождения в реестре.',
                      f'Проверьте решение суда или уполномоченного органа по каждой записи реестра для {subject} и действует ли включение на дату тендера.']
        else:
            entries = 'entry' if count == 1 else 'entries'
            qualification = ('The latest register search was unsuccessful; this earlier result is retained.' if unsuccessful else
                             'It concerns the company, not a person, and does not show collusion.')
            paragraphs = [f'At the {checked} check, the public register of unscrupulous participants listed {subject} with {count} {entries} (earliest inclusion {first}). {qualification}',
                          f'The register of unscrupulous participants had {count} {entries} for {subject} at the {checked} search; the earliest inclusion is {first}. {qualification}']
            checks = [f'Open the register entries for {subject}: check which customer requested inclusion, the decision number and whether the listing period has ended.',
                      f'Check the court or authority decision behind each register entry for {subject} and whether the listing still applies on the tender date.']
    elif code == 'kgd_status_list':
        if len(ids) != 1:
            raise ValueError('grounding_company_scope_invalid')
        fact, checked, labels = _status_fact(analysis, ids[0], language)
        unsuccessful = fact.get('latest_status', 'success') != 'success'
        if ru:
            qualification = ('Последний поиск по спискам КГД был неудачным; сохранён этот более ранний результат.' if unsuccessful else
                             'Это касается компании как налогоплательщика, а не физического лица, и не показывает сговор.')
            paragraphs = [f'На проверке {checked} списки КГД о неблагонадёжных налогоплательщиках включали {subject}: {labels}. {qualification}',
                          f'На проверке {checked} компания {subject} была в списках налогоплательщиков КГД ({labels}). {qualification}']
            checks = [f'Откройте сервис КГД о неблагонадёжных налогоплательщиках для {subject}: проверьте категорию, дату акта и действовал ли статус на дату тендера.',
                      f'Проверьте, была ли компания {subject} уже в списке КГД, когда подписывались договоры, и снят ли статус с тех пор.']
        else:
            qualification = ('The latest KGD list search was unsuccessful; this earlier result is retained.' if unsuccessful else
                             'It concerns the company as a taxpayer, not a person, and does not show collusion.')
            paragraphs = [f'At the {checked} check, KGD lists of unreliable taxpayers included {subject}: {labels}. {qualification}',
                          f'{subject} appeared on KGD taxpayer lists at the {checked} check ({labels}). {qualification}']
            checks = [f'Open the KGD unreliable-taxpayer service for {subject}: check the category, the act date and whether the status applied on the tender date.',
                      f'Check whether {subject} was already on the KGD list when the contracts were signed, and whether the status has since been lifted.']
    elif code == 'shared_customer':
        if len(ids) < 2:
            raise ValueError('grounding_company_scope_invalid')
        customers = _common_customers(analysis, ids)
        if ru:
            to_customers = 'общему заказчику' if customers == 1 else f'{customers} общим заказчикам'
            with_customers = 'одним общим заказчиком' if customers == 1 else f'{customers} общими заказчиками'
            paragraphs = [f'Сохранённые договоры показывают, что {object_subject} поставляют {to_customers}. Общий заказчик — обычное явление в госзакупках; это не показывает, что компании конкурировали или согласовывали действия.',
                          f'У {forms["gen"]} есть сохранённые договоры с {with_customers}. Это контекст закупок, а не доказательство совместного участия в торгах.']
            checks = [f'Получите лоты по этим договорам и проверьте, участвовали ли {object_subject} в одних и тех же закупочных процедурах.',
                      'Сравните процедуры, даты и заявки по договорам с общим заказчиком, прежде чем делать выводы о конкуренции.']
        else:
            noun = 'a common customer' if customers == 1 else f'{customers} common customers'
            paragraphs = [f'Saved contracts show {object_subject} supplying {noun}. A common customer is ordinary in public procurement; it does not show that the companies competed or coordinated.',
                          f'{subject} hold saved contracts with {noun}. This is procurement context, not evidence of joint bidding.']
            checks = [f'Obtain the lots behind these contracts and check whether {object_subject} took part in the same procurement procedures.',
                      'Compare the procedures, dates and bids behind the common-customer contracts before drawing conclusions about competition.']
    else:
        if set(ids) != set(aliases):
            raise ValueError('grounding_company_scope_invalid')
        variants = wording_variants(analysis, finding, language)
        lowered = [variant[0].lower() + variant[1:] for variant in variants]
        if ru:
            paragraphs = [f'По {forms["dat"]}: {lowered[0]}', f'По {forms["dat"]}: {lowered[1]}']
            checks = ['Получите участников лотов, заявки и итоги, прежде чем оценивать, конкурировали ли эти компании и как соотносятся их заявки.',
                      'Сравните датированные записи об участии в тендерах и заявках. Одни суммы договоров не могут установить согласованное участие в торгах.']
        else:
            paragraphs = [f'For {object_subject}, {lowered[0]}', f'For {object_subject}, {lowered[1]}']
            checks = ['Obtain the lot participants, bids and outcomes before assessing whether these companies competed and how their bids compare.',
                      'Compare dated tender participation and bid records. Contract totals alone cannot establish coordinated bidding.']
    return {'paragraphs': paragraphs, 'checks': checks}


_MEANINGS = {
    'shared_director': ('Shared management is a reason to check who makes bidding decisions and whether the companies participate in the same tenders.',
                        'Общее руководство — повод проверить, кто принимает решения о заявках и участвуют ли компании в одних и тех же тендерах.'),
    'shared_owner': ('Shared ownership is a reason to check control of the companies and whether their tender participation is independent.',
                     'Общее владение — повод проверить контроль над компаниями и независимость их участия в тендерах.'),
    'mixed_person_roles': ('Roles across companies may connect ownership and management; confirm the scope and dates of that person\'s authority.',
                           'Роли в нескольких компаниях могут связывать владение и руководство; подтвердите объём и даты полномочий этого лица.'),
    'shared_address': ('A business centre or registered-office service can explain the match. An address alone does not show common control.',
                       'Совпадение может объясняться бизнес-центром или услугой юридического адреса. Сам по себе адрес не показывает общий контроль.'),
    'shared_phone': ('A shared administrator or service provider can explain the match. A phone number alone does not show common control.',
                     'Совпадение может объясняться общим администратором или поставщиком услуг. Сам по себе номер телефона не показывает общий контроль.'),
    'shared_email': ('An outsourced administrator can explain the match. An email address alone does not show common control.',
                     'Совпадение может объясняться внешним администратором. Сам по себе адрес электронной почты не показывает общий контроль.'),
    'company_arrears': ('This result concerns the company, not its owner. It needs a dated follow-up before drawing conclusions about present arrears.',
                        'Этот результат касается компании, а не её владельца. Прежде чем делать выводы о текущей задолженности, нужна датированная повторная проверка.'),
    'company_zero_arrears': ('Zero applies to this dated company check. It does not clear the owner or establish the company\'s overall reliability.',
                             'Ноль относится к этой датированной проверке компании. Он не снимает вопросов с владельца и не устанавливает общую надёжность компании.'),
    'stored_contract_summary': ('Contract totals describe procurement activity. They do not establish coordinated bidding.',
                                'Суммы договоров описывают закупочную деятельность. Они не устанавливают согласованное участие в торгах.'),
    'restricted_participant': ('A register listing follows a customer complaint and a court or authority decision about this company. It does not concern its owner or show collusion.',
                               'Включение в реестр следует за жалобой заказчика и решением суда или уполномоченного органа в отношении этой компании. Оно не касается её владельца и не показывает сговор.'),
    'shared_customer': ('Many suppliers serve the same public customers. A common customer matters only together with participation in the same procedures.',
                        'Многие поставщики обслуживают одних и тех же государственных заказчиков. Общий заказчик важен только вместе с участием в одних и тех же процедурах.'),
    'kgd_status_list': ('KGD lists taxpayers that are inactive, recognised as false enterprises, registered invalidly or bankrupt. The entry concerns the company, not its director or owner.',
                        'КГД включает в списки бездействующих налогоплательщиков, лжепредприятия, налогоплательщиков с недействительной регистрацией и банкротов. Запись касается компании, а не её руководителя или владельца.'),
}


def build_document(analysis, plan=None, language='en'):
    from .grounding import GroundingValidationError
    _check_language(language)
    ru = language == 'ru'
    plan = {} if plan is None else plan
    if not isinstance(plan, dict) or set(plan) - {'sections', 'narrative', 'risk_estimate', 'risk_evidence'}:
        raise GroundingValidationError('output_schema_invalid')
    # Recheck at the persistence boundary, even if a caller bypassed the provider.
    grounded = None
    if 'narrative' in plan:
        from .grounding import render_grounded_narrative
        grounded = render_grounded_narrative(analysis, plan, language)
    else:
        # Existing safe section-only callers may choose prepared fact variants.
        # Negative indexes, bools, duplicate IDs and unknown fields are not choices.
        sections = plan.get('sections', [])
        if not isinstance(sections, list):
            raise GroundingValidationError('output_schema_invalid')
        by_id = {item['id']: item for item in analysis.findings}
        seen = set()
        for item in sections:
            if not isinstance(item, dict) or set(item) != {'finding_id', 'variant'}:
                raise GroundingValidationError('output_schema_invalid')
            identifier, variant = item['finding_id'], item['variant']
            if not isinstance(identifier, str) or identifier not in by_id or identifier in seen:
                raise GroundingValidationError('output_evidence_invalid')
            # Choices are validated against the English catalogue the model saw.
            if type(variant) is not int or not 0 <= variant < len(wording_variants(analysis, by_id[identifier])):
                raise GroundingValidationError('output_variant_invalid')
            seen.add(identifier)
    choices = {item['finding_id']: item['variant'] for item in plan.get('sections', [])}
    order = {item['finding_id']: index for index, item in enumerate(plan.get('sections', []))}
    findings = [item for item in analysis.findings if item['code'] != 'company_check_unknown']
    # Model ordering cannot hide credited findings behind zero-point coverage items.
    findings.sort(key=lambda item: (-item['contribution'], order.get(item['id'], len(order)), item['id']))
    companies = {node['company_id']: node for node in analysis.inputs['graph']['nodes'] if node['kind'] == 'company'}
    codes = {item['code'] for item in findings}
    roles = codes & {'shared_owner', 'shared_director', 'mixed_person_roles'}
    if roles:
        summary = _pick(language, 'Saved role records connect some companies through the same verified person. '
                        'Check the role dates and bidding responsibilities when assessing whether they bid independently.',
                        'Сохранённые записи о ролях связывают некоторые компании через одно и то же проверенное лицо. '
                        'Проверьте даты ролей и ответственность за заявки, оценивая, участвовали ли компании в торгах независимо.')
    elif codes & {'shared_address', 'shared_phone', 'shared_email'}:
        summary = _pick(language, 'The companies are grouped by matching contact details. These matches are weak signals: '
                        'they can also come from a shared office or service provider.',
                        'Компании объединены по совпадающим контактным данным. Такие совпадения — слабые сигналы: '
                        'они могут объясняться общим офисом или поставщиком услуг.')
    elif codes & {'company_arrears', 'company_zero_arrears'}:
        summary = _pick(language, 'Saved KGD results describe dated company checks. Read each amount with its company, reporting dates and latest check status.',
                        'Сохранённые результаты КГД описывают датированные проверки компаний. Читайте каждую сумму вместе с компанией, отчётными датами и статусом последней проверки.')
    elif codes & {'stored_contract_summary', 'shared_customer'}:
        summary = _pick(language, 'The saved contracts describe procurement activity. They do not establish which companies competed against each other.',
                        'Сохранённые договоры описывают закупочную деятельность. Они не устанавливают, какие компании конкурировали друг с другом.')
    else:
        summary = _pick(language, 'The saved analysis has no supported connection or company-check finding to explain. Missing evidence remains unknown.',
                        'В сохранённом анализе нет поддерживаемой связи или результата проверки компании, которые нужно объяснить. Отсутствующие сведения остаются неизвестными.')
    if 'company_arrears' in codes:
        summary += _pick(language, ' A saved company-arrears result also needs attention; its reporting date matters.',
                         ' Сохранённый результат о задолженности компании тоже требует внимания; важна его отчётная дата.')
    if 'restricted_participant' in codes:
        summary += _pick(language, ' A company in this group appears in the register of unscrupulous participants; check the dated entries.',
                         ' Компания из этой группы есть в реестре недобросовестных участников; проверьте датированные записи.')
    if 'kgd_status_list' in codes:
        summary += _pick(language, ' A company in this group is on a KGD list of unreliable taxpayers; check the category and date.',
                         ' Компания из этой группы есть в списке КГД о неблагонадёжных налогоплательщиках; проверьте категорию и дату.')
    titles = TITLES_RU if ru else TITLES
    fallback_title = _pick(language, 'Saved finding', 'Сохранённый результат')
    items = []
    for finding in findings[:6]:
        edge_ids = {item['id'] for item in finding['evidence'] if item['kind'] == 'graph_edge'}
        contact_ids = {edge['target'] for edge in analysis.inputs['graph']['links']
                       if edge['id'] in edge_ids and edge['type'] in {'address', 'phone', 'email'}}
        details = sorted({node['name'] for node in analysis.inputs['graph']['nodes']
                          if node['id'] in contact_ids and node['kind'] == 'contact'})
        labels = []
        if set(finding['company_ids']) != set(companies) or finding['dimension'] == 'company_financial':
            labels = [{'id': pk, 'name': companies[pk]['name'], 'bin': companies[pk]['bin']}
                      for pk in finding['company_ids'][:3] if pk in companies]
        variants = wording_variants(analysis, finding, language)
        if ru and len(variants) != len(wording_variants(analysis, finding)):
            raise TranslationUnavailable('translation_catalogue_mismatch')
        meaning = _MEANINGS.get(finding['code'])
        if ru and finding['code'] not in TITLES:
            raise TranslationUnavailable('translation_unavailable')
        items.append({'finding_id': finding['id'], 'title': titles.get(finding['code'], fallback_title),
                      'fact': variants[choices.get(finding['id'], 0)],
                      'meaning': (meaning[1] if ru else meaning[0]) if meaning else '', 'companies': labels,
                      'additional_companies': max(0, len(finding['company_ids']) - 3) if labels else 0,
                      'notes': [_limitation(note, language) for note in finding['limitations']], 'details': details})
    checks = []
    if roles:
        checks.append(_pick(language, 'Check the recorded role dates and whether the person had authority to make tender decisions.',
                            'Проверьте записанные даты ролей и были ли у лица полномочия принимать решения о тендерах.'))
    if codes & {'shared_address', 'shared_phone', 'shared_email'}:
        checks.append(_pick(language, 'Check whether the shared contact belongs to the companies themselves or to an office or service provider.',
                            'Проверьте, принадлежит ли общий контакт самим компаниям или офису либо поставщику услуг.'))
    if 'restricted_participant' in codes:
        checks.append(_pick(language, 'Check each register entry: the customer, the decision and whether the listing period covers the tender date.',
                            'Проверьте каждую запись реестра: заказчика, решение и охватывает ли срок включения дату тендера.'))
    if 'kgd_status_list' in codes:
        checks.append(_pick(language, 'Check each KGD list status: its category, act date and whether it applied when the contracts were signed.',
                            'Проверьте каждый статус в списках КГД: категорию, дату акта и действовал ли он при подписании договоров.'))
    checks.append(_pick(language, 'Obtain lot participants, bids and outcomes; then check whether these companies competed in the same tenders and how their bids compare.',
                        'Получите участников лотов, заявки и итоги; затем проверьте, конкурировали ли эти компании в одних и тех же тендерах и как соотносятся их заявки.'))
    checks.append(_pick(language, 'Obtain dated company checks; verify any person-history information separately. Do not assign company arrears to an owner.',
                        'Получите датированные проверки компаний; сведения об истории физических лиц проверяйте отдельно. Не относите задолженность компании к владельцу.'))
    metrics = analysis.metrics
    statuses = Counter(item['status'] for item in analysis.inputs['company_checks'])
    total = metrics['company_count']
    coverage = [_pick(language, f"Fresh successful KGD arrears checks: {metrics['fresh_arrears_checks']} of {total} companies.",
                      f"Свежие успешные проверки задолженности КГД: {metrics['fresh_arrears_checks']} из {_companies_ru(total, 'gen')}.")]
    if statuses['not_checked']:
        coverage.append(_pick(language, f"No KGD arrears check is saved for {company_count_label(statuses['not_checked'])}.",
                              f"Для {_companies_ru(statuses['not_checked'], 'gen')} не сохранено ни одной проверки задолженности КГД."))
    retained = sum(bool(item.get('values')) and item['latest_status'] != 'success' for item in analysis.inputs['company_checks'])
    if retained:
        coverage.append(_pick(language, f'The latest KGD attempt was unsuccessful for {company_count_label(retained)}; earlier successful results are retained.',
                              f'Последняя попытка КГД была неудачной для {_companies_ru(retained, "gen")}; более ранние успешные результаты сохранены.'))
    outdated = statuses['stale'] + statuses['undated']
    if outdated:
        if ru:
            coverage.append('1 результат по компании устарел или не датирован и не устанавливает текущую задолженность.' if outdated == 1 else
                            f'{outdated} {_ru_plural(outdated, "результат", "результата", "результатов")} по компаниям устарели или не датированы и не устанавливают текущую задолженность.')
        else:
            subject = 'company result is' if outdated == 1 else 'company results are'
            coverage.append(f'{outdated} {subject} old or undated and does not establish current arrears.' if outdated == 1 else
                            f'{outdated} {subject} old or undated and do not establish current arrears.')
    unusable = sum(count for status, count in statuses.items() if status not in {'not_checked', 'fresh', 'retained_fresh', 'stale', 'undated'})
    if unusable:
        coverage.append(_pick(language, f'{company_count_label(unusable)} {"has" if unusable == 1 else "have"} no usable result because a check failed or its data could not be validated.',
                              f'Для {_companies_ru(unusable, "gen")} нет пригодного результата: проверка завершилась ошибкой или её данные не прошли проверку.'))
    coverage.append(_pick(language, 'Lot participants, bids and outcomes are missing; coordinated bidding cannot be assessed.',
                          'Нет участников лотов, заявок и итогов; согласованное участие в торгах оценить нельзя.'))
    if 'restricted_checks' in analysis.inputs:
        register = Counter(item['status'] for item in analysis.inputs['restricted_checks'])
        searched = register['listed'] + register['not_listed']
        coverage.append(_pick(language, f"Register of unscrupulous participants searched for {searched} of {total} companies; "
                              f"{register['listed']} listed.",
                              f"Реестр недобросовестных участников проверен для {searched} из {_companies_ru(total, 'gen')}; "
                              f"в реестре: {register['listed']}."))
        unknown = total - searched
        if unknown:
            coverage.append(_pick(language, f'No usable register search is saved for {company_count_label(unknown)}; '
                                  'an unsearched company is not confirmed absent.',
                                  f'Для {_companies_ru(unknown, "gen")} нет пригодного поиска по реестру; '
                                  'непроверенная компания не подтверждена как отсутствующая.'))
        if 'kgd_status_checks' in analysis.inputs:
            lists = Counter(item['status'] for item in analysis.inputs['kgd_status_checks'])
            searched_lists = lists['listed'] + lists['not_listed']
            coverage.append(_pick(language, f"KGD lists of unreliable taxpayers (inactive, false enterprise, invalid registration, bankrupt) "
                                  f"searched for {searched_lists} of {total} companies; {lists['listed']} listed.",
                                  f"Списки КГД о неблагонадёжных налогоплательщиках (бездействующие, лжепредприятия, недействительная регистрация, банкроты) "
                                  f"проверены для {searched_lists} из {_companies_ru(total, 'gen')}; в списках: {lists['listed']}."))
            if total - searched_lists:
                coverage.append(_pick(language, f"No usable KGD list search is saved for {company_count_label(total - searched_lists)}; "
                                      'an unsearched company is not confirmed absent.',
                                      f"Для {_companies_ru(total - searched_lists, 'gen')} нет пригодного поиска по спискам КГД; "
                                      'непроверенная компания не подтверждена как отсутствующая.'))
            coverage.append(_pick(language, 'Verified court checks are not included in this analysis.',
                                  'Проверенные судебные сведения в этот анализ не входят.'))
        else:
            coverage.append(_pick(language, 'Verified court and bankruptcy checks are not included in this analysis.',
                                  'Проверенные сведения о судах и банкротстве в этот анализ не входят.'))
    else:
        coverage.append(_pick(language, 'Verified court, bankruptcy and restricted-participant checks are not included in this analysis.',
                              'Проверенные сведения о судах, банкротстве и недобросовестных участниках в этот анализ не входят.'))
    score_items = [{'finding_id': item['id'], 'label': titles.get(item['code'], fallback_title), 'points': item['contribution']}
                   for item in analysis.findings if item['contribution']]
    document = {'version': DOCUMENT_VERSION, 'language': language, 'summary': summary, 'findings': items,
            'additional_findings': max(0, len(findings) - 6), 'checks': checks, 'coverage': coverage,
            'score': {'value': metrics['review_priority'], 'items': score_items,
                      'meaning': _pick(language, 'Points prioritise manual review; they are not a percentage chance of wrongdoing.',
                                       'Баллы задают очерёдность ручной проверки; это не процентная вероятность нарушения.')},
            'conclusion': _pick(language, 'The saved evidence identifies connections and follow-up questions. It does not establish collusion or a violation.',
                                'Сохранённые сведения выявляют связи и вопросы для проверки. Они не устанавливают сговор или нарушение.')}
    if grounded is not None:
        from .narrative import company_tokens
        tokens = company_tokens(analysis)

        def expand(text):
            # Source labels enter only after model validation and remain escaped by the UI.
            return re.sub(r'\{\{(C\d+)\}\}', lambda match: tokens[match[1]]['name'], text)

        document['narrative'] = {key: [
            {'text': expand(item['text']), 'finding_ids': list(item['finding_ids'])}
            for item in grounded[key]] for key in ('paragraphs', 'checks')}
        document['grounding_policy'] = GROUNDING_POLICY
        document['summary'] = document['narrative']['paragraphs'][0]['text']
        document['checks'] = [item['text'] for item in document['narrative']['checks']]
    return document


def build_translations(analysis, plan=None):
    """Russian rendering of the same choice; omitted when any statement lacks an entry."""
    try:
        return {'ru': build_document(analysis, plan, 'ru')}
    except TranslationUnavailable:
        return {}


def company_count_label(count):
    return f'{count} {"company" if count == 1 else "companies"}'


def document_text(document):
    """The downloadable text and HTML use the same saved document."""
    narrative = document.get('narrative')
    lines = ([item['text'] for item in narrative['paragraphs']] if narrative else [document['summary']])
    lines.append('Saved evidence')
    for item in document['findings']:
        labels = '; '.join(f"{company['name']} (BIN {company['bin']})" for company in item['companies'])
        lines.append(item['title'] + ': ' + item['fact'] + (' ' + labels + '.' if labels else '') + ('' if narrative else ' ' + item['meaning']))
        lines.extend(item.get('details', []))
        lines.extend(item['notes'])
    if document['additional_findings']:
        lines.append(f"{document['additional_findings']} more findings are available in the saved evidence.")
    score = document['score']
    breakdown = '; '.join(f"{item['label']}: {item['points']} points" for item in score['items']) or 'No credited findings'
    lines += [f"Review priority: {score['value']}/100. {breakdown}. {score['meaning']}",
              'What to check next', '\n'.join(f'{index}. {text}' for index, text in enumerate(document['checks'], 1)),
              'Data coverage', '\n'.join(document['coverage']), document['conclusion']]
    return '\n\n'.join(lines)
