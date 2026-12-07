"""Pages with saved records need a signed-in account; the server enforces it.

The versioned API refuses anonymous data requests through DRF permissions. This
middleware covers the HTML side: the React routes that show records and the
older Django pages. An anonymous GET is sent to the sign-in page with the
original address in `next`; any other method is refused. The landing page,
About, account pages, API docs, health checks and the admin stay reachable.
"""
from urllib.parse import quote

from django.http import JsonResponse
from django.shortcuts import redirect

LOGIN_PATH = '/app/login'
# Older Django pages and their JSON helpers.
LEGACY_PREFIXES = ('/legacy/', '/analysis/', '/clusters/', '/companies/', '/owners/')
# React routes under /app/ that show saved records.
APP_DATA_ROUTES = ('companies', 'people', 'contracts', 'clusters')


def needs_account(path):
    if path.startswith(LEGACY_PREFIXES):
        return True
    if not path.startswith('/app/'):
        return False
    first = path[len('/app/'):].split('/', 1)[0]
    return first in APP_DATA_ROUTES


def login_url(next_path):
    return f'{LOGIN_PATH}?next={quote(next_path, safe="/")}'


class SignedInDataMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        if not request.user.is_authenticated and needs_account(request.path):
            if request.method in ('GET', 'HEAD'):
                response = redirect(login_url(request.get_full_path()))
                response['Cache-Control'] = 'no-store'
                return response
            return JsonResponse({'error': {'code': 'not_authenticated',
                                           'message': 'Sign in to view saved records.'}}, status=403)
        return self.get_response(request)
