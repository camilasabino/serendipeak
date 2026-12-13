from collections.abc import Iterable, Mapping
from uuid import UUID

from django.contrib.gis.geos import Point
from django.db import connection
from django.db.models import F, FilteredRelation, Prefetch, Q, prefetch_related_objects

from serendipeak.accounts.entities import User
from serendipeak.accounts.roles import Role
from serendipeak.catalog.bootstrap.ports import CatalogDiscovery, CatalogMountain
from serendipeak.catalog.entities import (
    CameraFraming,
    CanonicalCamera,
    Continent,
    Coordinates,
    Country,
    ImageDimensions,
    Mountain,
    MountainIndexEntry,
    MountainStatus,
    PhotographMedia,
    PrimaryImage,
)
from serendipeak.catalog.geography import GeographyReference, continent_name
from serendipeak.catalog.localization import SOURCE_LOCALE, LocalizedText
from serendipeak.catalog.regions import MountainRegion, RegionPath, build_region_path
from serendipeak.catalog.translations import (
    MountainRegionTranslation,
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    MountainTranslationText,
    SourceText,
    mirrored_texts,
)
from serendipeak.discovery.entities import ArchivedDiscovery, ArchivedMountain, DailyMountain
from serendipeak.persistence.models import (
    ContinentRecord,
    CountryRecord,
    DailyDiscoveryRecord,
    MountainCountryRecord,
    MountainImageRecord,
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
    UserRecord,
)

# The languages that still have columns on the mountain and the region, kept equal to the
# mirrored translations of those locales until the columns are dropped.
COLUMN_LOCALES = ("es", "pt")
TEXT_COLUMNS = (
    "name",
    "summary",
    "description",
    "name_source",
    "summary_source",
    "description_source",
)


def _country_links(prefix: str = "") -> Prefetch:
    return Prefetch(
        f"{prefix}country_links",
        queryset=MountainCountryRecord.objects.select_related("country"),
    )


def with_geography(queryset, *, through: str = ""):
    """Select the continent and prefetch the countries of the mountains a queryset reads, in
    one join and one extra query however many mountains there are. through names the relation
    to the mountain when the queryset is not of mountains."""
    prefix = f"{through}__" if through else ""

    return queryset.select_related(f"{prefix}continent").prefetch_related(_country_links(prefix))


_PUBLISHED_FIELDS = ("name", "summary", "description")
# The mountain's per-language columns, which mirror a published translation or else a draft.
_MIRROR_COLUMNS = tuple(
    f"{field}_{locale}" for field in _PUBLISHED_FIELDS for locale in COLUMN_LOCALES
)


def with_published_translation(queryset, locale: str, *, through: str = ""):
    """Prepare a public read of the mountains a queryset reads, in any locale. The mountain's
    per-language columns are left unread, since they may hold a working draft. For a locale other
    than the source, the published translation of that locale is joined in the same query, by
    primary key, as the annotations published_name, published_summary and published_description,
    null where there is none; a working draft is never read. through names the relation to the
    mountain when the queryset is not of mountains; the annotations are then on the queryset's
    own records."""
    prefix = f"{through}__" if through else ""
    queryset = queryset.defer(*(f"{prefix}{column}" for column in _MIRROR_COLUMNS))
    if locale == SOURCE_LOCALE:
        return queryset

    relation = f"{prefix}translations"

    return queryset.annotate(
        published=FilteredRelation(relation, condition=Q(**{f"{relation}__locale": locale}))
    ).annotate(**{f"published_{field}": F(f"published__{field}") for field in _PUBLISHED_FIELDS})


def load_countries(record: MountainRecord) -> None:
    """Read the countries of one record that was fetched without them, in one query."""
    prefetch_related_objects([record], _country_links())


_ANCESTORS_SQL = f"""
WITH RECURSIVE chain AS (
    SELECT * FROM {MountainRegionRecord._meta.db_table} WHERE id = ANY(%s)
    UNION
    SELECT parent.*
    FROM {MountainRegionRecord._meta.db_table} parent
    JOIN chain ON parent.id = chain.parent_id
)
SELECT * FROM chain
"""


