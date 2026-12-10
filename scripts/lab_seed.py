"""Fictional records for the isolated security lab (scripts/lab.ps1); never the working database.

Run inside the lab web container only:
    docker compose -p iz2-lab ... exec -T -e IZ2_LAB=1 web python scripts/lab_seed.py
It refuses unless IZ2_LAB=1, the database host is the Compose service "db" and the
database holds no companies yet. Nothing here calls a source or a model.
"""
from datetime import date, timedelta
from decimal import Decimal
import hashlib
import json
import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'config.settings')
import django  # noqa: E402

django.setup()
from django.conf import settings  # noqa: E402
from django.db import transaction  # noqa: E402
from django.utils import timezone  # noqa: E402

from apps.ai.services import prepare_analysis  # noqa: E402
from apps.companies.kato import resolve, version as kato_version  # noqa: E402
from apps.companies.models import Supplier  # noqa: E402
from apps.contracts.families import number_family, refresh_families  # noqa: E402
from apps.contracts.models import Contract, ContractItem  # noqa: E402
from apps.graph.models import RiskCluster  # noqa: E402
from apps.graph.services import rebuild_clusters  # noqa: E402
from apps.ingestion.models import IngestionRun, SelectedFact, SourceObservation  # noqa: E402
from apps.ingestion.tests.helpers import verified_role  # noqa: E402
from apps.owners.models import Director  # noqa: E402


