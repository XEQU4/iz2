"""Region and settlement from a 9-digit KATO code (classifier of administrative-
territorial objects, Bureau of National Statistics).

A code reads AB CD EF HHH: AB is the region or city of republican significance,
CD the district or city administration ("Г.А."), EF the rural district or town,
HHH the settlement. Names come from the versioned directory in data/kato.json
(see scripts/build_kato_directory.py); a code missing from it resolves nothing,
so an outdated code never produces a guessed place.
"""
from functools import lru_cache
import json
import pathlib
import re

DIRECTORY = pathlib.Path(__file__).resolve().parent / 'data' / 'kato.json'
# Astana, Almaty and Shymkent are both the region and the city.
REPUBLICAN_CITIES = ('71', '75', '79')


@lru_cache(maxsize=1)
def directory():
    document = json.loads(DIRECTORY.read_text(encoding='utf-8'))
    return document


def names():
    return directory()['names']


def version():
    document = directory()
    return f"kato-{document['published']}"


def is_city(name):
    return name.startswith('г.')


def resolve(code):
    """{'kato', 'region', 'city'} for a known code, else None.

    `city` is the settlement when the code names one, the city for a city
    administration, otherwise the district; it is never the region repeated,
    except for the three cities of republican significance.
    """
    code = re.sub(r'\s+', '', code or '')
    if not re.fullmatch(r'[0-9]{9}', code):
        return None
    table = names()
    exact = table.get(code)
    region = table.get(code[:2] + '0000000')
    if exact is None or region is None:
        return None
    if code[:2] in REPUBLICAN_CITIES:
        return {'kato': code, 'region': region, 'city': region}
    if code[2:] == '0000000':
        return {'kato': code, 'region': region, 'city': ''}
    district = table.get(code[:4] + '00000', '')
    administration = district.endswith('Г.А.')
    if code[6:] != '000' or is_city(exact):
        city = exact
    elif administration:
        city = table.get(code[:4] + '10000', district)
    else:
        city = district
    if city.endswith('Г.А.'):
        city = table.get(code[:4] + '10000', city)
    return {'kato': code, 'region': region, 'city': city}
