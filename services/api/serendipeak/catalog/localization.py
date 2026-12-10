"""The languages the catalog is read in.

English is the source language: every name and text exists in it first. A public reader asks for
one locale and gets, for each text, the published one of that locale or, failing it, the English.
Which locale a text was actually given in travels with it, so a reader is never told that English
is Spanish.
"""

from dataclasses import dataclass

from serendipeak.errors import ApplicationError

SOURCE_LOCALE = "en"
# The locales a public read can ask for. Portuguese texts are stored but never offered.
PUBLIC_LOCALES = ("en", "es")


@dataclass(frozen=True, slots=True)
class LocalizedText:
    en: str
    es: str | None = None
    pt: str | None = None


@dataclass(frozen=True, slots=True)
class TextInLocale:
    text: str
    locale: str


class UnsupportedLocale(ApplicationError):
    def __init__(self, locale: str):
        super().__init__(f"{locale!r} is not one of the public locales {', '.join(PUBLIC_LOCALES)}")
        self.locale = locale


def require_public_locale(locale: str) -> None:
    """Raises UnsupportedLocale unless locale is exactly one of PUBLIC_LOCALES."""
    if locale not in PUBLIC_LOCALES:
        raise UnsupportedLocale(locale)


def in_locale(text: LocalizedText, locale: str) -> TextInLocale:
    """The text a reader of locale is given: the one written for that locale, else the English."""
    translated = None if locale == SOURCE_LOCALE else getattr(text, locale, None)
    if translated is None:
        return TextInLocale(text=text.en, locale=SOURCE_LOCALE)

    return TextInLocale(text=translated, locale=locale)


def other_names(name: LocalizedText, locale: str) -> tuple[str, ...]:
    """The names a reader of locale can also find something by: the English one, when the name
    they are shown differs from it."""
    shown = in_locale(name, locale)

    return () if shown.text == name.en else (name.en,)
