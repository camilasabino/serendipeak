import uuid
from dataclasses import replace

import pytest

from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.region_changes import (
    MountainRegionUpdate,
    NewMountainRegion,
    RegionInUse,
    RegionNameTaken,
    RegionSlugTaken,
    RegionWikidataTaken,
    RegionWouldDescendFromItself,
)
from serendipeak.catalog.regions import UnknownRegion
from serendipeak.catalog.translations import MountainRegionTranslation
from serendipeak.persistence.mapping import to_region
from serendipeak.persistence.models import (
    MountainRecord,
    MountainRegionRecord,
    MountainRegionTranslationRecord,
)
from serendipeak.persistence.mountain_region_store import DjangoMountainRegionStore
from tests.support.fakes import InMemoryMountainRegionStore
from tests.support.records import mountain_record, save_region
from tests.support.region_taxonomy import MOUNTAIN_REGION_SLUGS, TAXONOMY, id_of, region

pytestmark = pytest.mark.django_db


class Arrangement:
    def __init__(self, store, regions, seed, translations):
        self.store = store
        self.regions = regions
        self.seed = seed
        self.translations = translations


@pytest.fixture(params=["in-memory", "django"])
def arranged(request):
    mountain_region_ids = [id_of(slug) for slug in MOUNTAIN_REGION_SLUGS]
    if request.param == "in-memory":
        store = InMemoryMountainRegionStore(TAXONOMY, mountain_region_ids)

        def seed(slug, locale, name, source=None, article=None):
            store.translations[(id_of(slug), locale)] = MountainRegionTranslation(
                locale=locale, name=name, name_source=source, article=article
            )

        def translations():
            return {
                key: (value.name, value.name_source, value.article)
                for key, value in store.translations.items()
            }

        return Arrangement(store, store.regions, seed, translations)

    request.getfixturevalue("db")
    for entry in TAXONOMY:
        save_region(entry)
    for index, region_id in enumerate(mountain_region_ids):
        mountain_record(slug=f"mountain-{index}", region_id=region_id).save()

    def regions():
        return {record.id: to_region(record) for record in MountainRegionRecord.objects.all()}

    def seed(slug, locale, name, source=None, article=None):
        # Straight into the tables and the column, as a restored snapshot would: no judgment.
        MountainRegionTranslationRecord.objects.create(
            region_id=id_of(slug), locale=locale, name=name, name_source=source, article=article
        )
        MountainRegionRecord.objects.filter(pk=id_of(slug)).update(**{f"name_{locale}": name})

    def translations():
        rows = MountainRegionTranslationRecord.objects.all()
        columns = {
            (record.id, locale): getattr(record, f"name_{locale}")
            for record in MountainRegionRecord.objects.all()
            for locale in ("es", "pt")
        }
        stored = {
            (row.region_id, row.locale): (row.name, row.name_source, row.article) for row in rows
        }
        # The per-language columns must agree with the rows, so they are part of what is compared.
        assert {key: value for key, value in columns.items() if value is not None} == {
            key: value[0] for key, value in stored.items()
        }

        return stored

    return Arrangement(DjangoMountainRegionStore(), regions, seed, translations)


def new(slug, name=None, parent=None, wikidata_id=None):
    return NewMountainRegion(
        slug=slug,
        english_name=name or slug.replace("-", " ").title(),
        parent_id=None if parent is None else id_of(parent),
        wikidata_id=wikidata_id,
    )


def state_of(entry, **changes):
    return replace(
        MountainRegionUpdate(english_name=entry.name.en, wikidata_id=entry.wikidata_id), **changes
    )


