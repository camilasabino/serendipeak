from django.db import migrations, models

# Additive: a nullable column and a CHECK that every existing row (article null) satisfies, so no
# row is rewritten and the previous version keeps working against it. Reversing drops the column
# and the articles written since.


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0027_editorial_translations"),
    ]

    operations = [
        migrations.AddField(
            model_name="mountainregiontranslationrecord",
            name="article",
            field=models.TextField(null=True),
        ),
        migrations.AddConstraint(
            model_name="mountainregiontranslationrecord",
            constraint=models.CheckConstraint(
                condition=models.Q(article__isnull=True)
                | models.Q(article__in=("el", "la", "los", "las")),
                name="mountain_region_translation_article_valid",
            ),
        ),
    ]
