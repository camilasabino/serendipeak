import copy
import datetime

from serendipeak.catalog.bootstrap.catalog_snapshot import snapshot_document
from serendipeak.catalog.bootstrap.ports import CatalogSnapshot
from serendipeak.catalog.entities import CanonicalCamera, Coordinates, MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.regions import RegionPath, RegionRef, region_id_for_slug
from serendipeak.catalog.translations import MountainRegionTranslation
from tests.support.catalog import (
    catalog_discovery,
    catalog_mountain,
    primary_image,
    published_translation,
    translation_draft,
    with_mountain,
    with_translations,
)
from tests.support.geography import continent, countries
from tests.support.regions import region_ref, regions_of

DAY = datetime.date(2026, 10, 3)


def varied_catalog(*, with_discoveries=True):
    """A synthetic catalog that exercises every shape the snapshot has to carry: a nested
    region, a published translation with a working draft beside it, a draft alone, a translated
    region, a camera with and without framing, a photograph with and without media, a sparse
    draft and a mountain without a region."""
    chain = RegionRef(slug="test-chain", name=LocalizedText(en="Test Chain", es="Cadena Prueba"))
    nested = RegionPath(region=region_ref("Test Range"), ancestors=(chain,))
    tall = with_translations(
        with_mountain(
            catalog_mountain("tall-peak"),
            region=nested,
            name=LocalizedText(en="Tall Peak"),
            summary=LocalizedText(en="A tall peak."),
            description=LocalizedText(en="The first paragraph.\n\nThe second, with a soft\nbreak."),
            countries=countries("AR", "CL"),
        ),
        translations=(
            published_translation(
                "es",
                name="Pico Alto",
                summary="Un pico alto.",
                description="El primer p\u00e1rrafo.\n\nEl segundo.",
                name_source="Tall Peak",
                summary_source="A tall peak.",
                description_source="The first paragraph.",
            ),
        ),
        drafts=(
            translation_draft(
                "es",
                name="Pico Alto",
                summary="Un pico muy alto.",
                description="El primer p\u00e1rrafo.\n\nEl segundo.",
                name_source="Tall Peak",
                summary_source="A tall peak.",
                description_source="The first paragraph.",
                created_at=datetime.datetime(2026, 11, 20, 8, 0, tzinfo=datetime.UTC),
                updated_at=datetime.datetime(2026, 11, 21, 18, 45, tzinfo=datetime.UTC),
            ),
            translation_draft("pt", name="Pico Alto"),
        ),
    )
    unframed = with_mountain(
        catalog_mountain("unframed-peak"),
        status=MountainStatus.INACTIVE,
        camera=CanonicalCamera(
            heading_degrees=0.0, pitch_degrees=15.0, range_meters=80000.0, framing=None
        ),
        region=RegionPath(region=chain, ancestors=()),
        continent=continent("EU"),
        countries=countries("FR"),
    )
    pending = with_mountain(
        catalog_mountain("pending-peak"),
        region=nested,
        primary_image=primary_image(media=None, dimensions=None, source_page_url=None),
    )
    draft = with_mountain(
        catalog_mountain("draft-peak"),
        status=MountainStatus.DRAFT,
        coordinates=Coordinates(latitude=90.0, longitude=-180.0),
        region=None,
        countries=(),
        summary=None,
        camera=None,
        primary_image=None,
        osm_node_id=None,
        wikidata_id=None,
    )
    regions = regions_of(*(m.mountain.region for m in (tall, unframed, pending, draft)))
    entries = (tall, unframed, pending, draft)

    return CatalogSnapshot(
        mountains=entries,
        discoveries=(
            (
                catalog_discovery(DAY, tall),
                catalog_discovery(DAY + datetime.timedelta(days=1), unframed),
            )
            if with_discoveries
            else ()
        ),
        regions=regions,
        region_translations={
            region_id_for_slug("test-chain"): (
                MountainRegionTranslation(locale="es", name="Cadena Prueba", name_source=None),
            )
        },
    )


def legacy_text_content(text):
    return None if text is None else {"en": text.en, "es": text.es, "pt": text.pt}


def version_two_content(catalog=None):
    """The content as the exporter wrote it before translations had records of their own: every
    name and text an object of the three languages."""
    catalog = catalog or varied_catalog()
    content = copy.deepcopy(snapshot_document(catalog)["content"])
    mountains = {entry.mountain.slug: entry.mountain for entry in catalog.mountains}
    regions = {region.slug: region for region in catalog.regions}
    for raw in content["mountains"]:
        mountain = mountains[raw["slug"]]
        del raw["translations"]
        for member in ("name", "summary", "description"):
            raw[member] = legacy_text_content(getattr(mountain, member))
    for raw in content["regions"]:
        del raw["translations"]
        raw["name"] = legacy_text_content(regions[raw["slug"]].name)

    return content
