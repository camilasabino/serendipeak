import json
import logging
import re
from dataclasses import replace

import pytest
from django.db import connection
from django.test import Client
from django.test.utils import CaptureQueriesContext
from django.urls import resolve

from serendipeak.accounts.roles import Role
from serendipeak.catalog.entities import MountainStatus
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.translation_changes import (
    EnglishSourceChanged,
    TranslationChanged,
    TranslationTexts,
)
from serendipeak.catalog.translations import TranslatedField, mirrored_field, mirrored_texts
from serendipeak.persistence.catalog_store import DjangoCatalogStore
from serendipeak.persistence.models import (
    MountainRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
)
from tests.studio.support import hidden_inputs, text_of
from tests.studio.translation_support import (
    COPY,
    DETAIL,
    DISCARD,
    EDIT,
    ENGLISH_NAME,
    ENGLISH_SUMMARY,
    PAGE,
    PUBLISH,
    REVIEW,
    SLUG,
    SPANISH_DESCRIPTION,
    SPANISH_NAME,
    SPANISH_SUMMARY,
    WITHDRAW,
    error_summary_of,
    form_of,
    input_names,
    main_of,
    message_texts,
    panel_of,
    publish,
    save,
    seed,
    set_english,
    start_copy,
    state,
)
from tests.support.users import create_user

LOGGER = "serendipeak.security"


@pytest.fixture
def peak(db):
    return seed()


@pytest.fixture
def events(caplog):
    caplog.set_level(logging.INFO, logger=LOGGER)

    def read():
        return [
            (record.getMessage(), getattr(record, "fields", {}))
            for record in caplog.records
            if record.name == LOGGER
        ]

    return read


def draft_row():
    return MountainTranslationDraftRecord.objects.filter(mountain__slug=SLUG, locale="es").first()


def published_row():
    return MountainTranslationRecord.objects.filter(mountain__slug=SLUG, locale="es").first()


def posted(response, **values):
    """What a browser posts from the page's forms: every hidden field, then the given values."""
    return {**hidden_inputs(response), **values}


def edit_payload(editor_client, **values):
    return posted(
        editor_client.get(EDIT), **{"name": "", "summary": "", "description": "", **values}
    )


class TestTranslationsPanelOfTheMountainPage:
    def test_an_untranslated_mountain_says_so_and_links_to_the_translation(
        self, peak, editor_client
    ):
        body = main_of(editor_client.get(DETAIL))

        assert "Translations" in body and "Not translated" in body
        assert f'href="{PAGE}"' in body and "Open the Spanish translation" in body

    def test_a_viewer_is_offered_to_view_it(self, peak, viewer_client):
        body = main_of(viewer_client.get(DETAIL))

        assert f'href="{PAGE}"' in body and "View the Spanish translation" in body
        assert "Open the Spanish translation" not in body

    def test_a_draft_alone_is_a_draft_not_a_publication(self, peak, editor_client):
        save()

        panel = panel_of(editor_client.get(DETAIL))

        assert '<span class="status status--draft">Draft</span>' in panel
        assert 'status--published">Published</span>' not in panel

    def test_a_published_translation_with_a_draft_shows_both(self, peak, editor_client):
        publish()
        start_copy()

        panel = panel_of(editor_client.get(DETAIL))

        assert 'status--published">Published</span>' in panel
        assert 'status--draft">Working draft</span>' in panel

    def test_review_is_a_separate_indicator_that_does_not_change_the_state(
        self, peak, editor_client
    ):
        publish()
        set_english(summary_en="A very tall peak.")

        panel = panel_of(editor_client.get(DETAIL))

        assert 'status--published">Published</span>' in panel
        assert "Published text needs review" in panel
        assert "Draft needs review" not in panel

    def test_the_panel_reads_the_records_never_the_mirror_columns(self, peak, editor_client):
        MountainRecord.objects.filter(slug=SLUG).update(
            name_es="Solo la columna", summary_es="Solo la columna.", name_pt="Só a coluna"
        )

        body = text_of(editor_client.get(DETAIL))

        assert "Solo la columna" not in body and "Só a coluna" not in body
        assert "Not translated" in body

    def test_a_draft_only_mountain_is_never_shown_as_published_through_the_mirror(
        self, peak, editor_client
    ):
        save()
        assert MountainRecord.objects.get(slug=SLUG).name_es == SPANISH_NAME

        response = editor_client.get(DETAIL)

        assert SPANISH_NAME not in text_of(response)
        assert 'status--published">Published</span>' not in panel_of(response)

    def test_the_mirror_lines_of_the_content_are_gone_and_the_geography_stays(
        self, peak, viewer_client
    ):
        publish()

        body = text_of(viewer_client.get(DETAIL))

        assert SPANISH_NAME not in body and SPANISH_SUMMARY not in body
        assert 'lang="es">Argentina</span>' in body

    def test_portuguese_is_not_offered_or_shown(self, db, editor_client):
        seed(name=LocalizedText(en=ENGLISH_NAME, pt="Pico Alto PT"))

        for page in (PAGE, EDIT, DETAIL):
            body = text_of(editor_client.get(page))

            assert "Portuguese" not in body.split("<main")[1] and "Pico Alto PT" not in body

    def test_the_other_content_of_the_page_is_unchanged(self, peak, editor_client):
        body = text_of(editor_client.get(DETAIL))

        for expected in ("Photograph", "Publication", "Content", "Geography", "Camera", "Delete"):
            assert expected in body
        assert ENGLISH_SUMMARY in body and "Edit camera visually" in body


