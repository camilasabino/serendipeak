import json
import logging
import re

import pytest
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.urls import reverse

from serendipeak.persistence.models import MountainRegionRecord, MountainRegionTranslationRecord
from serendipeak.studio.region_translation_usage import usage_examples
from tests.studio.region_support import messages_of, region_of, seed
from tests.studio.support import text_of
from tests.support.region_taxonomy import region

LOGGER = "serendipeak.security"


def url(name, slug="andes"):
    return reverse(f"studio:{name}", kwargs={"slug": slug})


PAGE, EDIT, REVIEW, REMOVE = (
    url("region_translation"),
    url("region_translation_edit"),
    url("region_translation_review"),
    url("region_translation_remove"),
)


def tokens(response):
    body = text_of(response)

    found = {
        name: re.search(rf'name="{name}" value="([^"]*)"', body)
        for name in ("seen_revision", "seen_english_name")
    }

    return {name: match.group(1) for name, match in found.items() if match}


def stored(slug="andes", locale="es"):
    row = MountainRegionTranslationRecord.objects.filter(region__slug=slug, locale=locale).first()

    return None if row is None else (row.name, row.name_source, row.article)


def column(slug="andes"):
    return region_of(slug).name_es


def rename_english(name, slug="andes"):
    MountainRegionRecord.objects.filter(slug=slug).update(name_en=name)


def errors_of(response):
    return text_of(response).split('class="error-summary__list"')[1].split("</ul>")[0]


@pytest.fixture
def andes(db):
    seed([region("andes", "Andes")])


@pytest.fixture
def translated(db):
    seed([region("andes", "Andes", es="Los Andes", pt="Os Andes")])
    MountainRegionTranslationRecord.objects.filter(region__slug="andes", locale="es").update(
        article="los"
    )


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


class TestRead:
    def test_a_viewer_reads_the_saved_state_without_any_form_or_action(
        self, translated, viewer_client
    ):
        body = text_of(viewer_client.get(PAGE))

        assert '<span lang="es">Los Andes</span>' in body
        assert "<form" not in body.split("<main")[1]
        assert "Edit" not in body.split("<main")[1].split("</header>")[0]
        assert "Remove the Spanish name" not in body
        assert "Up to date" in body

    def test_an_editor_is_offered_the_actions(self, translated, editor_client):
        body = text_of(editor_client.get(PAGE))

        assert f'href="{EDIT}"' in body
        assert f'href="{REMOVE}"' in body

    def test_a_region_without_a_name_says_what_readers_get(self, andes, editor_client):
        body = text_of(editor_client.get(PAGE))

        assert "Not translated" in body
        assert "readers get “Andes”" in body
        assert "Add the Spanish name" in body

    def test_the_page_reads_the_translation_record_not_the_mirror_column(
        self, andes, viewer_client
    ):
        MountainRegionRecord.objects.filter(slug="andes").update(name_es="Solo la columna")

        body = text_of(viewer_client.get(PAGE))

        assert "Solo la columna" not in body
        assert "Not translated" in body

    def test_the_example_sentences_follow_the_saved_article(self, translated, viewer_client):
        body = text_of(viewer_client.get(PAGE))

        assert "Ir a los Los Andes" in body
        assert "Volver de los Los Andes" in body
        assert "Estar en los Los Andes" in body

    def test_an_unknown_region_is_a_404(self, andes, viewer_client):
        assert viewer_client.get(url("region_translation", "no-such")).status_code == 404

    @pytest.mark.parametrize("locale", ["pt", "en", "fr"])
    def test_only_spanish_has_a_page(self, andes, editor_client, locale):
        for suffix in ("", "edit/", "review/", "remove/"):
            path = f"/studio/regions/andes/translations/{locale}/{suffix}"

            assert editor_client.get(path).status_code == 404
            assert editor_client.post(path, {}).status_code == 404

    def test_the_review_state_is_shown_with_the_english_before_and_after(
        self, translated, viewer_client
    ):
        rename_english("The Andes")

        body = text_of(viewer_client.get(PAGE))

        assert "Needs review" in body
        assert body.index("English when this was reviewed") < body.index("English now")
        assert 'lang="en">Andes</p>' in body and 'lang="en">The Andes</p>' in body

    def test_a_name_never_reviewed_says_so(self, translated, viewer_client):
        MountainRegionTranslationRecord.objects.filter(region__slug="andes").update(
            name_source=None
        )

        body = text_of(viewer_client.get(PAGE))

        assert "never reviewed against the English name" in body
        assert "Never reviewed against the English." in body

    def test_a_read_costs_a_fixed_number_of_statements(self, translated, viewer_client):
        with CaptureQueriesContext(connection) as captured:
            viewer_client.get(PAGE)

        translation_reads = [q for q in captured if "mountain_region_translation" in q["sql"]]
        # Session, user, the taxonomy and one read of the translation.
        assert (len(captured), len(translation_reads)) == (4, 1)


