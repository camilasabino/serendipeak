import math
import re
from collections import Counter
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, date, datetime
from uuid import UUID

from serendipeak.catalog.bootstrap.ports import (
    CatalogDiscovery,
    CatalogMountain,
    CatalogSnapshot,
)
from serendipeak.catalog.canonical_json import content_sha256
from serendipeak.catalog.coordinates import coordinates_in_range
from serendipeak.catalog.entities import (
    WIKIDATA_ID_PATTERN,
    CameraFraming,
    CanonicalCamera,
    Coordinates,
    ImageDimensions,
    Mountain,
    MountainStatus,
    PhotographMedia,
    PrimaryImage,
)
from serendipeak.catalog.errors import InvalidCatalogSnapshot
from serendipeak.catalog.geography import GeographyReference
from serendipeak.catalog.regions import (
    MountainRegion,
    RegionCycle,
    UnknownRegion,
    build_region_path,
)
from serendipeak.catalog.slug import is_valid_slug
from serendipeak.catalog.translations import (
    TRANSLATION_LOCALES,
    MountainRegionTranslation,
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationText,
    TranslatedField,
    mirrored_field,
    mirrored_texts,
    region_name_text,
)

SNAPSHOT_FORMAT = "serendipeak.catalog-snapshot"
SNAPSHOT_FORMAT_VERSION = 3
# Older versions stay readable, because backups made under them must remain restorable. Version 1
# predates the mountain description: its mountains are read as having none. Versions 1 and 2 keep
# every name and text as an object of English, Spanish and Portuguese: the other two languages
# are read as translation drafts never reviewed, dated like the mountain's last update, and never
# as published translations.
_LEGACY_SNAPSHOT_FORMAT_VERSIONS = (1, 2)

_SHA256 = re.compile(r"[0-9a-f]{64}")
_WIKIDATA_ID = re.compile(WIKIDATA_ID_PATTERN)

_DOCUMENT_KEYS = {"format", "version", "content_sha256", "content"}
_CONTENT_KEYS = {"regions", "mountains", "daily_discoveries"}
_LEGACY_REGION_KEYS = {"id", "slug", "parent", "name", "wikidata_id"}
_REGION_KEYS = _LEGACY_REGION_KEYS | {"translations"}
_V1_MOUNTAIN_KEYS = {
    "id",
    "slug",
    "name",
    "status",
    "latitude",
    "longitude",
    "elevation_meters",
    "continent",
    "countries",
    "region",
    "summary",
    "camera",
    "osm_node_id",
    "wikidata_id",
    "image",
    "created_at",
    "updated_at",
}
_V2_MOUNTAIN_KEYS = _V1_MOUNTAIN_KEYS | {"description"}
_MOUNTAIN_KEYS = _V2_MOUNTAIN_KEYS | {"translations"}
_LEGACY_TEXT_LOCALES = ("es", "pt")
_LEGACY_TEXT_KEYS = {"en", *_LEGACY_TEXT_LOCALES}
_TRANSLATION_TEXT_KEYS = {
    "name",
    "summary",
    "description",
    "name_source",
    "summary_source",
    "description_source",
}
_MOUNTAIN_TRANSLATION_KEYS = {"published", "draft"}
_PUBLISHED_TRANSLATION_KEYS = _TRANSLATION_TEXT_KEYS | {"published_at"}
_TRANSLATION_DRAFT_KEYS = _TRANSLATION_TEXT_KEYS | {"created_at", "updated_at"}
_REGION_TRANSLATION_KEYS = {"name", "name_source"}
# Written only for a name that takes an article, so a catalog without any exports as it always did.
_REGION_TRANSLATION_WITH_ARTICLE_KEYS = _REGION_TRANSLATION_KEYS | {"article"}
_CAMERA_KEYS = {"heading_degrees", "pitch_degrees", "range_meters", "framing"}
_FRAMING_KEYS = {"x", "y"}
_IMAGE_KEYS = {
    "media",
    "dimensions",
    "author",
    "license_name",
    "license_url",
    "source_page_url",
}
_MEDIA_KEYS = {"original_key", "original_sha256", "page_key", "viewer_key"}
_DIMENSION_KEYS = {"width", "height"}
_DISCOVERY_KEYS = {"date", "mountain_id", "created_at"}


