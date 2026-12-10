import re
from collections.abc import Iterable, Mapping
from dataclasses import dataclass, replace

from serendipeak.catalog.entities import Continent, Country
from serendipeak.catalog.folding import fold
from serendipeak.catalog.localization import SOURCE_LOCALE, LocalizedText, in_locale

CONTINENT_CODES = ("AF", "AN", "AS", "EU", "NA", "OC", "SA")
COUNTRY_CODE_PATTERN = r"^[A-Z]{2}$"

_COUNTRY_CODE_REGEX = re.compile(COUNTRY_CODE_PATTERN)
# Where the product departs from the CLDR names the reference data holds: CLDR gives "Sudamérica",
# which reads unevenly beside its "América del Norte".
_SPANISH_CONTINENT_NAMES = {"SA": "América del Sur"}


def is_country_code(value: object) -> bool:
    return isinstance(value, str) and _COUNTRY_CODE_REGEX.fullmatch(value) is not None


@dataclass(frozen=True, slots=True)
class GeographyReference:
    continents: Mapping[str, Continent]
    countries: Mapping[str, Country]


def continent_name(code: str, reference: LocalizedText) -> LocalizedText:
    """The names a continent is shown by, given the ones in the reference data."""
    spanish = _SPANISH_CONTINENT_NAMES.get(code)

    return reference if spanish is None else replace(reference, es=spanish)


def countries_in_locale_order(countries: Iterable[Country], locale: str) -> tuple[Country, ...]:
    """Countries in the order a reader of locale expects. English keeps the code point order of the
    English name, then the code, as it always has; any other locale orders by its own name with
    case and accents folded, then the code, so the order never depends on a database collation."""
    if locale == SOURCE_LOCALE:
        return tuple(sorted(countries, key=lambda country: (country.name.en, country.code)))

    return tuple(
        sorted(
            countries,
            key=lambda country: (fold(in_locale(country.name, locale).text), country.code),
        )
    )