_PUBLIC_ANCESTORS_SQL = f"""
WITH RECURSIVE chain AS (
    SELECT * FROM {MountainRegionRecord._meta.db_table} WHERE id = ANY(%s)
    UNION
    SELECT parent.*
    FROM {MountainRegionRecord._meta.db_table} parent
    JOIN chain ON parent.id = chain.parent_id
)
SELECT chain.id, chain.slug, chain.name_en, chain.parent_id, chain.wikidata_id,
    translation.name, translation.article
FROM chain
LEFT JOIN {MountainRegionTranslationRecord._meta.db_table} translation
    ON translation.region_id = chain.id AND translation.locale = %s
"""


def load_region_paths(
    records: Iterable[MountainRecord], locale: str | None = None
) -> dict[UUID, RegionPath]:
    """The path of every region the records point at, ancestors root first, in one recursive
    query however many records or regions there are, and none when no record has a region.
    UNION keeps the walk finite and gives each shared ancestor once.

    Without a locale the names are the region's columns, as the editorial screens read them. A
    public read names its locale: each name is then the English one and, in another locale, the
    translation row of that locale with its article, joined in the same query; the columns are
    not read."""
    region_ids = list({record.region_id for record in records if record.region_id is not None})
    if not region_ids:
        return {}

    if locale is None:
        regions = {
            record.id: to_region(record)
            for record in MountainRegionRecord.objects.raw(_ANCESTORS_SQL, [region_ids])
        }
        articles = {}
    else:
        regions, articles = _public_regions(region_ids, locale)

    return {region_id: build_region_path(region_id, regions, articles) for region_id in region_ids}


def _public_regions(
    region_ids: list[UUID], locale: str
) -> tuple[dict[UUID, MountainRegion], dict[UUID, str]]:
    with connection.cursor() as cursor:
        cursor.execute(_PUBLIC_ANCESTORS_SQL, [region_ids, locale])
        rows = cursor.fetchall()

    regions = {}
    articles = {}
    for region_id, slug, name_en, parent_id, wikidata_id, translated, article in rows:
        regions[region_id] = MountainRegion(
            id=region_id,
            slug=slug,
            name=_public_text(name_en, locale, translated),
            parent_id=parent_id,
            wikidata_id=wikidata_id,
        )
        if article is not None:
            articles[region_id] = article

    return regions, articles


def to_mountain(
    record: MountainRecord,
    region_paths: Mapping[UUID, RegionPath] | None = None,
    *,
    locale: str | None = None,
    annotated=None,
) -> Mountain:
    return to_mountain_with_image(
        record, _image_of(record), region_paths, locale=locale, annotated=annotated
    )


def to_mountain_with_image(
    record: MountainRecord,
    image: MountainImageRecord | None,
    region_paths: Mapping[UUID, RegionPath] | None = None,
    *,
    locale: str | None = None,
    annotated=None,
) -> Mountain:
    """The continent and the country links are read through the record's relations: a caller
    that maps many records selects the continent and prefetches `country_links` with their
    country, and a caller that maps one lets the relations load themselves. The region path
    comes from region_paths, which a caller that maps many records builds once with
    load_region_paths; without it the path of the record's own region is read in one query.
    A caller that passes region_paths without the record's region gets no region, which is how
    one that judges nothing about the region avoids reading it.

    Without a locale the texts are the mountain's columns, every language the editorial screens
    show. A public read names its locale and must have read the record through
    with_published_translation: the texts are then the English ones and the published translation
    of that locale, the annotations being on annotated when the join went through another table.
    A text the English lacks is absent in every language."""
    if record.region_id is None:
        region = None
    else:
        paths = load_region_paths([record], locale) if region_paths is None else region_paths
        region = paths.get(record.region_id)

    if locale is None:
        name, summary, description = _column_texts(record)
    else:
        name, summary, description = _public_texts(
            record, locale, record if annotated is None else annotated
        )

    return Mountain(
        id=record.id,
        slug=record.slug,
        name=name,
        status=MountainStatus(record.status),
        coordinates=to_coordinates(record),
        elevation_meters=record.elevation_meters,
        continent=to_continent(record.continent),
        countries=to_countries(link.country for link in record.country_links.all()),
        region=region,
        summary=summary,
        camera=to_camera(record),
        primary_image=None if image is None else to_primary_image(image),
        osm_node_id=record.osm_node_id,
        wikidata_id=record.wikidata_id,
        description=description,
    )