class TestRead:
    def test_a_viewer_reads_the_page_without_any_form_or_action(self, peak, viewer_client):
        publish()

        body = main_of(viewer_client.get(PAGE))

        assert SPANISH_NAME in body and ENGLISH_NAME in body
        assert "<form" not in body
        assert "Publish the saved draft" not in body and "Edit the draft" not in body
        assert "Withdraw" not in body

    def test_an_editor_is_offered_the_actions_the_state_allows(self, peak, editor_client):
        publish()

        body = main_of(editor_client.get(PAGE))

        assert "Start a working copy" in body and f'action="{COPY}"' in body
        assert f'href="{WITHDRAW}"' in body
        assert f'href="{DISCARD}"' not in body and f'action="{PUBLISH}"' not in body

    def test_an_untranslated_mountain_offers_to_start(self, peak, editor_client):
        body = main_of(editor_client.get(PAGE))

        assert "Start the translation" in body and f'href="{EDIT}"' in body
        assert "No Spanish text has been saved" in body
        assert "There is nothing to publish" in body

    def test_an_unknown_mountain_is_a_404(self, peak, viewer_client):
        response = viewer_client.get("/studio/mountains/no-such/translations/es/")

        assert response.status_code == 404

    @pytest.mark.parametrize("locale", ["pt", "en", "fr"])
    def test_only_spanish_has_a_page(self, peak, editor_client, locale):
        for suffix in ("", "edit/", "copy/", "review/", "publish/", "discard/", "withdraw/"):
            path = f"/studio/mountains/{SLUG}/translations/{locale}/{suffix}"

            assert editor_client.get(path).status_code == 404
            assert editor_client.post(path, {}).status_code == 404

    def test_a_draft_and_the_published_text_are_told_apart(self, peak, editor_client):
        publish()
        start_copy()
        save(
            TranslationTexts(
                name="Pico Nuevo", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        body = main_of(editor_client.get(PAGE))

        assert "This is the working draft. Readers get the published text" in body
        assert body.index("Working draft") < body.index("Published translation")
        assert "Pico Nuevo" in body and SPANISH_NAME in body

    def test_the_page_reads_the_records_not_the_mirror_columns(self, peak, viewer_client):
        MountainRecord.objects.filter(slug=SLUG).update(name_es="Solo la columna")

        body = text_of(viewer_client.get(PAGE))

        assert "Solo la columna" not in body and "Not translated" in body

    def test_a_read_costs_a_fixed_number_of_statements(self, peak, viewer_client):
        publish()
        start_copy()

        with CaptureQueriesContext(connection) as captured:
            viewer_client.get(PAGE)

        translation_reads = [q for q in captured if "mountain_translation" in q["sql"]]
        assert len(translation_reads) == 1
        assert len(captured) <= 8


class TestReach:
    @pytest.mark.parametrize(
        ("status", "has_published", "expected", "forbidden"),
        [
            (MountainStatus.DRAFT, True, "Nobody gets it yet: the mountain is a draft", "publicly"),
            (MountainStatus.DRAFT, False, "Nothing is served: the mountain is a draft", "publicly"),
            (MountainStatus.INACTIVE, True, "The mountain is unlisted", "publicly"),
            (MountainStatus.ACTIVE, True, "gets this translation", "publicly visible"),
            (MountainStatus.ACTIVE, False, "gets the English text", "website"),
        ],
    )
    def test_the_wording_depends_on_both_statuses_and_is_about_the_api(
        self, db, editor_client, status, has_published, expected, forbidden
    ):
        seed(status=status)
        if has_published:
            publish()

        body = main_of(editor_client.get(PAGE))

        assert expected in body
        assert forbidden not in body.lower()
        assert "Spanish website" not in body and "LOCALE_STAGE" not in body


class TestSave:
    def test_the_form_holds_the_english_read_only_and_the_tokens(self, peak, editor_client):
        response = editor_client.get(EDIT)
        body = text_of(response)

        assert "data-unsaved-guard" in body
        assert f'<div class="source-block__text" lang="en"><p>{ENGLISH_SUMMARY}</p></div>' in body
        assert "English (source, read-only)" in body
        names = input_names(form_of(response, EDIT))
        assert {"name", "summary", "description", "seen_draft_updated_at"} <= set(names)
        assert {"seen_published_at", "seen_source", "seen_digest_name"} <= set(names)
        assert 'lang="es"' in body and 'for="id_summary">Spanish summary' in body

    def test_the_summary_has_a_counter_and_no_maxlength_that_would_cut_a_paste(
        self, peak, editor_client
    ):
        body = text_of(editor_client.get(EDIT))
        summary = body.split('<textarea name="summary"')[1].split(">")[0]

        assert "maxlength" not in summary
        assert "data-char-counter" in summary and 'data-char-limit="130"' in summary
        assert "data-word-counter" in body and 'data-word-limit="350"' in body

    def test_a_first_save_creates_a_draft_reviewed_against_the_english_shown(
        self, peak, editor_client
    ):
        response = editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name=f"  {SPANISH_NAME} ",
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION.replace("\n", "\r\n"),
            ),
            follow=True,
        )

        saved = state()
        assert saved.published is None
        assert saved.draft.text.name == SPANISH_NAME
        assert saved.draft.text.description == SPANISH_DESCRIPTION
        assert saved.draft.text.name_source == ENGLISH_NAME
        assert saved.draft.text.summary_source == ENGLISH_SUMMARY
        assert response.redirect_chain == [(PAGE, 302)]
        assert "Readers are not affected until it is published." in message_texts(response)[0]

    def test_saving_a_draft_never_changes_the_published_translation(self, peak, editor_client):
        publish()
        start_copy()
        before = published_row()

        editor_client.post(
            EDIT, edit_payload(editor_client, name="Otro nombre", summary=SPANISH_SUMMARY)
        )

        after = published_row()
        assert (after.name, after.summary, after.published_at) == (
            before.name,
            before.summary,
            before.published_at,
        )
        assert draft_row().name == "Otro nombre"

    def test_saving_the_same_text_says_there_is_nothing_to_save(self, peak, editor_client):
        save()
        stamp = draft_row().updated_at

        response = editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name=SPANISH_NAME,
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION,
            ),
            follow=True,
        )

        assert "No changes to save" in message_texts(response)[0]
        assert draft_row().updated_at == stamp

    def test_saving_a_changed_text_does_not_approve_one_left_as_it_is(self, peak, editor_client):
        save()
        set_english(summary_en="A very tall peak.")

        editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name="Pico Mayor",
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION,
            ),
        )

        text = state().draft.text
        assert text.name == "Pico Mayor"
        assert text.summary_source == ENGLISH_SUMMARY

    def test_nothing_to_save_but_blanks_is_refused_and_nothing_is_created(
        self, peak, editor_client
    ):
        response = editor_client.post(EDIT, edit_payload(editor_client))

        assert response.status_code == 200
        assert "Write at least one text" in error_summary_of(response)
        assert draft_row() is None

    def test_a_summary_over_the_limit_is_refused_not_cut_and_the_text_stays(
        self, peak, editor_client
    ):
        long_summary = "Un pico muy alto " + "y muy largo " * 10 + "de verdad."
        assert len(long_summary) > 130

        response = editor_client.post(
            EDIT, edit_payload(editor_client, name=SPANISH_NAME, summary=long_summary)
        )

        body = text_of(response)
        assert response.status_code == 200
        assert f"This summary has {len(long_summary)} characters, more than the 130 allowed" in body
        assert long_summary in body
        assert 'href="#id_summary"' in error_summary_of(response)
        assert "data-unsaved-on-load" in body
        assert draft_row() is None

    def test_a_summary_that_is_not_a_sentence_and_markup_are_refused_with_the_rules(
        self, peak, editor_client
    ):
        response = editor_client.post(
            EDIT, edit_payload(editor_client, name=SPANISH_NAME, summary="sin punto <b>")
        )

        summary_errors = error_summary_of(response)
        assert "no markup" in summary_errors
        assert draft_row() is None

    def test_a_description_over_the_word_limit_is_refused(self, peak, editor_client):
        words = " ".join(["palabra"] * 351)

        response = editor_client.post(
            EDIT, edit_payload(editor_client, name=SPANISH_NAME, description=words)
        )

        assert "at most 350 words; this one has 351" in error_summary_of(response)
        assert draft_row() is None

    def test_a_control_character_in_the_name_is_refused(self, peak, editor_client):
        response = editor_client.post(EDIT, edit_payload(editor_client, name="Pico\x07 Alto"))

        assert "one line without control characters" in error_summary_of(response)

    def test_a_field_the_english_lacks_is_not_offered_and_a_forged_text_is_ignored(
        self, db, editor_client
    ):
        seed(summary=None, description=None)
        response = editor_client.get(EDIT)
        assert input_names(form_of(response, EDIT)).count("summary") == 0

        editor_client.post(
            EDIT,
            edit_payload(
                editor_client, name=SPANISH_NAME, summary="Un resumen.", description="Algo."
            ),
        )

        text = state().draft.text
        assert (text.name, text.summary, text.description) == (SPANISH_NAME, None, None)

    def test_a_text_kept_after_its_english_went_is_offered_so_it_can_be_cleared(
        self, peak, editor_client
    ):
        save()
        set_english(summary_en=None, summary_es=None)

        response = editor_client.get(EDIT)
        assert "summary" in input_names(form_of(response, EDIT))
        assert "Kept without English" in text_of(response)

        editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name=SPANISH_NAME,
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION,
            ),
        )
        assert state().draft.text.summary == SPANISH_SUMMARY

        editor_client.post(
            EDIT,
            edit_payload(
                editor_client, name=SPANISH_NAME, summary="", description=SPANISH_DESCRIPTION
            ),
        )
        assert state().draft.text.summary is None

    def test_a_different_text_for_a_field_without_english_is_refused(self, peak, editor_client):
        save()
        set_english(summary_en=None, summary_es=None)

        response = editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name=SPANISH_NAME,
                summary="Otro resumen.",
                description=SPANISH_DESCRIPTION,
            ),
        )

        assert "The English has no summary, so there is nothing to translate" in text_of(response)
        assert state().draft.text.summary == SPANISH_SUMMARY

    def test_a_published_translation_is_edited_through_a_working_copy(self, peak, editor_client):
        publish()

        response = editor_client.get(EDIT, follow=True)

        assert response.redirect_chain == [(PAGE, 302)]
        assert "Start a working copy to edit it" in message_texts(response)[0]
        forged = editor_client.post(EDIT, edit_payload_for_published(editor_client, name="Forzado"))
        assert forged.status_code == 302
        assert draft_row() is None and published_row().name == SPANISH_NAME

    @pytest.mark.parametrize(
        "tokens",
        [
            {},
            {"seen_draft_updated_at": "no es una fecha", "seen_published_at": ""},
            {"seen_draft_updated_at": "2026-12-11T12:00:00", "seen_published_at": ""},
            {"seen_draft_updated_at": "", "seen_published_at": "", "seen_source": None},
        ],
    )
    def test_missing_or_malformed_tokens_are_a_conflict_not_an_error(
        self, peak, editor_client, tokens
    ):
        data = {"name": "Intento", **{k: v for k, v in tokens.items() if v is not None}}
        if "seen_source" not in tokens:
            data["seen_source"] = "x"

        response = editor_client.post(EDIT, data)

        assert response.status_code == 200
        assert "Your Spanish text was not saved" in text_of(response)
        assert draft_row() is None

    def test_a_viewer_cannot_save(self, peak, viewer_client):
        response = viewer_client.post(EDIT, {"name": "Intento"})

        assert response.status_code == 403
        assert draft_row() is None


