import importlib

import pytest
from django.db import DatabaseError, connection, transaction
from django.test.utils import CaptureQueriesContext

from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.region_changes import (
    MountainRegionUpdate,
    NewMountainRegion,
    RegionInUse,
    RegionNameTaken,
    RegionSlugTaken,
)
from serendipeak.errors import InfrastructureError
from serendipeak.persistence.models import MountainRegionRecord, MountainRegionTranslationRecord
from serendipeak.persistence.mountain_region_store import (
    STRUCTURE_LOCK_KEY,
    DjangoMountainRegionStore,
)
from tests.support.migrations import applied_head, latest_head, migrate_to, migrate_to_latest
from tests.support.records import mountain_record, save_region
from tests.support.region_taxonomy import TAXONOMY, id_of

pytestmark = pytest.mark.django_db(transaction=True)

STORE = DjangoMountainRegionStore()


@pytest.fixture(autouse=True)
def taxonomy():
    for entry in TAXONOMY:
        save_region(entry)
    mountain_record(slug="glacier-peak", region_id=id_of("glacier-group")).save()


def parents():
    return dict(MountainRegionRecord.objects.values_list("slug", "parent__slug"))


def statements(action):
    with CaptureQueriesContext(connection) as captured:
        try:
            action()
        except Exception:  # noqa: BLE001 - the count of a refusal is part of what is measured
            pass

    return [query["sql"] for query in captured.captured_queries]


def new(slug="karakoram", parent=None):
    return NewMountainRegion(
        slug=slug, name=LocalizedText(en=slug.title()), parent_id=parent and id_of(parent)
    )


def named(name):
    return MountainRegionUpdate(name=LocalizedText(en=name))


class TestLockKey:
    def test_the_key_is_the_one_the_cycle_trigger_takes(self):
        for name in (
            "0019_mountain_region",
            "0022_region_cycle_requires_read_committed",
        ):
            migration = importlib.import_module(f"serendipeak.persistence.migrations.{name}")

            assert migration.STRUCTURE_LOCK_KEY == STRUCTURE_LOCK_KEY

    def test_every_write_takes_the_lock_before_it_reads_or_locks_any_region(self):
        runs = {
            "create": lambda: STORE.create(new()),
            "update": lambda: STORE.update(id_of("annapurna"), named("Annapurna Massif")),
            "move": lambda: STORE.move(id_of("annapurna"), None),
            "delete": lambda: STORE.delete(id_of("lone-range")),
        }

        for name, run in runs.items():
            sql = statements(run)
            lock = next(index for index, text in enumerate(sql) if "pg_advisory_xact_lock" in text)
            first_region_access = next(
                index for index, text in enumerate(sql) if "mountain_region" in text
            )

            assert lock < first_region_access, name


class TestQueryCounts:
    """Statements counted include BEGIN, COMMIT, savepoints and the isolation check. None of
    them grows with the size of the tree."""

    def test_create_under_a_parent_takes_eight_statements(self):
        assert len(statements(lambda: STORE.create(new(parent="andes")))) == 8

    def test_update_takes_ten_statements(self):
        assert len(statements(lambda: STORE.update(id_of("annapurna"), named("Massif")))) == 10

    def test_move_takes_twelve_statements(self):
        assert len(statements(lambda: STORE.move(id_of("annapurna"), id_of("andes")))) == 12

    def test_delete_takes_fifteen_statements(self):
        assert len(statements(lambda: STORE.delete(id_of("lone-range")))) == 15

    def test_a_deep_tree_costs_the_same_as_a_shallow_one(self):
        parent = id_of("glacier-group")
        for depth in range(40):
            node = MountainRegionRecord.objects.create(
                slug=f"deep-{depth}", name_en=f"Deep {depth}", parent_id=parent
            )
            parent = node.id
        shallow = len(statements(lambda: STORE.move(id_of("annapurna"), id_of("andes"))))

        deep = len(statements(lambda: STORE.move(id_of("lone-range"), parent)))

        assert deep == shallow