def _column_texts(
    record: MountainRecord,
) -> tuple[LocalizedText, LocalizedText | None, LocalizedText | None]:
    name = LocalizedText(en=record.name_en, es=record.name_es, pt=record.name_pt)

    return name, to_summary(record), to_description(record)


def _public_texts(
    record: MountainRecord, locale: str, annotated
) -> tuple[LocalizedText, LocalizedText | None, LocalizedText | None]:
    # Read without a default: a record that was not read through with_published_translation must
    # fail loudly rather than silently pass for untranslated.
    published = (
        {}
        if locale == SOURCE_LOCALE
        else {field: getattr(annotated, f"published_{field}") for field in _PUBLISHED_FIELDS}
    )
    english = {
        "name": record.name_en,
        "summary": record.summary_en,
        "description": record.description_en,
    }
    name, summary, description = (
        None
        if english[field] is None
        else _public_text(english[field], locale, published.get(field))
        for field in _PUBLISHED_FIELDS
    )

    return name, summary, description


def _public_text(english: str, locale: str, translated: str | None) -> LocalizedText:
    if translated is None or locale == SOURCE_LOCALE:
        return LocalizedText(en=english)

    return LocalizedText(en=english, **{locale: translated})


def to_mountain_index_entry(
    record: MountainRecord, region_paths: Mapping[UUID, RegionPath], locale: str
) -> MountainIndexEntry:
    """Reads the relations as to_mountain does and the name as a public read does, from a record
    read through with_published_translation; region_paths must hold the record's region."""
    region = None if record.region_id is None else region_paths[record.region_id]
    published = None if locale == SOURCE_LOCALE else record.published_name

    return MountainIndexEntry(
        slug=record.slug,
        name=_public_text(record.name_en, locale, published),
        coordinates=to_coordinates(record),
        elevation_meters=record.elevation_meters,
        continent=to_continent(record.continent),
        countries=to_countries(link.country for link in record.country_links.all()),
        region=region,
    )


def to_coordinates(record: MountainRecord) -> Coordinates:
    return Coordinates(latitude=record.location.y, longitude=record.location.x)


def to_point(coordinates: Coordinates) -> Point:
    return Point(coordinates.longitude, coordinates.latitude, srid=4326)


def to_summary(record: MountainRecord) -> LocalizedText | None:
    if record.summary_en is None:
        return None

    return LocalizedText(en=record.summary_en, es=record.summary_es, pt=record.summary_pt)


def to_description(record: MountainRecord) -> LocalizedText | None:
    if record.description_en is None:
        return None

    return LocalizedText(
        en=record.description_en, es=record.description_es, pt=record.description_pt
    )


def to_region(record: MountainRegionRecord) -> MountainRegion:
    return MountainRegion(
        id=record.id,
        slug=record.slug,
        name=LocalizedText(en=record.name_en, es=record.name_es, pt=record.name_pt),
        parent_id=record.parent_id,
        wikidata_id=record.wikidata_id,
    )


def region_record(
    region: MountainRegion, translations: Iterable[MountainRegionTranslation]
) -> MountainRegionRecord:
    """The per-language names come from the translations, not from region.name."""
    return MountainRegionRecord(
        id=region.id,
        slug=region.slug,
        parent_id=region.parent_id,
        name_en=region.name.en,
        **translated_columns(
            {translation.locale: translation for translation in translations}, ("name",)
        ),
        wikidata_id=region.wikidata_id,
    )


def translated_columns(
    texts: Mapping[str, object],
    fields: Iterable[str],
    locales: Iterable[str] = COLUMN_LOCALES,
) -> dict[str, str | None]:
    """The per-language columns that mirror texts, keyed by locale: null for a locale without
    one."""
    return {
        f"{field}_{locale}": None if locale not in texts else getattr(texts[locale], field)
        for field in fields
        for locale in locales
    }


