"""Bounded, per-host paced HTTP; no response bodies or credentials are logged."""
from collections import OrderedDict
from decimal import Decimal
import json
import logging
from time import monotonic, sleep
from urllib.parse import urljoin, urlsplit

from curl_cffi import requests

from .errors import SourceError, is_challenge, require_html_response

logger = logging.getLogger(__name__)

# The public registry is served by either goszakup host; each has redirected the
# same page to the other during its migration (observed October-December 2026).
GOSZAKUP_HOSTS = frozenset({'goszakup.gov.kz', 'old.goszakup.gov.kz'})
REDIRECT_STATUSES = frozenset({301, 302, 307, 308})


class _Moved(Exception):
    """Internal: the page moved to the same path on the other goszakup host."""

    def __init__(self, url, status):
        super().__init__(status)
        self.url, self.status = url, status


def mirror_url(url, response):
    """Same path and query on the other goszakup host, or None.

    The Location header only selects the host: its path must match and its query
    is ignored, so a redirect cannot change which record or search is requested.
    """
    if response.status_code not in REDIRECT_STATUSES:
        return None
    source = urlsplit(url)
    try:
        target = urlsplit(urljoin(url, response.headers.get('Location', '')))
        port = target.port
    except ValueError:
        return None
    if (source.hostname not in GOSZAKUP_HOSTS or target.hostname not in GOSZAKUP_HOSTS
            or target.hostname == source.hostname or target.scheme != 'https' or port not in (None, 443)
            or target.username or target.password
            or target.path.rstrip('/') != source.path.rstrip('/')):
        return None
    return source._replace(netloc=target.hostname).geturl()