class TestCreate:
    def test_a_root_is_stored_with_a_new_id_and_returned_as_stored(self, arranged):
        created = arranged.store.create(new("karakoram", "Karakoram", wikidata_id="Q128"))

        assert isinstance(created.id, uuid.UUID)
        assert (created.slug, created.parent_id, created.wikidata_id) == ("karakoram", None, "Q128")
        assert created.name == LocalizedText(en="Karakoram")
        assert not any(key[0] == created.id for key in arranged.translations())
        assert arranged.regions()[created.id] == created

    def test_a_child_is_stored_under_its_parent_and_the_rest_is_unchanged(self, arranged):
        before = arranged.regions()

        created = arranged.store.create(new("alpine-lake", parent="patagonian-andes"))

        assert created.parent_id == id_of("patagonian-andes")
        assert arranged.regions() == {**before, created.id: created}

    def test_two_regions_may_share_a_display_name_when_they_are_not_siblings(self, arranged):
        roots = [
            arranged.store.create(new("sierra-nevada-spain", "Sierra Nevada")),
            arranged.store.create(new("sierra-nevada-california", "Sierra Nevada")),
        ]
        child = arranged.store.create(new("sierra-nevada-child", "Sierra Nevada", parent="andes"))

        assert {root.name.en for root in roots} == {child.name.en} == {"Sierra Nevada"}

    def test_an_unknown_parent_is_refused_and_nothing_is_written(self, arranged):
        before = arranged.regions()
        parent_id = uuid.uuid4()

        with pytest.raises(UnknownRegion) as refused:
            arranged.store.create(replace(new("karakoram"), parent_id=parent_id))

        assert refused.value.region_id == parent_id
        assert arranged.regions() == before

    def test_a_taken_slug_is_refused_even_under_another_parent(self, arranged):
        before = arranged.regions()

        with pytest.raises(RegionSlugTaken) as refused:
            arranged.store.create(new("annapurna", "Another", parent="andes"))

        assert refused.value.slug == "annapurna"
        assert arranged.regions() == before

    @pytest.mark.parametrize(
        "name", ["Cordillera Blanca", "CORDILLERA BLANCA", "cordillera blanca"]
    )
    def test_a_sibling_name_is_refused_ignoring_case(self, arranged, name):
        before = arranged.regions()

        with pytest.raises(RegionNameTaken) as refused:
            arranged.store.create(new("another-blanca", name, parent="andes"))

        assert refused.value.parent_id == id_of("andes")
        assert arranged.regions() == before

    def test_a_taken_wikidata_item_is_refused(self, arranged):
        before = arranged.regions()

        with pytest.raises(RegionWikidataTaken) as refused:
            arranged.store.create(new("karakoram", wikidata_id="Q5456"))

        assert refused.value.wikidata_id == "Q5456"
        assert arranged.regions() == before

    def test_the_first_applicable_refusal_in_the_documented_order_is_raised(self, arranged):
        taken = new("annapurna", "Cordillera Blanca", parent="andes", wikidata_id="Q5456")

        with pytest.raises(RegionSlugTaken):
            arranged.store.create(taken)
        with pytest.raises(RegionNameTaken):
            arranged.store.create(replace(taken, slug="fresh-slug"))
        with pytest.raises(UnknownRegion):
            arranged.store.create(replace(taken, slug="fresh-slug", parent_id=uuid.uuid4()))


class TestUpdate:
    def test_the_english_name_and_the_wikidata_item_are_replaced_and_nothing_else(self, arranged):
        before = arranged.regions()
        target = id_of("cordillera-blanca")

        updated = arranged.store.update(
            target, MountainRegionUpdate(english_name="White Range", wikidata_id="Q1234")
        )

        assert updated.name == LocalizedText(en="White Range")
        assert updated.wikidata_id == "Q1234"
        assert (updated.id, updated.slug, updated.parent_id) == (
            target,
            "cordillera-blanca",
            id_of("andes"),
        )
        assert arranged.regions() == {**before, target: updated}

    def test_the_wikidata_item_can_be_removed(self, arranged):
        target = id_of("annapurna")

        updated = arranged.store.update(target, state_of(region("annapurna"), wikidata_id=None))

        assert updated.wikidata_id is None
        assert arranged.regions()[target].wikidata_id is None

    def test_a_state_equal_to_the_stored_one_changes_nothing(self, arranged):
        before = arranged.regions()
        stored = before[id_of("annapurna")]

        assert arranged.store.update(stored.id, state_of(stored)) == stored
        assert arranged.regions() == before

    def test_a_region_may_change_only_the_case_of_its_own_name(self, arranged):
        updated = arranged.store.update(
            id_of("cordillera-blanca"),
            MountainRegionUpdate(english_name="CORDILLERA BLANCA"),
        )

        assert updated.name.en == "CORDILLERA BLANCA"

    def test_a_root_may_take_the_name_of_another_root(self, arranged):
        updated = arranged.store.update(
            id_of("lone-range"), MountainRegionUpdate(english_name="Himalayas")
        )

        assert updated.name.en == "Himalayas"

    def test_an_unknown_region_is_refused(self, arranged):
        unknown = uuid.uuid4()

        with pytest.raises(UnknownRegion) as refused:
            arranged.store.update(unknown, MountainRegionUpdate(english_name="Lost"))

        assert refused.value.region_id == unknown

    def test_a_sibling_name_is_refused_and_nothing_is_written(self, arranged):
        before = arranged.regions()

        with pytest.raises(RegionNameTaken):
            arranged.store.update(
                id_of("patagonian-andes"),
                MountainRegionUpdate(english_name="cordillera BLANCA"),
            )

        assert arranged.regions() == before

    def test_a_wikidata_item_of_another_region_is_refused_and_nothing_is_written(self, arranged):
        before = arranged.regions()
        stored = before[id_of("lone-range")]

        with pytest.raises(RegionWikidataTaken):
            arranged.store.update(stored.id, state_of(stored, wikidata_id="Q4756"))

        assert arranged.regions() == before

    def test_the_name_refusal_precedes_the_wikidata_refusal(self, arranged):
        with pytest.raises(RegionNameTaken):
            arranged.store.update(
                id_of("patagonian-andes"),
                MountainRegionUpdate(english_name="Cordillera Blanca", wikidata_id="Q4756"),
            )