def edit_payload_for_published(editor_client, **values):
    page = editor_client.get(PAGE)
    return {**hidden_inputs(page), "seen_source": state().source.revision, **values}


class TestConflicts:
    def test_a_draft_saved_meanwhile_is_not_overwritten_and_the_text_is_kept(
        self, peak, editor_client
    ):
        save()
        page = editor_client.get(EDIT)
        save(TranslationTexts(name="Nombre del colega", summary=SPANISH_SUMMARY))

        response = editor_client.post(
            EDIT, posted(page, name="Mi versión", summary=SPANISH_SUMMARY, description="")
        )

        body = text_of(response)
        assert response.status_code == 200
        assert state().draft.text.name == "Nombre del colega"
        assert "Your Spanish text was not saved" in body
        assert "Mi versión" in body and "What you wrote" in body
        assert "Nombre del colega" in body and "Saved now" in body

    def test_the_conflict_page_offers_no_form_token_or_overwrite(self, peak, editor_client):
        save()
        page = editor_client.get(EDIT)
        save(TranslationTexts(name="Otro"))

        response = editor_client.post(EDIT, posted(page, name="Mi versión"))

        body = main_of(response)
        assert "seen_draft_updated_at" not in body and "seen_source" not in body
        assert "Save the draft" not in body and "Publish the saved draft" not in body
        assert f'href="{EDIT}"' in body and "Reload the saved version" in body

    def test_a_stale_form_with_a_field_error_is_still_a_conflict(self, peak, editor_client):
        save()
        page = editor_client.get(EDIT)
        save(TranslationTexts(name="Otro"))

        response = editor_client.post(
            EDIT, posted(page, name="Mi versión", summary="Demasiado " * 30)
        )

        assert "Your Spanish text was not saved" in text_of(response)
        assert state().draft.text.name == "Otro"

    def test_a_draft_discarded_meanwhile_is_a_conflict(self, peak, editor_client):
        save()
        page = editor_client.get(EDIT)
        draft_row().delete()

        response = editor_client.post(EDIT, posted(page, name="Mi versión"))

        assert "Your Spanish text was not saved" in text_of(response)
        assert draft_row() is None

    def test_a_change_of_the_english_shows_it_beside_the_preserved_text(self, peak, editor_client):
        page = editor_client.get(EDIT)
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(
            EDIT, posted(page, name=SPANISH_NAME, summary=SPANISH_SUMMARY, description="")
        )

        body = text_of(response)
        assert response.status_code == 200
        assert draft_row() is None
        assert "The English changed while you were editing" in body
        assert "(changed: summary)" in body
        assert "A very tall peak." in body and SPANISH_SUMMARY in body
        assert hidden_inputs(response)["seen_source"] == state().source.revision

    def test_saving_again_records_the_english_that_was_displayed(self, peak, editor_client):
        page = editor_client.get(EDIT)
        set_english(summary_en="A very tall peak.")
        refused = editor_client.post(
            EDIT, posted(page, name=SPANISH_NAME, summary=SPANISH_SUMMARY, description="")
        )

        editor_client.post(
            EDIT, posted(refused, name=SPANISH_NAME, summary=SPANISH_SUMMARY, description="")
        )

        assert state().draft.text.summary_source == "A very tall peak."

    def test_a_refreshed_english_token_never_bypasses_a_concurrent_translation_change(
        self, peak, editor_client
    ):
        page = editor_client.get(EDIT)
        set_english(summary_en="A very tall peak.")
        refused = editor_client.post(
            EDIT, posted(page, name=SPANISH_NAME, summary="", description="")
        )
        save(TranslationTexts(name="Del colega"))

        response = editor_client.post(
            EDIT, posted(refused, name=SPANISH_NAME, summary="", description="")
        )

        assert state().draft.text.name == "Del colega"
        assert "Your Spanish text was not saved" in text_of(response)

    def test_both_the_translation_and_the_english_changed_is_a_translation_conflict(
        self, peak, editor_client
    ):
        save()
        page = editor_client.get(EDIT)
        save(TranslationTexts(name="Otro"))
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(EDIT, posted(page, name="Mi versión"))

        assert "Your Spanish text was not saved" in text_of(response)

    def test_a_conflict_found_under_the_lock_is_answered_from_the_current_records(
        self, peak, editor_client, monkeypatch
    ):
        page = editor_client.get(EDIT)
        initkwargs = resolve(EDIT).func.view_initkwargs

        class Racing:
            def __init__(self, error):
                self.error = error

            def execute(self, *args, **kwargs):
                raise self.error("es")

        for error, expected in (
            (TranslationChanged, "Your Spanish text was not saved"),
            (EnglishSourceChanged, "The English changed while you were editing"),
        ):
            monkeypatch.setitem(
                initkwargs,
                "administration",
                replace(initkwargs["administration"], save=Racing(error)),
            )

            response = editor_client.post(EDIT, posted(page, name="Mi versión"))

            assert expected in text_of(response)


