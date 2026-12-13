"""The translation worksheets: CSV files that lay a locale's translations out for editing.

A mountain worksheet has one row per mountain and translatable field (name, summary,
description) that has English or a stored translation. The editor reads English, the draft and
the published translation, and writes into two columns only: translation and clear. Every other
column is informational and ignored when the file is read back, except the identity and version
columns, which say which records the editor was looking at.

A row says, for its field:

- translation and clear empty: nothing, whatever the draft holds. A blank never deletes.
- translation set: the draft's text for the field becomes this.
- clear set (the mark yes) and translation empty: the draft's text for the field is removed.
- both set: an error.

The English column carries the English the editor translated from. Reading the file back records
it as what the text was reviewed against, so text written against English that has since changed
shows as needing review. It is what the file says, not an authenticated history of the English.

A text cell that starts with a character a spreadsheet would run as a formula, or with an
apostrophe, is written with one apostrophe in front, and one leading apostrophe is removed when
a cell is read. The text itself is never altered.

The region worksheet is a read-only reference: a region name has no draft to write into.
"""

import csv
import io
from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from enum import StrEnum
from uuid import UUID

from serendipeak.catalog.description import normalize_description
from serendipeak.catalog.translation_coverage import (
    MountainTranslationCoverage,
    RegionTranslationCoverage,
    text_needing_review,
)
from serendipeak.catalog.translations import (
    MountainTranslationText,
    SourceText,
    TranslatedField,
    TranslationVersion,
    require_editorial_locale,
)
from serendipeak.errors import ApplicationError

MOUNTAIN_WORKSHEET_SCHEMA = "serendipeak/mountain-translation-worksheet/1"
REGION_WORKSHEET_SCHEMA = "serendipeak/region-translation-worksheet/1"

# A catalog of a hundred mountains has three hundred rows; the limit leaves room to grow and
# keeps a wrong file from being read whole.
MAX_WORKSHEET_ROWS = 3000
MAX_WORKSHEET_BYTES = 8 * 1024 * 1024
CLEAR_MARK = "yes"

# The editor's own columns come first.
MOUNTAIN_COLUMNS = (
    "slug",
    "field",
    "english",
    "translation",
    "clear",
    "draft",
    "published",
    "draft_review",
    "published_review",
    "draft_source",
    "published_source",
    "mountain_status",
    "mountain_id",
    "locale",
    "schema",
    "draft_updated_at",
    "published_at",
)
EDITABLE_COLUMNS = ("translation", "clear")
REGION_COLUMNS = (
    "slug",
    "path",
    "english",
    "translation",
    "article",
    "review",
    "translation_source",
    "published_mountains",
    "required",
    "region_id",
    "locale",
    "schema",
)

_FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")
_ESCAPE = "'"
_REGION_REFUSAL = (
    "a region worksheet is a reference and cannot be imported: edit region names in the Studio"
)


class InvalidWorksheet(ApplicationError):
    """The file cannot be read as a worksheet at all, whatever its rows hold."""


class IssueKind(StrEnum):
    INVALID = "invalid"
    CONFLICT = "conflict"
    # Worth reading and never a reason to refuse.
    NOTE = "note"


@dataclass(frozen=True, slots=True)
class WorksheetIssue:
    """One thing found in a worksheet, named by its row in a spreadsheet (the header is row 1)."""

    kind: IssueKind
    code: str
    detail: str
    row: int | None = None
    slug: str | None = None
    field: TranslatedField | None = None


@dataclass(frozen=True, slots=True)
class WorksheetRow:
    number: int
    mountain_id: UUID
    slug: str
    field: TranslatedField
    # The English the translator worked from; None when the field had none.
    english: str | None
    translation: str | None
    clear: bool
    # The records of the mountain as the file was written.
    version: TranslationVersion

    @property
    def has_edit(self) -> bool:
        return self.translation is not None or self.clear


@dataclass(frozen=True, slots=True)
class MountainWorksheet:
    """A worksheet as read. Rows with problems are only in issues, so a file with any issue is
    refused whole."""

    locale: str | None
    total_rows: int
    rows: tuple[WorksheetRow, ...]
    issues: tuple[WorksheetIssue, ...]


