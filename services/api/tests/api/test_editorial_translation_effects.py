"""What each step of the editorial workflow does to the public localized reads."""

import datetime
import json

import pytest

from serendipeak.catalog.get_mountain_by_slug import GetMountainBySlug
from serendipeak.catalog.get_mountain_index import GetMountainIndex
from serendipeak.catalog.mountain_translations import (
    PublishTranslation,
    SaveTranslationDraft,
    WithdrawTranslation,
)
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.discovery.get_random_mountain import GetRandomMountain
from serendipeak.discovery.get_todays_mountain import GetTodaysMountain
from serendipeak.discovery.list_past_discoveries import ListPastDiscoveries
from serendipeak.httpapi.urls import mountain_urlpatterns
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.daily_discovery_repository import DjangoDailyDiscoveryRepository
from serendipeak.persistence.discovery_archive_reader import DjangoDiscoveryArchiveReader
from serendipeak.persistence.models import MountainRecord
from serendipeak.persistence.mountain_repository import DjangoMountainRepository
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.fakes import FixedClock, unused_preview, unused_translation_preview
from tests.support.translations import SteppingClock

clock = FixedClock(datetime.date(2026, 12, 11))
urlpatterns = mountain_urlpatterns(
    get_mountain=GetMountainBySlug(DjangoMountainRepository()),
    get_index=GetMountainIndex(DjangoMountainRepository()),
    get_todays_mountain=GetTodaysMountain(
        DjangoMountainRepository(), DjangoDailyDiscoveryRepository(), clock
    ),
    get_random_mountain=GetRandomMountain(DjangoMountainRepository(), lambda count: 0),
    get_preview=unused_preview(),
    get_translation_preview=unused_translation_preview(),
    list_past_discoveries=ListPastDiscoveries(DjangoDiscoveryArchiveReader(), clock),
    media_base_url="https://media.example.test",
)

pytestmark = [pytest.mark.urls(__name__), pytest.mark.django_db]

PEAK = catalog_mountain("tall-peak", name="Tall Peak", summary="A tall peak.", description=None)
MOUNTAIN_ID = PEAK.mountain.id
store = DjangoMountainTranslationStore()
editor_clock = SteppingClock()


@pytest.fixture(autouse=True)
def catalog():
    DjangoCatalogStore().load(catalog_of(PEAK))


def save(name, summary):
    seen = store.read(MOUNTAIN_ID, "es")
    SaveTranslationDraft(store, editor_clock).execute(
        MOUNTAIN_ID,
        "es",
        TranslationTexts(name=name, summary=summary),
        seen_version=seen.version,
        seen_source=seen.source.revision,
    )


def publish():
    seen = store.read(MOUNTAIN_ID, "es")
    PublishTranslation(store, editor_clock).execute(MOUNTAIN_ID, "es", seen_version=seen.version)


def withdraw():
    seen = store.read(MOUNTAIN_ID, "es")
    WithdrawTranslation(store, editor_clock).execute(
        MOUNTAIN_ID, "es", seen_version=seen.version, loss_confirmed=True
    )


def public(client, locale="es"):
    document = client.get(f"/api/v1/mountains/tall-peak?locale={locale}")
    index = client.get(f"/api/v1/mountains?locale={locale}")
    assert (document.status_code, index.status_code) == (200, 200)

    return document.json(), json.dumps(index.json(), ensure_ascii=False)


def test_a_draft_reaches_no_public_answer_and_publication_and_withdrawal_do(client):
    untranslated = public(client)

    save("Pico Alto", "Un pico alto.")
    assert public(client) == untranslated

    publish()
    document, index = public(client)
    assert (document["name"], document["summary"]) == ("Pico Alto", "Un pico alto.")
    assert "Pico Alto" in index

    save("Pico Secreto", "Un pico secreto.")
    assert public(client) == (document, index)

    withdraw()
    assert public(client) == untranslated


def test_english_answers_do_not_change_with_any_editorial_step(client):
    before = client.get("/api/v1/mountains/tall-peak").json()

    save("Pico Alto", "Un pico alto.")
    publish()

    assert client.get("/api/v1/mountains/tall-peak").json() == before


def test_a_removed_english_summary_leaves_the_translated_answer(client):
    save("Pico Alto", "Un pico alto.")
    publish()

    MountainRecord.objects.filter(pk=MOUNTAIN_ID).update(summary_en=None, summary_es=None)

    document, _ = public(client)
    assert document["name"] == "Pico Alto"
    assert "summary" not in document