class TestFieldReview:
    def test_each_field_says_missing_reviewed_or_needs_review_and_never_by_colour_alone(
        self, peak, editor_client
    ):
        save(TranslationTexts(name=SPANISH_NAME, summary=SPANISH_SUMMARY))
        set_english(summary_en="A very tall peak.")

        body = main_of(editor_client.get(PAGE))

        name_block = body.split("translation-name-title")[2].split("</section>")[0]
        summary_block = body.split("translation-summary-title")[2].split("</section>")[0]
        description_block = body.split("translation-description-title")[2].split("</section>")[0]
        assert "Up to date" in name_block
        assert "Needs review" in summary_block and "The English changed" in summary_block
        assert "Not translated" in description_block

    def test_the_english_reviewed_against_and_the_english_now_are_separate_blocks(
        self, peak, editor_client
    ):
        save()
        set_english(summary_en="A very tall peak.")

        body = main_of(editor_client.get(PAGE))

        block = body.split("translation-summary-title")[2].split("</section>")[0]
        assert block.index("English when this was reviewed") < block.index("English now")
        assert f'lang="en"><p>{ENGLISH_SUMMARY}</p></div>' in block
        assert 'lang="en"><p>A very tall peak.</p></div>' in block
        assert "<ins" not in body and "<del" not in body

    def test_a_text_never_reviewed_says_so(self, peak, editor_client):
        save()
        draft = draft_row()
        draft.summary_source = None
        draft.save()

        body = main_of(editor_client.get(PAGE))

        assert "Never reviewed against the English." in body
        assert "This text was never reviewed" in body

    def test_an_english_added_after_the_translation_is_missing_not_reviewed(
        self, db, editor_client
    ):
        seed(description=None)
        save(TranslationTexts(name=SPANISH_NAME, summary=SPANISH_SUMMARY))
        set_english(description_en="Now there is one.")

        body = main_of(editor_client.get(EDIT))

        assert "Not translated" in body.split("translation-description-title")[2]
        assert "description" in input_names(form_of(editor_client.get(EDIT), EDIT))

    def test_a_text_kept_after_its_english_was_removed_is_explained_and_not_deleted(
        self, peak, editor_client
    ):
        save()
        set_english(description_en=None, description_es=None)

        body = main_of(editor_client.get(PAGE))

        assert "Kept without English" in body
        assert "cannot be published with it" in body
        assert state().draft.text.description == SPANISH_DESCRIPTION
        assert "Description: the English no longer has one" in body

    def test_marking_reviewed_records_the_current_english_without_touching_the_text(
        self, peak, editor_client
    ):
        save()
        set_english(summary_en="A very tall peak.")
        before = state().draft.text

        response = editor_client.post(
            REVIEW, {**hidden_inputs(editor_client.get(PAGE)), "fields": ["summary"]}, follow=True
        )

        after = state().draft.text
        assert after.summary_source == "A very tall peak."
        assert (after.name, after.summary, after.description) == (
            before.name,
            before.summary,
            before.description,
        )
        assert "Marked as reviewed against the English now: summary." in message_texts(response)[0]

    def test_an_unchanged_field_can_be_reviewed_again_explicitly(self, peak, editor_client):
        save()
        body = main_of(editor_client.get(PAGE))
        assert 'value="name"' in body and 'value="summary"' in body

        response = editor_client.post(
            REVIEW, {**hidden_inputs(editor_client.get(PAGE)), "fields": ["name"]}, follow=True
        )

        assert "Marked as reviewed" in message_texts(response)[0]

    def test_review_is_never_part_of_the_edit_form(self, peak, editor_client):
        save()

        response = editor_client.get(EDIT)

        assert "fields" not in input_names(form_of(response, EDIT))
        assert "fields" in input_names(form_of(response, REVIEW))

    @pytest.mark.parametrize("fields", [[], ["nope"], ["summary", "nope"]])
    def test_nothing_or_an_unknown_field_marks_nothing(self, peak, editor_client, fields):
        save()
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(
            REVIEW, {**hidden_inputs(editor_client.get(PAGE)), "fields": fields}, follow=True
        )

        assert message_texts(response)
        assert state().draft.text.summary_source == ENGLISH_SUMMARY

    def test_a_field_without_text_cannot_be_reviewed(self, peak, editor_client):
        save(TranslationTexts(name=SPANISH_NAME))

        response = editor_client.post(
            REVIEW,
            {**hidden_inputs(editor_client.get(PAGE)), "fields": ["summary"]},
            follow=True,
        )

        assert "Only a field with both Spanish text and English text" in message_texts(response)[0]

    def test_a_review_from_an_old_page_is_refused_even_for_the_same_field(
        self, peak, editor_client
    ):
        save()
        page = editor_client.get(PAGE)
        save(TranslationTexts(name="Otro"))

        response = editor_client.post(
            REVIEW, {**hidden_inputs(page), "fields": ["name"]}, follow=True
        )

        assert "changed after you opened the page" in message_texts(response)[0]
        assert state().draft.text.name_source == ENGLISH_NAME
        assert state().draft.text.name == "Otro"

    def test_a_review_against_english_that_changed_is_refused(self, peak, editor_client):
        save()
        page = editor_client.get(PAGE)
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(
            REVIEW, {**hidden_inputs(page), "fields": ["summary"]}, follow=True
        )

        assert "The English of Tall Peak changed" in message_texts(response)[0]
        assert state().draft.text.summary_source == ENGLISH_SUMMARY

    def test_the_review_form_carries_the_english_revision_it_showed(self, peak, editor_client):
        save()

        markup = form_of(editor_client.get(PAGE), REVIEW)

        assert 'name="seen_source"' in markup
        assert f'value="{state().source.revision}"' in markup

    def test_a_review_without_the_source_token_is_refused(self, peak, editor_client):
        save()
        set_english(summary_en="A very tall peak.")
        posted = {**hidden_inputs(editor_client.get(PAGE)), "fields": ["summary"]}
        del posted["seen_source"]

        response = editor_client.post(REVIEW, posted, follow=True)

        assert "changed after you opened the page" in message_texts(response)[0]
        assert state().draft.text.summary_source == ENGLISH_SUMMARY

    def test_a_renewed_source_token_never_revives_a_stale_version(self, peak, editor_client):
        save()
        stale = hidden_inputs(editor_client.get(PAGE))
        save(TranslationTexts(name="Otro"))
        set_english(summary_en="A very tall peak.")
        renewed = hidden_inputs(editor_client.get(PAGE))["seen_source"]
        before = state()

        response = editor_client.post(
            REVIEW, {**stale, "seen_source": renewed, "fields": ["name"]}, follow=True
        )

        assert "changed after you opened the page" in message_texts(response)[0]
        assert state().draft == before.draft

    def test_missing_tokens_are_refused(self, peak, editor_client):
        save()

        response = editor_client.post(REVIEW, {"fields": ["name"]}, follow=True)

        assert "changed after you opened the page" in message_texts(response)[0]

    def test_a_published_translation_is_reviewed_through_its_working_copy(
        self, peak, editor_client
    ):
        publish()
        set_english(summary_en="A very tall peak.")
        assert "Mark as reviewed" not in main_of(editor_client.get(PAGE))

        start_copy()
        response = editor_client.post(
            REVIEW, {**hidden_inputs(editor_client.get(PAGE)), "fields": ["summary"]}, follow=True
        )

        assert state().draft.text.summary_source == "A very tall peak."
        assert state().published.text.summary_source == ENGLISH_SUMMARY
        assert "Marked as reviewed" in message_texts(response)[0]


