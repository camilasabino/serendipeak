import re
from datetime import date

from rest_framework.response import Response
from rest_framework.views import APIView

from serendipeak.catalog.errors import InvalidPreviewToken
from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.catalog.get_mountain_preview import GetMountainPreview
from serendipeak.catalog.get_translation_preview import GetTranslationPreview
from serendipeak.catalog.localization import SOURCE_LOCALE
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import ListPastDiscoveries
from serendipeak.httpapi.errors import InvalidCursor
from serendipeak.httpapi.representations import (
    represent_daily_mountain,
    represent_mountain,
    represent_mountain_index,
    represent_past_discoveries,
    represent_translation_preview,
)

# date.fromisoformat also reads compact and week forms (20261120, 2026-W47-5); the cursor is only
# ever the extended calendar date the API itself serves.
CALENDAR_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


def _requested_locale(request) -> str | None:
    """The locale the request names, as written, or None when it names none. Only the first value
    counts, as for every repeated query parameter of this API; an empty one is named, and refused
    by the use case like any other value outside the public locales."""
    return next(iter(request.query_params.getlist("locale")), None)


def _locale_of(requested: str | None) -> str:
    return SOURCE_LOCALE if requested is None else requested


def _localized(response: Response, requested: str | None) -> Response:
    # The interface language the document was written for; contentLocale says, per mountain,
    # which language its editorial text is actually in.
    if requested is not None:
        response["Content-Language"] = requested

    return response


class MountainIndexView(APIView):
    get_index: GetMountainIndex | None = None

    def get(self, request):
        requested = _requested_locale(request)
        entries = self.get_index.execute(_locale_of(requested))

        return _localized(Response(represent_mountain_index(entries, requested)), requested)


class MountainBySlugView(APIView):
    get_mountain: GetMountainBySlug | None = None
    media_base_url: str | None = None

    def get(self, request, slug):
        requested = _requested_locale(request)
        mountain = self.get_mountain.execute(slug, _locale_of(requested))

        return _localized(
            Response(represent_mountain(mountain, self.media_base_url, requested)), requested
        )


# A preview reads the English draft only; a locale in its address is ignored, as any other unknown
# parameter is.
class MountainPreviewView(APIView):
    get_preview: GetMountainPreview | None = None
    media_base_url: str | None = None

    def get(self, request):
        mountain = self.get_preview.execute(_bearer_token(request))

        return Response(represent_mountain(mountain, self.media_base_url))


# The signed token alone says which mountain and which locale: nothing in the address chooses
# either, so a locale there is ignored.
class MountainTranslationPreviewView(APIView):
    get_preview: GetTranslationPreview | None = None
    media_base_url: str | None = None

    def get(self, request):
        preview = self.get_preview.execute(_bearer_token(request))

        return Response(represent_translation_preview(preview, self.media_base_url))


def _bearer_token(request) -> str:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme != "Bearer" or not token:
        raise InvalidPreviewToken

    return token


class TodaysMountainView(APIView):
    get_todays_mountain: GetTodaysMountain | None = None
    media_base_url: str | None = None

    def get(self, request):
        requested = _requested_locale(request)
        daily = self.get_todays_mountain.execute(_locale_of(requested))

        return _localized(
            Response(represent_daily_mountain(daily, self.media_base_url, requested)), requested
        )


class RandomMountainView(APIView):
    get_random_mountain: GetRandomMountain | None = None
    media_base_url: str | None = None

    def get(self, request):
        # Only the first exclude value counts, as in v1; QueryDict.get would return the last.
        exclude = next(iter(request.query_params.getlist("exclude")), "")
        requested = _requested_locale(request)
        mountain = self.get_random_mountain.execute(exclude, _locale_of(requested))

        return _localized(
            Response(represent_mountain(mountain, self.media_base_url, requested)), requested
        )


class PastDiscoveriesView(APIView):
    list_past_discoveries: ListPastDiscoveries | None = None

    def get(self, request):
        before = _before(request)
        requested = _requested_locale(request)
        page = self.list_past_discoveries.execute(before, _locale_of(requested))

        return _localized(Response(represent_past_discoveries(page, requested)), requested)


def _before(request) -> date | None:
    # Only the first value counts, as for every repeated query parameter of this API.
    values = request.query_params.getlist("before")
    if not values:
        return None

    value = values[0]
    if not CALENDAR_DATE.fullmatch(value):
        raise InvalidCursor

    try:
        return date.fromisoformat(value)
    except ValueError as error:
        raise InvalidCursor from error
