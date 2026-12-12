import uuid
from datetime import UTC, datetime, timedelta

import pytest
from django.core import signing

from serendipeak.catalog.preview_claims import MountainPreviewClaims, TranslationPreviewClaims
from serendipeak.tokens.signed_preview_tokens import (
    MAX_TOKEN_LENGTH,
    MOUNTAIN_SCOPE,
    PREVIEW_LIFETIME,
    SALT,
    TRANSLATION_SCOPE,
    SignedPreviewTokens,
)

KEY = "k" * 40
NOW = datetime(2026, 11, 8, 12, 0, tzinfo=UTC)
MOUNTAIN = uuid.uuid5(uuid.NAMESPACE_URL, "draft-peak")
OTHER = uuid.uuid5(uuid.NAMESPACE_URL, "other-peak")


def tokens(key=KEY):
    return SignedPreviewTokens(key)


def test_a_token_names_the_mountain_it_was_issued_for():
    token = tokens().issue(MOUNTAIN, NOW)

    assert tokens().verify(token, NOW) == MountainPreviewClaims(MOUNTAIN)
    assert tokens().verify(token, NOW) != MountainPreviewClaims(OTHER)


def test_the_lifetime_is_fifteen_minutes():
    assert PREVIEW_LIFETIME == timedelta(minutes=15)


def test_a_token_works_until_its_expiry_and_not_at_it():
    token = tokens().issue(MOUNTAIN, NOW)

    assert tokens().verify(
        token, NOW + PREVIEW_LIFETIME - timedelta(seconds=1)
    ) == MountainPreviewClaims(MOUNTAIN)
    assert tokens().verify(token, NOW + PREVIEW_LIFETIME) is None
    assert tokens().verify(token, NOW + PREVIEW_LIFETIME + timedelta(hours=1)) is None


def test_a_token_signed_with_another_key_is_refused():
    token = tokens("z" * 40).issue(MOUNTAIN, NOW)

    assert tokens().verify(token, NOW) is None


def test_a_tampered_token_is_refused():
    token = tokens().issue(MOUNTAIN, NOW)
    tampered = token[:-1] + ("A" if token[-1] != "A" else "B")

    assert tokens().verify(tampered, NOW) is None


def test_a_payload_swapped_onto_another_mountain_is_refused():
    token = tokens().issue(MOUNTAIN, NOW)
    other = tokens().issue(OTHER, NOW)
    payload, _, _ = other.partition(":")
    _, _, signature_part = token.partition(":")

    assert tokens().verify(f"{payload}:{signature_part}", NOW) is None


def test_a_value_signed_for_another_purpose_with_the_same_key_is_refused():
    payload = {
        "mountain": str(MOUNTAIN),
        "scope": MOUNTAIN_SCOPE,
        "expires": int(NOW.timestamp()) + 600,
    }
    token = signing.dumps(payload, key=KEY, salt="something.else")

    assert tokens().verify(token, NOW) is None


def test_a_token_of_another_scope_is_refused_even_with_the_right_key_and_salt():
    payload = {"mountain": str(MOUNTAIN), "scope": "other", "expires": int(NOW.timestamp()) + 600}
    token = signing.dumps(payload, key=KEY, salt=SALT)

    assert tokens().verify(token, NOW) is None


@pytest.mark.parametrize(
    "payload",
    [
        "text",
        [],
        {},
        {"scope": MOUNTAIN_SCOPE},
        {"scope": MOUNTAIN_SCOPE, "mountain": "not-a-uuid", "expires": 4_000_000_000},
        {"scope": MOUNTAIN_SCOPE, "mountain": str(MOUNTAIN), "expires": "soon"},
        {"scope": MOUNTAIN_SCOPE, "mountain": str(MOUNTAIN), "expires": 10**30},
        {"scope": MOUNTAIN_SCOPE, "mountain": None, "expires": 4_000_000_000},
    ],
)
def test_a_validly_signed_but_malformed_payload_is_refused(payload):
    token = signing.dumps(payload, key=KEY, salt=SALT)

    assert tokens().verify(token, NOW) is None