def to_cell(text: str | None) -> str:
    """A text as a cell: spreadsheets would run a leading = + - @ tab or carriage return as a
    formula, so such a text, and one that starts with the escape itself, gets one apostrophe."""
    if text is None:
        return ""
    if text.startswith(_FORMULA_STARTS) or text.startswith(_ESCAPE):
        return _ESCAPE + text

    return text


def from_cell(cell: str) -> str | None:
    """The text of a cell written by to_cell; None for an empty cell."""
    if cell == "":
        return None

    return cell.removeprefix(_ESCAPE)


def render_mountain_worksheet(
    coverages: Iterable[MountainTranslationCoverage], locale: str
) -> tuple[str, int]:
    """The worksheet of the mountains, in the order given, and its number of rows."""
    rows = [row for coverage in coverages for row in _mountain_rows(coverage, locale)]

    return _render(MOUNTAIN_COLUMNS, rows), len(rows)


def render_region_worksheet(
    regions: Iterable[RegionTranslationCoverage], locale: str, required: frozenset[UUID]
) -> tuple[str, int]:
    """The reference sheet of the regions, in the order given, and its number of rows."""
    items = tuple(regions)
    by_id = {region.region_id: region for region in items}
    rows = [_region_row(region, by_id, locale, required) for region in items]

    return _render(REGION_COLUMNS, rows), len(rows)


def _render(columns: tuple[str, ...], rows: list[dict[str, str]]) -> str:
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(columns)
    writer.writerows([row[column] for column in columns] for row in rows)

    return out.getvalue()


def _instant(moment: datetime | None) -> str:
    return "" if moment is None else moment.astimezone(UTC).isoformat()


def _review(text: MountainTranslationText | None, source: SourceText, field: TranslatedField):
    """Whether a stored text is current against the English, for a reader: informational."""
    if text is None or getattr(text, field.value) is None:
        return ""
    if getattr(source, field.value) is None:
        return "without-english"
    if field in text_needing_review(text, source):
        return "needs-review"

    return "current"


def _mountain_rows(coverage: MountainTranslationCoverage, locale: str) -> list[dict[str, str]]:
    state = coverage.state
    draft = None if state.draft is None else state.draft.text
    published = None if state.published is None else state.published.text
    version = state.version
    rows = []
    for field in TranslatedField:
        name = field.value
        english = getattr(state.source, name)
        texts = [None if text is None else getattr(text, name) for text in (draft, published)]
        if english is None and all(text is None for text in texts):
            continue
        rows.append(
            {
                "slug": coverage.slug,
                "field": name,
                "english": to_cell(english),
                "translation": "",
                "clear": "",
                "draft": to_cell(texts[0]),
                "published": to_cell(texts[1]),
                "draft_review": _review(draft, state.source, field),
                "published_review": _review(published, state.source, field),
                "draft_source": to_cell(
                    None if draft is None else getattr(draft, f"{name}_source")
                ),
                "published_source": to_cell(
                    None if published is None else getattr(published, f"{name}_source")
                ),
                "mountain_status": coverage.mountain_status.value,
                "mountain_id": str(state.mountain_id),
                "locale": locale,
                "schema": MOUNTAIN_WORKSHEET_SCHEMA,
                "draft_updated_at": _instant(version.draft_updated_at),
                "published_at": _instant(version.published_at),
            }
        )

    return rows


def _region_row(
    region: RegionTranslationCoverage,
    by_id: Mapping[UUID, RegionTranslationCoverage],
    locale: str,
    required: frozenset[UUID],
) -> dict[str, str]:
    translation = region.state.translation
    review = ""
    if translation is not None:
        review = "needs-review" if region.needs_review else "current"

    return {
        "slug": region.slug,
        "path": to_cell(_region_path(region, by_id)),
        "english": to_cell(region.state.english_name),
        "translation": to_cell(None if translation is None else translation.name),
        "article": "" if translation is None else (translation.article or ""),
        "review": review,
        "translation_source": to_cell(None if translation is None else translation.name_source),
        "published_mountains": str(region.public_mountains),
        "required": "yes" if region.region_id in required else "",
        "region_id": str(region.region_id),
        "locale": locale,
        "schema": REGION_WORKSHEET_SCHEMA,
    }


