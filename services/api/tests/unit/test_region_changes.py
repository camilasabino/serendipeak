import pytest

from serendipeak.catalog.region_changes import (
    MountainRegionUpdate,
    MountainRegionViolation,
    NewMountainRegion,
    new_region_violations,
    normalized_new_region,
    normalized_region_update,
    region_update_violations,
)

V = MountainRegionViolation


def new(slug="andes", en="Andes", wikidata_id=None):
    return NewMountainRegion(slug=slug, english_name=en, wikidata_id=wikidata_id)


def test_a_valid_region_has_no_violations():
    region = new(wikidata_id="Q5456")

    assert new_region_violations(region) == ()


@pytest.mark.parametrize("slug", ["", "Andes", "two words", "-andes", "andes-", "a--b", "ándes"])
def test_a_slug_that_breaks_the_slug_rule_is_a_violation(slug):
    assert new_region_violations(new(slug=slug)) == (V.SLUG_INVALID,)


def test_a_blank_english_name_is_reported():
    assert new_region_violations(new(en="")) == (V.NAME_EN_BLANK,)
    assert new_region_violations(new()) == ()


def test_no_write_contract_carries_a_translation():
    region = new()
    update = MountainRegionUpdate(english_name="Andes")

    for contract in (region, update):
        assert not any(hasattr(contract, name) for name in ("name", "name_es", "name_pt"))
        assert not hasattr(contract, "translations")


@pytest.mark.parametrize("wikidata_id", ["", "q5456", "Q0", "Q", "Q05456", "P31", " Q1"])
def test_a_malformed_wikidata_id_is_a_violation(wikidata_id):
    assert new_region_violations(new(wikidata_id=wikidata_id)) == (V.WIKIDATA_ID_INVALID,)


def test_violations_are_collected_not_short_circuited():
    assert new_region_violations(new(slug="Bad Slug", en="", wikidata_id="x")) == (
        V.SLUG_INVALID,
        V.NAME_EN_BLANK,
        V.WIKIDATA_ID_INVALID,
    )


def test_the_english_name_is_trimmed_so_whitespace_only_text_is_blank():
    assert normalized_new_region(new(en="  Andes ")).english_name == "Andes"
    assert new_region_violations(normalized_new_region(new(en="  "))) == (V.NAME_EN_BLANK,)


def test_an_update_is_judged_on_the_english_name_and_wikidata_only():
    update = MountainRegionUpdate(english_name=" ", wikidata_id="nope")

    assert region_update_violations(normalized_region_update(update)) == (
        V.NAME_EN_BLANK,
        V.WIKIDATA_ID_INVALID,
    )
    assert not hasattr(update, "slug")
    assert not hasattr(update, "parent_id")
