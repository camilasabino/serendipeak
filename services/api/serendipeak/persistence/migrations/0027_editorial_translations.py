import django.db.models.deletion
import django.db.models.functions.datetime
from django.db import migrations, models

# The column languages the copy reads, which are also the locales the tables accept.
LOCALES = ("es", "pt")
MOUNTAIN_FIELDS = ("name", "summary", "description")
SOURCE_FIELDS = ("name_source", "summary_source", "description_source")


def _has_text(field):
    return models.Q((f"{field}__regex", "\\S"))


def _absent_or_has_text(field):
    return models.Q((f"{field}__isnull", True), (f"{field}__regex", "\\S"), _connector="OR")


def _source_exactly_with_text(field):
    return models.Q(
        models.Q((f"{field}__isnull", True), (f"{field}_source__isnull", True)),
        models.Q((f"{field}__isnull", False), (f"{field}_source__isnull", False)),
        _connector="OR",
    )


def _composite_key(owner):
    return models.CompositePrimaryKey(
        f"{owner}_id", "locale", blank=True, editable=False, primary_key=True, serialize=False
    )


def _column_texts(records, fields):
    """The non-empty translations the per-language columns hold, keyed by (id, locale)."""
    texts = {}
    for record in records:
        for locale in LOCALES:
            values = tuple(getattr(record, f"{field}_{locale}") for field in fields)
            if any(value is not None for value in values):
                texts[(record.id, locale)] = values

    return texts


def _table_texts(rows, owner, fields):
    return {
        (getattr(row, f"{owner}_id"), row.locale): tuple(getattr(row, field) for field in fields)
        for row in rows
    }


def _hold_column_writes(schema_editor):
    # SHARE blocks writes to the columns until this transaction commits, so what is compared or
    # copied is what the columns hold at the end; reads go on. The mountain first, as the
    # application writers lock it before its region.
    with schema_editor.connection.cursor() as cursor:
        cursor.execute("LOCK TABLE mountain, mountain_region IN SHARE MODE")


def copy_column_translations(apps, schema_editor):
    alias = schema_editor.connection.alias
    mountains = apps.get_model("catalog", "MountainRecord").objects.using(alias)
    regions = apps.get_model("catalog", "MountainRegionRecord").objects.using(alias)
    translation_draft = apps.get_model("catalog", "MountainTranslationDraftRecord")
    region_translation = apps.get_model("catalog", "MountainRegionTranslationRecord")

    _hold_column_writes(schema_editor)

    stored = {record.id: record for record in mountains.all()}
    mountain_texts = _column_texts(stored.values(), MOUNTAIN_FIELDS)
    translation_draft.objects.using(alias).bulk_create(
        translation_draft(
            mountain_id=mountain_id,
            locale=locale,
            name=name,
            summary=summary,
            description=description,
            created_at=stored[mountain_id].updated_at,
            updated_at=stored[mountain_id].updated_at,
        )
        for (mountain_id, locale), (name, summary, description) in sorted(
            mountain_texts.items(), key=lambda item: (str(item[0][0]), item[0][1])
        )
    )

    region_texts = _column_texts(regions.all(), ("name",))
    region_translation.objects.using(alias).bulk_create(
        region_translation(region_id=region_id, locale=locale, name=name)
        for (region_id, locale), (name,) in sorted(
            region_texts.items(), key=lambda item: (str(item[0][0]), item[0][1])
        )
    )


def require_nothing_to_lose(apps, schema_editor):
    alias = schema_editor.connection.alias
    mountains = apps.get_model("catalog", "MountainRecord").objects.using(alias)
    regions = apps.get_model("catalog", "MountainRegionRecord").objects.using(alias)
    published = apps.get_model("catalog", "MountainTranslationRecord").objects.using(alias)
    drafts = apps.get_model("catalog", "MountainTranslationDraftRecord").objects.using(alias)
    region_translation = apps.get_model("catalog", "MountainRegionTranslationRecord")
    _hold_column_writes(schema_editor)

    mountain_slugs = dict(mountains.values_list("id", "slug"))
    published_texts = _table_texts(published.all(), "mountain", MOUNTAIN_FIELDS)
    draft_texts = _table_texts(drafts.all(), "mountain", MOUNTAIN_FIELDS)

    # A working draft beside a published translation is the one text the columns never held,
    # unless it is still the published text.
    hidden = sorted(
        key
        for key in published_texts.keys() & draft_texts.keys()
        if draft_texts[key] != published_texts[key]
    )
    if hidden:
        listed = ", ".join(f"{mountain_slugs[owner_id]} ({locale})" for owner_id, locale in hidden)
        raise RuntimeError(
            "Working drafts exist beside published translations for "
            f"{listed}. Publish or discard them before reversing; nothing was migrated."
        )

    # The columns mirror the published translation, or the draft where there is none.
    mirrored = {**draft_texts, **published_texts}
    differing = []
    for kind, slugs, columns, tables in (
        ("mountain", mountain_slugs, _column_texts(mountains.all(), MOUNTAIN_FIELDS), mirrored),
        (
            "region",
            dict(regions.values_list("id", "slug")),
            _column_texts(regions.all(), ("name",)),
            _table_texts(region_translation.objects.using(alias).all(), "region", ("name",)),
        ),
    ):
        differing.extend(
            f"{kind} {slugs[owner_id]} ({locale})"
            for owner_id, locale in sorted(
                key for key in columns.keys() | tables.keys() if columns.get(key) != tables.get(key)
            )
        )

    if differing:
        raise RuntimeError(
            "The per-language columns disagree with the translation tables for "
            f"{', '.join(differing)}. Reconcile them before reversing; nothing was migrated."
        )


