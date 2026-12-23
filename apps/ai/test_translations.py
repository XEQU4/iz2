"""English and Russian renderings of the same saved choice carry the same facts.

The model selects finding IDs and variant indexes from the English catalogue.
The Russian catalogue must have the same shape, the same numbers, dates and
company references, and every qualifier the English sentence carries.
"""
import re
from collections import Counter

from django.test import SimpleTestCase, TestCase

from .grounding import render_grounded_narrative
from .presentation import (LIMITATIONS_RU, STATUS_LABELS, TITLES, TranslationUnavailable,
                           build_document, build_translations, grounded_wording, wording_variants)
from .services import explanation_content, validate_saved_explanation
from .test_grounding import closed_plan, synthetic_analysis

# (English pattern, Russian pattern): a qualifier present in one language must be
# present in the other rendering of the same statement.
QUALIFIERS = [
    ('establish', r"(?:does|do) not (?:[\w']+ ){0,6}establish|cannot establish",
     r'не устанавлива|не могут установить|не может установить'),
    ('show', r"(?:does|do) not (?:[\w']+ ){0,4}show", r'не показыва'),
    ('weak', r'\bweak\b', r'слаб'),
    ('person', r'not a finding about|not a person', r'не вывод о|а не физического лица'),
    ('owner', r'not (?:its|their) (?:owner|director)', r'а не (?:её|их) (?:владельц|руководител)'),
    ('not_evidence', r'not evidence|not a loss estimate|not misconduct|not a percentage',
     r'не доказательство|не оценка ущерба|а не нарушение|не процентная'),
    ('unsuccessful', r'unsuccessful', r'неудачн'),
    ('needs_check', r'need(?:s)? confirmation|require(?:s)? confirmation|need(?:s)? checking|needs separate evidence',
     r'требу(?:ет|ют) подтверждения|нужно проверить|требуют отдельных доказательств'),
    ('not_confirmed', r'do not confirm|not confirmed', r'не подтвержд'),
    ('ordinary', r'\bordinary\b', r'обычное явление'),
    ('not_assessable', r'cannot be assessed', r'оценить нельзя'),
    ('not_included', r'not included', r'не входят'),
    ('no_assignment', r'(?:do not|not) assign', r'не относите'),
]
FACT = re.compile(r'\{\{C\d+\}\}|\d{4}-\d{2}-\d{2}|\d+(?:\.\d+)?')


def facts(text):
    return Counter(FACT.findall(text))


def with_register(analysis, *, latest='success', listed_kgd=False):
    entries = [{'customer_name': 'Synthetic customer', 'decision_number': '1',
                'decision_date': '2026-01-05', 'included_at': '2026-01-10'}]
    analysis.inputs['restricted_checks'] = [
        {'company_id': 1, 'status': 'listed', 'latest_status': latest, 'checked_on': '2026-10-09', 'entries': entries}]
    analysis.inputs['kgd_status_checks'] = [
        {'company_id': 1, 'status': 'listed', 'latest_status': latest, 'checked_on': '2026-10-09',
         'entries': [{'category': 'inactive'}, {'category': 'bankrupt'}]}] if listed_kgd else []
    return analysis


def with_contracts(analysis, customers):
    analysis.inputs['contracts'] = [{'id': index * 10 + customer, 'company_id': index,
                                     'customer_bin': f'90000000000{customer}'}
                                    for index in (1, 2) for customer in range(1, customers + 1)]
    return analysis


def cases():
    """Synthetic analyses covering each finding type and wording branch."""
    for code in ('shared_address', 'shared_phone', 'shared_email', 'stored_contract_summary'):
        for count in (2, 3, 5):
            yield f'{code}-{count}', synthetic_analysis(code, count=count)
    for code in ('shared_director', 'shared_owner', 'mixed_person_roles'):
        for role_dates in (False, True):
            yield f'{code}-{role_dates}', synthetic_analysis(code, role_dates=role_dates)
        analysis = synthetic_analysis(code, role_dates=True)
        analysis.inputs['graph_as_of'] = '2027-02-01'
        yield f'{code}-outside', analysis
    for status in ('fresh', 'stale', 'undated', 'retained_fresh'):
        yield f'arrears-{status}', synthetic_analysis('company_arrears', check_status=status)
        yield f'zero-{status}', synthetic_analysis('company_zero_arrears', check_status=status, amount='0.00')
    for latest in ('success', 'failed'):
        analysis = with_register(synthetic_analysis('restricted_participant', count=1), latest=latest)
        analysis.findings[0]['company_ids'] = [1]
        yield f'register-{latest}', analysis
        analysis = with_register(synthetic_analysis('kgd_status_list', count=1), latest=latest, listed_kgd=True)
        analysis.findings[0]['company_ids'] = [1]
        yield f'kgd-{latest}', analysis
    for customers in (1, 2):
        yield f'customer-{customers}', with_contracts(synthetic_analysis('shared_customer'), customers)


