"""The private preview of a saved translation draft, against a real database.

The same mountain is read three ways: publicly in its locale (published translation only), by a
translation preview (the saved draft) and by the English draft preview (a different grant).
"""

import json
from datetime import UTC, datetime, timedelta

import pytest
from django.conf import settings
from django.core import signing

from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.persistence.draft_mountain_deletion_store import DjangoDraftMountainDeletionStore
from serendipeak.tokens.signed_preview_tokens import SALT, SignedPreviewTokens
from tests.studio import translation_support as support

URL = "/api/v1/previews/mountain-translation"
ENGLISH_URL = "/api/v1/previews/mountain"
UNAUTHORIZED = {"error": {"code": "PREVIEW_NOT_AUTHORIZED", "message": "Preview is not authorized"}}
GONE = {"error": {"code": "TRANSLATION_DRAFT_NOT_FOUND", "message": "Translation draft not found"}}

pytestmark = pytest.mark.django_db


def tokens(key=None):
    return SignedPreviewTokens(key or settings.PREVIEW_SIGNING_KEY)


def translation_token(*, age=timedelta(0), key=None, locale="es"):
    return tokens(key).issue_translation(support.mountain_id(), locale, datetime.now(UTC) - age)


def english_token():
    return tokens().issue(support.mountain_id(), datetime.now(UTC))


def preview(client, token, query=""):
    return client.get(f"{URL}{query}", HTTP_AUTHORIZATION=f"Bearer {token}")


def body(response):
    return json.loads(response.content)


def assert_private(response):
    assert set(response["Cache-Control"].replace(" ", "").split(",")) == {"private", "no-store"}
    assert response["X-Robots-Tag"] == "noindex"


def public(client, query="?locale=es"):
    return client.get(f"/api/v1/mountains/{support.SLUG}{query}")


def test_the_saved_draft_is_served_in_the_locale_with_private_headers(client):
    support.seed()
    support.save()

    response = preview(client, translation_token())

    assert response.status_code == 200
    assert_private(response)
    served = body(response)
    assert served["name"] == support.SPANISH_NAME
    assert served["summary"] == support.SPANISH_SUMMARY
    assert served["description"] == support.SPANISH_DESCRIPTION
    assert served["contentLocale"] == "es"
    assert "fallbackFields" not in served
    assert served["translationPreview"] == {
        "locale": "es",
        "inEnglish": [],
        "needingReview": [],
        "withoutEnglish": [],
    }
    assert served["continent"]["name"] == "América del Sur"
    assert served["slug"] == support.SLUG


@pytest.mark.parametrize(
    "status", [MountainStatus.DRAFT, MountainStatus.ACTIVE, MountainStatus.INACTIVE]
)
def test_any_status_of_mountain_can_have_its_draft_previewed(client, status):
    support.seed(status=status)
    support.save()

    response = preview(client, translation_token())

    assert response.status_code == 200
    assert body(response)["name"] == support.SPANISH_NAME


def test_a_published_mountain_serves_its_published_translation_publicly_and_the_draft_privately(
    client,
):
    support.seed()
    support.publish()
    support.start_copy()
    support.save(
        TranslationTexts(
            name="Pico Alto (borrador)",
            summary=support.SPANISH_SUMMARY,
            description=support.SPANISH_DESCRIPTION,
        )
    )

    publicly = body(public(client))
    privately = body(preview(client, translation_token()))
    anonymous = client.get(URL)

    assert publicly["name"] == support.SPANISH_NAME
    assert privately["name"] == "Pico Alto (borrador)"
    assert "borrador" not in json.dumps(publicly)
    assert anonymous.status_code == 401
    assert "borrador" not in anonymous.content.decode()