@pytest.mark.parametrize("token", ["", "x", "a:b:c", "\x00", "💥" * 10, "e30:1abc:sig"])
def test_garbage_is_refused_without_an_error(token):
    assert tokens().verify(token, NOW) is None


def test_an_oversized_token_is_refused_before_it_is_parsed():
    assert tokens().verify("a" * (MAX_TOKEN_LENGTH + 1), NOW) is None


def test_an_issued_token_fits_well_inside_the_size_limit():
    assert len(tokens().issue(MOUNTAIN, NOW)) < MAX_TOKEN_LENGTH // 2


def test_a_token_written_before_translations_were_previewed_still_reads_as_the_english_grant():
    payload = {"mountain": str(MOUNTAIN), "scope": "mountain-preview", "expires": 4_000_000_000}
    token = signing.dumps(payload, key=KEY, salt=SALT, compress=False)

    assert tokens().verify(token, NOW) == MountainPreviewClaims(MOUNTAIN)


def test_a_translation_token_names_its_mountain_and_locale():
    token = tokens().issue_translation(MOUNTAIN, "es", NOW)

    assert tokens().verify(token, NOW) == TranslationPreviewClaims(MOUNTAIN, "es")


def test_a_translation_token_has_the_same_lifetime_as_the_english_one():
    token = tokens().issue_translation(MOUNTAIN, "es", NOW)

    assert tokens().verify(token, NOW + PREVIEW_LIFETIME - timedelta(seconds=1)) is not None
    assert tokens().verify(token, NOW + PREVIEW_LIFETIME) is None


def test_the_two_kinds_of_token_do_not_read_as_each_other():
    english = tokens().verify(tokens().issue(MOUNTAIN, NOW), NOW)
    translation = tokens().verify(tokens().issue_translation(MOUNTAIN, "es", NOW), NOW)

    assert not isinstance(english, TranslationPreviewClaims)
    assert not isinstance(translation, MountainPreviewClaims)


@pytest.mark.parametrize("locale", ["pt", "en", "ES", "", "es-AR"])
def test_a_translation_token_cannot_be_issued_for_a_locale_that_is_not_editorial(locale):
    with pytest.raises(ValueError):
        tokens().issue_translation(MOUNTAIN, locale, NOW)


@pytest.mark.parametrize(
    "extra",
    [
        {"locale": "pt"},
        {"locale": "en"},
        {"locale": None},
        {"locale": ["es"]},
        {"locale": 5},
        {},
    ],
)
def test_a_signed_translation_payload_with_a_missing_or_unsupported_locale_is_refused(extra):
    payload = {
        "mountain": str(MOUNTAIN),
        "scope": TRANSLATION_SCOPE,
        "expires": 4_000_000_000,
        **extra,
    }
    token = signing.dumps(payload, key=KEY, salt=SALT, compress=False)

    assert tokens().verify(token, NOW) is None


def test_a_signed_english_payload_that_carries_a_locale_is_refused_rather_than_widened():
    payload = {
        "mountain": str(MOUNTAIN),
        "scope": MOUNTAIN_SCOPE,
        "locale": "es",
        "expires": 4_000_000_000,
    }
    token = signing.dumps(payload, key=KEY, salt=SALT, compress=False)

    assert tokens().verify(token, NOW) is None


def test_a_translation_token_signed_with_another_key_is_refused():
    token = tokens("z" * 40).issue_translation(MOUNTAIN, "es", NOW)

    assert tokens().verify(token, NOW) is None


def test_a_translation_token_with_its_locale_swapped_is_refused():
    token = tokens().issue_translation(MOUNTAIN, "es", NOW)
    payload, _, signature_part = token.partition(":")
    other = tokens().issue(MOUNTAIN, NOW)
    other_payload, _, _ = other.partition(":")

    assert tokens().verify(f"{other_payload}:{signature_part}", NOW) is None
    assert payload != other_payload


def test_an_issued_translation_token_fits_inside_the_size_limit():
    assert len(tokens().issue_translation(MOUNTAIN, "es", NOW)) < MAX_TOKEN_LENGTH // 2