@dataclass(frozen=True, slots=True)
class CatalogSummary:
    mountains: int
    by_status: Mapping[str, int]
    by_continent: Mapping[str, int]
    country_links: int
    mountains_in_a_region: int
    regions: int
    photographs: int
    photographs_with_media: int
    daily_discoveries: int
    # Translations by locale.
    published_translations: Mapping[str, int] = field(default_factory=dict)
    translation_drafts: Mapping[str, int] = field(default_factory=dict)
    region_translations: Mapping[str, int] = field(default_factory=dict)


def summarize_catalog(catalog: CatalogSnapshot) -> CatalogSummary:
    mountains = [entry.mountain for entry in catalog.mountains]
    images = [mountain.primary_image for mountain in mountains if mountain.primary_image]
    published_locales = Counter(
        translation.locale for entry in catalog.mountains for translation in entry.translations
    )
    draft_locales = Counter(
        draft.locale for entry in catalog.mountains for draft in entry.translation_drafts
    )
    region_locales = Counter(
        translation.locale
        for translations in catalog.region_translations.values()
        for translation in translations
    )

    return CatalogSummary(
        mountains=len(mountains),
        by_status=dict(sorted(Counter(mountain.status.value for mountain in mountains).items())),
        by_continent=dict(
            sorted(Counter(mountain.continent.code for mountain in mountains).items())
        ),
        country_links=sum(len(mountain.countries) for mountain in mountains),
        mountains_in_a_region=sum(mountain.region is not None for mountain in mountains),
        regions=len(catalog.regions),
        photographs=len(images),
        photographs_with_media=sum(image.media is not None for image in images),
        daily_discoveries=len(catalog.discoveries),
        published_translations=dict(sorted(published_locales.items())),
        translation_drafts=dict(sorted(draft_locales.items())),
        region_translations=dict(sorted(region_locales.items())),
    )


def in_document_order(catalog: CatalogSnapshot) -> CatalogSnapshot:
    return CatalogSnapshot(
        mountains=tuple(sorted(catalog.mountains, key=lambda entry: entry.mountain.slug)),
        discoveries=tuple(sorted(catalog.discoveries, key=lambda discovery: discovery.date)),
        regions=tuple(sorted(catalog.regions, key=lambda region: region.slug)),
        region_translations=catalog.region_translations,
    )


def snapshot_document(catalog: CatalogSnapshot) -> dict:
    """The canonical document of a catalog: every list is in a fixed order, so the same catalog
    always yields the same content and the same checksum."""
    regions = {region.id: region for region in catalog.regions}
    content = {
        "regions": [
            _region_content(region, regions, catalog.region_translations.get(region.id, ()))
            for region in sorted(catalog.regions, key=lambda region: region.slug)
        ],
        "mountains": [
            _mountain_content(entry)
            for entry in sorted(catalog.mountains, key=lambda entry: entry.mountain.slug)
        ],
        "daily_discoveries": [
            {
                "date": discovery.date.isoformat(),
                "mountain_id": str(discovery.mountain_id),
                "created_at": _timestamp_content(discovery.created_at),
            }
            for discovery in sorted(catalog.discoveries, key=lambda discovery: discovery.date)
        ],
    }

    return {
        "format": SNAPSHOT_FORMAT,
        "version": SNAPSHOT_FORMAT_VERSION,
        "content_sha256": content_sha256(content),
        "content": content,
    }


def verified_snapshot_content(document: object, expected_sha256: str) -> Mapping:
    """The content of a document whose checksum is the one expected, and nothing else is read:
    a document that was altered, truncated or is not the one the caller means is refused before
    anything is judged or stored.

    The content of a legacy version is returned in the current shape, so everything that reads it
    knows one format; the checksum is judged on the content as the document carries it."""
    if not isinstance(expected_sha256, str) or not _SHA256.fullmatch(expected_sha256):
        raise InvalidCatalogSnapshot("the expected checksum is not a lowercase SHA-256 digest")

    fields = _object(document, _DOCUMENT_KEYS, "snapshot")
    version = fields["version"]
    if fields["format"] != SNAPSHOT_FORMAT or version not in (
        SNAPSHOT_FORMAT_VERSION,
        *_LEGACY_SNAPSHOT_FORMAT_VERSIONS,
    ):
        raise InvalidCatalogSnapshot(
            f"snapshot is not {SNAPSHOT_FORMAT} version {SNAPSHOT_FORMAT_VERSION}"
            f" or one of the legacy versions {list(_LEGACY_SNAPSHOT_FORMAT_VERSIONS)}"
        )

    content = _object(fields["content"], _CONTENT_KEYS, "content")
    try:
        digest = content_sha256(content)
    except (TypeError, ValueError) as error:
        raise InvalidCatalogSnapshot(f"content is not canonical JSON: {error}") from error
    if digest != fields["content_sha256"]:
        raise InvalidCatalogSnapshot(f"content_sha256 does not match the content ({digest})")
    if digest != expected_sha256:
        raise InvalidCatalogSnapshot(
            f"the snapshot has checksum {digest}, not the expected {expected_sha256}"
        )

    return content if version == SNAPSHOT_FORMAT_VERSION else _from_legacy_version(content, version)