def fingerprint(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def seed():
    observed = timezone.now() - timedelta(hours=2)
    run = IngestionRun.objects.create(mode='enrich', status='succeeded', finished_at=observed,
        options={'synthetic_only': True, 'purpose': 'security lab'})
    companies = []
    # name, KATO, address, phone, email. Codes are real classifier entries; names, addresses and
    # contacts are invented and say so ("Демо", "Пример", "Образец", example.invalid).
    rows = [
        ('ТОО «Демо Строй»', '710000000', 'ул. Демонстрационная, 12', '', 'stroy@demo.example.invalid'),
        ('ТОО «Пример Логистик»', '750000000', 'ул. Примерная, 3', '', 'logistic@demo.example.invalid'),
        ('ТОО «Образец Системс»', '351010000', 'ул. Тестовая, 8', '', 'systems@demo.example.invalid'),
        ('ТОО «Демо Инжиниринг»', '151010000', 'ул. Макетная, 4', '+7 000 000 00 42', 'eng@demo.example.invalid'),
        ('ИП «Пример»', '391010000', 'ул. Макетная, 4', '+7 000 000 00 42', 'ip@demo.example.invalid'),
        ('ТОО «Демо Трейд»', '231010000', 'ул. Портовая (демо), 21', '', 'office@trade.demo.example.invalid'),
        ('ТОО «Пример Принт»', '271010000', 'ул. Речная (демо), 7', '', 'office@trade.demo.example.invalid'),
        ('ТОО «Образец Офис»', '', 'ул. Тестовая, 8', '', 'office@demo.example.invalid'),
        ('ГУ «Демо Заказчик»', '431010000', 'ул. Университетская (демо), 6', '', 'zakazchik@demo.example.invalid'),
    ]
    customer_index = len(rows) - 1
    for index, (name, kato, address, phone, email) in enumerate(rows):
        place = resolve(kato) if kato else None
        if place:
            region, city, source = place['region'], place['city'], 'kato'
        else:
            region, city, source = 'Карагандинская область', 'г.Караганда', 'address'
        company = Supplier.objects.create(
            bin=f'{88001 + index:012}', name=name,
            city=city, region=region, address=address, phone=phone, email=email,
            kato=kato, location_source=source,
            company_status='Active', registration_date=date(2014 + index, 3, 14),
            is_supplier=index != customer_index, is_customer=index == customer_index,
            description='Вымышленная организация для демонстрационного стенда (fictional demo record).',
        )
        values = {field: getattr(company, field) for field in
            ('bin', 'name', 'city', 'region', 'address', 'phone', 'email', 'kato', 'location_source',
             'company_status', 'is_supplier', 'is_customer')}
        values['registration_date'] = company.registration_date.isoformat()
        obs = SourceObservation.objects.create(
            run=run, source='goszakup_supplier', subject_key=f'company:{company.bin}',
            supplier=company, status='success', fingerprint=fingerprint(values),
            observed_at=observed, parser_version='synthetic-lab-1', normalized_values=values,
            raw_values={'synthetic_only': True, 'kato_directory': kato_version()}, source_url='',
        )
        for field in values:
            SelectedFact.objects.create(supplier=company, field=field, observation=obs)
        companies.append(company)
    names = ('Иванов Демо Иванович', 'Петрова Пример Сергеевна', 'Сидоров Тест Ахметович')
    directors = [Director.objects.create(full_name=name) for name in names]
    # Group 1: one verified director for three suppliers. Group 2: two contact types shared.
    for index, company in enumerate(companies[:5]):
        director = directors[0] if index < 3 else directors[index - 2]
        verified_role(company, director, start_date=date(2022, 1, 1), observed_from=observed)
        company.director_name = director.full_name
        company.save(update_fields=['director_name'])
    customer = companies[customer_index]
    # Method and subject type as the registry card writes them (Russian source text).
    subjects = [
        ('Поставка лабораторного оборудования', 'Зертханалық жабдық', 'Товар', 'Открытый конкурс'),
        ('Обслуживание сети кампуса', 'Желіге қызмет көрсету', 'Услуга', 'Запрос ценовых предложений'),
        ('Поставка технического оборудования', 'Техникалық жабдық', 'Товар', 'Электронный магазин'),
        ('Техническое обследование зданий', 'Ғимаратты тексеру', 'Услуга', 'Из одного источника'),
        ('Сопровождение цифрового архива', 'Цифрлық мұрағат', 'Услуга', 'Открытый конкурс'),
        ('Оснащение учебных аудиторий', 'Оқу бөлмесінің жабдығы', 'Товар', 'Запрос ценовых предложений'),
        ('Поддержка рабочих мест', 'Жұмыс орындарына қолдау', 'Услуга', 'Из одного источника'),
        ('Поставка библиотечного оборудования', 'Кітапхана жабдығы', 'Товар', 'Электронный магазин'),
    ]
    amended = {0: 2, 4: 1, 9: 1}
    for index in range(24):
        supplier = companies[index % (customer_index)]
        title, title_kk, kind_of, method = subjects[index % len(subjects)]
        base = Decimal('420000.00') + Decimal(index % 7) * Decimal('185750.00')
        for version in range(amended.get(index, 0) + 1):
            number = f'ДЕМО-2026-{index + 1:03}/{version:02}'
            family, _ = number_family(number)
            amount = base + Decimal(version) * Decimal('64500.00')
            contract = Contract.objects.create(
                supplier=supplier, customer=customer, contract_number=number,
                contract_gos_id=None, tender_id=f'ДЕМО-ЛОТ-{index + 1:03}',
                title=title, subject=title, subject_kk=title_kk,
                subject_type=kind_of, procurement_method=method, amount=amount,
                kind=Contract.Kind.MAIN if version == 0 else Contract.Kind.AMENDMENT, version=version,
                family_number=family,
                contract_date=date(2026, 11, 20) - timedelta(days=index * 4) + timedelta(days=version * 6),
                customer_name=customer.name, customer_bin=customer.bin,
            )
            values = {'contract_number': number, 'supplier_bin': supplier.bin, 'customer_bin': customer.bin,
                      'title': contract.title, 'amount': str(amount), 'contract_date': contract.contract_date.isoformat()}
            SourceObservation.objects.create(
                run=run, source='goszakup_contract', subject_key=f'contract:{number}',
                contract=contract, supplier=supplier, status='success', fingerprint=fingerprint(values),
                observed_at=observed, parser_version='synthetic-lab-1', normalized_values=values,
                raw_values={'synthetic_only': True}, source_url='',
            )
            details = {'contract_number': number, 'kind': contract.kind, 'main_number': family,
                       'subject': contract.subject, 'subject_kk': title_kk, 'subject_type': kind_of}
            card = SourceObservation.objects.create(
                run=run, source='goszakup_contract_details', subject_key=f'contract:{number}',
                contract=contract, supplier=supplier, status='success', fingerprint=fingerprint(details),
                observed_at=observed, parser_version='details-1.0', normalized_values=details,
                raw_values={'synthetic_only': True}, source_url='',
            )
            contract.details_observation = card
            contract.save(update_fields=['details_observation'])
            lines = [(title, Decimal('3.000'), 'шт', (amount * Decimal('0.8') / 3).quantize(Decimal('0.01'))),
                     ('Доставка и монтаж', Decimal('1.000'), 'услуга', None)]
            spent = Decimal('0')
            for position, (name, quantity, unit, price) in enumerate(lines, start=1):
                price = price if price is not None else amount - spent
                total = (price * quantity).quantize(Decimal('0.01'))
                spent += total
                ContractItem.objects.create(contract=contract, position=position, ktru=f'000000.000.{position:06}',
                                            name=name, quantity=quantity, unit=unit, unit_price=price,
                                            amount=total, observation=card)
    refresh_families()
    rebuild_clusters()
    for cluster in RiskCluster.objects.filter(is_active=True):
        prepare_analysis(cluster.pk)


def main():
    if os.environ.get('IZ2_LAB') != '1' or settings.DATABASES['default'].get('HOST') != 'db':
        raise SystemExit('Refusing: run only inside the lab web container with IZ2_LAB=1.')
    if Supplier.objects.exists():
        print('Lab database already has companies; nothing seeded.')
        return
    with transaction.atomic():
        seed()
    print(f'Seeded {Supplier.objects.count()} fictional companies, {Contract.objects.count()} contract records, '
          f'{RiskCluster.objects.filter(is_active=True).count()} groups.')


if __name__ == '__main__':
    main()