def pairs(en, ru):
    """Aligned (English, Russian) strings of two documents of the same choice."""
    yield en['summary'], ru['summary']
    yield en['conclusion'], ru['conclusion']
    yield en['score']['meaning'], ru['score']['meaning']
    yield from zip(en['checks'], ru['checks'], strict=True)
    yield from zip(en['coverage'], ru['coverage'], strict=True)
    for left, right in zip(en['findings'], ru['findings'], strict=True):
        yield left['fact'], right['fact']
        yield left['meaning'], right['meaning']
        yield from zip(left['notes'], right['notes'], strict=True)
    if 'narrative' in en:
        for key in ('paragraphs', 'checks'):
            for left, right in zip(en['narrative'][key], ru['narrative'][key], strict=True):
                yield left['text'], right['text']


class CataloguePairTests(SimpleTestCase):
    def assert_same_statement(self, english, russian):
        self.assertTrue(russian.strip())
        self.assertNotEqual(english, russian)
        self.assertEqual(facts(english), facts(russian), (english, russian))
        for name, en_pattern, ru_pattern in QUALIFIERS:
            self.assertEqual(bool(re.search(en_pattern, english, re.I)), bool(re.search(ru_pattern, russian, re.I)),
                             f'{name}: {english!r} / {russian!r}')

    def test_every_prepared_statement_has_a_russian_entry_with_the_same_shape_and_facts(self):
        for name, analysis in cases():
            finding = analysis.findings[0]
            with self.subTest(case=name):
                en, ru = wording_variants(analysis, finding), wording_variants(analysis, finding, 'ru')
                self.assertEqual(len(en), len(ru))
                for left, right in zip(en, ru):
                    self.assert_same_statement(left, right)
                en, ru = grounded_wording(analysis, finding), grounded_wording(analysis, finding, 'ru')
                for key in ('paragraphs', 'checks'):
                    self.assertEqual(len(en[key]), len(ru[key]))
                    for left, right in zip(en[key], ru[key]):
                        self.assert_same_statement(left, right)

    def test_same_choice_gives_the_same_facts_and_qualifiers_in_both_documents(self):
        for name, analysis in cases():
            for plan in (None, closed_plan(['saved-finding'], 0), closed_plan(['saved-finding'], 1)):
                with self.subTest(case=name, plan=plan and plan['sections'][0]['variant']):
                    en, ru = build_document(analysis, plan), build_document(analysis, plan, 'ru')
                    self.assertEqual((en['language'], ru['language']), ('en', 'ru'))
                    self.assertEqual(ru['score']['value'], en['score']['value'])
                    self.assertEqual([item['points'] for item in ru['score']['items']],
                                     [item['points'] for item in en['score']['items']])
                    self.assertEqual([item['finding_id'] for item in ru['findings']],
                                     [item['finding_id'] for item in en['findings']])
                    self.assertEqual([item['companies'] for item in ru['findings']],
                                     [item['companies'] for item in en['findings']])
                    if plan:
                        self.assertEqual([[item['finding_ids'] for item in ru['narrative'][key]]
                                          for key in ('paragraphs', 'checks')],
                                         [[item['finding_ids'] for item in en['narrative'][key]]
                                          for key in ('paragraphs', 'checks')])
                    for left, right in pairs(en, ru):
                        if left:
                            self.assert_same_statement(left, right)

    def test_core_disclaimers_are_present_in_both_languages(self):
        analysis = synthetic_analysis('shared_phone')
        en, ru = build_document(analysis, closed_plan(['saved-finding'])), \
            build_document(analysis, closed_plan(['saved-finding']), 'ru')
        self.assertIn('does not establish collusion or a violation', en['conclusion'])
        self.assertIn('не устанавливают сговор или нарушение', ru['conclusion'])
        self.assertIn('not a percentage chance of wrongdoing', en['score']['meaning'])
        self.assertIn('не процентная вероятность нарушения', ru['score']['meaning'])
        self.assertIn('does not establish common control', en['narrative']['paragraphs'][0]['text'])
        self.assertIn('не устанавливает общий контроль', ru['narrative']['paragraphs'][0]['text'])

    def test_titles_status_labels_and_limitations_have_russian_entries(self):
        from .presentation import STATUS_LABELS_RU, TITLES_RU
        self.assertEqual(set(TITLES_RU), set(TITLES))
        self.assertEqual(set(STATUS_LABELS_RU), set(STATUS_LABELS))
        for english, russian in LIMITATIONS_RU.items():
            with self.subTest(limitation=english):
                self.assert_same_statement(english, russian)

    def test_rendering_rejects_an_unknown_language(self):
        analysis = synthetic_analysis()
        with self.assertRaises(ValueError):
            build_document(analysis, None, 'de')


