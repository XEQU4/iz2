from django.conf import settings
import json
import logging

from .dto import ResultStatus, SourceResult
from .errors import SourceError
from .normalizers import normalize_bin
from .parsers.adata import fetch_company_data
from .parsers.companies import SupplierRegistryParser
from .parsers.contract_details import ContractDetailsParser
from .parsers.contracts import ContractRegistryParser
from .parsers.kgd import KgdParser, TAXPAYER_SOURCE, DEBT_SOURCE, LEGAL_TYPES, REGISTRATION_TYPES
from .parsers.kgd_status import KGD_STATUS_SOURCE, KgdStatusParser
from .parsers.ows import OwsClient
from .parsers.rnu import RNU_SOURCE, RnuParser
from .transport import HttpTransport

logger = logging.getLogger(__name__)


class SourceProviders:
    """One connection pool and pacing policy per run, shared by all adapters."""
    COMPANY_SOURCES = ('goszakup_supplier', 'adata', RNU_SOURCE, KGD_STATUS_SOURCE)
    # Sources that fill the company profile; the register check is a separate company fact.
    PROFILE_SOURCES = ('goszakup_supplier', 'adata')
    VERSION = '2.5'
    # Sources versioned by their own parser rather than by the shared HTML providers.
    # 2.6: the supplier card places the company by its KATO code.
    SOURCE_VERSIONS = {KGD_STATUS_SOURCE: KgdStatusParser.VERSION}
    # Revisions of one HTML adapter on top of the shared version; a provider with
    # its own VERSION (a replacement adapter) keeps that version.
    HTML_REVISIONS = {'goszakup_supplier': '2.6'}

    @classmethod
    def version_of(cls, source, default=None):
        if source in cls.SOURCE_VERSIONS:
            return cls.SOURCE_VERSIONS[source]
        if default in (None, cls.VERSION):
            return cls.HTML_REVISIONS.get(source, cls.VERSION)
        return default

    def __init__(self, heartbeat=None, transport=None):
        self.transport = transport or HttpTransport(
            min_interval=settings.INGESTION_REQUEST_INTERVAL, heartbeat=heartbeat,
        )
        self.contracts = ContractRegistryParser(self.transport)
        self.contract_details = ContractDetailsParser(self.transport)
        self.companies = SupplierRegistryParser(self.transport)
        self.rnu = RnuParser(self.transport)
        self._kgd = None
        self.kgd_status = KgdStatusParser(self.transport, enabled=settings.ENABLE_KGD_CHECKS,
                                          portal_token=settings.KGD_PORTAL_TOKEN)
        # goszakup OWS replaces the register search and the contract party page
        # only when switched on with a token; otherwise the HTML parsers are used.
        # The participant card stays on HTML: OWS carries no head of organisation.
        self.ows = OwsClient(self.transport, token=settings.GOSZAKUP_API_TOKEN,
                             base_url=settings.GOSZAKUP_OWS_BASE_URL, enabled=settings.GOSZAKUP_USE_OWS)

    def contract_page(self, number):
        return self.contracts.fetch_page(number, include_parties=False)

    def complete_contract(self, record):
        if not self.ows.ready:
            return self.contracts.complete_record(record)
        try:
            return self.ows.complete_record(record)
        except SourceError as error:
            if not error.code.startswith('ows_'):
                raise
            # A record OWS cannot bind exactly is rejected into the retry queue
            # like an ambiguous party page; transport failures still stop the page.
            logger.warning('OWS contract completion rejected: code=%s', error.code)
            raise SourceError('contract_party_identifier_invalid') from None

    def company(self, source, bin_number):
        bin_number = normalize_bin(bin_number)
        if source not in self.COMPANY_SOURCES:
            raise ValueError('unknown_source')
        if source == KGD_STATUS_SOURCE:
            # Official KGD JSON service: its own statuses, provenance URL and token rules.
            return self.kgd_status.fetch(bin_number)
        version = self.version_of(source, self.VERSION)
        ows_register = source == RNU_SOURCE and self.ows.ready
        url = (f'{self.companies.BASE_URL}/ru/registry/supplierreg?filter[name]={bin_number}'
               if source == 'goszakup_supplier' else self.ows.url(f'/rnu/{bin_number}') if ows_register
               else self.rnu.search_url(bin_number) if source == RNU_SOURCE
               else f'https://pk.adata.kz/counterparty/main/company/{bin_number}/basic-info')
        try:
            data = (self.companies.get_supplier_data(bin_number) if source == 'goszakup_supplier'
                    else self.ows.rnu(bin_number) if ows_register
                    else self.rnu.lookup(bin_number) if source == RNU_SOURCE
                    else fetch_company_data(bin_number, self.transport))
            if data is None:
                return SourceResult(source, f'company:{bin_number}', ResultStatus.NOT_FOUND, parser_version=version, source_url=url)
            if normalize_bin(data.get('bin')) != bin_number:
                raise SourceError('enrichment_identity_mismatch')
            data = dict(data)
            raw = data.pop('_raw', dict(data))
            if source == 'goszakup_supplier' and data.get('supplier_id'):
                url = f'{self.companies.BASE_URL}/ru/registry/show_supplier/{data["supplier_id"]}'
            return SourceResult(source, f'company:{bin_number}', ResultStatus.SUCCESS,
                                data=data, raw=raw, parser_version=version, source_url=url)
        except (SourceError, ValueError) as error:
            code = error.code if isinstance(error, SourceError) else 'source_fields_invalid'
            invalid = any(word in code for word in ('invalid', 'mismatch', 'missing', 'unconfirmed', 'ambiguous'))
            return SourceResult(source, f'company:{bin_number}', ResultStatus.INVALID if invalid else ResultStatus.UNAVAILABLE,
                                error_code=code, parser_version=version, source_url=url)

    def close(self):
        self.transport.close()

    def kgd_client(self):
        if self._kgd is None:
            tokens = json.loads(settings.KGD_ACCOUNT_TOKENS_JSON or '{}')
            if not isinstance(tokens, dict) or len(tokens) > 1000:
                raise ValueError('kgd_account_configuration_invalid')
            for key in tokens:
                normalize_bin(key)
            self._kgd = KgdParser(self.transport, enabled=settings.ENABLE_KGD_CHECKS,
                                  portal_token=settings.KGD_PORTAL_TOKEN, account_tokens=tokens,
                                  taxpayer_type=settings.KGD_TAXPAYER_TYPE, timeout=settings.KGD_HTTP_TIMEOUT)
        return self._kgd

    @property
    def kgd_ready(self):
        try:
            return self.kgd_client().ready
        except (ValueError, TypeError):
            return False

    @property
    def kgd_taxpayer_type(self):
        return self.kgd_client().taxpayer_type

    def kgd(self, source, bin_number, *, legal_entity_confirmed=False, taxpayer_name=''):
        bin_number = normalize_bin(bin_number)
        if source not in KgdParser.SOURCE_URLS:
            raise ValueError('kgd_source_invalid')
        try:
            client = self.kgd_client()
        except (ValueError, TypeError):
            return SourceResult(source, f'company:{bin_number}', ResultStatus.NOT_CHECKED,
                                parser_version=KgdParser.VERSION, source_url=KgdParser.SOURCE_URLS[source],
                                error_code='kgd_configuration_invalid')
        return client.fetch(source, bin_number, legal_entity_confirmed=legal_entity_confirmed,
                            taxpayer_name=taxpayer_name)

    def kgd_cache_allowed(self, source, bin_number):
        """Cache cannot bypass the credentials required by the selected service."""
        try:
            client = self.kgd_client()
        except (ValueError, TypeError):
            return False
        if not client.ready:
            return False
        if source == TAXPAYER_SOURCE:
            return client.taxpayer_type in REGISTRATION_TYPES
        return (source == DEBT_SOURCE and client.taxpayer_type in LEGAL_TYPES
                and client._valid_token(client.account_tokens.get(bin_number)))
