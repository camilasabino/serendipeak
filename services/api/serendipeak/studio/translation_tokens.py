"""The tokens a translation form carries so that a change says what it was written against.

A request names the version of the records its page showed (the draft's and the published
translation's timestamps) and, when it writes or reviews text, the revision of the English it
showed. Anything absent or unreadable is refused like a change made from an older page, never an
error page.
"""

from collections.abc import Mapping
from datetime import datetime

from serendipeak.catalog.canonical_json import content_sha256
from serendipeak.catalog.translations import (
    MountainTranslationState,
    SourceText,
    TranslatedField,
    TranslationVersion,
)

DRAFT_UPDATED_AT = "seen_draft_updated_at"
PUBLISHED_AT = "seen_published_at"
SOURCE = "seen_source"


class MalformedTokens(Exception):
    """A token is missing or is not one the Studio wrote."""


def digest_name(field: TranslatedField) -> str:
    return f"seen_digest_{field.value}"


def version_tokens(
    state: MountainTranslationState, version: TranslationVersion | None = None
) -> dict[str, str]:
    """The tokens of the state's version, or of the given one when a page is drawn again for a
    request that named an older version: the new page must not vouch for records its editor has
    not seen."""
    version = state.version if version is None else version

    return {
        DRAFT_UPDATED_AT: _written(version.draft_updated_at),
        PUBLISHED_AT: _written(version.published_at),
    }


def text_tokens(
    state: MountainTranslationState, version: TranslationVersion | None = None
) -> dict[str, str]:
    """The tokens of a form that writes or reviews text: the version, the revision of the English
    and one digest of each English field, which only lets the page say which of them changed."""
    return {
        **version_tokens(state, version),
        SOURCE: state.source.revision,
        **{digest_name(field): _digest(state.source, field) for field in TranslatedField},
    }


def read_version(data: Mapping[str, str]) -> TranslationVersion:
    return TranslationVersion(
        draft_updated_at=_read(data, DRAFT_UPDATED_AT),
        published_at=_read(data, PUBLISHED_AT),
    )


def read_source(data: Mapping[str, str]) -> str:
    revision = data.get(SOURCE)
    if revision is None:
        raise MalformedTokens(SOURCE)

    return revision


def changed_english_fields(
    data: Mapping[str, str], source: SourceText
) -> tuple[TranslatedField, ...]:
    """The fields whose English differs from what the form was written against. A form without
    digests names none, and the revision alone still refuses the change."""
    return tuple(
        field
        for field in TranslatedField
        if digest_name(field) in data and data[digest_name(field)] != _digest(source, field)
    )


def _digest(source: SourceText, field: TranslatedField) -> str:
    return content_sha256(getattr(source, field.value))


def _written(moment: datetime | None) -> str:
    return "" if moment is None else moment.isoformat()


def _read(data: Mapping[str, str], name: str) -> datetime | None:
    value = data.get(name)
    if value is None:
        raise MalformedTokens(name)
    if value == "":
        return None
    try:
        moment = datetime.fromisoformat(value)
    except ValueError:
        raise MalformedTokens(name) from None
    if moment.tzinfo is None:
        raise MalformedTokens(name)

    return moment