class TestIsolation:
    def stricter(self, level, action):
        with transaction.atomic():
            with connection.cursor() as cursor:
                cursor.execute(f"SET TRANSACTION ISOLATION LEVEL {level}")
            return action()

    @pytest.mark.parametrize("level", ["REPEATABLE READ", "SERIALIZABLE"])
    @pytest.mark.parametrize(
        "write",
        [
            lambda: STORE.create(new()),
            lambda: STORE.update(id_of("annapurna"), named("Massif")),
            lambda: STORE.move(id_of("annapurna"), id_of("andes")),
            lambda: STORE.delete(id_of("lone-range")),
        ],
        ids=["create", "update", "move", "delete"],
    )
    def test_a_structure_write_is_refused_under_a_stricter_level_and_changes_nothing(
        self, level, write
    ):
        before = parents()

        with pytest.raises(InfrastructureError, match="READ COMMITTED"):
            self.stricter(level, write)

        assert parents() == before
        assert MountainRegionRecord.objects.count() == len(TAXONOMY)

    @pytest.mark.parametrize("level", ["REPEATABLE READ", "SERIALIZABLE"])
    def test_the_database_refuses_a_raw_reparenting_under_a_stricter_level(self, level):
        def raw_move():
            with connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE mountain_region SET parent_id = %s WHERE id = %s",
                    [id_of("andes"), id_of("annapurna")],
                )

        with pytest.raises(DatabaseError, match="READ COMMITTED") as refused:
            self.stricter(level, raw_move)

        assert refused.value.__cause__.diag.sqlstate == "25000"
        assert parents()["annapurna"] == "himalayas"

    def test_under_the_default_level_a_raw_reparenting_is_still_accepted(self):
        with connection.cursor() as cursor:
            cursor.execute(
                "UPDATE mountain_region SET parent_id = %s WHERE id = %s",
                [id_of("andes"), id_of("annapurna")],
            )

        assert parents()["annapurna"] == "andes"

    def test_a_raw_cycle_is_still_refused_by_the_trigger(self):
        with pytest.raises(DatabaseError, match="cannot descend from itself"):
            with transaction.atomic(), connection.cursor() as cursor:
                cursor.execute(
                    "UPDATE mountain_region SET parent_id = %s WHERE id = %s",
                    [id_of("glacier-group"), id_of("andes")],
                )

        assert parents()["andes"] is None


class TestMigration:
    def test_reversing_it_restores_the_trigger_without_the_isolation_check(self):
        def definition():
            with connection.cursor() as cursor:
                cursor.execute("SELECT pg_get_functiondef('mountain_region_reject_cycle'::regproc)")
                return cursor.fetchone()[0]

        assert "transaction_isolation" in definition()
        try:
            migrate_to(("catalog", "0021_daily_discovery_retention"))
            assert "transaction_isolation" not in definition()
            assert "pg_advisory_xact_lock" in definition()
        finally:
            migrate_to_latest()

        assert applied_head() == latest_head()
        assert "transaction_isolation" in definition()


class TestRollback:
    def test_a_refusal_inside_a_caller_transaction_undoes_only_its_own_writes(self):
        with transaction.atomic():
            kept = STORE.create(new("kept-range"))
            with pytest.raises(RegionSlugTaken):
                STORE.create(new("annapurna"))
            with pytest.raises(RegionInUse):
                STORE.delete(id_of("andes"))

        assert MountainRegionRecord.objects.filter(pk=kept.id).exists()
        assert MountainRegionRecord.objects.count() == len(TAXONOMY) + 1
        assert not MountainRegionRecord.objects.filter(
            slug="annapurna", name_en="Karakoram"
        ).exists()

    def test_a_failure_after_the_write_in_the_caller_transaction_undoes_the_write(self):
        class Failure(Exception):
            pass

        with pytest.raises(Failure):
            with transaction.atomic():
                STORE.move(id_of("annapurna"), id_of("andes"))
                STORE.update(id_of("lone-range"), named("Renamed"))
                raise Failure

        assert parents()["annapurna"] == "himalayas"
        assert MountainRegionRecord.objects.get(slug="lone-range").name_en == "Lone Range"


def stored_translations(slug):
    return {
        row.locale: (row.name, row.name_source)
        for row in MountainRegionTranslationRecord.objects.filter(region__slug=slug)
    }


def columns(slug):
    record = MountainRegionRecord.objects.get(slug=slug)

    return (record.name_es, record.name_pt)


def renamed(en, es=None, pt=None):
    return MountainRegionUpdate(name=LocalizedText(en=en, es=es, pt=pt))


