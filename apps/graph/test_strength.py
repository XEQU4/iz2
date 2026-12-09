from django.test import SimpleTestCase

from apps.graph.strength import pair_evidence, pair_level


def company(pk):
    return {'id': f'company:{pk}', 'kind': 'company', 'company_id': pk, 'name': f'C{pk}'}


def link(pk, target, kind, common=False):
    return {'id': f'{pk}-{target}', 'source': f'company:{pk}', 'target': target, 'type': kind,
            'company_id': pk, 'confidence': '0.250', 'common_contact': common}


def payload(companies, links):
    return {'nodes': [company(pk) for pk in companies], 'links': links}


class PairLevelTests(SimpleTestCase):
    def test_levels(self):
        self.assertEqual(pair_level({'director'}), 'strong')
        self.assertEqual(pair_level({'owner', 'phone'}), 'strong')
        self.assertEqual(pair_level({'address', 'phone', 'email'}), 'strong')
        self.assertEqual(pair_level({'address', 'phone'}), 'medium')
        self.assertEqual(pair_level({'email'}), 'weak')
        self.assertIsNone(pair_level(set()))


class PairEvidenceTests(SimpleTestCase):
    def test_pairs_count_distinct_signal_types(self):
        graph = payload([1, 2, 3], [
            link(1, 'contact:phone:a', 'phone'), link(2, 'contact:phone:a', 'phone'),
            link(1, 'contact:phone:b', 'phone'), link(2, 'contact:phone:b', 'phone'),
            link(1, 'contact:address:x', 'address'), link(2, 'contact:address:x', 'address'),
            link(2, 'person:9', 'director'), link(3, 'person:9', 'director'),
        ])
        result = pair_evidence(graph)
        pairs = {tuple(row['company_ids']): row for row in result['pairs']}
        self.assertEqual(pairs[(1, 2)]['strength'], 'medium')
        self.assertEqual(pairs[(1, 2)]['signals'], ['address', 'phone'])
        # Two phone numbers are one type: two different signals, three shared values.
        self.assertEqual((pairs[(1, 2)]['signal_count'], pairs[(1, 2)]['shared_values']), (2, 3))
        self.assertEqual((pairs[(2, 3)]['strength'], pairs[(2, 3)]['signals']), ('strong', ['director']))
        self.assertNotIn((1, 3), pairs)
        self.assertEqual([row['company_ids'] for row in result['pairs']], [[2, 3], [1, 2]])
        self.assertEqual(result['counts'], {'strong': 1, 'medium': 1, 'weak': 0})
        # 1-2 needs the medium link: the group is only as strong as its weakest needed link.
        self.assertEqual(result['level'], 'medium')
        self.assertIn('not evidence of affiliation or a violation', result['limitation'])

    def test_group_level_uses_the_strongest_path(self):
        graph = payload([1, 2, 3], [
            link(1, 'person:5', 'owner'), link(2, 'person:5', 'owner'), link(3, 'person:5', 'owner'),
            link(1, 'contact:email:e', 'email'), link(3, 'contact:email:e', 'email'),
        ])
        result = pair_evidence(graph)
        self.assertEqual(result['level'], 'strong')
        self.assertEqual(result['counts'], {'strong': 3, 'medium': 0, 'weak': 0})

    def test_high_frequency_contacts_do_not_count(self):
        graph = payload([1, 2], [link(1, 'contact:address:big', 'address', True),
                                 link(2, 'contact:address:big', 'address', True),
                                 link(1, 'contact:email:e', 'email'), link(2, 'contact:email:e', 'email')])
        row = pair_evidence(graph)['pairs'][0]
        self.assertEqual((row['strength'], row['signals'], row['excluded_values']), ('weak', ['email'], 1))

    def test_disconnected_or_empty_graphs_have_no_group_level(self):
        self.assertIsNone(pair_evidence({})['level'])
        self.assertIsNone(pair_evidence(payload([1], []))['level'])
        graph = payload([1, 2, 3], [link(1, 'contact:phone:a', 'phone'), link(2, 'contact:phone:a', 'phone')])
        self.assertIsNone(pair_evidence(graph)['level'])

    def test_limit_keeps_the_total(self):
        links = [link(pk, 'person:1', 'director') for pk in range(1, 8)]
        result = pair_evidence(payload(range(1, 8), links), limit=5)
        self.assertEqual((result['total_pairs'], len(result['pairs'])), (21, 5))

    def test_row_order_does_not_change_the_result(self):
        links = [link(1, 'contact:phone:a', 'phone'), link(2, 'contact:phone:a', 'phone'),
                 link(2, 'contact:email:e', 'email'), link(3, 'contact:email:e', 'email')]
        self.assertEqual(pair_evidence(payload([3, 1, 2], links[::-1])), pair_evidence(payload([1, 2, 3], links)))
