"""The editorial operations of a region name, over the fake and the real store."""

import uuid

import pytest

from serendipeak.catalog.region_changes import RegionNameTaken
from serendipeak.catalog.region_translations import (
    GetRegionTranslation,
    RemoveRegionTranslation,
    ReviewRegionTranslation,
    SaveRegionTranslation,
)
from serendipeak.catalog.regions import UnknownRegion
from serendipeak.catalog.translation_changes import (
    EnglishSourceChanged,
    InvalidRegionTranslation,
    NoRegionTranslation,
    TranslationChanged,
)
from serendipeak.catalog.translations import MountainRegionTranslation, UnsupportedEditorialLocale
from serendipeak.persistence.models import MountainRegionRecord, MountainRegionTranslationRecord
from serendipeak.persistence.mountain_region_store import DjangoMountainRegionStore
from tests.support.fakes import InMemoryRegionTranslationStore

pytestmark = pytest.mark.django_db

CHAIN, ANDES, ALPS = (uuid.uuid5(uuid.NAMESPACE_URL, slug) for slug in ("chain", "andes", "alps"))
TAXONOMY = ((CHAIN, None, "chain"), (ANDES, CHAIN, "andes"), (ALPS, CHAIN, "alps"))


class Editor:
    def __init__(self, store, rename_english, seed):
        self.rename_english = rename_english
        self.seed = seed
        self.get = GetRegionTranslation(store)
        self._save = SaveRegionTranslation(store)
        self._review = ReviewRegionTranslation(store)
        self._remove = RemoveRegionTranslation(store)

    def state(self, region_id=ANDES, locale="es"):
        return self.get.execute(region_id, locale)

    def save(self, name="Andes", article="los", region_id=ANDES, seen=None):
        seen = seen or self.state(region_id)

        return self._save.execute(
            region_id,
            "es",
            name,
            article=article,
            seen_revision=seen.revision,
            seen_english_name=seen.english_name,
        )

    def review(self, seen=None):
        seen = seen or self.state()

        return self._review.execute(
            ANDES, "es", seen_revision=seen.revision, seen_english_name=seen.english_name
        )

    def remove(self, seen=None):
        seen = seen or self.state()

        return self._remove.execute(ANDES, "es", seen_revision=seen.revision)


@pytest.fixture(params=["in-memory", "django"])
def editor(request):
    if request.param == "in-memory":
        store = InMemoryRegionTranslationStore(
            {region_id: (parent, slug.title()) for region_id, parent, slug in TAXONOMY}
        )

        def rename_english(name):
            store.regions[ANDES] = (CHAIN, name)

        def seed(region_id, name):
            store._translations[(region_id, "es")] = MountainRegionTranslation(
                locale="es", name=name, name_source=None
            )

    else:
        request.getfixturevalue("db")
        for region_id, parent, slug in TAXONOMY:
            MountainRegionRecord.objects.create(
                id=region_id, parent_id=parent, slug=slug, name_en=slug.title()
            )
        store = DjangoMountainRegionStore()

        def rename_english(name):
            MountainRegionRecord.objects.filter(pk=ANDES).update(name_en=name)

        def seed(region_id, name):
            # Straight into the tables, as a restored snapshot would: no judgment.
            MountainRegionTranslationRecord.objects.create(
                region_id=region_id, locale="es", name=name
            )
            MountainRegionRecord.objects.filter(pk=region_id).update(name_es=name)

    return Editor(store, rename_english, seed)


def test_a_region_without_a_translation_has_only_its_english_name(editor):
    state = editor.state()

    assert (state.english_name, state.translation, state.needs_review) == ("Andes", None, False)


def test_a_saved_name_is_trimmed_and_reviewed_against_the_english_shown(editor):
    state = editor.save("  Andes  ")

    assert (state.translation.name, state.translation.article) == ("Andes", "los")
    assert state.translation.name_source == "Andes"
    assert editor.state() == state


def test_setting_or_clearing_the_article_alone_approves_nothing(editor):
    editor.save()
    editor.rename_english("The Andes")

    cleared = editor.save(article=None)
    restored = editor.save(article="el")

    assert (cleared.translation.article, restored.translation.article) == (None, "el")
    assert restored.translation.name_source == "Andes"
    assert restored.needs_review