def mountain_mirror_columns(
    texts: Mapping[str, MountainTranslationText],
    *,
    summary_en: str | None,
    description_en: str | None,
    locales: Iterable[str] = COLUMN_LOCALES,
) -> dict[str, str | None]:
    """The mountain's per-language columns for texts (mirrored_texts). A field the English lacks
    is null whatever a translation holds, which is what the columns' CHECKs require."""
    columns = translated_columns(texts, _PUBLISHED_FIELDS, locales)
    for field, english in (("summary", summary_en), ("description", description_en)):
        if english is None:
            columns.update({f"{field}_{locale}": None for locale in locales})

    return columns


def _translation_text(record) -> MountainTranslationText:
    return MountainTranslationText(**{column: getattr(record, column) for column in TEXT_COLUMNS})


def _text_columns(text: MountainTranslationText) -> dict[str, str | None]:
    return {column: getattr(text, column) for column in TEXT_COLUMNS}


TRANSLATION_STATE_FIELDS = (
    "name_en",
    "summary_en",
    "description_en",
    "published__published_at",
    "working__created_at",
    "working__updated_at",
    *(f"published__{column}" for column in TEXT_COLUMNS),
    *(f"working__{column}" for column in TEXT_COLUMNS),
)


def with_translation_relations(queryset, locale: str):
    """Join the published translation and the draft of locale to the mountains of a queryset by
    primary key, as the relations published and working that TRANSLATION_STATE_FIELDS reads."""
    return queryset.annotate(
        published=FilteredRelation("translations", condition=Q(translations__locale=locale)),
        working=FilteredRelation(
            "translation_drafts", condition=Q(translation_drafts__locale=locale)
        ),
    )


def to_translation_state(
    mountain_id: UUID, locale: str, row: Mapping[str, object]
) -> MountainTranslationState:
    """The state of one mountain from a values() row of TRANSLATION_STATE_FIELDS, all of the
    same instant."""
    published = None
    if row["published__published_at"] is not None:
        published = MountainTranslation(
            locale=locale,
            text=_relation_text(row, "published"),
            published_at=row["published__published_at"],
        )
    draft = None
    if row["working__updated_at"] is not None:
        draft = MountainTranslationDraft(
            locale=locale,
            text=_relation_text(row, "working"),
            created_at=row["working__created_at"],
            updated_at=row["working__updated_at"],
        )

    return MountainTranslationState(
        mountain_id=mountain_id,
        locale=locale,
        source=SourceText(
            name=row["name_en"], summary=row["summary_en"], description=row["description_en"]
        ),
        published=published,
        draft=draft,
    )


def _relation_text(row: Mapping[str, object], relation: str) -> MountainTranslationText:
    return MountainTranslationText(
        **{column: row[f"{relation}__{column}"] for column in TEXT_COLUMNS}
    )


def to_mountain_translation(record: MountainTranslationRecord) -> MountainTranslation:
    return MountainTranslation(
        locale=record.locale, text=_translation_text(record), published_at=record.published_at
    )


def mountain_translation_record(
    mountain_id: UUID, translation: MountainTranslation
) -> MountainTranslationRecord:
    return MountainTranslationRecord(
        mountain_id=mountain_id,
        locale=translation.locale,
        **_text_columns(translation.text),
        published_at=translation.published_at,
    )


def to_translation_draft(record: MountainTranslationDraftRecord) -> MountainTranslationDraft:
    return MountainTranslationDraft(
        locale=record.locale,
        text=_translation_text(record),
        created_at=record.created_at,
        updated_at=record.updated_at,
    )


def translation_draft_record(
    mountain_id: UUID, draft: MountainTranslationDraft
) -> MountainTranslationDraftRecord:
    return MountainTranslationDraftRecord(
        mountain_id=mountain_id,
        locale=draft.locale,
        **_text_columns(draft.text),
        created_at=draft.created_at,
        updated_at=draft.updated_at,
    )


