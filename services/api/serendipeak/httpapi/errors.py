import logging
from collections.abc import Mapping

from rest_framework.response import Response
from rest_framework.views import exception_handler

from serendipeak.catalog.errors import (
    InvalidPreviewToken,
    MountainNotFound,
    PreviewUnavailable,
    TranslationPreviewUnavailable,
)
from serendipeak.catalog.localization import PUBLIC_LOCALES, UnsupportedLocale
from serendipeak.discovery.errors import NoEligibleMountains
from serendipeak.errors import ApplicationError

logger = logging.getLogger(__name__)

INTERNAL_ERROR = (500, "INTERNAL_ERROR", "Internal server error")
INVALID_CURSOR = (400, "INVALID_CURSOR", "before must be a calendar date written as YYYY-MM-DD")


class InvalidCursor(Exception):
    """A pagination cursor the request carries but the transport cannot read."""


APPLICATION_ERROR_RESPONSES: Mapping[type[ApplicationError], tuple[int, str, str]] = {
    MountainNotFound: (404, "MOUNTAIN_NOT_FOUND", "Mountain not found"),
    # One answer for every way a token can be wrong, so a caller learns nothing about why.
    InvalidPreviewToken: (401, "PREVIEW_NOT_AUTHORIZED", "Preview is not authorized"),
    PreviewUnavailable: (404, "MOUNTAIN_NOT_FOUND", "Mountain not found"),
    TranslationPreviewUnavailable: (
        404,
        "TRANSLATION_DRAFT_NOT_FOUND",
        "Translation draft not found",
    ),
    NoEligibleMountains: (503, "NO_ELIGIBLE_MOUNTAINS", "No mountains are available for discovery"),
    UnsupportedLocale: (
        400,
        "UNSUPPORTED_LOCALE",
        f"locale must be one of {', '.join(PUBLIC_LOCALES)}",
    ),
}


def error_response(status: int, code: str, message: str) -> Response:
    response = Response({"error": {"code": code, "message": message}}, status=status)
    # django.request skips responses marked as logged. Mapped errors are expected answers and
    # the 500 path already logs its traceback, so neither is logged again at ERROR.
    response._has_been_logged = True

    return response


def api_exception_handler(exception, context):
    if isinstance(exception, InvalidCursor):
        return error_response(*INVALID_CURSOR)

    mapped = APPLICATION_ERROR_RESPONSES.get(type(exception))
    if mapped is not None:
        return error_response(*mapped)

    framework_response = exception_handler(exception, context)
    if framework_response is not None:
        return framework_response

    request = context["request"]
    logger.error(
        "Unhandled error on %s %s",
        request.method,
        request.path,
        exc_info=exception,
    )

    return error_response(*INTERNAL_ERROR)
