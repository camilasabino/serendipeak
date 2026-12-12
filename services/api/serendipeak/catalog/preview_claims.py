"""What a preview token says its holder may read.

A token is a capability for one purpose, never a general pass: a grant to read a mountain's English
draft says nothing about its translations, and the other way round. Each use case accepts only the
claims of its own purpose, so a token cannot be taken to another endpoint.
"""

from dataclasses import dataclass
from uuid import UUID

from serendipeak.catalog.translations import EDITORIAL_LOCALES


@dataclass(frozen=True, slots=True)
class MountainPreviewClaims:
    """The right to read the English draft of one mountain."""

    mountain_id: UUID


@dataclass(frozen=True, slots=True)
class TranslationPreviewClaims:
    """The right to read the saved draft of one mountain's translation in one locale."""

    mountain_id: UUID
    locale: str

    def __post_init__(self):
        if self.locale not in EDITORIAL_LOCALES:
            raise ValueError(f"{self.locale!r} is not an editorial locale")


PreviewClaims = MountainPreviewClaims | TranslationPreviewClaims
