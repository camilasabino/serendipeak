from datetime import UTC, datetime, timedelta
from uuid import UUID

from django.core import signing

from serendipeak.catalog.preview_claims import (
    MountainPreviewClaims,
    PreviewClaims,
    TranslationPreviewClaims,
)
from serendipeak.catalog.translations import EDITORIAL_LOCALES

PREVIEW_LIFETIME = timedelta(minutes=15)
# A token is a few hundred bytes at most; anything longer is refused before it is parsed.
MAX_TOKEN_LENGTH = 512
# Separates these tokens from every other value signed with Django's signer, whatever the key.
SALT = "serendipeak.preview-token.v1"
# The purposes share one salt and key, and the scope inside the signed payload tells them apart. A
# token written before translations could be previewed has the first scope and no locale, and
# still reads as the English-draft grant it always was.
MOUNTAIN_SCOPE = "mountain-preview"
TRANSLATION_SCOPE = "translation-preview"


class SignedPreviewTokens:
    """Stateless preview tokens: a signed mountain id, a scope, optionally a locale, and an expiry.

    The expiry is carried in the payload and judged against the instant the caller passes, rather
    than with the signer's own clock, so the lifetime is decided in one place and can be tested.
    """

    def __init__(self, key: str, lifetime: timedelta = PREVIEW_LIFETIME):
        self._key = key
        self._lifetime = lifetime

    def issue(self, mountain_id: UUID, now: datetime) -> str:
        return self._sign(
            {"mountain": str(mountain_id), "scope": MOUNTAIN_SCOPE, **self._expiry(now)}
        )

    def issue_translation(self, mountain_id: UUID, locale: str, now: datetime) -> str:
        if locale not in EDITORIAL_LOCALES:
            raise ValueError(f"{locale!r} is not an editorial locale")

        return self._sign(
            {
                "mountain": str(mountain_id),
                "scope": TRANSLATION_SCOPE,
                "locale": locale,
                **self._expiry(now),
            }
        )

    def verify(self, token: str, now: datetime) -> PreviewClaims | None:
        if not token or len(token) > MAX_TOKEN_LENGTH:
            return None

        try:
            payload = signing.loads(token, key=self._key, salt=SALT)
            if datetime.fromtimestamp(payload["expires"], UTC) <= now:
                return None

            return self._claims(payload)
        except (signing.BadSignature, KeyError, TypeError, ValueError, OverflowError):
            return None

    @staticmethod
    def _claims(payload: dict) -> PreviewClaims | None:
        mountain_id = UUID(payload["mountain"])
        scope = payload["scope"]
        # A signed payload is ours, but a field that does not belong to its scope is refused rather
        # than ignored, so a claim is never read more broadly than it was written.
        if scope == MOUNTAIN_SCOPE and "locale" not in payload:
            return MountainPreviewClaims(mountain_id)
        if scope == TRANSLATION_SCOPE and isinstance(payload.get("locale"), str):
            return TranslationPreviewClaims(mountain_id, payload["locale"])

        return None

    def _expiry(self, now: datetime) -> dict[str, int]:
        return {"expires": int((now + self._lifetime).timestamp())}

    def _sign(self, payload: dict) -> str:
        return signing.dumps(payload, key=self._key, salt=SALT, compress=False)