class TestWorkingCopy:
    def test_it_copies_the_published_texts_with_their_review_and_opens_the_editor(
        self, peak, editor_client
    ):
        publish()
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(COPY, hidden_inputs(editor_client.get(PAGE)), follow=True)

        saved = state()
        assert saved.draft.text == saved.published.text
        assert response.redirect_chain == [(EDIT, 302)]
        assert "published text is unchanged" in message_texts(response)[0]
        assert "Needs review" in text_of(response)

    def test_it_is_refused_when_a_draft_exists_or_nothing_is_published(self, peak, editor_client):
        response = editor_client.post(
            COPY, {"seen_draft_updated_at": "", "seen_published_at": ""}, follow=True
        )
        assert "no published" in message_texts(response)[0].lower()

        save()
        response = editor_client.post(COPY, hidden_inputs(editor_client.get(PAGE)), follow=True)
        assert "already exists" in message_texts(response)[0]

        publish()
        start_copy()
        stale = hidden_inputs(editor_client.get(PAGE))
        response = editor_client.post(COPY, stale, follow=True)
        assert "already exists" in message_texts(response)[0]

    def test_a_stale_page_is_refused(self, peak, editor_client):
        publish()
        page = editor_client.get(PAGE)
        start_copy()

        response = editor_client.post(COPY, hidden_inputs(page), follow=True)

        assert "changed after you opened the page" in message_texts(response)[0]