class TestMove:
    def test_a_region_is_placed_under_another_with_its_descendants_untouched(self, arranged):
        before = arranged.regions()
        target = id_of("cordillera-blanca")

        moved = arranged.store.move(target, id_of("himalayas"))

        assert moved.parent_id == id_of("himalayas")
        assert arranged.regions() == {**before, target: moved}
        assert arranged.regions()[id_of("glacier-group")].parent_id == target

    def test_a_region_becomes_a_root(self, arranged):
        moved = arranged.store.move(id_of("annapurna"), None)

        assert moved.parent_id is None
        assert arranged.regions()[moved.id].parent_id is None

    def test_a_root_may_be_placed_under_a_leaf(self, arranged):
        moved = arranged.store.move(id_of("lone-range"), id_of("glacier-group"))

        assert moved.parent_id == id_of("glacier-group")

    def test_a_region_already_under_that_parent_is_not_written(self, arranged):
        before = arranged.regions()

        moved = arranged.store.move(id_of("annapurna"), id_of("himalayas"))

        assert moved == before[id_of("annapurna")]
        assert arranged.regions() == before

    def test_an_unknown_region_and_an_unknown_parent_are_refused(self, arranged):
        before = arranged.regions()
        unknown = uuid.uuid4()

        with pytest.raises(UnknownRegion) as missing_region:
            arranged.store.move(unknown, id_of("andes"))
        with pytest.raises(UnknownRegion) as missing_parent:
            arranged.store.move(id_of("annapurna"), unknown)

        assert missing_region.value.region_id == missing_parent.value.region_id == unknown
        assert arranged.regions() == before

    def test_a_region_cannot_become_its_own_parent(self, arranged):
        before = arranged.regions()
        target = id_of("andes")

        with pytest.raises(RegionWouldDescendFromItself) as refused:
            arranged.store.move(target, target)

        assert (refused.value.region_id, refused.value.parent_id) == (target, target)
        assert arranged.regions() == before

    @pytest.mark.parametrize("descendant", ["cordillera-blanca", "glacier-group"])
    def test_a_region_cannot_be_placed_inside_its_own_subtree(self, arranged, descendant):
        before = arranged.regions()

        with pytest.raises(RegionWouldDescendFromItself):
            arranged.store.move(id_of("andes"), id_of(descendant))

        assert arranged.regions() == before

    def test_a_sibling_name_at_the_target_is_refused(self, arranged):
        arranged.store.create(new("blanca-in-himalayas", "Cordillera Blanca", parent="himalayas"))
        before = arranged.regions()

        with pytest.raises(RegionNameTaken) as refused:
            arranged.store.move(id_of("cordillera-blanca"), id_of("himalayas"))

        assert refused.value.parent_id == id_of("himalayas")
        assert arranged.regions() == before

    def test_a_name_shared_with_a_region_elsewhere_is_allowed(self, arranged):
        arranged.store.create(new("blanca-in-himalayas", "Cordillera Blanca", parent="himalayas"))
        arranged.store.create(new("blanca-root", "Cordillera Blanca"))

        moved = arranged.store.move(id_of("cordillera-blanca"), None)

        assert moved.parent_id is None