def test_a_changed_name_takes_only_the_article_given_with_it(editor):
    editor.save()

    without = editor.save("Cordillera de los Andes", article=None)
    with_one = editor.save("Cordillera", article="la")

    assert (without.translation.article, with_one.translation.article) == (None, "la")


def test_a_review_records_the_current_english_and_keeps_the_name_and_article(editor):
    editor.save()
    editor.rename_english("The Andes")

    state = editor.review()

    assert (state.translation.name, state.translation.article) == ("Andes", "los")
    assert not state.needs_review


@pytest.mark.parametrize("action", ["save", "review"])
def test_an_english_name_changed_after_it_was_shown_is_refused(editor, action):
    editor.save()
    seen = editor.state()
    editor.rename_english("The Andes")

    with pytest.raises(EnglishSourceChanged):
        getattr(editor, action)(seen=seen)


@pytest.mark.parametrize("action", ["save", "review", "remove"])
def test_a_change_made_from_an_older_translation_is_refused(editor, action):
    seen = editor.save()
    newer = editor.save("Los Andes", article=None)

    with pytest.raises(TranslationChanged):
        getattr(editor, action)(seen=seen)

    assert editor.state() == newer


def test_a_translation_is_removed_only_on_request(editor):
    editor.save()

    assert editor.remove().translation is None
    assert editor.state().translation is None
    with pytest.raises(NoRegionTranslation):
        editor.remove()
    with pytest.raises(NoRegionTranslation):
        editor.review()


@pytest.mark.parametrize(
    ("name", "article", "violation"),
    [("   ", None, "blank"), ("Andes", "lo", "article_unknown"), ("Andes", "", "article_unknown")],
)
def test_a_blank_name_or_an_unknown_article_is_refused(editor, name, article, violation):
    with pytest.raises(InvalidRegionTranslation) as refused:
        editor.save(name, article=article)

    assert refused.value.violations == (violation,)
    assert editor.state().translation is None


def test_a_sibling_cannot_take_the_same_translated_name(editor):
    editor.save("Alpes", region_id=ALPS)

    with pytest.raises(RegionNameTaken):
        editor.save("alpes")

    assert editor.state().translation is None


def test_a_translated_name_cannot_equal_the_english_name_a_sibling_falls_back_to(editor):
    with pytest.raises(RegionNameTaken) as refused:
        editor.save("alps")

    assert refused.value.locale == "es"
    assert refused.value.holder_id == ALPS
    assert refused.value.holder_is_fallback is True
    assert editor.state().translation is None


def test_a_sibling_with_its_own_translation_no_longer_falls_back_to_english(editor):
    editor.save("Alpes", region_id=ALPS)

    assert editor.save("Alps").translation.name == "Alps"


def test_a_translated_name_may_equal_the_own_english_name_and_a_root_name(editor):
    assert editor.save("Andes").translation.name == "Andes"
    assert editor.save("Chain", region_id=CHAIN).translation.name == "Chain"


def test_removing_a_translation_is_refused_when_the_english_name_would_clash(editor):
    editor.save("Cordillera")
    editor.seed(ALPS, "Andes")
    before = editor.state()

    with pytest.raises(RegionNameTaken) as refused:
        editor.remove()

    assert (refused.value.name, refused.value.locale) == ("Andes", "es")
    assert refused.value.holder_id == ALPS
    assert refused.value.holder_is_fallback is False
    assert editor.state() == before


def test_a_collision_already_stored_does_not_block_an_edit_that_keeps_the_name(editor):
    editor.save("Cordillera", article="los")
    editor.seed(ALPS, "cordillera")

    assert editor.save("Cordillera", article="las").translation.article == "las"
    assert editor.review().translation.name == "Cordillera"


@pytest.mark.parametrize("locale", ["en", "pt", "fr"])
def test_only_spanish_is_edited(editor, locale):
    with pytest.raises(UnsupportedEditorialLocale):
        editor.state(locale=locale)


def test_an_unknown_region_is_refused(editor):
    with pytest.raises(UnknownRegion):
        editor.state(uuid.uuid4())
