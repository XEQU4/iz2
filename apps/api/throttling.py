"""Atomic authentication quotas and an explicit single trusted-proxy policy."""
import ipaddress
import logging
import math
import threading
import time
import unicodedata
import uuid
from collections.abc import Mapping
from functools import lru_cache

import redis
from django.conf import settings
from django.core.cache import cache
from django.http import HttpResponse
from django.utils.crypto import salted_hmac
from django.utils.deprecation import MiddlewareMixin
from redis.backoff import NoBackoff
from redis.retry import Retry
from rest_framework.throttling import BaseThrottle

from . import common  # module reference: common itself builds views that use these throttles

security_log = logging.getLogger('iz2.security')


class ThrottleUnavailable(Exception):
    """The shared quota store cannot safely admit an authentication attempt."""


def _address(value):
    try:
        if not isinstance(value, str) or '%' in value:
            return None
        address = ipaddress.ip_address(value)
        return address.ipv4_mapped if getattr(address, 'ipv4_mapped', None) else address
    except (ValueError, TypeError):
        return None


def trusted_proxy(request):
    peer = _address(request.META.get('REMOTE_ADDR'))
    return peer is not None and any(peer in ipaddress.ip_network(network)
        for network in settings.AUTH_TRUSTED_PROXY_CIDRS)


def client_address(request):
    """The client's address for quotas, the admin rule and security logs.

    Forwarding headers count only when the direct peer is in
    AUTH_TRUSTED_PROXY_CIDRS (set in .env; Caddy's fixed address in Compose).
    From it: X-IZ2-Client-IP (Caddy overwrites it), else X-Real-IP, else the last
    X-Forwarded-For entry (the one the proxy itself appended; earlier entries
    are whatever the client sent). From any other peer, or with no usable
    header, the peer address (REMOTE_ADDR) is used, so a direct client cannot
    choose its own quota.
    """
    if trusted_proxy(request):
        forwarded_for = request.META.get('HTTP_X_FORWARDED_FOR') or ''
        for value in (request.META.get('HTTP_X_IZ2_CLIENT_IP'), request.META.get('HTTP_X_REAL_IP'),
                      forwarded_for.rsplit(',', 1)[-1].strip()):
            forwarded = _address(value)
            if forwarded is not None:
                return str(forwarded)
    return str(_address(request.META.get('REMOTE_ADDR')) or 'unknown')


class TrustedProxyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not trusted_proxy(request):
            # SecurityMiddleware otherwise trusts this header from every peer
            # whenever SECURE_PROXY_SSL_HEADER is enabled.
            for header in ('HTTP_X_FORWARDED_PROTO', 'HTTP_X_IZ2_CLIENT_IP', 'HTTP_X_REAL_IP', 'HTTP_X_FORWARDED_FOR'):
                request.META.pop(header, None)
        return self.get_response(request)


# One Lua operation checks and consumes all dimensions. Redis server time avoids
# worker-clock drift; a rolling window avoids double bursts at minute boundaries.
# Rejected requests do not extend an account lockout. Only HMAC keys are stored.
_CONSUME = """
local stamp = redis.call('TIME')
local now = stamp[1] * 1000 + math.floor(stamp[2] / 1000)
local duration = tonumber(ARGV[1])
local limit = tonumber(ARGV[2])
local wait = 0
for _, key in ipairs(KEYS) do
    redis.call('ZREMRANGEBYSCORE', key, '-inf', now - duration)
    if redis.call('ZCARD', key) >= limit then
        local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
        wait = math.max(wait, tonumber(oldest[2]) + duration - now)
    end
end
if wait > 0 then return wait end
for _, key in ipairs(KEYS) do
    redis.call('ZADD', key, now, ARGV[3])
    redis.call('PEXPIRE', key, duration)
end
return 0
"""
_local_lock = threading.Lock()


@lru_cache(maxsize=4)
def _redis_client(url):
    return redis.Redis.from_url(url, socket_connect_timeout=1, socket_timeout=1,
        retry=Retry(NoBackoff(), 0), max_connections=16)


