from collections import defaultdict

from django.db import connection, transaction
from django.db.models.functions import Collate

from serendipeak.catalog.bootstrap.ports import CatalogSnapshot
from serendipeak.catalog.errors import CatalogAlreadyPopulated
from serendipeak.catalog.regions import build_region_path
from serendipeak.persistence.errors import translate_database_errors
from serendipeak.persistence.mapping import (
    country_link_records,
    discovery_record,
    image_record,
    mountain_record,
    mountain_translation_record,
    region_record,
    region_translation_record,
    to_catalog_discovery,
    to_catalog_mountain,
    to_mountain_translation,
    to_region,
    to_region_translation,
    to_translation_draft,
    translation_draft_record,
    with_geography,
)
from serendipeak.persistence.models import (
    DailyDiscoveryRecord,
    MountainCountryRecord,
    MountainImageRecord,
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)


class DjangoCatalogStore:
    def load(self, catalog: CatalogSnapshot) -> None:
        regions = [
            region_record(region, catalog.region_translations.get(region.id, ()))
            for region in catalog.regions
        ]
        region_translations = [
            region_translation_record(region_id, translation)
            for region_id, translations in catalog.region_translations.items()
            for translation in translations
        ]
        region_ids = {region.slug: region.id for region in catalog.regions}
        mountains = [mountain_record(entry, region_ids) for entry in catalog.mountains]
        mountain_translations = [
            mountain_translation_record(entry.mountain.id, translation)
            for entry in catalog.mountains
            for translation in entry.translations
        ]
        translation_drafts = [
            translation_draft_record(entry.mountain.id, draft)
            for entry in catalog.mountains
            for draft in entry.translation_drafts
        ]
        links = [link for entry in catalog.mountains for link in country_link_records(entry)]
        images = [record for entry in catalog.mountains if (record := image_record(entry))]
        discoveries = [discovery_record(discovery) for discovery in catalog.discoveries]

        # Foreign keys are deferred, so their violations surface when atomic() commits:
        # the translation has to enclose the whole block, not sit inside it.
        with translate_database_errors(), transaction.atomic():
            _lock_the_mountain_table()
            if MountainRecord.objects.exists():
                raise CatalogAlreadyPopulated()

            # The parent link is a deferred foreign key, so the regions go in as one batch in any
            # order, and a mountain's region only has to exist by commit.
            MountainRegionRecord.objects.bulk_create(regions)
            MountainRegionTranslationRecord.objects.bulk_create(region_translations)
            MountainRecord.objects.bulk_create(mountains)
            MountainTranslationRecord.objects.bulk_create(mountain_translations)
            MountainTranslationDraftRecord.objects.bulk_create(translation_drafts)
            MountainCountryRecord.objects.bulk_create(links)
            MountainImageRecord.objects.bulk_create(images)
            DailyDiscoveryRecord.objects.bulk_create(discoveries)

    def snapshot(self) -> CatalogSnapshot:
        with translate_database_errors():
            # Code point order, so the snapshot order does not depend on the database collation.
            mountains = with_geography(MountainRecord.objects.select_related("image")).order_by(
                Collate("slug", "C")
            )
            discoveries = DailyDiscoveryRecord.objects.order_by("date")
            regions = {
                record.id: to_region(record) for record in MountainRegionRecord.objects.all()
            }
            paths = {region_id: build_region_path(region_id, regions) for region_id in regions}
            mountain_translations = defaultdict(list)
            for record in MountainTranslationRecord.objects.order_by("mountain_id", "locale"):
                mountain_translations[record.mountain_id].append(to_mountain_translation(record))
            translation_drafts = defaultdict(list)
            for record in MountainTranslationDraftRecord.objects.order_by("mountain_id", "locale"):
                translation_drafts[record.mountain_id].append(to_translation_draft(record))
            region_translations = defaultdict(list)
            for record in MountainRegionTranslationRecord.objects.order_by("region_id", "locale"):
                region_translations[record.region_id].append(to_region_translation(record))

            return CatalogSnapshot(
                mountains=tuple(
                    to_catalog_mountain(
                        record,
                        paths,
                        tuple(mountain_translations.get(record.id, ())),
                        tuple(translation_drafts.get(record.id, ())),
                    )
                    for record in mountains
                ),
                discoveries=tuple(to_catalog_discovery(record) for record in discoveries),
                regions=tuple(sorted(regions.values(), key=lambda region: region.slug)),
                region_translations={
                    region_id: tuple(translations)
                    for region_id, translations in region_translations.items()
                },
            )


def _lock_the_mountain_table() -> None:
    # SHARE ROW EXCLUSIVE conflicts with itself and with INSERT but not with plain reads, so
    # concurrent loads run one at a time and the emptiness read sees any load committed while
    # this one waited. Images and discoveries reference mountains, so mountains decide.
    table = connection.ops.quote_name(MountainRecord._meta.db_table)
    with connection.cursor() as cursor:
        cursor.execute(f"LOCK TABLE {table} IN SHARE ROW EXCLUSIVE MODE")