class TestSave:
    def test_the_form_holds_the_saved_values_and_the_tokens(self, translated, editor_client):
        response = editor_client.get(EDIT)
        body = text_of(response)

        assert 'value="Los Andes"' in body
        assert 'name="article" value="los" id="id_article_3" checked' in body or (
            'value="los"' in body and "checked" in body
        )
        assert "data-unsaved-guard" in body
        assert set(tokens(response)) == {"seen_revision", "seen_english_name"}
        assert tokens(response)["seen_english_name"] == "Andes"
        assert "English name (source, read-only)" in body

    def test_a_new_name_is_saved_reviewed_against_the_english_shown_and_mirrored(
        self, andes, editor_client, events
    ):
        response = editor_client.post(
            EDIT,
            {**tokens(editor_client.get(EDIT)), "name": "  Los Andes ", "article": "los"},
            follow=True,
        )

        assert stored() == ("Los Andes", "Andes", "los")
        assert column() == "Los Andes"
        assert messages_of(response) == [
            "The Spanish name of Andes was saved. Readers of Spanish see it now."
        ]
        assert response.redirect_chain == [(PAGE, 302)]
        [(event, fields)] = events()
        assert event == "region_translation_changed"
        assert set(fields) == {"user_id", "role", "slug", "locale", "action"}
        assert (fields["slug"], fields["locale"], fields["action"]) == ("andes", "es", "saved")

    def test_the_log_never_carries_the_text(self, andes, editor_client, events):
        editor_client.post(
            EDIT, {**tokens(editor_client.get(EDIT)), "name": "Nombre secreto", "article": ""}
        )

        assert "secreto" not in json.dumps(events(), default=str).lower()

    def test_saving_only_the_article_approves_nothing(self, translated, editor_client):
        rename_english("The Andes")
        form = tokens(editor_client.get(EDIT))

        editor_client.post(EDIT, {**form, "name": "Los Andes", "article": "las"})

        assert stored() == ("Los Andes", "Andes", "las")

    def test_a_blank_name_is_refused_with_the_error_summary_and_nothing_is_saved(
        self, translated, editor_client
    ):
        response = editor_client.post(
            EDIT, {**tokens(editor_client.get(EDIT)), "name": "   ", "article": ""}
        )

        assert response.status_code == 200
        assert "Enter the Spanish name" in errors_of(response)
        assert 'href="#id_name"' in errors_of(response)
        assert "data-unsaved-on-load" in text_of(response)
        assert stored() == ("Los Andes", "Andes", "los")

    def test_an_unknown_article_is_refused(self, translated, editor_client):
        response = editor_client.post(
            EDIT, {**tokens(editor_client.get(EDIT)), "name": "Los Andes", "article": "unos"}
        )

        assert response.status_code == 200
        assert "article" in errors_of(response)
        assert stored()[2] == "los"

    def test_missing_tokens_are_refused(self, translated, editor_client):
        response = editor_client.post(EDIT, {"name": "Otro", "article": ""})

        assert response.status_code == 200
        assert stored() == ("Los Andes", "Andes", "los")


