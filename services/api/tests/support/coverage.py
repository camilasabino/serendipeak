"""Translation coverage entries, built from the English they are judged against."""

from dataclasses import replace
from uuid import NAMESPACE_URL, UUID, uuid5

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.regions import region_id_for_slug
from serendipeak.catalog.translation_coverage import (
    MountainTranslationCoverage,
    RegionTranslationCoverage,
)
from serendipeak.catalog.translations import (
    MountainRegionTranslation,
    MountainTranslation,
    MountainTranslationDraft,
    MountainTranslationState,
    MountainTranslationText,
    RegionTranslationState,
    SourceText,
)
from tests.support.catalog import PUBLISHED_AT
from tests.support.translations import START

ENGLISH = SourceText(
    name="Tall Peak", summary="A tall peak.", description="First paragraph.\n\nSecond paragraph."
)


def mountain_id(slug: str) -> UUID:
    """The id tests.support.catalog.mountain gives the mountain of this slug."""
    return uuid5(NAMESPACE_URL, slug)


def reviewed_text(source: SourceText = ENGLISH, **overrides) -> MountainTranslationText:
    """A Spanish text that is complete for source, valid, and reviewed against it."""
    text = MountainTranslationText(
        name="Pico Alto",
        summary=None if source.summary is None else "Un pico alto.",
        description=None if source.description is None else "Primer párrafo.\n\nSegundo párrafo.",
        name_source=source.name,
        summary_source=source.summary,
        description_source=source.description,
    )

    return replace(text, **overrides)


def published(text: MountainTranslationText | None = None, *, source: SourceText = ENGLISH):
    return MountainTranslation(
        locale="es", text=reviewed_text(source) if text is None else text, published_at=PUBLISHED_AT
    )


def draft(text: MountainTranslationText | None = None, *, source: SourceText = ENGLISH):
    return MountainTranslationDraft(
        locale="es",
        text=reviewed_text(source) if text is None else text,
        created_at=START,
        updated_at=START,
    )


def mountain_coverage(
    slug: str = "tall-peak",
    status: MountainStatus = MountainStatus.ACTIVE,
    *,
    source: SourceText = ENGLISH,
    published: MountainTranslation | None = None,
    draft: MountainTranslationDraft | None = None,
) -> MountainTranslationCoverage:
    return MountainTranslationCoverage(
        slug=slug,
        mountain_status=status,
        state=MountainTranslationState(
            mountain_id=mountain_id(slug),
            locale="es",
            source=source,
            published=published,
            draft=draft,
        ),
    )


def region_coverage(
    slug: str,
    *,
    parent: str | None = None,
    public_mountains: int = 0,
    english: str | None = None,
    name: str | None = None,
    name_source: str | None = "same",
    article: str | None = None,
) -> RegionTranslationCoverage:
    """name is the Spanish name; without one the region has none. name_source "same" records the
    English as reviewed."""
    english_name = english or slug.replace("-", " ").title()
    translation = None
    if name is not None:
        translation = MountainRegionTranslation(
            locale="es",
            name=name,
            name_source=english_name if name_source == "same" else name_source,
            article=article,
        )

    return RegionTranslationCoverage(
        slug=slug,
        parent_id=None if parent is None else region_id_for_slug(parent),
        public_mountains=public_mountains,
        state=RegionTranslationState(
            region_id=region_id_for_slug(slug),
            locale="es",
            english_name=english_name,
            translation=translation,
        ),
    )