def _from_legacy_version(content: Mapping, version: int) -> Mapping:
    mountains = [
        (f"content.mountains[{index}]", raw)
        for index, raw in enumerate(_list(content["mountains"], "content.mountains"))
    ]
    if version == 1:
        mountains = [
            (label, {**_object(raw, _V1_MOUNTAIN_KEYS, label), "description": None})
            for label, raw in mountains
        ]

    return {
        **content,
        "regions": [
            _region_from_legacy(raw, f"content.regions[{index}]")
            for index, raw in enumerate(_list(content["regions"], "content.regions"))
        ],
        "mountains": [_mountain_from_legacy(raw, label) for label, raw in mountains],
    }


def _region_from_legacy(raw, label):
    fields = _object(raw, _LEGACY_REGION_KEYS, label)
    name = _object(fields["name"], _LEGACY_TEXT_KEYS, f"{label} name")

    return {
        **fields,
        "name": name["en"],
        "translations": {
            locale: {"name": name[locale], "name_source": None}
            for locale in _LEGACY_TEXT_LOCALES
            if name[locale] is not None
        },
    }


def _mountain_from_legacy(raw, label):
    fields = _object(raw, _V2_MOUNTAIN_KEYS, label)
    texts = {
        member: None
        if fields[member] is None and member != "name"
        else _object(fields[member], _LEGACY_TEXT_KEYS, f"{label} {member}")
        for member in ("name", "summary", "description")
    }

    translations = {}
    for locale in _LEGACY_TEXT_LOCALES:
        values = {member: None if text is None else text[locale] for member, text in texts.items()}
        if all(value is None for value in values.values()):
            continue
        translations[locale] = {
            "published": None,
            "draft": {
                **values,
                "name_source": None,
                "summary_source": None,
                "description_source": None,
                "created_at": fields["updated_at"],
                "updated_at": fields["updated_at"],
            },
        }

    return {
        **fields,
        **{
            member: None if text is None else _text(text["en"], f"{label} {member} en")
            for member, text in texts.items()
        },
        "translations": translations,
    }


def catalog_from_snapshot_content(
    content: Mapping, reference: GeographyReference
) -> CatalogSnapshot:
    """Resolve the continent and country codes against the reference data, which the snapshot
    does not carry, and build the catalog. A code the reference lacks is refused."""
    regions, region_translations = _regions(_list(content["regions"], "content.regions"))
    region_ids = {region.slug: region.id for region in regions.values()}
    mountains = tuple(
        _mountain(raw, f"content.mountains[{index}]", reference, regions, region_ids)
        for index, raw in enumerate(_list(content["mountains"], "content.mountains"))
    )
    discoveries = tuple(
        _discovery(raw, f"content.daily_discoveries[{index}]")
        for index, raw in enumerate(
            _list(content["daily_discoveries"], "content.daily_discoveries")
        )
    )
    _check_references(mountains, discoveries)

    return CatalogSnapshot(
        mountains=mountains,
        discoveries=discoveries,
        regions=tuple(sorted(regions.values(), key=lambda region: region.slug)),
        region_translations=region_translations,
    )


def _region_content(
    region: MountainRegion,
    regions: Mapping[UUID, MountainRegion],
    translations: Sequence[MountainRegionTranslation],
) -> dict:
    return {
        "id": str(region.id),
        "slug": region.slug,
        "parent": None if region.parent_id is None else regions[region.parent_id].slug,
        "name": region.name.en,
        "wikidata_id": region.wikidata_id,
        "translations": {
            translation.locale: _region_translation_content(translation)
            for translation in translations
        },
    }