class TestTranslationsAreNeverWrittenByTheGeneralWrites:
    @pytest.fixture
    def translated(self, arranged):
        arranged.seed("cordillera-blanca", "es", "Cordillera Blanca", "Cordillera Blanca", "la")
        arranged.seed("cordillera-blanca", "pt", "Cordilheira Branca")

        return arranged

    def test_changing_the_english_name_keeps_every_translation_source_and_article(self, translated):
        before = translated.translations()

        translated.store.update(
            id_of("cordillera-blanca"), MountainRegionUpdate(english_name="White Range")
        )

        assert translated.translations() == before
        assert before[(id_of("cordillera-blanca"), "es")] == (
            "Cordillera Blanca",
            "Cordillera Blanca",
            "la",
        )

    def test_changing_only_the_wikidata_item_keeps_them(self, translated):
        before = translated.translations()

        translated.store.update(
            id_of("cordillera-blanca"),
            MountainRegionUpdate(english_name="Cordillera Blanca", wikidata_id="Q1234"),
        )

        assert translated.translations() == before

    def test_a_move_keeps_them(self, translated):
        before = translated.translations()

        translated.store.move(id_of("cordillera-blanca"), id_of("himalayas"))

        assert translated.translations() == before

    def test_a_creation_writes_none(self, translated):
        before = translated.translations()

        translated.store.create(new("karakoram", "Karakoram", parent="himalayas"))

        assert translated.translations() == before


class TestServedNames:
    """In Spanish a region is served under its translation, else its English name."""

    @pytest.fixture
    def taken(self, arranged):
        arranged.seed("cordillera-blanca", "es", "Sierra Blanca")

        return arranged

    def test_a_new_region_cannot_take_the_translated_name_of_a_sibling(self, taken):
        before, translations = taken.regions(), taken.translations()

        with pytest.raises(RegionNameTaken) as refused:
            taken.store.create(new("sierra", "sierra BLANCA", parent="andes"))

        assert (refused.value.locale, refused.value.holder_id) == ("es", id_of("cordillera-blanca"))
        assert refused.value.holder_is_fallback is False
        assert (taken.regions(), taken.translations()) == (before, translations)

    def test_the_same_name_is_free_for_a_root_and_under_another_parent(self, taken):
        taken.store.create(new("root-sierra", "Sierra Blanca"))
        taken.store.create(new("himalayan-sierra", "Sierra Blanca", parent="himalayas"))

    def test_the_english_name_wins_over_a_translation_that_is_not_the_served_one(self, taken):
        refusal = RegionNameTaken

        with pytest.raises(refusal) as refused:
            taken.store.create(new("blanca-range", "Cordillera Blanca", parent="andes"))

        assert refused.value.locale is None

    def test_an_untranslated_region_cannot_be_renamed_to_a_served_translated_name(self, taken):
        before, translations = taken.regions(), taken.translations()

        with pytest.raises(RegionNameTaken) as refused:
            taken.store.update(
                id_of("patagonian-andes"), MountainRegionUpdate(english_name="Sierra Blanca")
            )

        assert refused.value.locale == "es"
        assert (taken.regions(), taken.translations()) == (before, translations)

    def test_a_translated_region_is_served_under_its_translation_so_its_english_is_free(
        self, taken
    ):
        taken.seed("patagonian-andes", "es", "Andes Patagónicos")

        updated = taken.store.update(
            id_of("patagonian-andes"), MountainRegionUpdate(english_name="Sierra Blanca")
        )

        assert updated.name.en == "Sierra Blanca"

    def test_the_name_refusal_precedes_the_wikidata_refusal_for_a_served_name(self, taken):
        with pytest.raises(RegionNameTaken):
            taken.store.update(
                id_of("patagonian-andes"),
                MountainRegionUpdate(english_name="Sierra Blanca", wikidata_id="Q4756"),
            )

    def test_a_collision_already_stored_does_not_block_an_edit_that_keeps_the_served_name(
        self, arranged
    ):
        arranged.seed("cordillera-blanca", "es", "Patagonian Andes")
        patagonian = id_of("patagonian-andes")

        arranged.store.update(
            patagonian, MountainRegionUpdate(english_name="Patagonian Andes", wikidata_id="Q9")
        )
        arranged.store.update(patagonian, MountainRegionUpdate(english_name="PATAGONIAN ANDES"))
        arranged.store.update(
            id_of("cordillera-blanca"), MountainRegionUpdate(english_name="White Range")
        )

    def test_a_move_judges_the_served_name_in_each_language(self, arranged):
        arranged.seed("patagonian-andes", "es", "Annapurna")
        before, translations = arranged.regions(), arranged.translations()

        with pytest.raises(RegionNameTaken) as refused:
            arranged.store.move(id_of("annapurna"), id_of("andes"))

        assert (refused.value.locale, refused.value.holder_id) == ("es", id_of("patagonian-andes"))
        assert (arranged.regions(), arranged.translations()) == (before, translations)

    def test_a_translated_name_moving_in_clashes_with_a_sibling_english_fallback(self, arranged):
        arranged.seed("annapurna", "es", "Cordillera Blanca")

        with pytest.raises(RegionNameTaken) as refused:
            arranged.store.move(id_of("annapurna"), id_of("andes"))

        assert refused.value.holder_id == id_of("cordillera-blanca")
        assert refused.value.holder_is_fallback is True

    def test_a_translated_region_moves_with_its_translated_name_not_its_english_one(self, arranged):
        arranged.seed("annapurna", "es", "Cumbre")
        arranged.seed("patagonian-andes", "es", "Annapurna")

        arranged.store.move(id_of("annapurna"), id_of("andes"))

    def test_a_move_to_the_root_is_never_judged(self, arranged):
        arranged.seed("annapurna", "es", "Himalayas")

        arranged.store.move(id_of("annapurna"), None)

    def test_portuguese_translated_names_are_still_protected_but_never_fall_back(self, arranged):
        arranged.seed("annapurna", "pt", "Cordilheira")
        arranged.seed("cordillera-blanca", "pt", "Cordilheira")

        with pytest.raises(RegionNameTaken) as refused:
            arranged.store.move(id_of("annapurna"), id_of("andes"))

        assert refused.value.locale == "pt"

    def test_a_portuguese_name_equal_to_a_sibling_english_name_is_not_a_collision(self, arranged):
        arranged.seed("annapurna", "pt", "Cordillera Blanca")

        arranged.store.move(id_of("annapurna"), id_of("andes"))