class TestPublication:
    def test_a_ready_draft_is_published_and_removed_with_a_security_event(
        self, peak, editor_client, events
    ):
        save()
        response = editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)), follow=True)

        saved = state()
        assert saved.draft is None
        assert saved.published.text.name == SPANISH_NAME
        assert "was published" in message_texts(response)[0]
        [(event, fields)] = events()
        assert event == "translation_publication_changed"
        assert set(fields) == {
            "user_id",
            "role",
            "slug",
            "locale",
            "action",
            "lost_text",
            "had_draft",
        }
        assert (fields["slug"], fields["locale"], fields["action"]) == (SLUG, "es", "published")
        assert (fields["lost_text"], fields["had_draft"]) == (False, True)

    def test_publishing_over_a_different_published_text_logs_the_replacement(
        self, peak, editor_client, events
    ):
        publish()
        start_copy()
        save(
            TranslationTexts(
                name="Pico Nuevo", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)))

        [(_, fields)] = events()
        assert fields["lost_text"] is True
        assert state().published.text.name == "Pico Nuevo"

    def test_a_blocked_draft_lists_why_and_the_button_is_disabled(self, peak, editor_client):
        save(TranslationTexts(name=SPANISH_NAME))

        body = main_of(editor_client.get(PAGE))

        assert "Not ready to publish" in body
        assert "Summary: the English has one and the Spanish does not." in body
        assert "Description: the English has one and the Spanish does not." in body
        publish_form = form_of(editor_client.get(PAGE), PUBLISH)
        assert "disabled" in publish_form

    def test_each_publication_violation_is_explained(self, peak, editor_client):
        save()
        set_english(summary_en="A very tall peak.", description_en=None, description_es=None)
        draft = draft_row()
        draft.name = "Pico​ Alto"
        draft.save()

        body = main_of(editor_client.get(PAGE))

        assert "Summary: not reviewed against the English now" in body
        assert "Description: the English no longer has one" in body

    def test_the_server_refuses_a_blocked_publication_whatever_the_button_says(
        self, peak, editor_client
    ):
        save(TranslationTexts(name=SPANISH_NAME))

        response = editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)), follow=True)

        assert "was not published" in message_texts(response)[0]
        assert "Summary: the English has one" in message_texts(response)[0]
        assert state().published is None and state().draft is not None

    def test_a_translation_needing_review_cannot_be_published(self, peak, editor_client):
        save()
        set_english(summary_en="A very tall peak.")

        response = editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)), follow=True)

        assert "Summary: not reviewed against the English now" in message_texts(response)[0]
        assert state().published is None

    def test_publication_judges_the_saved_draft_never_unsaved_text(self, peak, editor_client):
        save()
        editor_page = editor_client.get(EDIT)

        publish_form = form_of(editor_page, PUBLISH)
        assert set(input_names(publish_form)) == {
            "csrfmiddlewaretoken",
            "seen_draft_updated_at",
            "seen_published_at",
        }
        assert "data-saved-only" in publish_form
        assert "Publication judges the saved draft, not unsaved edits." in text_of(editor_page)

        editor_client.post(
            PUBLISH,
            {**hidden_inputs(editor_page), "name": "Texto sin guardar", "summary": "Sin guardar."},
        )

        assert state().published.text.name == SPANISH_NAME

    def test_a_publication_from_an_old_page_never_publishes_unseen_text(self, peak, editor_client):
        save()
        page = editor_client.get(PAGE)
        save(
            TranslationTexts(
                name="Un cambio posterior", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        response = editor_client.post(PUBLISH, hidden_inputs(page), follow=True)

        assert "changed after you opened the page" in message_texts(response)[0]
        assert state().published is None
        assert state().draft.text.name == "Un cambio posterior"

    def test_without_a_draft_there_is_nothing_to_publish(self, peak, editor_client):
        response = editor_client.post(
            PUBLISH, {"seen_draft_updated_at": "", "seen_published_at": ""}, follow=True
        )

        assert "no Spanish draft" in message_texts(response)[0]

    def test_a_viewer_cannot_publish(self, peak, viewer_client):
        save()

        response = viewer_client.post(PUBLISH, hidden_inputs(viewer_client.get(PAGE)))

        assert response.status_code == 403
        assert state().published is None

    def test_a_published_translation_of_a_draft_mountain_is_independent_of_its_status(
        self, db, editor_client
    ):
        seed(status=MountainStatus.DRAFT)
        save()

        response = editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)), follow=True)

        assert state().published is not None
        assert "Nobody gets it yet: the mountain is a draft" in text_of(response)
        assert MountainRecord.objects.get(slug=SLUG).status == "draft"


