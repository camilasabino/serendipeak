from serendipeak.catalog.translations import REGION_ARTICLES

ARTICLE_LABELS = {"el": "el", "la": "la", "los": "los", "las": "las"}


def usage_examples(name: str, article: str | None) -> tuple[str, ...]:
    """Spanish sentences that place the name after a preposition, so an editor can judge the
    article. The article is lowercase inside a sentence, and de + el and a + el contract to del
    and al; the name alone is what lists, sorting and headings use."""
    if article is not None and article not in REGION_ARTICLES:
        raise ValueError(f"unknown article {article!r}")

    return (
        f"Montañas {_with_article('de', name, article)}",
        f"Ir {_with_article('a', name, article)}",
    )


def _with_article(preposition: str, name: str, article: str | None) -> str:
    if article is None:
        return f"{preposition} {name}"
    if article == "el":
        return f"{'del' if preposition == 'de' else 'al'} {name}"

    return f"{preposition} {article} {name}"