def to_region_translation(record: MountainRegionTranslationRecord) -> MountainRegionTranslation:
    return MountainRegionTranslation(
        locale=record.locale,
        name=record.name,
        name_source=record.name_source,
        article=record.article,
    )


def region_translation_record(
    region_id: UUID, translation: MountainRegionTranslation
) -> MountainRegionTranslationRecord:
    return MountainRegionTranslationRecord(
        region_id=region_id,
        locale=translation.locale,
        name=translation.name,
        name_source=translation.name_source,
        article=translation.article,
    )


def to_continent(record: ContinentRecord) -> Continent:
    return Continent(
        code=record.code,
        name=continent_name(
            record.code, LocalizedText(en=record.name_en, es=record.name_es, pt=record.name_pt)
        ),
    )


def to_country(record: CountryRecord) -> Country:
    return Country(
        code=record.code,
        name=LocalizedText(en=record.name_en, es=record.name_es, pt=record.name_pt),
        continent_code=record.continent_id,
    )


def to_countries(records) -> tuple[Country, ...]:
    # Code point order of the English name, then the code, whatever the database collation.
    return tuple(
        sorted(
            (to_country(record) for record in records),
            key=lambda country: (country.name.en, country.code),
        )
    )


def to_geography_reference(
    continents: Iterable[ContinentRecord], countries: Iterable[CountryRecord]
) -> GeographyReference:
    return GeographyReference(
        continents={record.code: to_continent(record) for record in continents},
        countries={record.code: to_country(record) for record in countries},
    )


def to_daily_mountain(record: DailyDiscoveryRecord, locale: str) -> DailyMountain:
    """A public read: the record was read through with_published_translation via its mountain."""
    return DailyMountain(
        date=record.date, mountain=to_mountain(record.mountain, locale=locale, annotated=record)
    )


def to_archived_discovery(record: DailyDiscoveryRecord, locale: str) -> ArchivedDiscovery:
    """Reads the mountain's continent and countries, which the queryset must have loaded, and its
    name as a public read does, from a record read through with_published_translation via its
    mountain."""
    mountain = record.mountain
    published = None if locale == SOURCE_LOCALE else record.published_name

    return ArchivedDiscovery(
        date=record.date,
        mountain=ArchivedMountain(
            slug=mountain.slug,
            name=_public_text(mountain.name_en, locale, published),
            status=MountainStatus(mountain.status),
            continent=to_continent(mountain.continent),
            countries=to_countries(link.country for link in mountain.country_links.all()),
        ),
    )


def to_catalog_mountain(
    record: MountainRecord,
    region_paths: Mapping[UUID, RegionPath],
    translations: tuple[MountainTranslation, ...] = (),
    translation_drafts: tuple[MountainTranslationDraft, ...] = (),
) -> CatalogMountain:
    return CatalogMountain(
        mountain=to_mountain(record, region_paths),
        created_at=record.created_at,
        updated_at=record.updated_at,
        translations=translations,
        translation_drafts=translation_drafts,
    )


def to_catalog_discovery(record: DailyDiscoveryRecord) -> CatalogDiscovery:
    return CatalogDiscovery(
        date=record.date,
        mountain_id=record.mountain_id,
        created_at=record.created_at,
    )


