import re
from datetime import date

from rest_framework.response import Response
from rest_framework.views import APIView

from serendipeak.catalog.errors import InvalidPreviewToken
from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.catalog.get_mountain_preview import GetMountainPreview
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import ListPastDiscoveries
from serendipeak.httpapi.errors import InvalidCursor
from serendipeak.httpapi.representations import (
    represent_daily_mountain,
    represent_mountain,
    represent_mountain_index,
    represent_past_discoveries,
)

# date.fromisoformat also reads compact and week forms (20261120, 2026-W47-5); the cursor is only
# ever the extended calendar date the API itself serves.
CALENDAR_DATE = re.compile(r"[0-9]{4}-[0-9]{2}-[0-9]{2}")


class MountainIndexView(APIView):
    get_index: GetMountainIndex | None = None

    def get(self, request):
        return Response(represent_mountain_index(self.get_index.execute()))


class MountainBySlugView(APIView):
    get_mountain: GetMountainBySlug | None = None
    media_base_url: str | None = None

    def get(self, request, slug):
        mountain = self.get_mountain.execute(slug)

        return Response(represent_mountain(mountain, self.media_base_url))


class MountainPreviewView(APIView):
    get_preview: GetMountainPreview | None = None
    media_base_url: str | None = None

    def get(self, request):
        mountain = self.get_preview.execute(_bearer_token(request))

        return Response(represent_mountain(mountain, self.media_base_url))


def _bearer_token(request) -> str:
    scheme, _, token = request.headers.get("Authorization", "").partition(" ")
    if scheme != "Bearer" or not token:
        raise InvalidPreviewToken

    return token


class TodaysMountainView(APIView):
    get_todays_mountain: GetTodaysMountain | None = None
    media_base_url: str | None = None

    def get(self, request):
        daily = self.get_todays_mountain.execute()

        return Response(represent_daily_mountain(daily, self.media_base_url))


class RandomMountainView(APIView):
    get_random_mountain: GetRandomMountain | None = None
    media_base_url: str | None = None

    def get(self, request):
        # Only the first exclude value counts, as in v1; QueryDict.get would return the last.
        exclude = next(iter(request.query_params.getlist("exclude")), "")
        mountain = self.get_random_mountain.execute(exclude)

        return Response(represent_mountain(mountain, self.media_base_url))


class PastDiscoveriesView(APIView):
    list_past_discoveries: ListPastDiscoveries | None = None

    def get(self, request):
        page = self.list_past_discoveries.execute(_before(request))

        return Response(represent_past_discoveries(page))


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