class TestDelete:
    def test_a_region_without_children_or_mountains_is_deleted_and_the_rest_kept(self, arranged):
        before = arranged.regions()

        assert arranged.store.delete(id_of("lone-range")) is None

        assert arranged.regions() == {
            region_id: entry
            for region_id, entry in before.items()
            if region_id != id_of("lone-range")
        }

    def test_an_unknown_region_is_refused(self, arranged):
        unknown = uuid.uuid4()

        with pytest.raises(UnknownRegion) as refused:
            arranged.store.delete(unknown)

        assert refused.value.region_id == unknown

    def test_a_region_with_children_is_refused_and_nothing_is_reassigned(self, arranged):
        before = arranged.regions()

        with pytest.raises(RegionInUse) as refused:
            arranged.store.delete(id_of("andes"))

        assert (refused.value.child_count, refused.value.mountain_count) == (2, 0)
        assert arranged.regions() == before

    def test_a_region_with_mountains_is_refused_and_nothing_is_reassigned(self, arranged):
        before = arranged.regions()

        with pytest.raises(RegionInUse) as refused:
            arranged.store.delete(id_of("glacier-group"))

        assert (refused.value.child_count, refused.value.mountain_count) == (0, 1)
        assert arranged.regions() == before

    def test_a_region_emptied_by_the_caller_can_then_be_deleted(self, arranged):
        arranged.store.move(id_of("annapurna"), None)

        arranged.store.delete(id_of("himalayas"))

        assert id_of("himalayas") not in arranged.regions()
        assert id_of("annapurna") in arranged.regions()


def test_the_django_mountains_keep_their_region_after_a_refused_deletion(db):
    for entry in TAXONOMY:
        save_region(entry)
    mountain_record(slug="mountain-on-glacier", region_id=id_of("glacier-group")).save()

    with pytest.raises(RegionInUse):
        DjangoMountainRegionStore().delete(id_of("glacier-group"))

    assert MountainRecord.objects.get().region_id == id_of("glacier-group")