class Migration(migrations.Migration):
    dependencies = [("catalog", "0026_daily_discovery_permanent")]

    # Additive: three new tables. Every non-null per-language column of a mountain is copied as a
    # private translation draft never reviewed (no source), never as a published translation, so
    # nothing becomes publishable without review. Region names are copied as region translations
    # never reviewed. Nothing is invented: a legacy translation without a name stays without one.
    # The columns are left as they are, and the application keeps them mirroring the tables.
    #
    # Reversing drops the tables with the publication state, the review sources and the dates in
    # them; the columns keep every mirrored text. It refuses while a working draft that differs
    # from the published translation beside it exists (its text is nowhere else) and while the
    # columns disagree with the tables.
    operations = [
        migrations.CreateModel(
            name="MountainTranslationRecord",
            fields=[
                ("pk", _composite_key("mountain")),
                ("locale", models.TextField()),
                ("name", models.TextField()),
                ("summary", models.TextField(null=True)),
                ("description", models.TextField(null=True)),
                ("name_source", models.TextField()),
                ("summary_source", models.TextField(null=True)),
                ("description_source", models.TextField(null=True)),
                ("published_at", models.DateTimeField()),
                (
                    "mountain",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="translations",
                        to="catalog.mountainrecord",
                    ),
                ),
            ],
            options={
                "db_table": "mountain_translation",
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(("locale__in", LOCALES)),
                        name="mountain_translation_locale_valid",
                    ),
                    models.CheckConstraint(
                        condition=_has_text("name"), name="mountain_translation_name_not_blank"
                    ),
                    models.CheckConstraint(
                        condition=_absent_or_has_text("summary"),
                        name="mountain_translation_summary_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_absent_or_has_text("description"),
                        name="mountain_translation_description_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_has_text("name_source"),
                        name="mountain_translation_name_source_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_absent_or_has_text("summary_source"),
                        name="mountain_translation_summary_source_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_absent_or_has_text("description_source"),
                        name="mountain_translation_description_source_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_source_exactly_with_text("summary"),
                        name="mountain_translation_summary_reviewed",
                    ),
                    models.CheckConstraint(
                        condition=_source_exactly_with_text("description"),
                        name="mountain_translation_description_reviewed",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="MountainTranslationDraftRecord",
            fields=[
                ("pk", _composite_key("mountain")),
                ("locale", models.TextField()),
                ("name", models.TextField(null=True)),
                ("summary", models.TextField(null=True)),
                ("description", models.TextField(null=True)),
                ("name_source", models.TextField(null=True)),
                ("summary_source", models.TextField(null=True)),
                ("description_source", models.TextField(null=True)),
                (
                    "created_at",
                    models.DateTimeField(db_default=django.db.models.functions.datetime.Now()),
                ),
                (
                    "updated_at",
                    models.DateTimeField(db_default=django.db.models.functions.datetime.Now()),
                ),
                (
                    "mountain",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="translation_drafts",
                        to="catalog.mountainrecord",
                    ),
                ),
            ],
            options={
                "db_table": "mountain_translation_draft",
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(("locale__in", LOCALES)),
                        name="mountain_translation_draft_locale_valid",
                    ),
                    *(
                        models.CheckConstraint(
                            condition=_absent_or_has_text(field),
                            name=f"mountain_translation_draft_{field}_not_blank",
                        )
                        for field in MOUNTAIN_FIELDS + SOURCE_FIELDS
                    ),
                    models.CheckConstraint(
                        condition=models.Q(
                            ("name__isnull", False),
                            ("summary__isnull", False),
                            ("description__isnull", False),
                            _connector="OR",
                        ),
                        name="mountain_translation_draft_not_empty",
                    ),
                ],
            },
        ),
        migrations.CreateModel(
            name="MountainRegionTranslationRecord",
            fields=[
                ("pk", _composite_key("region")),
                ("locale", models.TextField()),
                ("name", models.TextField()),
                ("name_source", models.TextField(null=True)),
                (
                    "region",
                    models.ForeignKey(
                        db_index=False,
                        on_delete=django.db.models.deletion.PROTECT,
                        related_name="translations",
                        to="catalog.mountainregionrecord",
                    ),
                ),
            ],
            options={
                "db_table": "mountain_region_translation",
                "constraints": [
                    models.CheckConstraint(
                        condition=models.Q(("locale__in", LOCALES)),
                        name="mountain_region_translation_locale_valid",
                    ),
                    models.CheckConstraint(
                        condition=_has_text("name"),
                        name="mountain_region_translation_name_not_blank",
                    ),
                    models.CheckConstraint(
                        condition=_absent_or_has_text("name_source"),
                        name="mountain_region_translation_name_source_not_blank",
                    ),
                ],
            },
        ),
        migrations.RunPython(copy_column_translations, require_nothing_to_lose),
    ]
