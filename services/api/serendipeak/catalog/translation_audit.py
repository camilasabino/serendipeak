"""The findings of a translation audit, as pure rules over what the stores read.

Two kinds are kept apart on purpose. Editorial findings say what work is left: a missing
translation, a stale text, a draft that cannot be published yet. They are the normal state of a
catalog being translated, never a defect. Integrity findings say the stored data contradicts
itself: a per-language column that disagrees with the translation records it mirrors. Only
those are failures of the data.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from uuid import UUID

from serendipeak.catalog.bootstrap.ports import CatalogMountain
from serendipeak.catalog.localization import LocalizedText
from serendipeak.catalog.regions import MountainRegion
from serendipeak.catalog.translation_coverage import (
    MountainTranslationCoverage,
    RegionTranslationCoverage,
    required_region_ids,
    served_name_collisions,
)
from serendipeak.catalog.translations import (
    EDITORIAL_LOCALES,
    TRANSLATION_LOCALES,
    MountainRegionTranslation,
    TranslatedField,
    TranslationViolation,
    mirrored_field,
    mirrored_texts,
    region_name_text,
)

_EXCERPT_LENGTH = 40


@dataclass(frozen=True, slots=True)
class AuditFinding:
    """One thing to look at, naming what it is about. For a collision the slug lists the
    regions that share the name."""

    subject: str
    slug: str
    locale: str
    code: str
    detail: str = ""


def _fields(fields: Iterable[TranslatedField]) -> str:
    return ", ".join(field.value for field in fields)


def _violations(violations: Iterable[TranslationViolation]) -> str:
    return ", ".join(f"{violation.field.value} {violation.kind.value}" for violation in violations)


def mountain_findings(
    mountains: Iterable[MountainTranslationCoverage], locale: str
) -> tuple[AuditFinding, ...]:
    """What is left to do for each mountain. A published mountain without a published translation
    is reported; the others only for the work they hold, since nothing requires a draft or an
    unlisted mountain to be translated."""
    findings = []
    for item in mountains:

        def add(code: str, detail: str, item=item):
            findings.append(AuditFinding("mountain", item.slug, locale, code, detail))

        if item.is_launch_mountain and item.state.published is None:
            add("missing-published", "has a draft only" if item.state.draft else "has no draft")
        if item.draft_blocked:
            add("draft-blocked", _violations(item.draft_violations))
        if item.draft_fields_needing_review:
            add("draft-needs-review", _fields(item.draft_fields_needing_review))
        if item.published_fields_needing_review:
            add("published-needs-review", _fields(item.published_fields_needing_review))
        if item.published_incompleteness:
            add("published-incomplete", _violations(item.published_incompleteness))

    return tuple(findings)


def region_findings(
    regions: Iterable[RegionTranslationCoverage], locale: str
) -> tuple[AuditFinding, ...]:
    items = tuple(regions)
    required = required_region_ids(items)
    findings = []
    for item in items:
        if not item.translated:
            use = "used by published mountains" if item.region_id in required else "not in use"
            findings.append(AuditFinding("region", item.slug, locale, "missing-name", use))
        elif item.needs_review:
            findings.append(
                AuditFinding("region", item.slug, locale, "name-needs-review", "English changed")
            )

    return tuple(findings)


def collision_findings(
    regions: Iterable[MountainRegion],
    translations: Mapping[UUID, tuple[MountainRegionTranslation, ...]],
) -> tuple[AuditFinding, ...]:
    """The sibling regions served under one name, per locale. Spanish is the one readers get; the
    Portuguese names are kept from earlier data and nothing serves them, so theirs is only
    noted. The rule is the one the write path enforces, which stored data may predate."""
    known = tuple(regions)
    findings = []
    for locale in TRANSLATION_LOCALES:
        names = {
            region_id: translation.name
            for region_id, stored in translations.items()
            for translation in stored
            if translation.locale == locale
        }
        for collision in served_name_collisions(
            known, names, falls_back_to_english=locale in EDITORIAL_LOCALES
        ):
            note = "" if locale in EDITORIAL_LOCALES else " (kept from earlier data, not served)"
            findings.append(
                AuditFinding(
                    "regions",
                    ", ".join(collision.regions),
                    locale,
                    "name-collision",
                    f"siblings served as {collision.name!r}{note}",
                )
            )

    return tuple(findings)


def launch_gaps(
    mountains: Iterable[MountainTranslationCoverage],
    regions: Iterable[RegionTranslationCoverage],
    collisions: Iterable[AuditFinding],
    locale: str,
) -> tuple[AuditFinding, ...]:
    """What stands between the catalog and a launch in the locale: every published mountain with
    a published translation that is complete, valid and current, every region the public catalog
    shows with a name, and no two sibling regions served under one name."""
    items = tuple(regions)
    required = required_region_ids(items)
    gaps = []
    for mountain in mountains:
        if not mountain.is_launch_mountain or mountain.published_current:
            continue
        if mountain.state.published is None:
            reason = "no published translation"
        elif mountain.published_incompleteness:
            reason = f"incomplete: {_violations(mountain.published_incompleteness)}"
        else:
            reason = f"needs review: {_fields(mountain.published_fields_needing_review)}"
        gaps.append(AuditFinding("mountain", mountain.slug, locale, "not-launch-ready", reason))
    for region in items:
        if region.region_id in required and not region.translated:
            gaps.append(AuditFinding("region", region.slug, locale, "not-launch-ready", "no name"))
    gaps.extend(finding for finding in collisions if finding.locale in EDITORIAL_LOCALES)

    return tuple(gaps)


def _excerpt(text: str | None) -> str:
    if text is None:
        return "nothing"
    shortened = text if len(text) <= _EXCERPT_LENGTH else f"{text[:_EXCERPT_LENGTH]}…"

    return repr(shortened)


def mountain_mirror_divergences(entries: Iterable[CatalogMountain]) -> tuple[AuditFinding, ...]:
    """The per-language columns of a mountain that differ from what its translation records give:
    the published text when there is one, otherwise the draft. A text whose English is absent has
    no column to compare, since the database keeps it null."""
    findings = []
    for entry in entries:
        mountain = entry.mountain
        texts = mirrored_texts(entry.translations, entry.translation_drafts)
        for field in TranslatedField:
            stored: LocalizedText | None = getattr(mountain, field.value)
            if stored is None:
                continue
            wanted = mirrored_field(stored.en, texts, field)
            for locale in TRANSLATION_LOCALES:
                held, expected = getattr(stored, locale), getattr(wanted, locale)
                if held != expected:
                    findings.append(
                        AuditFinding(
                            "mountain",
                            mountain.slug,
                            locale,
                            "mirror-diverges",
                            f"{field.value} column holds {_excerpt(held)} but the translation "
                            f"records give {_excerpt(expected)}",
                        )
                    )

    return tuple(findings)


def region_mirror_divergences(
    regions: Iterable[MountainRegion],
    translations: Mapping[UUID, tuple[MountainRegionTranslation, ...]],
) -> tuple[AuditFinding, ...]:
    findings = []
    for region in regions:
        wanted = region_name_text(region.name.en, translations.get(region.id, ()))
        for locale in TRANSLATION_LOCALES:
            held, expected = getattr(region.name, locale), getattr(wanted, locale)
            if held != expected:
                findings.append(
                    AuditFinding(
                        "region",
                        region.slug,
                        locale,
                        "mirror-diverges",
                        f"name column holds {_excerpt(held)} but the translation records give "
                        f"{_excerpt(expected)}",
                    )
                )

    return tuple(findings)


def ordered(findings: Iterable[AuditFinding]) -> tuple[AuditFinding, ...]:
    return tuple(sorted(findings, key=lambda f: (f.subject, f.slug, f.code, f.locale)))