class TestArticleIsChosenAgain:
    def test_changing_the_name_beside_an_old_article_asks_for_a_choice(
        self, translated, editor_client
    ):
        form = tokens(editor_client.get(EDIT))

        response = editor_client.post(EDIT, {**form, "name": "Andes Centrales", "article": "los"})

        body = text_of(response)
        assert response.status_code == 200
        assert "belonged to the old one" in errors_of(response)
        assert 'name="article_decision" value="explicit"' in body
        assert "checked" not in body.split('name="article"')[1].split("</fieldset>")[0]
        assert stored() == ("Los Andes", "Andes", "los")

    def test_the_same_article_is_accepted_once_it_is_chosen_on_purpose(
        self, translated, editor_client
    ):
        form = tokens(editor_client.get(EDIT))

        editor_client.post(
            EDIT,
            {
                **form,
                "name": "Andes Centrales",
                "article": "los",
                "article_decision": "explicit",
            },
        )

        assert stored() == ("Andes Centrales", "Andes", "los")

    def test_no_article_is_an_explicit_clearing(self, translated, editor_client):
        form = tokens(editor_client.get(EDIT))

        editor_client.post(
            EDIT,
            {
                **form,
                "name": "Andes Centrales",
                "article": "",
                "article_decision": "explicit",
            },
        )

        assert stored() == ("Andes Centrales", "Andes", None)

    def test_a_decision_without_a_choice_is_refused(self, translated, editor_client):
        form = tokens(editor_client.get(EDIT))

        response = editor_client.post(
            EDIT, {**form, "name": "Andes Centrales", "article_decision": "explicit"}
        )

        assert "Choose an article" in errors_of(response)
        assert stored() == ("Los Andes", "Andes", "los")

    def test_a_name_without_an_old_article_needs_no_extra_choice(self, andes, editor_client):
        form = tokens(editor_client.get(EDIT))

        editor_client.post(EDIT, {**form, "name": "Los Andes", "article": ""})

        assert stored() == ("Los Andes", "Andes", None)


class TestConflicts:
    def test_a_translation_saved_meanwhile_is_not_overwritten_and_the_text_is_kept(
        self, translated, editor_client
    ):
        form = tokens(editor_client.get(EDIT))
        editor_client.post(
            EDIT,
            {**form, "name": "Los Andes Nuevos", "article": "los", "article_decision": "explicit"},
        )

        response = editor_client.post(
            EDIT, {**form, "name": "Mi versión", "article": "las", "article_decision": "explicit"}
        )

        body = text_of(response)
        assert response.status_code == 200
        assert stored() == ("Los Andes Nuevos", "Andes", "los")
        assert "Your Spanish name was not saved" in body
        assert "Mi versión" in body and "What you wrote" in body
        assert "Los Andes Nuevos" in body and "Saved now" in body
        assert (
            "<form"
            not in body.split("<main")[1]
            .split("Reload the saved version")[0]
            .replace('<form method="post" action="/studio/logout/"', "")
            or "seen_revision" not in body
        )

    def test_the_conflict_page_offers_no_token_and_no_overwrite(self, translated, editor_client):
        form = tokens(editor_client.get(EDIT))
        editor_client.post(
            EDIT, {**form, "name": "Otro", "article": "", "article_decision": "explicit"}
        )

        response = editor_client.post(
            EDIT, {**form, "name": "Mi versión", "article": "", "article_decision": "explicit"}
        )

        body = text_of(response)
        assert 'name="seen_revision"' not in body
        assert 'name="seen_english_name"' not in body
        assert "Save the Spanish name" not in body
        assert f'href="{EDIT}"' in body

    def test_a_stale_form_with_a_field_error_is_still_a_conflict(self, translated, editor_client):
        form = tokens(editor_client.get(EDIT))
        editor_client.post(
            EDIT, {**form, "name": "Otro", "article": "", "article_decision": "explicit"}
        )

        response = editor_client.post(EDIT, {**form, "name": "", "article": "los"})

        body = text_of(response)
        assert "Your Spanish name was not saved" in body
        assert 'name="seen_revision"' not in body
        assert stored()[0] == "Otro"

    def test_a_change_of_the_english_shows_it_beside_the_preserved_text_and_a_fresh_token(
        self, andes, editor_client
    ):
        form = tokens(editor_client.get(EDIT))
        rename_english("Andes Range")

        response = editor_client.post(EDIT, {**form, "name": "Los Andes", "article": ""})

        body = text_of(response)
        assert response.status_code == 200
        assert stored() is None
        assert "The English name changed while you were editing" in body
        assert 'It was “<span lang="en">Andes</span>” when you opened the page' in body
        assert 'value="Los Andes"' in body
        assert tokens(response)["seen_english_name"] == "Andes Range"

    def test_saving_again_records_the_english_that_was_displayed(self, andes, editor_client):
        form = tokens(editor_client.get(EDIT))
        rename_english("Andes Range")
        refused = editor_client.post(EDIT, {**form, "name": "Los Andes", "article": ""})

        editor_client.post(EDIT, {**tokens(refused), "name": "Los Andes", "article": ""})

        assert stored() == ("Los Andes", "Andes Range", None)

    def test_a_refreshed_english_token_never_bypasses_a_concurrent_translation_change(
        self, andes, editor_client
    ):
        form = tokens(editor_client.get(EDIT))
        rename_english("Andes Range")
        refused = editor_client.post(EDIT, {**form, "name": "Los Andes", "article": ""})
        other = tokens(editor_client.get(EDIT))
        editor_client.post(EDIT, {**other, "name": "Otro nombre", "article": ""})

        response = editor_client.post(EDIT, {**tokens(refused), "name": "Los Andes", "article": ""})

        assert stored() == ("Otro nombre", "Andes Range", None)
        assert "Your Spanish name was not saved" in text_of(response)

    def test_both_sources_changed_is_a_translation_conflict(self, translated, editor_client):
        form = tokens(editor_client.get(EDIT))
        rename_english("The Andes")
        editor_client.post(
            EDIT,
            {
                **tokens(editor_client.get(EDIT)),
                "name": "Nuevo",
                "article": "",
                "article_decision": "explicit",
            },
        )

        response = editor_client.post(EDIT, {**form, "name": "Viejo", "article": "los"})

        assert "Your Spanish name was not saved" in text_of(response)
        assert stored()[0] == "Nuevo"