def _consume(keys, limit, duration):
    if settings.AUTH_THROTTLE_REDIS_URL:
        try:
            wait_ms = _redis_client(settings.AUTH_THROTTLE_REDIS_URL).eval(
                _CONSUME, len(keys), *keys, duration * 1000, limit, uuid.uuid4().hex)
        except (redis.RedisError, ValueError, OSError) as error:
            # No local fallback: that would reset the shared limit on an outage.
            raise ThrottleUnavailable from error
        return wait_ms / 1000
    with _local_lock:
        now = time.time()
        histories = {key: [stamp for stamp in cache.get(key, []) if stamp > now - duration]
            for key in keys}
        wait = max((stamps[0] + duration - now for stamps in histories.values()
            if len(stamps) >= limit), default=0)
        if not wait:
            for key, stamps in histories.items():
                cache.set(key, [*stamps, now], timeout=duration)
        return wait


def consume_auth_quota(request, scope, username=None, *, include_address=True, kind='username'):
    rate = settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'][scope]
    count, period = rate.split('/')
    duration = {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}[period[0]]
    identities = [('ip', client_address(request))] if include_address else []
    if scope == 'api_login' and isinstance(username, str) and username.strip():
        identities.append((kind, unicodedata.normalize('NFKC', username.strip()).casefold()))
    elif scope in {'api_account', 'api_password', 'api_data', 'api_search', 'api_confirm_mail'} and request.user.is_authenticated:
        identities.append(('user', str(request.user.pk)))
    keys = [f'{settings.AUTH_THROTTLE_KEY_PREFIX}:{scope}:{kind}:' +
        salted_hmac('iz2-auth-throttle', identity, algorithm='sha256').hexdigest()
        for kind, identity in identities]
    return _consume(keys, int(count), duration)


# Accounts created per client address and per network (IPv4 /24, IPv6 /64), so a
# script cannot create accounts in bulk by rotating addresses within one network.
# The limit is checked before the request is read and counted only when an account
# is created: once reached, every registration from there gets the same 429, so it
# never tells a free name from a taken one.
_REGISTRATION_SCOPES = ('api_register_address', 'api_register_network')
_PEEK = """
local stamp = redis.call('TIME')
local now = stamp[1] * 1000 + math.floor(stamp[2] / 1000)
local wait = 0
for index, key in ipairs(KEYS) do
    local duration = tonumber(ARGV[index * 2 - 1])
    local limit = tonumber(ARGV[index * 2])
    redis.call('ZREMRANGEBYSCORE', key, '-inf', now - duration)
    if redis.call('ZCARD', key) >= limit then
        local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
        wait = math.max(wait, tonumber(oldest[2]) + duration - now)
    end
end
return wait
"""
_RECORD = """
local stamp = redis.call('TIME')
local now = stamp[1] * 1000 + math.floor(stamp[2] / 1000)
for index, key in ipairs(KEYS) do
    redis.call('ZADD', key, now, ARGV[#KEYS + 1] .. index)
    redis.call('PEXPIRE', key, tonumber(ARGV[index]))
end
return 0
"""


def client_network(request):
    address = _address(client_address(request))
    if address is None:
        return 'unknown'
    return str(ipaddress.ip_network(f'{address}/{24 if address.version == 4 else 64}', strict=False))


def _registration_limits(request):
    identities = {'api_register_address': client_address(request),
                  'api_register_network': client_network(request)}
    limits = []
    for scope in _REGISTRATION_SCOPES:
        count, period = settings.REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'][scope].split('/')
        duration = {'s': 1, 'm': 60, 'h': 3600, 'd': 86400}[period[0]]
        key = f'{settings.AUTH_THROTTLE_KEY_PREFIX}:{scope}:' + salted_hmac(
            'iz2-auth-throttle', identities[scope], algorithm='sha256').hexdigest()
        limits.append((key, int(count), duration))
    return limits


def registration_wait(request):
    """Seconds until this address and network may create another account (0: now)."""
    limits = _registration_limits(request)
    if settings.AUTH_THROTTLE_REDIS_URL:
        args = [value for _, limit, duration in limits for value in (duration * 1000, limit)]
        try:
            wait_ms = _redis_client(settings.AUTH_THROTTLE_REDIS_URL).eval(
                _PEEK, len(limits), *[key for key, _, _ in limits], *args)
        except (redis.RedisError, ValueError, OSError) as error:
            raise ThrottleUnavailable from error
        return wait_ms / 1000
    with _local_lock:
        now = time.time()
        waits = [0]
        for key, limit, duration in limits:
            stamps = [stamp for stamp in cache.get(key, []) if stamp > now - duration]
            if len(stamps) >= limit:
                waits.append(stamps[0] + duration - now)
        return max(waits)


