"""The JSON documents of the public API.

Every function takes the locale the request asked for, or None when it named none. None writes the
v1 documents exactly, in English. A named locale writes each name and text in that locale where it
has one and in English otherwise, and says which: `contentLocale` on every mountain document is
the language of its editorial text, so English shown in place of a missing translation is never
presented as the requested language.
"""

from collections.abc import Iterable

from serendipeak.catalog.entities import (
    CanonicalCamera,
    Continent,
    Coordinates,
    Country,
    Mountain,
    MountainIndexEntry,
    PrimaryImage,
)
from serendipeak.catalog.geography import countries_in_locale_order
from serendipeak.catalog.localization import (
    SOURCE_LOCALE,
    LocalizedText,
    in_locale,
    other_names,
)
from serendipeak.catalog.media.keys import public_url
from serendipeak.catalog.regions import RegionPath, RegionRef
from serendipeak.catalog.translation_preview import TranslationPreview
from serendipeak.catalog.translations import TranslatedField
from serendipeak.discovery.entities import (
    ArchivedMountain,
    DailyMountain,
    PastDiscoveriesPage,
    PastDiscovery,
)

OSM_NODE_URL = "https://www.openstreetmap.org/node/{id}"
WIKIDATA_URL = "https://www.wikidata.org/wiki/{id}"


def represent_mountain(
    mountain: Mountain, media_base_url: str, locale: str | None = None
) -> dict[str, object]:
    members = _present(
        {
            "id": str(mountain.id),
            "slug": mountain.slug,
            "name": _name(mountain.name, locale),
            **_content_locale(mountain.name, locale),
            "coordinates": _coordinates(mountain.coordinates),
            "elevationMeters": mountain.elevation_meters,
            "continent": _continent(mountain.continent, locale),
            "countries": _countries(mountain.countries, locale),
            "summary": _optional_text(mountain.summary, locale),
            "description": _optional_text(mountain.description, locale),
            "fallbackFields": _fallback_fields(mountain, locale),
            "camera": _camera(mountain.camera),
            "primaryImage": _primary_image(mountain.primary_image, media_base_url),
            "sources": _sources(mountain),
        }
    )

    # Always present, and null without a region, unlike every other member that has no value.
    return {**members, "region": _region(mountain.region, locale)}


def represent_translation_preview(preview: TranslationPreview, media_base_url: str) -> dict:
    """The mountain document of a locale with the saved draft laid over it, and what a reviewer
    needs to know about that draft: which fields the page shows in English because the draft has
    no text for them, which it shows from older English, and which text it holds without English.

    contentLocale says the document is in the locale as soon as any text is the draft's, and
    fallbackFields lists the summary and description still in English, as for a public page. The
    name is not a fallback field of the public contract, so a missing name is told only in
    translationPreview.
    """
    document = represent_mountain(preview.mountain, media_base_url, preview.locale)

    drafted = bool(preview.translated)
    document["contentLocale"] = preview.locale if drafted else SOURCE_LOCALE
    english = [
        field.value for field in preview.in_english if field is not TranslatedField.NAME and drafted
    ]
    if english:
        document["fallbackFields"] = english
    else:
        document.pop("fallbackFields", None)

    document["translationPreview"] = {
        "locale": preview.locale,
        "inEnglish": [field.value for field in preview.in_english],
        "needingReview": [field.value for field in preview.needing_review],
        "withoutEnglish": [field.value for field in preview.without_english],
    }

    return document


def represent_mountain_index(
    entries: Iterable[MountainIndexEntry], locale: str | None = None
) -> dict[str, object]:
    return {"mountains": [_index_entry(entry, locale) for entry in entries]}


def _index_entry(entry: MountainIndexEntry, locale: str | None) -> dict[str, object]:
    # Every v1 member is always present: none of them is optional, and region is null without
    # one. A named locale adds contentLocale and, where they help, searchNames.
    members = {
        "slug": entry.slug,
        "name": _name(entry.name, locale),
        **_content_locale(entry.name, locale),
        "coordinates": _coordinates(entry.coordinates),
        "elevationMeters": entry.elevation_meters,
        "continent": _continent(entry.continent, locale),
        "countries": _countries(entry.countries, locale),
        "region": _region(entry.region, locale),
    }
    search_names = () if locale is None else other_names(entry.name, locale)
    if search_names:
        members["searchNames"] = list(search_names)

    return members


def _name(name: LocalizedText, locale: str | None) -> str:
    return in_locale(name, locale or SOURCE_LOCALE).text


def _content_locale(name: LocalizedText, locale: str | None) -> dict[str, str]:
    # A published translation always has a name, so the name's language is the translation's.
    if locale is None:
        return {}

    return {"contentLocale": in_locale(name, locale).locale}


def _optional_text(text: LocalizedText | None, locale: str | None) -> str | None:
    return None if text is None else in_locale(text, locale or SOURCE_LOCALE).text