def test_the_preview_is_not_a_public_route_for_the_draft(client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()

    assert preview(client, translation_token()).status_code == 200
    assert public(client).status_code == 404
    assert public(client, "").status_code == 404
    index = client.get("/api/v1/mountains?locale=es").content.decode()
    assert support.SLUG not in index
    assert support.SPANISH_NAME not in index


def test_previewing_changes_nothing_that_is_stored(client):
    support.seed()
    support.publish()
    support.start_copy()
    before = support.state()

    for _ in range(2):
        assert preview(client, translation_token()).status_code == 200

    assert support.state() == before


def test_a_draft_without_text_for_a_field_shows_english_there_and_says_so(client):
    support.seed()
    support.save(TranslationTexts(name=support.SPANISH_NAME, summary=None, description=None))

    served = body(preview(client, translation_token()))

    assert served["name"] == support.SPANISH_NAME
    assert served["summary"] == support.ENGLISH_SUMMARY
    assert served["description"] == support.ENGLISH_DESCRIPTION
    assert served["contentLocale"] == "es"
    assert served["fallbackFields"] == ["summary", "description"]
    assert served["translationPreview"]["inEnglish"] == ["summary", "description"]


def test_a_draft_without_a_name_keeps_the_english_name_and_reports_it(client):
    support.seed()
    support.save(TranslationTexts(name=None, summary=support.SPANISH_SUMMARY, description=None))

    served = body(preview(client, translation_token()))

    assert served["name"] == support.ENGLISH_NAME
    assert served["summary"] == support.SPANISH_SUMMARY
    assert "name" in served["translationPreview"]["inEnglish"]
    assert served["contentLocale"] == "es"
    assert served["fallbackFields"] == ["description"]


def test_a_published_translation_is_never_the_stand_in_for_a_missing_draft_field(client):
    support.seed()
    support.publish()
    support.start_copy()
    support.save(TranslationTexts(name="Solo nombre", summary=None, description=None))

    served = body(preview(client, translation_token()))

    assert served["name"] == "Solo nombre"
    assert served["summary"] == support.ENGLISH_SUMMARY
    assert support.SPANISH_SUMMARY not in json.dumps(served)


def test_english_changed_after_the_draft_shows_the_draft_and_flags_it(client):
    support.seed()
    support.save()
    support.set_english(summary_en="A taller peak.")

    served = body(preview(client, translation_token()))

    assert served["summary"] == support.SPANISH_SUMMARY
    assert served["translationPreview"]["needingReview"] == ["summary"]


def test_english_added_after_the_draft_is_shown_in_english(client):
    support.seed(description=None)
    support.save(
        TranslationTexts(
            name=support.SPANISH_NAME, summary=support.SPANISH_SUMMARY, description=None
        )
    )
    support.set_english(description_en="New English.")

    served = body(preview(client, translation_token()))

    assert served["description"] == "New English."
    assert served["fallbackFields"] == ["description"]


def test_english_removed_after_the_draft_hides_its_translation(client):
    support.seed()
    support.save()
    # The editor's English save clears the mirror column with it; the draft table keeps its text.
    support.set_english(description_en=None, description_es=None)

    served = body(preview(client, translation_token()))

    assert "description" not in served
    assert served["translationPreview"]["withoutEnglish"] == ["description"]
    assert support.SPANISH_DESCRIPTION not in json.dumps(served)


def test_an_incomplete_or_unpublishable_draft_is_previewable_and_stays_unpublishable(client):
    support.seed()
    support.save(TranslationTexts(name=support.SPANISH_NAME, summary=None, description=None))

    assert preview(client, translation_token()).status_code == 200
    state = support.state()
    assert state.published is None
    assert state.draft_publication_violations


def test_a_discarded_draft_is_gone_and_the_published_translation_is_not_served_in_its_place(
    client,
):
    support.seed()
    support.publish()
    support.start_copy()
    token = translation_token()
    assert preview(client, token).status_code == 200

    support.discard()

    response = preview(client, token)
    assert response.status_code == 404
    assert body(response) == GONE
    assert_private(response)
    assert support.SPANISH_NAME not in response.content.decode()


def test_a_draft_published_over_is_gone_for_the_token_that_was_issued_for_it(client):
    support.seed()
    support.save()
    token = translation_token()

    support.publish(texts=None)

    response = preview(client, token)
    assert response.status_code == 404
    assert body(response) == GONE


def test_a_withdrawal_without_a_draft_leaves_the_text_as_a_new_draft_to_preview(client):
    support.seed()
    support.publish()
    support.withdraw()

    assert preview(client, translation_token()).status_code == 200


def test_a_token_for_a_deleted_mountain_is_not_found(client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()
    token = translation_token()

    DjangoDraftMountainDeletionStore().delete_draft(support.mountain_id())

    assert preview(client, token).status_code == 404


def test_the_english_draft_token_is_refused_by_the_translation_endpoint(client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()

    response = preview(client, english_token())

    assert response.status_code == 401
    assert body(response) == UNAUTHORIZED
    assert_private(response)


def test_the_translation_token_is_refused_by_the_english_draft_endpoint(client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()

    response = client.get(ENGLISH_URL, HTTP_AUTHORIZATION=f"Bearer {translation_token()}")

    assert response.status_code == 401
    assert body(response) == UNAUTHORIZED


def test_the_english_draft_endpoint_still_serves_english_drafts_unchanged(client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()

    response = client.get(ENGLISH_URL, HTTP_AUTHORIZATION=f"Bearer {english_token()}")

    assert response.status_code == 200
    served = body(response)
    assert served["name"] == support.ENGLISH_NAME
    assert "translationPreview" not in served
    assert "contentLocale" not in served


@pytest.mark.parametrize("query", ["?locale=en", "?locale=pt", "?locale=", "?locale=es&locale=en"])
def test_a_locale_in_the_address_changes_nothing(client, query):
    support.seed()
    support.save()

    response = preview(client, translation_token(), query)

    assert response.status_code == 200
    assert body(response)["name"] == support.SPANISH_NAME


@pytest.mark.parametrize("age", [timedelta(minutes=15), timedelta(hours=1)])
def test_an_expired_token_is_refused(client, age):
    support.seed()
    support.save()

    response = preview(client, translation_token(age=age))

    assert response.status_code == 401
    assert body(response) == UNAUTHORIZED
    assert_private(response)


def test_a_forged_tampered_or_wrongly_signed_token_is_refused(client):
    support.seed()
    support.save()
    token = translation_token()
    tampered = token[:-1] + ("A" if token[-1] != "A" else "B")

    for bad in (translation_token(key="z" * 40), tampered, "garbage", ""):
        response = preview(client, bad)
        assert response.status_code == 401, bad
        assert body(response) == UNAUTHORIZED


def test_a_portuguese_translation_token_is_refused_even_if_correctly_signed(client):
    support.seed()
    support.save()
    payload = {
        "mountain": str(support.mountain_id()),
        "scope": "translation-preview",
        "locale": "pt",
        "expires": int((datetime.now(UTC) + timedelta(minutes=5)).timestamp()),
    }
    token = signing.dumps(payload, key=settings.PREVIEW_SIGNING_KEY, salt=SALT, compress=False)

    assert preview(client, token).status_code == 401


def test_the_token_must_come_as_a_bearer_credential_and_never_from_the_address(client):
    support.seed()
    support.save()
    token = translation_token()

    assert client.get(URL, {"token": token}).status_code == 401
    assert client.get(URL, HTTP_AUTHORIZATION=f"Basic {token}").status_code == 401
