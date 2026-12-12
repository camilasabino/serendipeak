import re

from django.urls import reverse

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.mountain_translations import (
    DiscardTranslationDraft,
    PublishTranslation,
    ReviewTranslationDraft,
    SaveTranslationDraft,
    StartTranslationWorkingCopy,
    WithdrawTranslation,
)
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.catalog.translations import TranslatedField
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import MountainRecord
from serendipeak.persistence.mountain_translation_store import DjangoMountainTranslationStore
from tests.support.catalog import catalog_mountain, catalog_of
from tests.support.translations import SteppingClock

SLUG = "tall-peak"
ENGLISH_NAME = "Tall Peak"
ENGLISH_SUMMARY = "A tall peak."
ENGLISH_DESCRIPTION = "First paragraph.\n\nSecond paragraph."
SPANISH_NAME = "Pico Alto"
SPANISH_SUMMARY = "Un pico alto."
SPANISH_DESCRIPTION = "Primer párrafo.\n\nSegundo párrafo."
SPANISH = TranslationTexts(
    name=SPANISH_NAME, summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
)

store = DjangoMountainTranslationStore()
clock = SteppingClock()


def url(name, slug=SLUG):
    return reverse(f"studio:{name}", kwargs={"slug": slug})


PAGE = url("mountain_translation")
EDIT = url("mountain_translation_edit")
COPY = url("mountain_translation_copy")
REVIEW = url("mountain_translation_review")
PUBLISH = url("mountain_translation_publish")
DISCARD = url("mountain_translation_discard")
WITHDRAW = url("mountain_translation_withdraw")
DETAIL = url("mountain_detail")


def seed(
    name=ENGLISH_NAME,
    status=MountainStatus.ACTIVE,
    summary=ENGLISH_SUMMARY,
    description=ENGLISH_DESCRIPTION,
    **overrides,
):
    entry = catalog_mountain(
        SLUG,
        name=name,
        status=status,
        summary=summary,
        description=description,
        **overrides,
    )
    DjangoCatalogStore().load(catalog_of(entry))

    return entry.mountain.id


def mountain_id():
    return MountainRecord.objects.get(slug=SLUG).pk


def state():
    return store.read(mountain_id(), "es")


def save(texts=SPANISH):
    seen = state()
    SaveTranslationDraft(store, clock).execute(
        seen.mountain_id, "es", texts, seen_version=seen.version, seen_source=seen.source.revision
    )

    return state()


def review(*fields):
    seen = state()
    ReviewTranslationDraft(store, clock).execute(
        seen.mountain_id,
        "es",
        [TranslatedField(field) for field in fields],
        seen_version=seen.version,
        seen_source=seen.source.revision,
    )

    return state()


def publish(texts=SPANISH):
    if texts is not None:
        save(texts)
    seen = state()
    PublishTranslation(store, clock).execute(seen.mountain_id, "es", seen_version=seen.version)

    return state()


def start_copy():
    seen = state()
    StartTranslationWorkingCopy(store, clock).execute(
        seen.mountain_id, "es", seen_version=seen.version
    )

    return state()


def discard(loss_confirmed=True):
    seen = state()
    DiscardTranslationDraft(store).execute(
        seen.mountain_id, "es", seen_version=seen.version, loss_confirmed=loss_confirmed
    )

    return state()


def withdraw(loss_confirmed=True):
    seen = state()
    WithdrawTranslation(store, clock).execute(
        seen.mountain_id, "es", seen_version=seen.version, loss_confirmed=loss_confirmed
    )

    return state()


def set_english(**columns):
    """Edit the English as a colleague would, in another tab (name_en, summary_en, ...)."""
    MountainRecord.objects.filter(slug=SLUG).update(**columns)


def message_texts(response):
    return re.findall(r'<span class="message__text">(.*?)</span>', response.content.decode(), re.S)


def main_of(response):
    return response.content.decode().split("<main", 1)[1]


def error_summary_of(response):
    return response.content.decode().split('class="error-summary__list"')[1].split("</ul>")[0]


def form_of(response, action):
    """The markup of the form that posts to action."""
    body = response.content.decode()
    match = re.search(rf'<form[^>]*action="{re.escape(action)}".*?</form>', body, re.S)
    assert match, f"no form posts to {action}"

    return match.group(0)


def input_names(markup):
    return re.findall(r'<(?:input|textarea|select)[^>]*name="([^"]+)"', markup)


def panel_of(response):
    """The Translations panel of the mountain page."""
    body = response.content.decode()
    match = re.search(
        r'<section class="panel" aria-labelledby="translations-title">.*?</section>', body, re.S
    )
    assert match, "the page has no Translations panel"

    return match.group(0)