def _region_path(region: RegionTranslationCoverage, by_id) -> str:
    """The English names from the root down to the region, so a repeated name is told apart by
    where it sits. A parent outside the read, or a cycle, ends the climb."""
    names = []
    seen: set[UUID] = set()
    current: RegionTranslationCoverage | None = region
    while current is not None and current.region_id not in seen:
        seen.add(current.region_id)
        names.append(current.state.english_name)
        current = None if current.parent_id is None else by_id.get(current.parent_id)

    return " > ".join(reversed(names))


def parse_mountain_worksheet(text: str) -> MountainWorksheet:
    """Read a mountain worksheet.

    Raises InvalidWorksheet for a file that is not one: not CSV, with other columns than the
    schema's, of another schema or several locales, or too long. A problem in a row is an issue
    of the result instead, and every row is read so that all of them are reported.
    """
    header, records = _records(text)
    _require_columns(header)
    numbered = [
        (number, record)
        for number, record in enumerate(records, start=2)
        if any(cell.strip() for cell in record)
    ]
    issues: list[WorksheetIssue] = []
    readable: list[tuple[int, dict[str, str]]] = []
    for number, record in numbered:
        if len(record) == len(header):
            readable.append((number, dict(zip(header, record, strict=True))))
        else:
            issues.append(
                WorksheetIssue(
                    IssueKind.INVALID,
                    "malformed-row",
                    f"the row has {len(record)} cells and the header {len(header)}",
                    number,
                )
            )
    _require_schema(readable)
    locale = _require_locale(readable)

    rows: list[WorksheetRow] = []
    for number, cells in readable:
        row, row_issues = _parse_row(number, cells)
        issues.extend(row_issues)
        if row is not None:
            rows.append(row)
    rows, consistency = _consistent_rows(rows)
    issues.extend(consistency)

    return MountainWorksheet(
        locale=locale,
        total_rows=len(numbered),
        rows=tuple(rows),
        issues=tuple(sorted(issues, key=lambda issue: issue.row or 0)),
    )


def _records(text: str) -> tuple[list[str], list[list[str]]]:
    try:
        records = list(csv.reader(io.StringIO(text.removeprefix("﻿"), newline=""), strict=True))
    except csv.Error as error:
        raise InvalidWorksheet(f"the file is not valid CSV: {error}") from error
    if not records:
        raise InvalidWorksheet("the file is empty: its header row is missing")
    if len(records) - 1 > MAX_WORKSHEET_ROWS:
        raise InvalidWorksheet(f"the worksheet has more than {MAX_WORKSHEET_ROWS} rows")

    return [name.strip() for name in records[0]], records[1:]


def _require_columns(header: list[str]) -> None:
    if set(header) == set(REGION_COLUMNS):
        raise InvalidWorksheet(_REGION_REFUSAL)
    if len(set(header)) != len(header):
        raise InvalidWorksheet("the header repeats a column")
    missing = [column for column in MOUNTAIN_COLUMNS if column not in header]
    unknown = [column for column in header if column not in MOUNTAIN_COLUMNS]
    if missing or unknown:
        parts = []
        if missing:
            parts.append(f"missing {', '.join(missing)}")
        if unknown:
            parts.append(f"unknown {', '.join(unknown)}")
        raise InvalidWorksheet(f"the columns are not those of the worksheet: {'; '.join(parts)}")


def _require_schema(numbered) -> None:
    found = {cells.get("schema", "").strip() for _, cells in numbered}
    if found <= {MOUNTAIN_WORKSHEET_SCHEMA}:
        return
    if REGION_WORKSHEET_SCHEMA in found:
        raise InvalidWorksheet(_REGION_REFUSAL)
    shown = ", ".join(sorted(repr(schema) for schema in found - {MOUNTAIN_WORKSHEET_SCHEMA}))
    raise InvalidWorksheet(
        f"unsupported worksheet schema {shown}; this version reads {MOUNTAIN_WORKSHEET_SCHEMA}"
    )


def _require_locale(numbered) -> str | None:
    locales = {cells["locale"].strip() for _, cells in numbered}
    if not locales:
        return None
    if len(locales) > 1:
        raise InvalidWorksheet(f"the rows are of several locales: {', '.join(sorted(locales))}")
    (locale,) = locales
    require_editorial_locale(locale)

    return locale