def _fallback_fields(mountain: Mountain, locale: str | None) -> list[str] | None:
    """The texts served in English although the rest is translated: those the English gained
    after the translation was published, until a newer translation is published."""
    if locale is None or in_locale(mountain.name, locale).locale == SOURCE_LOCALE:
        return None

    fields = [
        member
        for member, text in (("summary", mountain.summary), ("description", mountain.description))
        if text is not None and in_locale(text, locale).locale == SOURCE_LOCALE
    ]

    return fields or None


def _coordinates(coordinates: Coordinates) -> dict[str, object]:
    return {"latitude": coordinates.latitude, "longitude": coordinates.longitude}


def _continent(continent: Continent, locale: str | None) -> dict[str, object]:
    return {"code": continent.code, "name": _name(continent.name, locale)}


def _countries(countries: Iterable[Country], locale: str | None) -> list[dict[str, object]]:
    # Without a locale the order is the one the countries arrive in, the v1 order.
    ordered = countries if locale is None else countries_in_locale_order(countries, locale)

    return [{"code": country.code, "name": _name(country.name, locale)} for country in ordered]


def _region(path: RegionPath | None, locale: str | None) -> dict[str, object] | None:
    if path is None:
        return None

    return {
        **_region_ref(path.region, locale),
        "ancestors": [_region_ref(ancestor, locale) for ancestor in path.ancestors],
    }


def _region_ref(ref: RegionRef, locale: str | None) -> dict[str, object]:
    # A region without a name in the locale falls back to English silently: region names are
    # complete before a language is released, not judged per page. The article belongs to the
    # translated name, so it is given only with it.
    if locale is None:
        return {"slug": ref.slug, "name": ref.name.en}

    shown = in_locale(ref.name, locale)
    members = {"slug": ref.slug, "name": shown.text}
    if ref.article is not None and shown.locale == locale:
        members["article"] = ref.article

    return members


def represent_daily_mountain(
    daily: DailyMountain, media_base_url: str, locale: str | None = None
) -> dict[str, object]:
    return {
        "date": daily.date.isoformat(),
        "mountain": represent_mountain(daily.mountain, media_base_url, locale),
    }


def represent_past_discoveries(
    page: PastDiscoveriesPage, locale: str | None = None
) -> dict[str, object]:
    # Both members are always present: nextBefore is null on the oldest page.
    return {
        "discoveries": [_past_discovery(discovery, locale) for discovery in page.discoveries],
        "nextBefore": None if page.next_before is None else page.next_before.isoformat(),
    }


def _past_discovery(discovery: PastDiscovery, locale: str | None) -> dict[str, object]:
    # mountain is null for a mountain no longer listed: the day is history, the mountain is not
    # promoted, and nothing else about it is served.
    return {
        "date": discovery.date.isoformat(),
        "mountain": None
        if discovery.mountain is None
        else _archived_mountain(discovery.mountain, locale),
    }


def _archived_mountain(mountain: ArchivedMountain, locale: str | None) -> dict[str, object]:
    return {
        "slug": mountain.slug,
        "name": _name(mountain.name, locale),
        **_content_locale(mountain.name, locale),
        "continent": _continent(mountain.continent, locale),
        "countries": _countries(mountain.countries, locale),
    }


def _camera(camera: CanonicalCamera | None) -> dict[str, object] | None:
    if camera is None:
        return None

    framing = camera.framing

    return _present(
        {
            "headingDegrees": camera.heading_degrees,
            "pitchDegrees": camera.pitch_degrees,
            "rangeMeters": camera.range_meters,
            "framing": None if framing is None else {"x": framing.x, "y": framing.y},
        }
    )


def _primary_image(image: PrimaryImage | None, media_base_url: str) -> dict[str, object] | None:
    # An image still awaiting its stored file has nothing to deliver: v1 allows a mountain
    # without a primary image, and readiness checks keep it from reaching a served environment.
    if image is None or image.media is None:
        return None

    dimensions = image.dimensions

    return _present(
        {
            "url": public_url(media_base_url, image.media.viewer_key),
            "thumbnailUrl": public_url(media_base_url, image.media.page_key),
            "width": None if dimensions is None else dimensions.width,
            "height": None if dimensions is None else dimensions.height,
            "author": image.author,
            "license": image.license_name,
            "licenseUrl": image.license_url,
            "sourcePageUrl": image.source_page_url,
        }
    )


def _sources(mountain: Mountain) -> dict[str, object] | None:
    sources = _present(
        {
            "osm": None
            if mountain.osm_node_id is None
            else OSM_NODE_URL.format(id=mountain.osm_node_id),
            "wikidata": None
            if mountain.wikidata_id is None
            else WIKIDATA_URL.format(id=mountain.wikidata_id),
        }
    )

    return sources or None


def _present(members: dict[str, object]) -> dict[str, object]:
    return {name: value for name, value in members.items() if value is not None}