def record_registration(request):
    """Count one created account against its address and network."""
    limits = _registration_limits(request)
    if settings.AUTH_THROTTLE_REDIS_URL:
        try:
            _redis_client(settings.AUTH_THROTTLE_REDIS_URL).eval(
                _RECORD, len(limits), *[key for key, _, _ in limits],
                *[duration * 1000 for _, _, duration in limits], uuid.uuid4().hex)
        except (redis.RedisError, ValueError, OSError):
            security_log.warning('registration_quota_unrecorded')
        return
    with _local_lock:
        now = time.time()
        for key, _, duration in limits:
            stamps = [stamp for stamp in cache.get(key, []) if stamp > now - duration]
            cache.set(key, [*stamps, now], timeout=duration)


class AuthenticationThrottle(BaseThrottle):
    def allow_request(self, request, view):
        data = request.data if view.throttle_scope == 'api_login' else {}
        username = data.get('username') if isinstance(data, Mapping) else None
        try:
            self.wait_seconds = consume_auth_quota(request, view.throttle_scope, username)
        except ThrottleUnavailable:
            error = common.ApiError('authentication_unavailable',
                'Account access is temporarily unavailable. Please try again shortly.', 503)
            error.wait = 5
            raise error from None
        return not self.wait_seconds

    def wait(self):
        return self.wait_seconds


SEARCH_PARAMETERS = ('search',)


class DataThrottle(BaseThrottle):
    """Per-account quotas for signed-in API use; a search also spends the search quota.

    Anonymous requests to data are refused by the permission check, which runs
    before throttling; anonymous calls to public routes share one quota per address.
    """
    wait_seconds = 0

    def allow_request(self, request, view):
        if not request.user.is_authenticated:
            try:
                self.wait_seconds = consume_auth_quota(request, 'api_anon')
            except ThrottleUnavailable:
                error = common.ApiError('quota_unavailable', 'The request quota is temporarily unavailable. Please try again shortly.', 503)
                error.wait = 5
                raise error from None
            return not self.wait_seconds
        scopes = ['api_data']
        if any(str(request.query_params.get(name, '')).strip() for name in SEARCH_PARAMETERS):
            scopes.append('api_search')
        try:
            self.wait_seconds = max(consume_auth_quota(request, scope, include_address=False) for scope in scopes)
        except ThrottleUnavailable:
            error = common.ApiError('quota_unavailable', 'The request quota is temporarily unavailable. Please try again shortly.', 503)
            error.wait = 5
            raise error from None
        return not self.wait_seconds

    def wait(self):
        return self.wait_seconds


def admin_address_allowed(request):
    if settings.ADMIN_TUNNEL_ONLY:
        # Relayed requests never qualify: the proxy may see a masked peer (for
        # example Docker's IPv6 relay), so only the direct peer counts.
        if trusted_proxy(request):
            return False
        address = _address(request.META.get('REMOTE_ADDR'))
    else:
        address = _address(client_address(request))
    return address is not None and any(address in ipaddress.ip_network(network, strict=False)
                                       for network in settings.ADMIN_ALLOWED_CIDRS)


class AdminLoginThrottleMiddleware(MiddlewareMixin):
    def process_view(self, request, view_func, view_args, view_kwargs):
        match = request.resolver_match
        if match is not None and match.app_name == 'admin' and not admin_address_allowed(request):
            # Outside ADMIN_ALLOWED_CIDRS the admin does not exist.
            return HttpResponse('Not found.', status=404, content_type='text/plain; charset=utf-8')
        if (request.method != 'POST' or match is None
                or match.app_name != 'admin' or match.url_name != 'login'):
            return None
        try:
            wait = consume_auth_quota(request, 'api_login', request.POST.get('username'))
        except ThrottleUnavailable:
            return HttpResponse('Account access is temporarily unavailable. Please try again shortly.',
                status=503, headers={'Cache-Control': 'no-store', 'Retry-After': '5'})
        if wait:
            return HttpResponse('Too many sign-in attempts. Please try again later.', status=429,
                headers={'Cache-Control': 'no-store', 'Retry-After': str(math.ceil(wait))})
        return None
