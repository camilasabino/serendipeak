import datetime

import pytest
from django.db import IntegrityError, connection, transaction
from django.db.models import ProtectedError

from serendipeak.persistence.models import DailyDiscoveryRecord, MountainRecord
from tests.support.migrations import applied_head, latest_head, migrate_to, migrate_to_latest
from tests.support.records import image_record, insert_error, mountain_record

DAY = datetime.datetime.now(datetime.UTC).date() - datetime.timedelta(days=30)
RESTRICT_VIOLATION = "23001"
FOREIGN_KEY_VIOLATION = "23503"


@pytest.fixture
def mountain(db):
    record = mountain_record()
    record.save()
    return record


@pytest.fixture
def other_mountain(db):
    record = mountain_record(slug="mont-blanc", name_en="Mont Blanc")
    record.save()
    return record


@pytest.fixture
def discovery(mountain):
    record = DailyDiscoveryRecord(date=DAY, mountain=mountain)
    record.save(force_insert=True)
    return record


def database_error(statement):
    with pytest.raises(IntegrityError) as raised, transaction.atomic():
        statement()
    return raised.value.__cause__.diag


def execute(sql, params=()):
    with connection.cursor() as cursor:
        cursor.execute(sql, params)


def test_allows_one_discovery_per_date(discovery, other_mountain):
    error = insert_error(DailyDiscoveryRecord(date=DAY, mountain=other_mountain))

    assert error.constraint_name == "daily_discovery_pkey"


def test_created_at_defaults_to_the_insert_time(discovery):
    stored = DailyDiscoveryRecord.objects.get(date=DAY)

    assert stored.created_at is not None


def test_rejects_updating_a_discovery_through_the_queryset(discovery, other_mountain):
    error = database_error(
        lambda: DailyDiscoveryRecord.objects.filter(date=DAY).update(mountain=other_mountain)
    )

    assert error.sqlstate == RESTRICT_VIOLATION
    assert error.message_primary == "daily_discovery rows are immutable"


def test_rejects_saving_a_changed_discovery(discovery, other_mountain):
    discovery.mountain = other_mountain

    error = database_error(discovery.save)

    assert error.sqlstate == RESTRICT_VIOLATION


def test_rejects_updating_a_discovery_with_raw_sql(discovery):
    error = database_error(
        lambda: execute("UPDATE daily_discovery SET created_at = now() WHERE date = %s", [DAY])
    )

    assert error.sqlstate == RESTRICT_VIOLATION


def test_rejects_deleting_a_discovery_through_the_queryset(discovery):
    error = database_error(DailyDiscoveryRecord.objects.filter(date=DAY).delete)

    assert error.sqlstate == RESTRICT_VIOLATION


def test_rejects_deleting_a_discovery_with_raw_sql(discovery):
    error = database_error(lambda: execute("DELETE FROM daily_discovery"))

    assert error.sqlstate == RESTRICT_VIOLATION
    assert DailyDiscoveryRecord.objects.filter(date=DAY).exists()


@pytest.mark.django_db(transaction=True)
def test_truncate_still_empties_the_table_for_test_flushes(discovery):
    execute("TRUNCATE daily_discovery")

    assert not DailyDiscoveryRecord.objects.exists()


def test_orm_refuses_to_delete_a_mountain_with_discoveries(discovery, mountain):
    with pytest.raises(ProtectedError):
        mountain.delete()


def test_database_refuses_to_delete_a_mountain_with_discoveries(discovery, mountain):
    execute("SET CONSTRAINTS ALL IMMEDIATE")

    error = database_error(lambda: execute("DELETE FROM mountain WHERE id = %s", [mountain.id]))

    assert error.sqlstate == FOREIGN_KEY_VIOLATION


def test_orm_refuses_to_delete_a_mountain_with_an_image(mountain):
    image_record(mountain).save(force_insert=True)

    with pytest.raises(ProtectedError):
        mountain.delete()


def test_database_refuses_to_delete_a_mountain_with_an_image(mountain):
    image_record(mountain).save(force_insert=True)
    execute("SET CONSTRAINTS ALL IMMEDIATE")

    error = database_error(lambda: execute("DELETE FROM mountain WHERE id = %s", [mountain.id]))

    assert error.sqlstate == FOREIGN_KEY_VIOLATION


def test_a_mountain_without_dependents_can_be_deleted(mountain):
    mountain.delete()

    assert not MountainRecord.objects.exists()


TODAY = datetime.datetime.now(datetime.UTC).date()


def discovery_on(day, mountain):
    record = DailyDiscoveryRecord(date=day, mountain=mountain)
    record.save(force_insert=True)
    return record


@pytest.mark.parametrize("age_in_days", [0, 365, 366, 3650])
def test_no_discovery_can_be_deleted_however_old(mountain, age_in_days):
    day = TODAY - datetime.timedelta(days=age_in_days)
    discovery_on(day, mountain)

    error = database_error(DailyDiscoveryRecord.objects.filter(date=day).delete)

    assert error.sqlstate == RESTRICT_VIOLATION
    assert DailyDiscoveryRecord.objects.filter(date=day).exists()


def test_a_bulk_delete_of_old_and_recent_rows_deletes_nothing(mountain):
    discovery_on(TODAY - datetime.timedelta(days=3650), mountain)
    discovery_on(TODAY, mountain)

    error = database_error(DailyDiscoveryRecord.objects.all().delete)

    assert error.sqlstate == RESTRICT_VIOLATION
    assert DailyDiscoveryRecord.objects.count() == 2


def test_an_old_discovery_cannot_be_updated(mountain, other_mountain):
    old = TODAY - datetime.timedelta(days=3650)
    discovery_on(old, mountain)

    error = database_error(
        lambda: DailyDiscoveryRecord.objects.filter(date=old).update(mountain=other_mountain)
    )

    assert error.sqlstate == RESTRICT_VIOLATION
    assert DailyDiscoveryRecord.objects.get(date=old).mountain_id == mountain.id


@pytest.mark.django_db(transaction=True)
class TestPermanentRetentionMigration:
    def test_reversing_it_restores_the_retention_exception_and_reapplying_removes_it(self):
        def definition():
            with connection.cursor() as cursor:
                cursor.execute(
                    "SELECT pg_get_functiondef('daily_discovery_reject_change'::regproc)"
                )
                return cursor.fetchone()[0]

        assert "TG_OP" not in definition()
        try:
            migrate_to(("catalog", "0025_mountain_description"))
            assert "- 365" in definition()
        finally:
            migrate_to_latest()

        assert applied_head() == latest_head()
        assert "TG_OP" not in definition()
        assert "daily_discovery rows are immutable" in definition()