class TestTranslations:
    """The other names are written to the translation rows and to the columns that mirror them,
    in the same transaction."""

    def test_a_new_region_stores_its_other_names_reviewed_against_its_english_name(self):
        STORE.create(
            NewMountainRegion(
                slug="alps", name=LocalizedText(en="Alps", es="Alpes", pt="Alpes"), parent_id=None
            )
        )

        assert stored_translations("alps") == {"es": ("Alpes", "Alps"), "pt": ("Alpes", "Alps")}
        assert columns("alps") == ("Alpes", "Alpes")

    def test_renaming_only_the_english_keeps_the_source_so_the_translation_needs_review(self):
        STORE.create(
            NewMountainRegion(
                slug="alps", name=LocalizedText(en="Alps", es="Alpes"), parent_id=None
            )
        )

        STORE.update(id_of_slug("alps"), renamed("European Alps", es="Alpes"))

        assert stored_translations("alps") == {"es": ("Alpes", "Alps")}

    def test_changing_a_name_records_the_english_it_was_written_against(self):
        STORE.create(
            NewMountainRegion(
                slug="alps", name=LocalizedText(en="Alps", es="Alpes"), parent_id=None
            )
        )

        STORE.update(id_of_slug("alps"), renamed("European Alps", es="Los Alpes", pt="Alpes"))

        assert stored_translations("alps") == {
            "es": ("Los Alpes", "European Alps"),
            "pt": ("Alpes", "European Alps"),
        }
        assert columns("alps") == ("Los Alpes", "Alpes")

    def test_removing_a_name_removes_its_translation_and_its_column(self):
        STORE.create(
            NewMountainRegion(
                slug="alps", name=LocalizedText(en="Alps", es="Alpes", pt="Alpes"), parent_id=None
            )
        )

        STORE.update(id_of_slug("alps"), renamed("Alps", pt="Alpes"))

        assert stored_translations("alps") == {"pt": ("Alpes", "Alps")}
        assert columns("alps") == (None, "Alpes")

    def test_a_legacy_translation_left_unchanged_stays_never_reviewed(self):
        STORE.create(NewMountainRegion(slug="alps", name=LocalizedText(en="Alps"), parent_id=None))
        MountainRegionRecord.objects.filter(slug="alps").update(name_es="Alpes")
        MountainRegionTranslationRecord.objects.create(
            region_id=id_of_slug("alps"), locale="es", name="Alpes"
        )

        STORE.update(id_of_slug("alps"), renamed("Alps", es="Alpes", pt="Alpes"))

        assert stored_translations("alps") == {"es": ("Alpes", None), "pt": ("Alpes", "Alps")}

    def test_deleting_a_region_deletes_its_translations(self):
        STORE.create(
            NewMountainRegion(
                slug="alps", name=LocalizedText(en="Alps", es="Alpes"), parent_id=None
            )
        )

        STORE.delete(id_of_slug("alps"))

        assert not MountainRegionTranslationRecord.objects.exists()

    def test_a_refused_deletion_keeps_the_translations(self):
        MountainRegionTranslationRecord.objects.create(
            region_id=id_of("glacier-group"), locale="es", name="Grupo glaciar"
        )

        with pytest.raises(RegionInUse):
            STORE.delete(id_of("glacier-group"))

        assert stored_translations("glacier-group") == {"es": ("Grupo glaciar", None)}


def id_of_slug(slug):
    return MountainRegionRecord.objects.get(slug=slug).id