def _region_translation_content(translation: MountainRegionTranslation) -> dict:
    content = {"name": translation.name, "name_source": translation.name_source}
    if translation.article is not None:
        content["article"] = translation.article

    return content


def _mountain_content(entry: CatalogMountain) -> dict:
    mountain = entry.mountain

    return {
        "id": str(mountain.id),
        "slug": mountain.slug,
        "name": mountain.name.en,
        "status": mountain.status.value,
        "latitude": mountain.coordinates.latitude,
        "longitude": mountain.coordinates.longitude,
        "elevation_meters": mountain.elevation_meters,
        "continent": mountain.continent.code,
        "countries": sorted(country.code for country in mountain.countries),
        "region": None if mountain.region is None else mountain.region.region.slug,
        "summary": None if mountain.summary is None else mountain.summary.en,
        "description": None if mountain.description is None else mountain.description.en,
        "camera": None if mountain.camera is None else _camera_content(mountain.camera),
        "osm_node_id": mountain.osm_node_id,
        "wikidata_id": mountain.wikidata_id,
        "image": None if mountain.primary_image is None else _image_content(mountain.primary_image),
        "created_at": _timestamp_content(entry.created_at),
        "updated_at": _timestamp_content(entry.updated_at),
        "translations": _mountain_translations_content(entry),
    }


def _mountain_translations_content(entry: CatalogMountain) -> dict:
    published = {translation.locale: translation for translation in entry.translations}
    drafts = {draft.locale: draft for draft in entry.translation_drafts}

    return {
        locale: {
            "published": None
            if locale not in published
            else {
                **_translation_text_content(published[locale].text),
                "published_at": _timestamp_content(published[locale].published_at),
            },
            "draft": None
            if locale not in drafts
            else {
                **_translation_text_content(drafts[locale].text),
                "created_at": _timestamp_content(drafts[locale].created_at),
                "updated_at": _timestamp_content(drafts[locale].updated_at),
            },
        }
        for locale in TRANSLATION_LOCALES
        if locale in published or locale in drafts
    }


def _translation_text_content(text: MountainTranslationText) -> dict:
    return {key: getattr(text, key) for key in sorted(_TRANSLATION_TEXT_KEYS)}


def _camera_content(camera: CanonicalCamera) -> dict:
    framing = camera.framing

    return {
        "heading_degrees": camera.heading_degrees,
        "pitch_degrees": camera.pitch_degrees,
        "range_meters": camera.range_meters,
        "framing": None if framing is None else {"x": framing.x, "y": framing.y},
    }


def _image_content(image: PrimaryImage) -> dict:
    media = image.media
    dimensions = image.dimensions

    return {
        "media": None
        if media is None
        else {
            "original_key": media.original_key,
            "original_sha256": media.original_sha256,
            "page_key": media.page_key,
            "viewer_key": media.viewer_key,
        },
        "dimensions": None
        if dimensions is None
        else {"width": dimensions.width, "height": dimensions.height},
        "author": image.author,
        "license_name": image.license_name,
        "license_url": image.license_url,
        "source_page_url": image.source_page_url,
    }


def _timestamp_content(value: datetime) -> str:
    return value.astimezone(UTC).isoformat()


def _regions(
    raw_regions: Sequence,
) -> tuple[dict[UUID, MountainRegion], dict[UUID, tuple[MountainRegionTranslation, ...]]]:
    parsed = [
        (_object(raw, _REGION_KEYS, f"content.regions[{index}]"), f"content.regions[{index}]")
        for index, raw in enumerate(raw_regions)
    ]
    ids = {_uuid(fields["id"], f"{label} id") for fields, label in parsed}
    slugs = {_text(fields["slug"], f"{label} slug") for fields, label in parsed}
    if len(ids) != len(parsed):
        raise InvalidCatalogSnapshot("region ids are not unique")
    if len(slugs) != len(parsed):
        raise InvalidCatalogSnapshot("region slugs are not unique")

    id_of = {_text(fields["slug"], label): _uuid(fields["id"], label) for fields, label in parsed}
    regions = {}
    translations = {}
    for fields, label in parsed:
        slug = _text(fields["slug"], f"{label} slug")
        if not is_valid_slug(slug):
            raise InvalidCatalogSnapshot(f"{label}: {slug!r} is not a valid slug")
        parent = _optional(_text, fields["parent"], f"{label} parent")
        if parent is not None and parent not in id_of:
            raise InvalidCatalogSnapshot(f"region {slug!r} has the unknown parent {parent!r}")
        wikidata_id = _wikidata_id(fields["wikidata_id"], f"region {slug!r}")
        region_translations = _translations(
            fields["translations"], f"region {slug!r}", _region_translation
        )
        region = MountainRegion(
            id=id_of[slug],
            slug=slug,
            name=region_name_text(
                _text(fields["name"], f"region {slug!r} name"), region_translations
            ),
            parent_id=None if parent is None else id_of[parent],
            wikidata_id=wikidata_id,
        )
        regions[region.id] = region
        if region_translations:
            translations[region.id] = region_translations

    for region_id in regions:
        try:
            build_region_path(region_id, regions)
        except RegionCycle as error:
            raise InvalidCatalogSnapshot(str(error)) from error

    return regions, translations


