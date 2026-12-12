import logging
from urllib.parse import parse_qs, urlsplit

import pytest
from django.conf import settings
from django.test import Client
from django.urls import reverse

from serendipeak.catalog.entities import MountainStatus
from tests.studio import translation_support as support
from tests.studio.support import text_of

LOGGER = "serendipeak.security"
PREVIEW = reverse("studio:mountain_translation_preview", args=[support.SLUG])

pytestmark = pytest.mark.django_db


def fragment_of(response):
    location = urlsplit(response.headers["Location"])

    return location, parse_qs(location.fragment)


@pytest.mark.parametrize("client_name", ["editor_client", "viewer_client"])
def test_a_signed_in_user_is_sent_to_the_web_preview_with_a_scoped_token(request, client_name):
    client = request.getfixturevalue(client_name)
    support.seed()
    support.save()

    response = client.get(PREVIEW)

    assert response.status_code == 302
    location, fragment = fragment_of(response)
    assert f"{location.scheme}://{location.netloc}" == settings.WEB_ORIGIN
    assert location.path == "/preview"
    assert location.query == ""
    assert set(fragment) == {"token", "slug", "locale"}
    assert fragment["slug"] == [support.SLUG]
    assert fragment["locale"] == ["es"]


def test_the_token_reads_back_the_saved_draft_and_only_through_the_translation_door(editor_client):
    support.seed()
    support.save()
    _, fragment = fragment_of(editor_client.get(PREVIEW))
    bearer = {"HTTP_AUTHORIZATION": f"Bearer {fragment['token'][0]}"}

    served = Client().get("/api/v1/previews/mountain-translation", **bearer)
    english_door = Client().get("/api/v1/previews/mountain", **bearer)

    assert served.status_code == 200
    assert served.json()["name"] == support.SPANISH_NAME
    assert english_door.status_code == 401


@pytest.mark.parametrize(
    "status", [MountainStatus.DRAFT, MountainStatus.ACTIVE, MountainStatus.INACTIVE]
)
def test_a_mountain_of_any_status_can_have_its_draft_previewed(editor_client, status):
    support.seed(status=status)
    support.save()

    assert editor_client.get(PREVIEW).status_code == 302


def test_the_token_is_never_in_the_path_or_query_of_the_redirect(editor_client):
    support.seed()
    support.save()

    response = editor_client.get(PREVIEW)
    token = fragment_of(response)[1]["token"][0]

    assert token not in response.headers["Location"].split("#")[0]
    assert token not in response.content.decode()


def test_the_redirect_is_not_cached_or_indexed(editor_client):
    support.seed()
    support.save()

    response = editor_client.get(PREVIEW)

    assert "no-store" in response.headers["Cache-Control"]
    assert response.headers["X-Robots-Tag"] == "noindex, nofollow"


def test_a_mountain_without_a_saved_draft_has_nothing_to_preview(editor_client):
    support.seed()

    response = editor_client.get(PREVIEW, follow=True)

    assert response.redirect_chain == [(support.PAGE, 302)]
    assert "no saved Spanish draft" in text_of(response)
    assert "token" not in "".join(url for url, _ in response.redirect_chain)


def test_a_published_translation_without_a_draft_has_nothing_to_preview(editor_client):
    support.seed()
    support.publish()

    response = editor_client.get(PREVIEW, follow=True)

    assert response.redirect_chain == [(support.PAGE, 302)]


@pytest.mark.parametrize("slug", ["no-such-peak", "Tall-Peak", "a" * 5000])
def test_an_unknown_mountain_is_a_404_page_without_a_token(editor_client, slug):
    support.seed()

    response = editor_client.get(reverse("studio:mountain_translation_preview", args=[slug]))

    assert response.status_code == 404
    assert "Location" not in response.headers


def test_anonymous_callers_are_sent_to_sign_in_and_get_no_token():
    support.seed()
    support.save()

    response = Client().get(PREVIEW)

    assert response.status_code == 302
    assert response.headers["Location"].startswith(reverse("studio:login"))
    assert "token" not in response.headers["Location"]


@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
def test_only_get_issues_a_token(editor_client, method):
    support.seed()
    support.save()

    assert getattr(editor_client, method)(PREVIEW).status_code == 405


def test_issuing_is_logged_without_the_token_or_any_translated_text(editor, editor_client, caplog):
    support.seed()
    support.save()
    caplog.set_level(logging.INFO, logger=LOGGER)

    response = editor_client.get(PREVIEW)
    token = fragment_of(response)[1]["token"][0]

    lines = [record for record in caplog.records if record.name == LOGGER]
    assert [record.getMessage() for record in lines] == ["translation_preview_issued"]
    assert lines[0].fields == {
        "user_id": str(editor.pk),
        "role": "editor",
        "slug": support.SLUG,
        "locale": "es",
    }
    assert token not in caplog.text
    assert support.SPANISH_NAME not in caplog.text
    assert support.SPANISH_SUMMARY not in caplog.text


def test_a_refusal_logs_nothing(editor_client, caplog):
    support.seed()
    caplog.set_level(logging.INFO, logger=LOGGER)

    editor_client.get(PREVIEW)
    editor_client.get(reverse("studio:mountain_translation_preview", args=["no-such-peak"]))

    assert [record for record in caplog.records if record.name == LOGGER] == []


def test_the_canonical_preview_event_is_not_confused_with_it(editor_client, caplog):
    support.seed(status=MountainStatus.DRAFT)
    support.save()
    caplog.set_level(logging.INFO, logger=LOGGER)

    editor_client.get(reverse("studio:mountain_preview", args=[support.SLUG]))

    assert [r.getMessage() for r in caplog.records if r.name == LOGGER] == ["preview_issued"]


# What the pages offer.


def test_the_translation_page_offers_the_preview_once_a_draft_is_saved(editor_client):
    support.seed()

    assert PREVIEW not in text_of(editor_client.get(support.PAGE))

    support.save()
    body = text_of(editor_client.get(support.PAGE))

    assert f'href="{PREVIEW}"' in body
    assert 'target="_blank"' in body
    assert "Preview translation" in body


def test_a_viewer_is_offered_the_preview_but_not_the_edit(viewer_client):
    support.seed()
    support.save()

    body = text_of(viewer_client.get(support.PAGE))

    assert f'href="{PREVIEW}"' in body
    assert f'href="{support.EDIT}"' not in body


def test_the_editor_holds_the_preview_back_while_edits_are_unsaved(editor_client):
    support.seed()
    support.save()

    body = text_of(editor_client.get(support.EDIT))
    link = body.split(f'href="{PREVIEW}"')[1].split("</a>")[0]

    assert "data-saved-only" in link
    assert 'aria-describedby="saved-draft-note"' in link
    assert 'id="saved-draft-note"' in body
    assert "unsaved-changes.js" in body


def test_the_read_only_page_has_nothing_to_hold_back(editor_client):
    support.seed()
    support.save()

    link = text_of(editor_client.get(support.PAGE)).split(f'href="{PREVIEW}"')[1].split("</a>")[0]

    assert "data-saved-only" not in link


def test_the_mountain_preview_of_a_draft_is_untouched(editor_client):
    support.seed(status=MountainStatus.DRAFT)
    support.save()

    body = text_of(editor_client.get(support.DETAIL))

    assert reverse("studio:mountain_preview", args=[support.SLUG]) in body