class HttpTransport:
    ALLOWED_HOSTS = {'goszakup.gov.kz', 'old.goszakup.gov.kz', 'pk.adata.kz', 'portal.kgd.gov.kz',
                     'ows.goszakup.gov.kz'}
    # Each credential header may reach only the service that issued it.
    CREDENTIAL_HOSTS = {'x-portal-token': 'portal.kgd.gov.kz', 'authorization': 'ows.goszakup.gov.kz'}

    def __init__(self, session=None, min_interval=1.5, retries=2, cache_ttl=60,
                 sleeper=sleep, clock=monotonic, heartbeat=None, failure_limit=3, max_requests=None):
        if type(failure_limit) is not int or not 1 <= failure_limit <= 20:
            raise ValueError('source_failure_limit_invalid')
        self.session = session or requests.Session()
        self.min_interval, self.retries, self.cache_ttl = min_interval, retries, cache_ttl
        self.sleeper, self.clock, self.heartbeat = sleeper, clock, heartbeat
        self._last, self._cache = {}, OrderedDict()
        self.failure_limit = failure_limit
        self._failures, self._blocked = {}, set()
        if max_requests is not None and (type(max_requests) is not int or not 1 <= max_requests <= 1000):
            raise ValueError('source_request_budget_invalid')
        self.max_requests, self.requests_made = max_requests, 0

    @property
    def blocked_hosts(self):
        return frozenset(self._blocked)

    def get(self, url, *, timeout=30, headers=None, allow_not_found=False):
        try:
            return self._get(url, timeout=timeout, headers=headers, allow_not_found=allow_not_found)
        except _Moved as moved:
            # Follow one host move; a second move is an ordinary redirect failure.
            try:
                return self._get(moved.url, timeout=timeout, headers=headers, allow_not_found=allow_not_found)
            except _Moved as again:
                raise SourceError(f'source_http_{again.status}') from None

    def get_json(self, url, *, params=None, timeout=30, headers=None):
        """Authenticated JSON responses never enter the HTTP response cache."""
        response = self._get(url, params=params, timeout=timeout, headers=headers, json_response=True)
        return self._decode_json(response)

    def post_json(self, url, payload, *, timeout=30, headers=None):
        """A JSON query sent as a POST body (official KGD search services). Never cached."""
        body = json.dumps(payload, ensure_ascii=False, separators=(',', ':'))
        if len(body) > 4096:
            raise SourceError('source_request_too_large')
        headers = {'Content-Type': 'application/json', 'Accept': 'application/json', **(headers or {})}
        response = self._get(url, timeout=timeout, headers=headers, json_response=True, body=body)
        return self._decode_json(response)

    def fetch_json(self, url, *, timeout=30, headers=None, allow_not_found=False):
        """(status, decoded JSON); a 404 is returned only when allowed, for the caller to verify."""
        response = self._get(url, timeout=timeout, headers=headers, json_response=True,
                             allow_not_found=allow_not_found)
        return response.status_code, self._decode_json(response)

    def _decode_json(self, response):
        content_type = response.headers.get('Content-Type', '').split(';', 1)[0].strip().lower()
        if content_type != 'application/json' and not (content_type.startswith('application/') and content_type.endswith('+json')):
            raise SourceError('source_json_content_type_invalid')

        def reject_constant(value):
            raise ValueError('nonfinite_json_number')

        def unique_object(pairs):
            value = {}
            for key, item in pairs:
                if key in value:
                    raise ValueError('duplicate_json_key')
                value[key] = item
            return value

        try:
            return json.loads(response.text, parse_float=Decimal, parse_constant=reject_constant,
                              object_pairs_hook=unique_object)
        except (ValueError, TypeError, RecursionError):
            raise SourceError('source_json_invalid') from None

    def _get(self, url, *, timeout=30, headers=None, allow_not_found=False, params=None, json_response=False,
             body=None):
        host = urlsplit(url).hostname
        if host in self._blocked:
            raise SourceError('source_batch_circuit_open')
        try:
            response = self._request(url, timeout=timeout, headers=headers, allow_not_found=allow_not_found,
                                     params=params, json_response=json_response, body=body)
        except SourceError as error:
            if error.code in ('source_http_401', 'source_http_403', 'source_challenge_or_rate_limit'):
                self._blocked.add(host)
            elif error.code.startswith('source_http_') or error.code in ('source_request_failed', 'source_empty_response'):
                self._failures[host] = self._failures.get(host, 0) + 1
                if self._failures[host] >= self.failure_limit:
                    self._blocked.add(host)
            raise
        self._failures[host] = 0
        return response

    def _request(self, url, *, timeout=30, headers=None, allow_not_found=False, params=None, json_response=False,
                 body=None):
        parsed = urlsplit(url)
        if (parsed.scheme != 'https' or parsed.hostname not in self.ALLOWED_HOSTS
                or parsed.username or parsed.password or parsed.port not in (None, 443) or parsed.fragment):
            raise SourceError('source_url_not_allowed')
        authenticated = any(key.lower() in ('authorization', 'x-portal-token') for key in (headers or {}))
        if any(self.CREDENTIAL_HOSTS.get(key.lower(), parsed.hostname) != parsed.hostname for key in (headers or {})):
            raise SourceError('source_url_not_allowed')
        cache_enabled = not (json_response or authenticated or params or body is not None)
        key = (url, allow_not_found)
        cached = self._cache.get(key) if cache_enabled else None
        if cached and cached[0] > self.clock():
            self._cache.move_to_end(key)
            return cached[1]
        for attempt in range(self.retries + 1):
            if self.max_requests is not None and self.requests_made >= self.max_requests:
                raise SourceError('source_request_budget_exhausted')
            if self.heartbeat:
                self.heartbeat()
            delay = self.min_interval - (self.clock() - self._last.get(parsed.hostname, -self.min_interval))
            if delay > 0:
                self.sleeper(delay)
            self._last[parsed.hostname] = self.clock()
            response = None
            try:
                options = {'headers': headers or {'User-Agent': 'Mozilla/5.0'}, 'impersonate': 'chrome120',
                           'timeout': timeout, 'allow_redirects': False}
                if params is not None:
                    options['params'] = params
                self.requests_made += 1
                if body is None:
                    response = self.session.get(url, **options)
                else:
                    response = self.session.post(url, data=body.encode('utf-8'), **options)
            except requests.RequestsError as error:
                # Never log the exception message: it can contain authenticated URLs.
                logger.warning('Source transport failed: host=%s curl_code=%s', parsed.hostname,
                               int(getattr(error, 'code', 0) or 0))
                code = 'source_request_failed'
            else:
                if len(response.content if hasattr(response, 'content') else response.text.encode()) > 4 * 1024 * 1024:
                    raise SourceError('source_response_too_large')
                if is_challenge(response):
                    # Stop this run's host immediately; do not retry a challenge.
                    raise SourceError('source_challenge_or_rate_limit')
                elif response.status_code in (408, 500, 502, 503, 504):
                    code = f'source_http_{response.status_code}'
                else:
                    moved = None if (json_response or authenticated) else mirror_url(url, response)
                    if moved:
                        raise _Moved(moved, response.status_code)
                    if json_response and response.status_code != 200 and not (
                            allow_not_found and response.status_code == 404):
                        raise SourceError(f'source_http_{response.status_code}')
                    if not json_response and not (allow_not_found and response.status_code == 404):
                        require_html_response(response)
                    if cache_enabled and response.status_code == 200 and self.cache_ttl > 0:
                        self._cache[key] = (self.clock() + self.cache_ttl, response)
                        while len(self._cache) > 32:
                            self._cache.popitem(last=False)
                    return response
            if attempt == self.retries:
                raise SourceError(code) from None
            retry_after = getattr(response, 'headers', {}).get('Retry-After', '') if response is not None else ''
            delay = (min(60, int(retry_after)) if len(retry_after) < 8 else 60) if retry_after.isdigit() else min(60, 2 ** (attempt + 1))
            self.sleeper(delay)

    def close(self):
        self._cache.clear()
        self.session.close()
