from serendipeak.catalog.translations import REGION_ARTICLES

# Verbs of movement and place that take the three prepositions the site writes before a region.
# None of them repeats a generic noun, so a name that opens with one ("Montañas Rwenzori") never
# reads as "Montañas de las Montañas Rwenzori".
EXAMPLE_FRAMES = (("Ir", "a"), ("Volver", "de"), ("Estar", "en"))

CONTRACTIONS = {"a": "al", "de": "del"}


def usage_examples(name: str, article: str | None) -> tuple[str, ...]:
    """Spanish sentences that place the name after a preposition, so an editor can judge the
    article. The article is lowercase inside a sentence, and de + el and a + el contract to del
    and al; the name alone is what lists, sorting and headings use."""
    if article is not None and article not in REGION_ARTICLES:
        raise ValueError(f"unknown article {article!r}")

    return tuple(
        f"{verb} {_with_article(preposition, name, article)}"
        for verb, preposition in EXAMPLE_FRAMES
    )


def _with_article(preposition: str, name: str, article: str | None) -> str:
    if article is None:
        return f"{preposition} {name}"
    if article == "el":
        return f"{CONTRACTIONS.get(preposition, f'{preposition} el')} {name}"

    return f"{preposition} {article} {name}"
