"""A real catalog with editorial translations, written through the same use cases the Studio
uses so that the per-language columns follow the records as they do in production."""

from serendipeak.catalog.mountain_translations import (
    PublishTranslation,
    SaveTranslationDraft,
    StartTranslationWorkingCopy,
)
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.translations import SteppingClock

store = DjangoMountainTranslationStore()
clock = SteppingClock()

SUMMARY = "A tall peak."
DESCRIPTION = "First paragraph.\n\nSecond paragraph."
SPANISH = TranslationTexts(
    name="Pico Alto", summary="Un pico alto.", description="Primer párrafo.\n\nSegundo párrafo."
)


def english_mountain(slug, **overrides):
    overrides.setdefault("name", slug.replace("-", " ").title())
    overrides.setdefault("summary", SUMMARY)
    overrides.setdefault("description", DESCRIPTION)

    return catalog_mountain(slug, **overrides)


def load(*entries, **catalog):
    DjangoCatalogStore().load(catalog_of(*entries, **catalog))


def state_of(slug):
    return store.read(MountainRecord.objects.get(slug=slug).pk, "es")


def save_draft(slug, texts=SPANISH):
    seen = state_of(slug)
    SaveTranslationDraft(store, clock).execute(
        seen.mountain_id, "es", texts, seen_version=seen.version, seen_source=seen.source.revision
    )


def publish_translation(slug, texts=SPANISH):
    save_draft(slug, texts)
    seen = state_of(slug)
    PublishTranslation(store, clock).execute(seen.mountain_id, "es", seen_version=seen.version)


def start_working_copy(slug):
    seen = state_of(slug)
    StartTranslationWorkingCopy(store, clock).execute(
        seen.mountain_id, "es", seen_version=seen.version
    )


def set_english(slug, **columns):
    """Edit the English as a colleague would (name_en, summary_en, ...)."""
    MountainRecord.objects.filter(slug=slug).update(**columns)