def _mountain(raw, label, reference, regions, region_ids):
    fields = _object(raw, _MOUNTAIN_KEYS, label)
    slug = _text(fields["slug"], f"{label} slug")
    if not is_valid_slug(slug):
        raise InvalidCatalogSnapshot(f"{label}: {slug!r} is not a valid slug")
    label = f"mountain {slug!r}"

    latitude = _number(fields["latitude"], f"{label} latitude")
    longitude = _number(fields["longitude"], f"{label} longitude")
    if not coordinates_in_range(latitude, longitude):
        raise InvalidCatalogSnapshot(f"{label}: coordinates ({latitude}, {longitude}) out of range")

    try:
        status = MountainStatus(_text(fields["status"], f"{label} status"))
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label}: unknown status {fields['status']!r}") from error

    continent_code = _text(fields["continent"], f"{label} continent")
    continent = reference.continents.get(continent_code)
    if continent is None:
        raise InvalidCatalogSnapshot(
            f"{label}: continent {continent_code!r} is not in the reference"
        )

    country_codes = [
        _text(code, f"{label} countries")
        for code in _list(fields["countries"], f"{label} countries")
    ]
    if len(set(country_codes)) != len(country_codes):
        raise InvalidCatalogSnapshot(f"{label}: countries repeat a code")
    unknown = sorted(set(country_codes) - set(reference.countries))
    if unknown:
        raise InvalidCatalogSnapshot(f"{label}: countries {unknown} are not in the reference")

    region_slug = _optional(_text, fields["region"], f"{label} region")
    region = None
    if region_slug is not None:
        if region_slug not in region_ids:
            raise InvalidCatalogSnapshot(f"{label}: unknown region {region_slug!r}")
        try:
            region = build_region_path(region_ids[region_slug], regions)
        except (RegionCycle, UnknownRegion) as error:
            raise InvalidCatalogSnapshot(str(error)) from error

    pairs = _translations(fields["translations"], label, _mountain_translation)
    translations = tuple(published for published, _ in pairs if published is not None)
    drafts = tuple(draft for _, draft in pairs if draft is not None)
    mirrored = mirrored_texts(translations, drafts)
    english = {
        TranslatedField.NAME: _text(fields["name"], f"{label} name"),
        TranslatedField.SUMMARY: _optional(_text, fields["summary"], f"{label} summary"),
        TranslatedField.DESCRIPTION: _optional(
            _text, fields["description"], f"{label} description"
        ),
    }
    # The rule the per-language columns hold the mirrored text to. A draft behind a published
    # translation is not mirrored, so it may still hold a text whose English was removed.
    for member, text in english.items():
        for locale, mirrored_text in mirrored.items():
            if text is None and getattr(mirrored_text, member.value) is not None:
                raise InvalidCatalogSnapshot(
                    f"{label}: the {locale} translation has a {member} the English lacks"
                )

    mountain = Mountain(
        id=_uuid(fields["id"], f"{label} id"),
        slug=slug,
        name=mirrored_field(english[TranslatedField.NAME], mirrored, TranslatedField.NAME),
        status=status,
        coordinates=Coordinates(latitude=latitude, longitude=longitude),
        elevation_meters=_integer(fields["elevation_meters"], f"{label} elevation_meters"),
        continent=continent,
        countries=tuple(
            sorted(
                (reference.countries[code] for code in country_codes),
                key=lambda country: (country.name.en, country.code),
            )
        ),
        region=region,
        summary=mirrored_field(english[TranslatedField.SUMMARY], mirrored, TranslatedField.SUMMARY),
        description=mirrored_field(
            english[TranslatedField.DESCRIPTION], mirrored, TranslatedField.DESCRIPTION
        ),
        camera=_optional(_camera, fields["camera"], f"{label} camera"),
        primary_image=_optional(_image, fields["image"], f"{label} image"),
        osm_node_id=_optional(_integer, fields["osm_node_id"], f"{label} osm_node_id"),
        wikidata_id=_wikidata_id(fields["wikidata_id"], label),
    )

    return CatalogMountain(
        mountain=mountain,
        created_at=_timestamp(fields["created_at"], f"{label} created_at"),
        updated_at=_timestamp(fields["updated_at"], f"{label} updated_at"),
        translations=translations,
        translation_drafts=drafts,
    )


