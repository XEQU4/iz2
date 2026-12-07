"""A main contract and its amendments form one family.

The registry numbers versions `<base>/00`, `<base>/01`, … and lists each
amendment with the contract's full amount after that amendment. A family is
therefore counted once, by its latest saved version, and shown once, by its main
contract (or its earliest saved version when the main contract was signed before
the saved period). The contract card's "main contract number" confirms the
family when it has been read; until then the number pattern is used.
"""
import re

from django.db import transaction

from .models import Contract

VERSION_SUFFIX = re.compile(r'^(?P<base>.+)/(?P<version>[0-9]{2,4})$')


def number_family(number):
    """(family number, version) from a registry number; no suffix is version 0."""
    number = (number or '').strip()
    match = VERSION_SUFFIX.match(number)
    if not match:
        return number, 0
    width = len(match['version'])
    return f"{match['base']}/{'0' * width}", int(match['version'])


def version_key(row):
    """Later version first by number, then by signing date and saved order."""
    return (row.version, row.contract_date, row.pk)


def family_flags(rows):
    """{pk: (is_current_version, is_family_head)} for the rows of one family."""
    rows = list(rows)
    if not rows:
        return {}
    current = max(rows, key=version_key)
    mains = [row for row in rows if row.kind == Contract.Kind.MAIN or (not row.kind and row.version == 0)]
    head = min(mains or rows, key=version_key)
    return {row.pk: (row.pk == current.pk, row.pk == head.pk) for row in rows}


@transaction.atomic
def refresh_families(family_numbers=None):
    """Recompute the current-version and head flags; returns the rows changed."""
    queryset = Contract.objects.all()
    if family_numbers is not None:
        queryset = queryset.filter(family_number__in=set(family_numbers))
    families = {}
    for row in queryset.only('pk', 'family_number', 'contract_number', 'version', 'kind', 'contract_date',
                             'is_current_version', 'is_family_head').order_by('pk'):
        families.setdefault(row.family_number or row.contract_number, []).append(row)
    changed = []
    for rows in families.values():
        flags = family_flags(rows)
        for row in rows:
            current, head = flags[row.pk]
            if (row.is_current_version, row.is_family_head) != (current, head):
                row.is_current_version, row.is_family_head = current, head
                changed.append(row)
    Contract.objects.bulk_update(changed, ['is_current_version', 'is_family_head'], batch_size=500)
    return len(changed)
