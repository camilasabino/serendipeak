from django.conf import settings
from django.middleware.security import SecurityMiddleware as DjangoSecurityMiddleware


class SecurityMiddleware(DjangoSecurityMiddleware):
    """Sends the HSTS rollback value Django itself will not.

    The framework writes Strict-Transport-Security only when SECURE_HSTS_SECONDS is positive, so
    an explicit zero would otherwise look the same as leaving the variable unset. A browser drops
    a policy it has already stored only after it receives max-age=0 on an HTTPS response.
    """

    def __init__(self, get_response):
        super().__init__(get_response)
        self.hsts_explicit_zero = settings.HSTS_EXPLICIT_ZERO

    def process_response(self, request, response):
        response = super().process_response(request, response)
        if (
            self.hsts_explicit_zero
            and request.is_secure()
            and "Strict-Transport-Security" not in response
        ):
            response.headers["Strict-Transport-Security"] = "max-age=0"
        return response