class TestSiblingNames:
    @pytest.fixture
    def siblings(self, db):
        seed(
            [
                region("andes", "Andes"),
                region("blanca", "Blanca", parent="andes", es="Sierra Blanca"),
                region("negra", "Negra", parent="andes"),
            ]
        )

    def test_a_translated_name_a_sibling_already_serves_is_refused(self, siblings, editor_client):
        path = url("region_translation_edit", "negra")
        form = tokens(editor_client.get(path))

        response = editor_client.post(path, {**form, "name": "sierra blanca", "article": ""})

        assert response.status_code == 200
        assert "the Spanish name of “Blanca”" in errors_of(response)
        assert stored("negra") is None

    def test_a_translated_name_equal_to_a_sibling_english_fallback_is_refused(
        self, siblings, editor_client
    ):
        path = url("region_translation_edit", "blanca")
        form = tokens(editor_client.get(path))

        response = editor_client.post(path, {**form, "name": "Negra", "article": ""})

        assert "the English name of “Negra”, which has no Spanish name" in errors_of(response)
        assert stored("blanca")[0] == "Sierra Blanca"


class TestReview:
    def test_a_review_records_the_english_and_keeps_the_name_and_article(
        self, translated, editor_client, events
    ):
        rename_english("The Andes")
        form = tokens(editor_client.get(PAGE))

        response = editor_client.post(REVIEW, form, follow=True)

        assert stored() == ("Los Andes", "The Andes", "los")
        assert messages_of(response) == ["The Spanish name of The Andes was marked as reviewed."]
        assert events()[-1][1]["action"] == "reviewed"

    def test_a_review_from_a_stale_page_is_refused(self, translated, editor_client):
        rename_english("The Andes")
        form = tokens(editor_client.get(PAGE))
        rename_english("Andean Range")

        response = editor_client.post(REVIEW, form, follow=True)

        assert stored() == ("Los Andes", "Andes", "los")
        assert "English name of Andean Range changed" in messages_of(response)[0]

    def test_a_review_after_the_translation_changed_is_refused(self, translated, editor_client):
        rename_english("The Andes")
        form = tokens(editor_client.get(PAGE))
        MountainRegionTranslationRecord.objects.filter(region__slug="andes", locale="es").update(
            name="Otro"
        )

        response = editor_client.post(REVIEW, form, follow=True)

        assert stored()[1] == "Andes"
        assert "changed after you opened the page" in messages_of(response)[0]

    def test_there_is_nothing_to_review_without_a_name(self, andes, editor_client):
        form = tokens(editor_client.get(EDIT))

        response = editor_client.post(REVIEW, form, follow=True)

        assert "has no Spanish name" in messages_of(response)[0]

    def test_the_review_form_is_held_back_while_the_form_has_edits(self, translated, editor_client):
        rename_english("The Andes")

        body = text_of(editor_client.get(EDIT))

        assert "data-saved-only>Mark as reviewed" in body
        assert "data-when-unsaved" in body