class TestPublicIsolation:
    def test_a_draft_reaches_no_public_answer_and_publication_and_withdrawal_do(
        self, peak, editor_client, client
    ):
        def public():
            return client.get(f"/api/v1/mountains/{SLUG}?locale=es").json()

        english = public()
        save()
        editor_client.post(EDIT, edit_payload(editor_client, name="Solo borrador"))
        assert public() == english

        publish()
        assert public()["name"] == SPANISH_NAME
        start_copy()
        save(
            TranslationTexts(
                name="Borrador nuevo", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )
        assert public()["name"] == SPANISH_NAME

        editor_client.post(
            WITHDRAW, {**hidden_inputs(editor_client.get(WITHDRAW)), "loss_confirmed": "on"}
        )
        assert public() == english

    def test_studio_translation_screens_are_not_public(self, peak, client):
        for path in (PAGE, EDIT, COPY, REVIEW, PUBLISH, DISCARD, WITHDRAW):
            response = client.get(path)

            assert response.status_code == 302
            assert response.headers["Location"].startswith("/studio/login/")
        assert client.post(PUBLISH).status_code == 302

    def test_the_legacy_mirror_follows_the_published_text_not_the_draft(self, peak, editor_client):
        publish()
        start_copy()
        save(
            TranslationTexts(
                name="Borrador", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        row = MountainRecord.objects.get(slug=SLUG)

        assert row.name_es == SPANISH_NAME


class TestDiscard:
    def test_with_a_published_translation_it_says_that_translation_stays(
        self, peak, editor_client, events
    ):
        publish()
        start_copy()
        save(
            TranslationTexts(name="Otro", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION)
        )

        page = editor_client.get(DISCARD)
        body = main_of(page)
        assert "The published translation stays exactly as it is" in body
        assert "loss_confirmed" not in body.split("<form")[1]

        response = editor_client.post(DISCARD, hidden_inputs(page), follow=True)

        assert draft_row() is None and published_row().name == SPANISH_NAME
        assert "published translation is unchanged" in message_texts(response)[0]
        assert events() == []

    def test_the_only_copy_needs_an_explicit_confirmation_the_server_enforces(
        self, peak, editor_client, events
    ):
        save()
        page = editor_client.get(DISCARD)
        body = main_of(page)
        assert "the only copy of the Spanish text" in body
        assert "I understand that the draft will be deleted for good" in body
        assert SPANISH_NAME in body

        refused = editor_client.post(DISCARD, hidden_inputs(page))

        assert refused.status_code == 200
        assert "Confirm that the draft is the only copy" in text_of(refused)
        assert draft_row() is not None
        assert events() == []

        editor_client.post(DISCARD, {**hidden_inputs(page), "loss_confirmed": "on"})

        assert draft_row() is None and published_row() is None
        [(event, fields)] = events()
        assert event == "translation_text_discarded"
        assert set(fields) == {"user_id", "role", "slug", "locale"}

    @pytest.mark.parametrize("value", ["", "false", "0", "False"])
    def test_a_forged_negative_confirmation_does_not_confirm(self, peak, editor_client, value):
        save()
        page = editor_client.get(DISCARD)

        editor_client.post(DISCARD, {**hidden_inputs(page), "loss_confirmed": value})

        assert draft_row() is not None

    def test_a_stale_confirmation_never_authorizes_deleting_newer_text(self, peak, editor_client):
        save()
        page = editor_client.get(DISCARD)
        save(
            TranslationTexts(
                name="Texto más nuevo", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        response = editor_client.post(
            DISCARD, {**hidden_inputs(page), "loss_confirmed": "on"}, follow=True
        )

        assert "changed after you opened the page" in message_texts(response)[0]
        assert draft_row().name == "Texto más nuevo"

    def test_missing_tokens_discard_nothing(self, peak, editor_client):
        save()

        response = editor_client.post(DISCARD, {"loss_confirmed": "on"}, follow=True)

        assert "changed after you opened the page" in message_texts(response)[0]
        assert draft_row() is not None

    def test_without_a_draft_there_is_nothing_to_discard(self, peak, editor_client):
        response = editor_client.get(DISCARD, follow=True)

        assert response.redirect_chain == [(PAGE, 302)]
        assert "no Spanish draft" in message_texts(response)[0]

    def test_a_viewer_cannot_open_or_post_it(self, peak, viewer_client):
        save()

        assert viewer_client.get(DISCARD).status_code == 403
        assert viewer_client.post(DISCARD, {"loss_confirmed": "on"}).status_code == 403
        assert draft_row() is not None


class TestWithdrawal:
    def test_without_a_draft_the_published_text_becomes_a_private_draft(
        self, peak, editor_client, events
    ):
        publish()
        page = editor_client.get(WITHDRAW)
        body = main_of(page)
        assert "Its text becomes a private working draft" in body
        assert "I understand that the published text will be lost" not in body

        response = editor_client.post(WITHDRAW, hidden_inputs(page), follow=True)

        assert published_row() is None
        assert draft_row().name == SPANISH_NAME
        assert "kept as a private draft" in message_texts(response)[0]
        [(event, fields)] = events()
        assert event == "translation_publication_changed"
        assert (fields["action"], fields["lost_text"], fields["had_draft"]) == (
            "withdrawn",
            False,
            False,
        )

    def test_a_draft_that_holds_the_same_text_is_kept_and_nothing_is_lost(
        self, peak, editor_client
    ):
        publish()
        start_copy()
        page = editor_client.get(WITHDRAW)
        assert "already holds the same text" in main_of(page)

        editor_client.post(WITHDRAW, hidden_inputs(page))

        assert published_row() is None and draft_row().name == SPANISH_NAME

    def test_a_different_draft_means_the_published_text_is_lost_and_needs_confirmation(
        self, peak, editor_client, events
    ):
        publish()
        start_copy()
        save(
            TranslationTexts(
                name="Borrador", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )
        page = editor_client.get(WITHDRAW)
        body = main_of(page)
        assert "The published text will be lost." in body
        assert "The published text that will be lost" in body
        assert body.index(SPANISH_NAME) < body.index("Borrador")

        refused = editor_client.post(WITHDRAW, hidden_inputs(page))

        assert refused.status_code == 200
        assert "Confirm that the published text will be lost" in text_of(refused)
        assert published_row() is not None

        editor_client.post(WITHDRAW, {**hidden_inputs(page), "loss_confirmed": "on"})

        assert published_row() is None and draft_row().name == "Borrador"
        [(_, fields)] = events()
        assert (fields["action"], fields["lost_text"], fields["had_draft"]) == (
            "withdrawn",
            True,
            True,
        )

    def test_a_stale_confirmation_never_authorizes_the_loss_of_other_text(
        self, peak, editor_client
    ):
        publish()
        page = editor_client.get(WITHDRAW)
        start_copy()
        save(
            TranslationTexts(
                name="Borrador", summary=SPANISH_SUMMARY, description=SPANISH_DESCRIPTION
            )
        )

        response = editor_client.post(
            WITHDRAW, {**hidden_inputs(page), "loss_confirmed": "on"}, follow=True
        )

        assert "changed after you opened the page" in message_texts(response)[0]
        assert published_row().name == SPANISH_NAME

    def test_without_a_published_translation_there_is_nothing_to_withdraw(
        self, peak, editor_client
    ):
        save()

        response = editor_client.get(WITHDRAW, follow=True)

        assert "no published Spanish translation" in message_texts(response)[0]

    def test_a_viewer_cannot_withdraw(self, peak, viewer_client):
        publish()

        assert viewer_client.get(WITHDRAW).status_code == 403
        assert viewer_client.post(WITHDRAW, {"loss_confirmed": "on"}).status_code == 403
        assert published_row() is not None


class TestSecurityLog:
    def test_no_event_carries_a_text(self, peak, editor_client, events):
        publish(
            TranslationTexts(
                name="Nombre secreto",
                summary="Resumen secreto.",
                description="Descripción secreta.",
            )
        )
        editor_client.post(WITHDRAW, {**hidden_inputs(editor_client.get(WITHDRAW))})
        editor_client.post(
            DISCARD, {**hidden_inputs(editor_client.get(DISCARD)), "loss_confirmed": "on"}
        )

        logged = json.dumps(events(), default=str).lower()

        assert events()
        assert "secret" not in logged

    def test_saving_a_private_draft_is_not_a_logged_publication_event(
        self, peak, editor_client, events
    ):
        editor_client.post(EDIT, edit_payload(editor_client, name=SPANISH_NAME))

        assert events() == []


class TestWritesAreProtected:
    def test_every_write_refuses_a_post_without_the_csrf_token(self, peak, db):
        client = Client(enforce_csrf_checks=True)
        client.force_login(create_user("csrf-editor", Role.EDITOR))
        save()

        for path in (EDIT, COPY, REVIEW, PUBLISH, DISCARD, WITHDRAW):
            response = client.post(path, {"name": "x", "loss_confirmed": "on"})

            assert response.status_code == 403
        assert draft_row().name == SPANISH_NAME

    @pytest.mark.parametrize("path", [COPY, REVIEW, PUBLISH])
    def test_post_only_routes_refuse_everything_else(self, peak, editor_client, path):
        for method in ("get", "put", "patch", "delete"):
            assert getattr(editor_client, method)(path).status_code == 405

    @pytest.mark.parametrize("path", [EDIT, DISCARD, WITHDRAW])
    def test_the_other_routes_refuse_put_patch_and_delete(self, peak, editor_client, path):
        for method in ("put", "patch", "delete"):
            assert getattr(editor_client, method)(path).status_code == 405

    def test_the_read_page_accepts_no_write(self, peak, editor_client, viewer_client):
        for client in (editor_client, viewer_client):
            for method in ("post", "put", "patch", "delete"):
                assert getattr(client, method)(PAGE).status_code == 405


class TestLegacyCompatibility:
    """The Studio goes through the use cases, so the mirror columns and the snapshot keep holding
    whatever the lifecycle does."""

    def assert_mirror_and_snapshot_agree(self):
        (entry,) = DjangoCatalogStore().snapshot().mountains
        texts = mirrored_texts(entry.translations, entry.translation_drafts)
        for field in TranslatedField:
            held = getattr(entry.mountain, field.value)
            if held is not None:
                assert held == mirrored_field(held.en, texts, field)

        return entry

    def test_the_whole_lifecycle_through_the_screens_keeps_the_mirror_and_the_snapshot(
        self, peak, editor_client
    ):
        editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name=SPANISH_NAME,
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION,
            ),
        )
        entry = self.assert_mirror_and_snapshot_agree()
        assert entry.mountain.name.es == SPANISH_NAME and entry.translations == ()

        editor_client.post(PUBLISH, hidden_inputs(editor_client.get(PAGE)))
        editor_client.post(COPY, hidden_inputs(editor_client.get(PAGE)))
        editor_client.post(
            EDIT,
            edit_payload(
                editor_client,
                name="Pico Nuevo",
                summary=SPANISH_SUMMARY,
                description=SPANISH_DESCRIPTION,
            ),
        )
        entry = self.assert_mirror_and_snapshot_agree()
        assert entry.mountain.name.es == SPANISH_NAME
        assert entry.translation_drafts[0].text.name == "Pico Nuevo"

        editor_client.post(
            WITHDRAW, {**hidden_inputs(editor_client.get(WITHDRAW)), "loss_confirmed": "on"}
        )
        entry = self.assert_mirror_and_snapshot_agree()
        assert entry.translations == () and entry.mountain.name.es == "Pico Nuevo"

        editor_client.post(
            DISCARD, {**hidden_inputs(editor_client.get(DISCARD)), "loss_confirmed": "on"}
        )
        entry = self.assert_mirror_and_snapshot_agree()
        assert entry.mountain.name.es is None

    def test_a_legacy_draft_loaded_from_the_columns_opens_as_a_never_reviewed_draft(
        self, db, editor_client
    ):
        seed(name=LocalizedText(en=ENGLISH_NAME, es="Pico Legado"))

        body = main_of(editor_client.get(PAGE))

        assert "Pico Legado" in body
        assert "Draft" in body and "Needs review" in body
        assert "This text was never reviewed" in body
        assert published_row() is None

    def test_the_english_edit_form_still_works_beside_a_translation(self, peak, editor_client):
        publish()
        before = published_row()

        response = editor_client.get(f"/studio/mountains/{SLUG}/edit/")

        assert response.status_code == 200
        assert published_row().name == before.name


class TestAccessibleForm:
    def test_every_control_has_a_label_and_describes_only_ids_that_exist(self, peak, editor_client):
        body = text_of(editor_client.get(EDIT))

        for name in ("name", "summary", "description"):
            control = re.search(rf'<(?:input|textarea)[^>]*id="id_{name}"[^>]*>', body).group(0)
            assert f'<label class="field__label" for="id_{name}">' in body
            for described in re.search(r'aria-describedby="([^"]+)"', control).group(1).split():
                assert f'id="{described}"' in body
