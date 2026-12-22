from functools import wraps

from django.urls import path, register_converter
from django.utils.cache import patch_cache_control, patch_vary_headers
from django.views.decorators.cache import cache_control
from django.views.decorators.gzip import gzip_page

from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.catalog.get_mountain_preview import GetMountainPreview
from serendipeak.catalog.get_translation_preview import GetTranslationPreview
from serendipeak.catalog.slug import RESERVED_SLUGS
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import ListPastDiscoveries
from serendipeak.httpapi.negotiation import accepts_gzip
from serendipeak.httpapi.views import (
    MountainBySlugView,
    MountainIndexView,
    MountainPreviewView,
    MountainTranslationPreviewView,
    PastDiscoveriesView,
    RandomMountainView,
    TodaysMountainView,
)


class MountainPathSlugConverter:
    regex = "[^/]+"

    def to_python(self, value: str) -> str:
        # Reserved words name routes of their own (today, random), never a mountain.
        if value in RESERVED_SLUGS:
            raise ValueError(value)
        return value

    def to_url(self, value: str) -> str:
        return value


register_converter(MountainPathSlugConverter, "mountain_slug")

# Short enough that a newly published or deactivated mountain reaches visitors within minutes,
# without a deployment of the web.
MOUNTAIN_INDEX_MAX_AGE_SECONDS = 300
# A past day never changes its mountain, but the mountain's name and listing can, and yesterday
# joins the archive at 00:00 UTC; the same few minutes bound both.
PAST_DISCOVERIES_MAX_AGE_SECONDS = 300


def noindex(view):
    @wraps(view)
    def wrapped(*args, **kwargs):
        response = view(*args, **kwargs)
        response["X-Robots-Tag"] = "noindex"

        return response

    return wrapped


def cached_when_successful(view, *, max_age: int):
    """Let browsers and shared caches keep a successful answer; an error is never stored, so a
    failure clears as soon as the API recovers."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        response = view(*args, **kwargs)
        if response.status_code == 200:
            patch_cache_control(response, public=True, max_age=max_age)
        else:
            patch_cache_control(response, no_store=True)

        return response

    return wrapped


def refusals_not_stored(view):
    """A refused request (400) is never stored, so it cannot outlive the client's mistake; every
    other answer keeps the headers the view gives it."""

    @wraps(view)
    def wrapped(*args, **kwargs):
        response = view(*args, **kwargs)
        if response.status_code == 400:
            patch_cache_control(response, no_store=True)

        return response

    return wrapped


def compressed_when_accepted(view):
    # gzip_page only looks for the word "gzip", so it would compress for a client that refuses it
    # with "gzip;q=0".
    gzipped = gzip_page(view)

    @wraps(view)
    def wrapped(request, *args, **kwargs):
        handler = gzipped if accepts_gzip(request.headers.get("Accept-Encoding", "")) else view
        response = handler(request, *args, **kwargs)
        # An identity answer varies too, or a shared cache could hand it to every client.
        patch_vary_headers(response, ("Accept-Encoding",))

        return response

    return wrapped


def mountain_urlpatterns(
    *,
    get_mountain: GetMountainBySlug,
    get_index: GetMountainIndex,
    get_todays_mountain: GetTodaysMountain,
    get_random_mountain: GetRandomMountain,
    get_preview: GetMountainPreview,
    get_translation_preview: GetTranslationPreview,
    list_past_discoveries: ListPastDiscoveries,
    media_base_url: str,
):
    # The wrapper also covers the error responses, which DRF returns from inside the view.
    no_store = cache_control(no_store=True)

    return [
        # Unpublished data: never cached and never indexed, error answers included.
        path(
            "api/v1/previews/mountain",
            noindex(
                cache_control(private=True, no_store=True)(
                    MountainPreviewView.as_view(
                        get_preview=get_preview, media_base_url=media_base_url
                    )
                )
            ),
        ),
        path(
            "api/v1/previews/mountain-translation",
            noindex(
                cache_control(private=True, no_store=True)(
                    MountainTranslationPreviewView.as_view(
                        get_preview=get_translation_preview, media_base_url=media_base_url
                    )
                )
            ),
        ),
        path(
            "api/v1/mountains",
            cached_when_successful(
                compressed_when_accepted(MountainIndexView.as_view(get_index=get_index)),
                max_age=MOUNTAIN_INDEX_MAX_AGE_SECONDS,
            ),
        ),
        path(
            "api/v1/discoveries",
            cached_when_successful(
                compressed_when_accepted(
                    PastDiscoveriesView.as_view(list_past_discoveries=list_past_discoveries)
                ),
                max_age=PAST_DISCOVERIES_MAX_AGE_SECONDS,
            ),
        ),
        path(
            "api/v1/mountains/today",
            no_store(
                TodaysMountainView.as_view(
                    get_todays_mountain=get_todays_mountain, media_base_url=media_base_url
                )
            ),
        ),
        path(
            "api/v1/mountains/random",
            no_store(
                RandomMountainView.as_view(
                    get_random_mountain=get_random_mountain, media_base_url=media_base_url
                )
            ),
        ),
        path(
            "api/v1/mountains/<mountain_slug:slug>",
            refusals_not_stored(
                MountainBySlugView.as_view(get_mountain=get_mountain, media_base_url=media_base_url)
            ),
        ),
    ]