class TestTranslatedSiblingNames:
    """A name in a language is unique among siblings, whichever write puts it there."""

    @pytest.fixture(autouse=True)
    def sibling_names(self):
        for slug, locale, name in (
            ("cordillera-blanca", "es", "Cordillera Blanca"),
            ("annapurna", "es", "Cordillera Blanca"),
            ("annapurna", "pt", "Cordilheira Branca"),
        ):
            MountainRegionTranslationRecord.objects.create(
                region_id=id_of(slug), locale=locale, name=name
            )
        MountainRegionTranslationRecord.objects.filter(
            region_id=id_of("annapurna"), locale="es"
        ).update(name="Annapurna")

    def stored(self):
        translations = sorted(
            MountainRegionTranslationRecord.objects.values_list("region__slug", "locale", "name")
        )
        columns = sorted(
            MountainRegionRecord.objects.values_list("slug", "name_es", "name_pt", "parent__slug")
        )

        return translations, columns, parents()

    def test_a_creation_with_a_sibling_translated_name_is_refused_and_writes_nothing(self):
        before = self.stored()
        region = NewMountainRegion(
            slug="white-range",
            name=LocalizedText(en="White Range", es="cordillera BLANCA"),
            parent_id=id_of("andes"),
        )

        with pytest.raises(RegionNameTaken) as refused:
            STORE.create(region)

        assert (refused.value.parent_id, refused.value.name) == (
            id_of("andes"),
            "cordillera BLANCA",
        )
        assert self.stored() == before

    def test_the_same_name_is_free_under_another_parent_and_in_another_language(self):
        under_other = NewMountainRegion(
            slug="white-range",
            name=LocalizedText(en="White Range", es="Cordillera Blanca"),
            parent_id=id_of("himalayas"),
        )
        other_language = NewMountainRegion(
            slug="other-white-range",
            name=LocalizedText(en="Other White Range", pt="Cordillera Blanca"),
            parent_id=id_of("andes"),
        )

        STORE.create(under_other)
        STORE.create(other_language)

    def test_an_update_to_a_sibling_translated_name_is_refused_and_writes_nothing(self):
        before = self.stored()
        update = MountainRegionUpdate(
            name=LocalizedText(en="Patagonian Andes", es="Cordillera Blanca")
        )

        with pytest.raises(RegionNameTaken):
            STORE.update(id_of("patagonian-andes"), update)

        assert self.stored() == before

    def test_a_region_does_not_collide_with_its_own_translation(self):
        update = MountainRegionUpdate(
            name=LocalizedText(en="Cordillera Blanca", es="CORDILLERA BLANCA")
        )

        STORE.update(id_of("cordillera-blanca"), update)

        names = MountainRegionTranslationRecord.objects.get(
            region_id=id_of("cordillera-blanca"), locale="es"
        )
        assert names.name == "CORDILLERA BLANCA"

    def test_an_unrelated_update_is_not_blocked_by_a_conflict_already_stored(self):
        MountainRegionTranslationRecord.objects.filter(
            region_id=id_of("annapurna"), locale="es"
        ).update(name="Cordillera Blanca")
        MountainRegionRecord.objects.filter(pk=id_of("annapurna")).update(
            name_es="Cordillera Blanca"
        )
        MountainRegionRecord.objects.filter(pk=id_of("cordillera-blanca")).update(
            name_es="Cordillera Blanca"
        )
        update = MountainRegionUpdate(
            name=LocalizedText(en="Annapurna", es="Cordillera Blanca", pt="Cordilheira Branca"),
            wikidata_id="Q4757",
        )

        STORE.update(id_of("annapurna"), update)

        assert MountainRegionRecord.objects.get(pk=id_of("annapurna")).wikidata_id == "Q4757"

    def test_a_move_under_a_parent_with_a_conflicting_translated_name_is_refused(self):
        MountainRegionTranslationRecord.objects.filter(
            region_id=id_of("annapurna"), locale="es"
        ).update(name="cordillera blanca")
        MountainRegionRecord.objects.filter(pk=id_of("annapurna")).update(
            name_es="cordillera blanca"
        )
        before = self.stored()

        with pytest.raises(RegionNameTaken) as refused:
            STORE.move(id_of("annapurna"), id_of("andes"))

        assert refused.value.parent_id == id_of("andes")
        assert self.stored() == before
        assert ("annapurna", "pt", "Cordilheira Branca") in before[0]

    def test_a_move_judges_every_language_of_the_region(self):
        MountainRegionTranslationRecord.objects.create(
            region_id=id_of("patagonian-andes"), locale="pt", name="cordilheira branca"
        )
        before = self.stored()

        with pytest.raises(RegionNameTaken):
            STORE.move(id_of("annapurna"), id_of("andes"))

        assert self.stored() == before

    def test_a_move_without_a_conflict_or_to_a_root_keeps_the_translations(self):
        before = self.stored()[0]

        STORE.move(id_of("annapurna"), id_of("andes"))
        STORE.move(id_of("annapurna"), None)

        assert self.stored()[0] == before