def _parse_row(
    number: int, cells: Mapping[str, str]
) -> tuple[WorksheetRow | None, list[WorksheetIssue]]:
    slug = cells["slug"].strip()
    issues: list[WorksheetIssue] = []

    def invalid(code: str, detail: str, field: TranslatedField | None = None):
        issues.append(WorksheetIssue(IssueKind.INVALID, code, detail, number, slug or None, field))

    field = None
    try:
        field = TranslatedField(cells["field"].strip())
    except ValueError:
        invalid("unknown-field", f"{cells['field'].strip()!r} is not a translatable field")

    mountain_id = None
    try:
        mountain_id = UUID(cells["mountain_id"].strip())
    except ValueError:
        invalid(
            "invalid-mountain-id", f"{cells['mountain_id'].strip()!r} is not a mountain id", field
        )

    clear = _parse_clear(cells["clear"], invalid, field)
    translation = _parse_translation(cells["translation"], field, invalid)
    if clear and translation is not None:
        invalid("edit-and-clear", "set a translation or clear the field, not both", field)

    version = _parse_version(cells, invalid, field)

    if issues or field is None or mountain_id is None or version is None:
        return None, issues

    return (
        WorksheetRow(
            number=number,
            mountain_id=mountain_id,
            slug=slug,
            field=field,
            english=from_cell(cells["english"]),
            translation=translation,
            clear=clear,
            version=version,
        ),
        issues,
    )


def _parse_clear(cell: str, invalid, field) -> bool:
    mark = cell.strip().lower()
    if mark == "":
        return False
    if mark == CLEAR_MARK:
        return True
    invalid("invalid-clear", f"clear must be empty or {CLEAR_MARK!r}, not {cell.strip()!r}", field)

    return False


def _parse_translation(cell: str, field: TranslatedField | None, invalid) -> str | None:
    """The text to write, cleaned as the Studio form cleans it: a name or summary is trimmed and a
    description gets line feeds only and no stray spacing. A cell with only spacing is an error
    rather than a blank, since a blank means nothing."""
    text = from_cell(cell)
    if text is None or field is None:
        return text
    cleaned = normalize_description(text) if field is TranslatedField.DESCRIPTION else text.strip()
    if not cleaned:
        invalid("blank-translation", "the translation holds only spacing: empty the cell", field)

        return None

    return cleaned


def _parse_version(cells: Mapping[str, str], invalid, field) -> TranslationVersion | None:
    instants = {}
    for column in ("draft_updated_at", "published_at"):
        cell = cells[column].strip()
        if cell == "":
            instants[column] = None
            continue
        try:
            moment = datetime.fromisoformat(cell)
        except ValueError:
            moment = None
        if moment is None or moment.tzinfo is None:
            invalid(
                "invalid-version", f"{column} {cell!r} is not a timestamp with an offset", field
            )

            return None
        instants[column] = moment.astimezone(UTC)

    return TranslationVersion(
        draft_updated_at=instants["draft_updated_at"], published_at=instants["published_at"]
    )


def _consistent_rows(rows: list[WorksheetRow]) -> tuple[list[WorksheetRow], list[WorksheetIssue]]:
    """Keep each mountain's fields once, and one version per mountain: the rows of a mountain were
    written together, so rows that disagree were edited or joined from two exports."""
    issues: list[WorksheetIssue] = []
    kept: list[WorksheetRow] = []
    first_of: dict[tuple[UUID, TranslatedField], WorksheetRow] = {}
    anchor_of: dict[UUID, WorksheetRow] = {}

    for row in rows:
        earlier = first_of.get((row.mountain_id, row.field))
        if earlier is not None:
            issues.append(
                WorksheetIssue(
                    IssueKind.INVALID,
                    "duplicate-row",
                    f"the {row.field.value} of this mountain is already on row {earlier.number}",
                    row.number,
                    row.slug or None,
                    row.field,
                )
            )
            continue
        first_of[(row.mountain_id, row.field)] = row
        anchor = anchor_of.setdefault(row.mountain_id, row)
        if anchor.version != row.version:
            issues.append(
                WorksheetIssue(
                    IssueKind.INVALID,
                    "inconsistent-version",
                    f"the versions differ from those of row {anchor.number}, of the same mountain",
                    row.number,
                    row.slug or None,
                    row.field,
                )
            )
            continue
        kept.append(row)

    return kept, issues
