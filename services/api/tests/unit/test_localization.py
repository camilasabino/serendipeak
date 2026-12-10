import dataclasses

import pytest

from serendipeak.catalog.geography import continent_name, countries_in_locale_order
from serendipeak.catalog.localization import (
    PUBLIC_LOCALES,
    LocalizedText,
    TextInLocale,
    UnsupportedLocale,
    in_locale,
    other_names,
    require_public_locale,
)
from tests.support.geography import continent, countries


def test_english_is_the_only_required_language():
    text = LocalizedText(en="Mountain")

    assert (text.en, text.es, text.pt) == ("Mountain", None, None)


def test_it_is_a_frozen_value():
    text = LocalizedText(en="Mountain", es="Montaña")

    with pytest.raises(dataclasses.FrozenInstanceError):
        text.en = "Hill"
    assert text == LocalizedText(en="Mountain", es="Montaña", pt=None)
    assert hash(text) == hash(LocalizedText(en="Mountain", es="Montaña"))


@pytest.mark.parametrize("locale", PUBLIC_LOCALES)
def test_the_public_locales_are_accepted(locale):
    require_public_locale(locale)


@pytest.mark.parametrize("locale", ["pt", "", "ES", "es-AR", "es ", "en_US", "fr", "\x00"])
def test_anything_else_is_an_unsupported_locale(locale):
    with pytest.raises(UnsupportedLocale) as raised:
        require_public_locale(locale)

    assert raised.value.locale == locale


def test_a_reader_gets_the_text_of_their_locale_and_is_told_so():
    text = LocalizedText(en="Mount Fuji", es="Monte Fuji", pt="Monte Fuji (pt)")

    assert in_locale(text, "es") == TextInLocale(text="Monte Fuji", locale="es")
    assert in_locale(text, "en") == TextInLocale(text="Mount Fuji", locale="en")


def test_a_missing_translation_falls_back_to_english_and_says_so():
    assert in_locale(LocalizedText(en="Denali"), "es") == TextInLocale(text="Denali", locale="en")


def test_the_english_name_is_offered_for_search_only_when_another_is_shown():
    assert other_names(LocalizedText(en="Matterhorn", es="Cervino"), "es") == ("Matterhorn",)
    assert other_names(LocalizedText(en="Aconcagua", es="Aconcagua"), "es") == ()
    assert other_names(LocalizedText(en="Denali"), "es") == ()
    assert other_names(LocalizedText(en="Matterhorn", es="Cervino"), "en") == ()


def test_english_orders_countries_as_it_always_has():
    ordered = countries_in_locale_order(countries("NP", "CN", "IN"), "en")

    assert [country.code for country in ordered] == ["CN", "IN", "NP"]


def test_spanish_orders_countries_by_their_spanish_name_folded():
    # By code point "Belice" precedes "Bélgica" ("e" < "é"); folded, "belgica" comes first.
    ordered = countries_in_locale_order(countries("BZ", "BE", "DE", "CH", "AT"), "es")

    assert [country.name.es for country in ordered] == [
        "Alemania",
        "Austria",
        "Bélgica",
        "Belice",
        "Suiza",
    ]


@pytest.mark.parametrize(
    ("code", "spanish"),
    [("SA", "América del Sur"), ("NA", "América del Norte"), ("EU", "Europa")],
)
def test_continents_are_named_by_the_reference_data_but_for_south_america(code, spanish):
    reference = continent(code).name

    named = continent_name(code, reference)

    assert in_locale(named, "es").text == spanish
    assert (named.en, named.pt) == (reference.en, reference.pt)