class MissingTranslationTests(SimpleTestCase):
    def test_unknown_limitation_leaves_the_document_english_only(self):
        analysis = synthetic_analysis('shared_address')
        analysis.findings[0]['limitations'] = ['A limitation written before Russian entries existed.']
        self.assertEqual(build_translations(analysis), {})
        with self.assertRaises(TranslationUnavailable):
            build_document(analysis, None, 'ru')
        self.assertIn('A limitation written before Russian entries existed.',
                      build_document(analysis)['findings'][0]['notes'])

    def test_legacy_finding_type_keeps_english_wording_only(self):
        analysis = synthetic_analysis('shared_address')
        analysis.findings[0].update(code='legacy_saved_finding', statements=['Older saved wording.'])
        self.assertEqual(build_translations(analysis), {})

    def test_russian_rendering_uses_the_english_validated_choice(self):
        analysis = synthetic_analysis('shared_email', count=3)
        plan = closed_plan(['saved-finding'], 1)
        en = render_grounded_narrative(analysis, plan)
        ru = render_grounded_narrative(analysis, plan, 'ru')
        self.assertEqual(en['paragraphs'][0]['text'], grounded_wording(analysis, analysis.findings[0])['paragraphs'][1])
        self.assertEqual(ru['paragraphs'][0]['text'],
                         grounded_wording(analysis, analysis.findings[0], 'ru')['paragraphs'][1])
        bad = closed_plan(['saved-finding'], 2)
        with self.assertRaises(ValueError):
            render_grounded_narrative(analysis, bad, 'ru')


class SavedTranslationTests(TestCase):
    def test_saved_content_carries_the_russian_document_and_passes_validation(self):
        from types import SimpleNamespace
        analysis = synthetic_analysis('shared_phone')
        content = explanation_content(analysis, closed_plan(['saved-finding']))
        self.assertEqual(content['presentation']['translations']['ru'],
                         build_document(analysis, closed_plan(['saved-finding']), 'ru'))
        # English text and document are unchanged by the translation.
        self.assertEqual(content['presentation']['document'], build_document(analysis, closed_plan(['saved-finding'])))
        from .providers import PROMPT_VERSION
        saved = SimpleNamespace(analysis_id=1, prompt_version=PROMPT_VERSION, status='ready', provider='ollama',
                                text=content['text'], presentation=content['presentation'],
                                experimental_score=None, experimental_evidence=[])
        analysis.pk = 1
        self.assertIs(validate_saved_explanation(analysis, saved), saved)
        tampered = SimpleNamespace(**{**vars(saved), 'presentation': {
            **content['presentation'], 'translations': {'ru': {**content['presentation']['translations']['ru'],
                                                                'conclusion': 'Изменённый вывод.'}}}})
        from .grounding import GroundingValidationError
        with self.assertRaises(GroundingValidationError):
            validate_saved_explanation(analysis, tampered)


class TranslationApiTests(SimpleTestCase):
    def test_api_returns_the_saved_russian_document_and_nothing_for_older_records(self):
        from apps.api.saved import ExplanationSerializer
        from .models import Explanation
        analysis = synthetic_analysis('shared_phone')
        content = explanation_content(analysis, closed_plan(['saved-finding']))
        current = Explanation(id=1, analysis_id=1, language='en', provider='ollama', model='qwen3:4b',
                              prompt_version='p', status='ready', text=content['text'],
                              presentation=content['presentation'])
        data = ExplanationSerializer(current).data
        self.assertEqual(data['translations']['ru']['language'], 'ru')
        self.assertEqual(data['translations']['ru']['conclusion'],
                         content['presentation']['translations']['ru']['conclusion'])
        self.assertEqual(data['document']['language'], 'en')
        older = Explanation(id=2, analysis_id=1, language='en', provider='ollama', model='qwen3:4b',
                            prompt_version='p', status='ready', text=content['text'],
                            presentation={'document': content['presentation']['document'],
                                          'translations': {'de': {}, 'ru': 'not a document'}})
        self.assertEqual(ExplanationSerializer(older).data['translations'], {})
