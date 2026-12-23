import ipaddress
import logging

from django.conf import settings
from django.db import connection
from django.http import Http404, JsonResponse
from django.views.decorators.http import require_GET
from redis import Redis

logger = logging.getLogger(__name__)


@require_GET
def health_live(request):
    return JsonResponse({"status": "ok"})


def from_loopback(request):
    """The direct peer is this machine. Forwarded headers never count here."""
    try:
        address = ipaddress.ip_address(request.META.get("REMOTE_ADDR", ""))
    except ValueError:
        return False
    return (address.ipv4_mapped or address).is_loopback if address.version == 6 else address.is_loopback


@require_GET
def health_ready(request):
    # Dependency state is for this host and its container health check only.
    if not from_loopback(request):
        raise Http404
    checks = {"database": False, "broker": False}
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            checks["database"] = cursor.fetchone() == (1,)
    except Exception:
        logger.warning("Readiness database check failed")
    try:
        with Redis.from_url(settings.CELERY_BROKER_URL, socket_connect_timeout=2, socket_timeout=2) as client:
            checks["broker"] = bool(client.ping())
    except Exception:
        logger.warning("Readiness broker check failed")
    ready = all(checks.values())
    return JsonResponse({"status": "ok" if ready else "unavailable", "checks": checks}, status=200 if ready else 503)