def _translations(raw, label, parse):
    """The translations of an object keyed by locale, in locale order."""
    if not isinstance(raw, Mapping):
        raise InvalidCatalogSnapshot(f"{label} translations must be an object")
    unknown = sorted(set(raw) - set(TRANSLATION_LOCALES))
    if unknown:
        raise InvalidCatalogSnapshot(f"{label}: translations in unknown locales {unknown}")

    return tuple(
        parse(locale, raw[locale], f"{label} {locale} translation")
        for locale in TRANSLATION_LOCALES
        if locale in raw
    )


def _mountain_translation(locale, raw, label):
    """The published translation and the draft of one locale; at least one of the two."""
    fields = _object(raw, _MOUNTAIN_TRANSLATION_KEYS, label)
    if fields["published"] is None and fields["draft"] is None:
        raise InvalidCatalogSnapshot(f"{label} has neither a published translation nor a draft")
    published = fields["published"]
    draft = fields["draft"]

    return (
        None if published is None else _published_translation(locale, published, label),
        None if draft is None else _translation_draft(locale, draft, f"{label} draft"),
    )


def _published_translation(locale, raw, label):
    label = f"{label} published"
    fields = _object(raw, _PUBLISHED_TRANSLATION_KEYS, label)
    text = _translation_text(fields, label)
    published_at = _timestamp(fields["published_at"], f"{label} published_at")
    try:
        return MountainTranslation(locale=locale, text=text, published_at=published_at)
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label}: {error}") from error


def _translation_draft(locale, raw, label):
    fields = _object(raw, _TRANSLATION_DRAFT_KEYS, label)
    text = _translation_text(fields, label)
    created_at = _timestamp(fields["created_at"], f"{label} created_at")
    updated_at = _timestamp(fields["updated_at"], f"{label} updated_at")
    try:
        return MountainTranslationDraft(
            locale=locale, text=text, created_at=created_at, updated_at=updated_at
        )
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label}: {error}") from error


def _translation_text(fields, label):
    return MountainTranslationText(
        **{key: _optional(_text, fields[key], f"{label} {key}") for key in _TRANSLATION_TEXT_KEYS}
    )


def _region_translation(locale, raw, label):
    keys = (
        _REGION_TRANSLATION_WITH_ARTICLE_KEYS
        if isinstance(raw, Mapping) and "article" in raw
        else _REGION_TRANSLATION_KEYS
    )
    fields = _object(raw, keys, label)
    article = _text(fields["article"], f"{label} article") if "article" in fields else None
    try:
        return MountainRegionTranslation(
            locale=locale,
            name=_text(fields["name"], f"{label} name"),
            name_source=_optional(_text, fields["name_source"], f"{label} name_source"),
            article=article,
        )
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label}: {error}") from error


def _camera(raw, label):
    fields = _object(raw, _CAMERA_KEYS, label)
    framing = _optional(_framing, fields["framing"], f"{label} framing")

    return CanonicalCamera(
        heading_degrees=_number(fields["heading_degrees"], f"{label} heading_degrees"),
        pitch_degrees=_number(fields["pitch_degrees"], f"{label} pitch_degrees"),
        range_meters=_number(fields["range_meters"], f"{label} range_meters"),
        framing=framing,
    )


def _framing(raw, label):
    fields = _object(raw, _FRAMING_KEYS, label)

    return CameraFraming(x=_number(fields["x"], f"{label} x"), y=_number(fields["y"], f"{label} y"))


