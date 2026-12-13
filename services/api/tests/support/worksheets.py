"""Worksheets as an editor changes them: rendered, then edited cell by cell."""

import csv
import io

from serendipeak.catalog.translation_worksheet import (
    MOUNTAIN_COLUMNS,
    render_mountain_worksheet,
    to_cell,
)


def rendered(*coverages, locale="es") -> str:
    return render_mountain_worksheet(coverages, locale)[0]


def records(text: str) -> list[dict[str, str]]:
    return list(csv.DictReader(io.StringIO(text, newline="")))


def written(rows: list[dict[str, str]], columns=MOUNTAIN_COLUMNS) -> str:
    out = io.StringIO(newline="")
    writer = csv.writer(out, lineterminator="\n")
    writer.writerow(columns)
    writer.writerows([row[column] for column in columns] for row in rows)

    return out.getvalue()


def edited(text: str, edits=None, clears=(), **columns) -> str:
    """text with the translation cells set: edits maps (slug, field) to a text, clears lists the
    (slug, field) to clear. Further keyword arguments set the same column of every row."""
    rows = records(text)
    for row in rows:
        key = (row["slug"], row["field"])
        if edits and key in edits:
            row["translation"] = to_cell(edits[key])
        if key in clears:
            row["clear"] = "yes"
        row.update(columns)

    return written(rows)


def cells(text: str, slug: str, field: str) -> dict[str, str]:
    return next(row for row in records(text) if (row["slug"], row["field"]) == (slug, field))