def mountain_record(entry: CatalogMountain, region_ids: Mapping[str, UUID]) -> MountainRecord:
    """region_ids maps the slug of each region the mountains may point at to its id. The
    per-language columns mirror the entry's translations (mirrored_texts), not the mountain's
    texts."""
    mountain = entry.mountain

    return MountainRecord(
        id=mountain.id,
        slug=mountain.slug,
        name_en=mountain.name.en,
        location=to_point(mountain.coordinates),
        elevation_meters=mountain.elevation_meters,
        continent_id=mountain.continent.code,
        region_id=None if mountain.region is None else region_ids[mountain.region.region.slug],
        summary_en=None if mountain.summary is None else mountain.summary.en,
        description_en=None if mountain.description is None else mountain.description.en,
        **mountain_mirror_columns(
            mirrored_texts(entry.translations, entry.translation_drafts),
            summary_en=None if mountain.summary is None else mountain.summary.en,
            description_en=None if mountain.description is None else mountain.description.en,
        ),
        **camera_columns(mountain.camera),
        osm_node_id=mountain.osm_node_id,
        wikidata_id=mountain.wikidata_id,
        status=mountain.status.value,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


def country_link_records(entry: CatalogMountain) -> list[MountainCountryRecord]:
    return [
        MountainCountryRecord(mountain_id=entry.mountain.id, country_id=country.code)
        for country in entry.mountain.countries
    ]


def image_record(entry: CatalogMountain) -> MountainImageRecord | None:
    image = entry.mountain.primary_image
    if image is None:
        return None
    dimensions = image.dimensions
    media = image.media

    return MountainImageRecord(
        mountain_id=entry.mountain.id,
        original_key=None if media is None else media.original_key,
        original_sha256=None if media is None else media.original_sha256,
        page_key=None if media is None else media.page_key,
        viewer_key=None if media is None else media.viewer_key,
        width=None if dimensions is None else dimensions.width,
        height=None if dimensions is None else dimensions.height,
        author=image.author,
        license_name=image.license_name,
        license_url=image.license_url,
        source_page_url=image.source_page_url,
    )


def discovery_record(discovery: CatalogDiscovery) -> DailyDiscoveryRecord:
    return DailyDiscoveryRecord(
        date=discovery.date,
        mountain_id=discovery.mountain_id,
        created_at=discovery.created_at,
    )


def _image_of(record: MountainRecord) -> MountainImageRecord | None:
    try:
        return record.image
    except MountainImageRecord.DoesNotExist:
        return None


def camera_columns(camera: CanonicalCamera | None) -> dict[str, float | None]:
    framing = None if camera is None else camera.framing

    return {
        "camera_heading_degrees": None if camera is None else camera.heading_degrees,
        "camera_pitch_degrees": None if camera is None else camera.pitch_degrees,
        "camera_range_meters": None if camera is None else camera.range_meters,
        "camera_framing_x": None if framing is None else framing.x,
        "camera_framing_y": None if framing is None else framing.y,
    }


def to_camera(record: MountainRecord) -> CanonicalCamera | None:
    if record.camera_heading_degrees is None:
        return None

    return CanonicalCamera(
        heading_degrees=record.camera_heading_degrees,
        pitch_degrees=record.camera_pitch_degrees,
        range_meters=record.camera_range_meters,
        framing=None
        if record.camera_framing_x is None
        else CameraFraming(x=record.camera_framing_x, y=record.camera_framing_y),
    )


def to_primary_image(image: MountainImageRecord) -> PrimaryImage:
    return PrimaryImage(
        media=_photograph_media(image),
        dimensions=None
        if image.width is None
        else ImageDimensions(width=image.width, height=image.height),
        author=image.author,
        license_name=image.license_name,
        license_url=image.license_url,
        source_page_url=image.source_page_url,
    )


def image_columns(image: PrimaryImage) -> dict[str, object]:
    media = image.media
    dimensions = image.dimensions

    return {
        "original_key": None if media is None else media.original_key,
        "original_sha256": None if media is None else media.original_sha256,
        "page_key": None if media is None else media.page_key,
        "viewer_key": None if media is None else media.viewer_key,
        "width": None if dimensions is None else dimensions.width,
        "height": None if dimensions is None else dimensions.height,
        "author": image.author,
        "license_name": image.license_name,
        "license_url": image.license_url,
        "source_page_url": image.source_page_url,
    }


def _photograph_media(image: MountainImageRecord) -> PhotographMedia | None:
    if image.original_key is None:
        return None

    return PhotographMedia(
        original_key=image.original_key,
        original_sha256=image.original_sha256,
        page_key=image.page_key,
        viewer_key=image.viewer_key,
    )


def to_user(record: UserRecord) -> User:
    return User(
        id=record.id,
        username=record.username,
        role=Role(record.role),
        is_active=record.is_active,
        last_login=record.last_login,
        date_joined=record.date_joined,
    )
