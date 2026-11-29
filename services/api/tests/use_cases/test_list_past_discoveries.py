import datetime

from serendipeak.catalog.entities import MountainStatus
from serendipeak.discovery.entities import PastDiscovery
from serendipeak.discovery.list_past_discoveries import PAGE_SIZE, ListPastDiscoveries
from tests.support.catalog import mountain
from tests.support.fakes import FixedClock, InMemoryDiscoveryArchiveReader, archived_discovery

TODAY = datetime.date(2026, 11, 29)
ACONCAGUA = mountain("aconcagua")
DENALI = mountain("denali")
RETIRED = mountain("retired-peak", status=MountainStatus.INACTIVE)


def days_ago(count):
    return TODAY - datetime.timedelta(days=count)


def archive_of(*discoveries):
    return InMemoryDiscoveryArchiveReader(discoveries)


def daily_history(days, peak=ACONCAGUA):
    """One discovery for each of the given days before today, today included as day 0."""
    return archive_of(*(archived_discovery(days_ago(count), peak) for count in range(days)))


def listing(archive, today=TODAY):
    return ListPastDiscoveries(archive, FixedClock(today))


def dates(page):
    return [discovery.date for discovery in page.discoveries]


def test_the_archive_starts_the_day_before_today_newest_first():
    archive = archive_of(
        archived_discovery(days_ago(2), DENALI),
        archived_discovery(TODAY, ACONCAGUA),
        archived_discovery(days_ago(1), ACONCAGUA),
    )

    page = listing(archive).execute()

    assert dates(page) == [days_ago(1), days_ago(2)]
    assert page.next_before is None


def test_a_page_holds_thirty_days_and_points_at_the_next_older_page():
    page = listing(daily_history(1 + PAGE_SIZE + 5)).execute()

    assert PAGE_SIZE == 30
    assert dates(page) == [days_ago(count) for count in range(1, PAGE_SIZE + 1)]
    assert page.next_before == days_ago(PAGE_SIZE)


def test_following_the_cursor_continues_without_a_gap_or_a_repeat():
    archive = daily_history(1 + PAGE_SIZE * 2 + 7)
    use_case = listing(archive)

    first = use_case.execute()
    second = use_case.execute(first.next_before)
    third = use_case.execute(second.next_before)

    walked = dates(first) + dates(second) + dates(third)
    assert walked == [days_ago(count) for count in range(1, PAGE_SIZE * 2 + 7 + 1)]
    assert third.next_before is None


def test_exactly_one_full_page_has_no_older_page():
    page = listing(daily_history(1 + PAGE_SIZE)).execute()

    assert len(page.discoveries) == PAGE_SIZE
    assert page.next_before is None


def test_one_row_beyond_the_page_is_read_to_know_whether_more_exist():
    archive = daily_history(3)

    listing(archive).execute()

    assert archive.limits == [PAGE_SIZE + 1]


def test_a_day_without_a_persisted_discovery_is_simply_absent():
    archive = archive_of(
        archived_discovery(days_ago(1), ACONCAGUA), archived_discovery(days_ago(4), DENALI)
    )

    page = listing(archive).execute()

    assert dates(page) == [days_ago(1), days_ago(4)]


def test_the_same_mountain_can_appear_on_several_days():
    archive = archive_of(
        archived_discovery(days_ago(1), ACONCAGUA), archived_discovery(days_ago(40), ACONCAGUA)
    )

    page = listing(archive).execute()

    assert [discovery.mountain.slug for discovery in page.discoveries] == ["aconcagua"] * 2


def test_a_mountain_no_longer_listed_keeps_its_day_but_not_its_mountain():
    archive = archive_of(
        archived_discovery(days_ago(1), RETIRED), archived_discovery(days_ago(2), ACONCAGUA)
    )

    first, second = listing(archive).execute().discoveries

    assert first == PastDiscovery(date=days_ago(1), mountain=None)
    assert second.mountain.slug == "aconcagua"
    assert second.mountain.status is MountainStatus.ACTIVE


def test_the_cursor_is_exclusive():
    page = listing(daily_history(10)).execute(days_ago(5))

    assert dates(page)[0] == days_ago(6)


def test_a_cursor_in_the_future_reads_as_today():
    archive = daily_history(5)

    future = listing(archive).execute(TODAY + datetime.timedelta(days=400))

    assert dates(future) == dates(listing(archive).execute())


def test_a_cursor_older_than_every_discovery_gives_an_empty_last_page():
    page = listing(daily_history(5)).execute(days_ago(100))

    assert page.discoveries == ()
    assert page.next_before is None


def test_an_empty_history_gives_an_empty_page():
    page = listing(archive_of()).execute()

    assert page.discoveries == ()
    assert page.next_before is None


def test_the_day_changes_at_utc_midnight_with_the_clock():
    archive = daily_history(3)

    before_midnight = listing(archive, today=TODAY).execute()
    after_midnight = listing(archive, today=TODAY + datetime.timedelta(days=1)).execute()

    assert dates(before_midnight)[0] == days_ago(1)
    assert dates(after_midnight)[0] == TODAY