class TestRemove:
    def test_the_confirmation_says_what_happens_and_what_stays(self, translated, editor_client):
        body = text_of(editor_client.get(REMOVE))

        assert "Remove the Spanish name of Andes?" in body
        assert 'Readers of Spanish get the English name “<span lang="en">Andes</span>”' in body
        assert "Portuguese data and the English name are not touched" in body
        assert "refused if the English name would then match a sibling" in body

    def test_removing_deletes_the_row_and_the_column_and_leaves_portuguese(
        self, translated, editor_client, events
    ):
        form = {"seen_revision": tokens(editor_client.get(REMOVE))["seen_revision"]}

        response = editor_client.post(REMOVE, form, follow=True)

        assert stored() is None
        assert column() is None
        assert stored(locale="pt") == ("Os Andes", "Andes", None)
        assert region_of("andes").name_pt == "Os Andes"
        assert "Readers of Spanish now get the English name." in messages_of(response)[0]
        assert events()[-1][1]["action"] == "removed"

    def test_a_removal_from_a_stale_page_is_refused(self, translated, editor_client):
        form = {"seen_revision": tokens(editor_client.get(REMOVE))["seen_revision"]}
        MountainRegionTranslationRecord.objects.filter(region__slug="andes", locale="es").update(
            article="las"
        )

        response = editor_client.post(REMOVE, form, follow=True)

        assert stored() == ("Los Andes", "Andes", "las")
        assert "changed after you opened the page" in messages_of(response)[0]

    def test_a_removal_that_would_clash_is_refused_and_explained(self, db, editor_client):
        seed(
            [
                region("andes", "Andes"),
                region("blanca", "Blanca", parent="andes", es="Cordillera"),
                region("cordillera", "Cordillera", parent="andes", es="Otra"),
            ]
        )
        MountainRegionTranslationRecord.objects.filter(region__slug="cordillera").update(
            name="Blanca X"
        )
        MountainRegionTranslationRecord.objects.filter(region__slug="blanca").update(
            name="Cordillera"
        )
        path = url("region_translation_remove", "cordillera")
        form = {"seen_revision": tokens(editor_client.get(path))["seen_revision"]}

        response = editor_client.post(path, form)

        assert response.status_code == 200
        assert "The Spanish name was not removed" in text_of(response)
        assert "the Spanish name of “Blanca”" in text_of(response)
        assert stored("cordillera")[0] == "Blanca X"

    def test_a_region_without_a_name_has_nothing_to_remove(self, andes, editor_client):
        response = editor_client.get(REMOVE, follow=True)

        assert response.redirect_chain == [(PAGE, 302)]
        assert "has no Spanish name" in messages_of(response)[0]


class TestUsageExamples:
    @pytest.mark.parametrize(
        ("name", "article", "expected"),
        [
            ("Andes", "los", ("Ir a los Andes", "Volver de los Andes", "Estar en los Andes")),
            ("Himalaya", "el", ("Ir al Himalaya", "Volver del Himalaya", "Estar en el Himalaya")),
            ("Patagonia", None, ("Ir a Patagonia", "Volver de Patagonia", "Estar en Patagonia")),
            (
                "Antártida",
                "la",
                ("Ir a la Antártida", "Volver de la Antártida", "Estar en la Antártida"),
            ),
        ],
    )
    def test_the_article_is_placed_and_contracted(self, name, article, expected):
        assert usage_examples(name, article) == expected

    @pytest.mark.parametrize(
        "name", ["Montañas Rwenzori", "Cordillera Blanca", "Montes Escandinavos"]
    )
    def test_a_name_that_opens_with_a_generic_noun_is_not_repeated_by_the_sentence(self, name):
        sentences = usage_examples(name, "las")

        assert all(sentence.count(name.split()[0]) == 1 for sentence in sentences)
        assert sentences[0] == f"Ir a las {name}"

    def test_an_unknown_article_is_refused(self):
        with pytest.raises(ValueError):
            usage_examples("Andes", "unos")


class TestRegionDetail:
    def test_the_detail_reads_the_translation_state_and_links_to_it(
        self, translated, viewer_client
    ):
        body = text_of(viewer_client.get(reverse("studio:region_detail", args=["andes"])))

        assert '<span lang="es">Los Andes</span>' in body
        assert f'href="{PAGE}"' in body
        assert "View the Spanish name" in body
        assert "Os Andes" not in body

    def test_a_column_without_a_row_is_not_shown_as_a_translation(self, andes, viewer_client):
        MountainRegionRecord.objects.filter(slug="andes").update(name_es="Solo la columna")

        body = text_of(viewer_client.get(reverse("studio:region_detail", args=["andes"])))

        assert "Solo la columna" not in body
        assert "None: readers of Spanish get the English name" in body