def _image(raw, label):
    fields = _object(raw, _IMAGE_KEYS, label)

    return PrimaryImage(
        media=_optional(_media, fields["media"], f"{label} media"),
        dimensions=_optional(_dimensions, fields["dimensions"], f"{label} dimensions"),
        author=_text(fields["author"], f"{label} author"),
        license_name=_optional(_text, fields["license_name"], f"{label} license_name"),
        license_url=_optional(_text, fields["license_url"], f"{label} license_url"),
        source_page_url=_optional(_text, fields["source_page_url"], f"{label} source_page_url"),
    )


def _media(raw, label):
    fields = _object(raw, _MEDIA_KEYS, label)

    return PhotographMedia(
        original_key=_text(fields["original_key"], f"{label} original_key"),
        original_sha256=_text(fields["original_sha256"], f"{label} original_sha256"),
        page_key=_text(fields["page_key"], f"{label} page_key"),
        viewer_key=_text(fields["viewer_key"], f"{label} viewer_key"),
    )


def _dimensions(raw, label):
    fields = _object(raw, _DIMENSION_KEYS, label)

    return ImageDimensions(
        width=_integer(fields["width"], f"{label} width"),
        height=_integer(fields["height"], f"{label} height"),
    )


def _discovery(raw, label):
    fields = _object(raw, _DISCOVERY_KEYS, label)

    return CatalogDiscovery(
        date=_date(fields["date"], f"{label} date"),
        mountain_id=_uuid(fields["mountain_id"], f"{label} mountain_id"),
        created_at=_timestamp(fields["created_at"], f"{label} created_at"),
    )


def _check_references(mountains, discoveries):
    ids = {entry.mountain.id for entry in mountains}

    if len(ids) != len(mountains):
        raise InvalidCatalogSnapshot("mountain ids are not unique")
    if len({entry.mountain.slug for entry in mountains}) != len(mountains):
        raise InvalidCatalogSnapshot("mountain slugs are not unique")
    if len({discovery.date for discovery in discoveries}) != len(discoveries):
        raise InvalidCatalogSnapshot("daily discovery dates are not unique")

    for discovery in discoveries:
        if discovery.mountain_id not in ids:
            raise InvalidCatalogSnapshot(
                f"daily discovery {discovery.date} references unknown mountain"
                f" {discovery.mountain_id}"
            )


def _wikidata_id(value, label):
    wikidata_id = _optional(_text, value, f"{label} wikidata_id")
    if wikidata_id is not None and not _WIKIDATA_ID.fullmatch(wikidata_id):
        raise InvalidCatalogSnapshot(f"{label}: {wikidata_id!r} is not a Wikidata id")

    return wikidata_id


def _object(value, keys, label):
    if not isinstance(value, Mapping):
        raise InvalidCatalogSnapshot(f"{label} must be an object")

    if set(value) != keys:
        raise InvalidCatalogSnapshot(
            f"{label}: unexpected keys {sorted(set(value) - keys)},"
            f" missing keys {sorted(keys - set(value))}"
        )

    return value


def _list(value, label):
    if not isinstance(value, Sequence) or isinstance(value, str):
        raise InvalidCatalogSnapshot(f"{label} must be a list")
    return value


def _optional(parse, value, label):
    return None if value is None else parse(value, label)


def _text(value, label):
    if not isinstance(value, str):
        raise InvalidCatalogSnapshot(f"{label} must be a string")
    return value


def _integer(value, label):
    if type(value) is not int:
        raise InvalidCatalogSnapshot(f"{label} must be an integer")
    return value


def _number(value, label):
    if type(value) not in (int, float) or not math.isfinite(value):
        raise InvalidCatalogSnapshot(f"{label} must be a finite number")
    return float(value)


def _uuid(value, label):
    try:
        return UUID(_text(value, label))
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label} is not a UUID") from error


def _date(value, label):
    try:
        return date.fromisoformat(_text(value, label))
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label} is not an ISO date") from error


def _timestamp(value, label):
    try:
        parsed = datetime.fromisoformat(_text(value, label))
    except ValueError as error:
        raise InvalidCatalogSnapshot(f"{label} is not an ISO timestamp") from error
    if parsed.tzinfo is None:
        raise InvalidCatalogSnapshot(f"{label} has no UTC offset")

    return parsed.astimezone(UTC)
