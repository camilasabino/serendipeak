from serendipeak.catalog.region_changes import MountainRegionViolation
from serendipeak.catalog.region_directory import MoveRefusal

NAME_REQUIRED = "Enter the English name."
SLUG_MESSAGE = "Use lowercase letters and digits separated by single hyphens."
SLUG_FROM_NAME = (
    "The English name has no letters or digits to derive a slug from. Enter the slug yourself."
)
SLUG_IMMUTABLE = (
    "The slug is the permanent address of the region. It is chosen now and cannot be changed "
    "after the region is saved."
)
SLUG_TAKEN = "The slug {slug} is already used by {owner}. Slugs are unique across all regions."
SLUG_TAKEN_UNKNOWN = "Another region already uses the slug {slug}."
SLUG_SUGGESTIONS = "Free slugs for this name: {}."
NAME_TAKEN = "{parent} already has a region named “{name}”. Sibling names must differ."
NAME_TAKEN_IN_SPANISH = (
    "{parent} already has a region served in Spanish as “{name}”: {holder}. Sibling names must "
    "differ in Spanish too."
)
HOLDER_TRANSLATED = "the Spanish name of {holder}"
HOLDER_FALLBACK = (
    "the English name of {holder}, which has no Spanish name and is shown in English in Spanish"
)
TRANSLATION_NAME_REQUIRED = (
    "Enter the Spanish name, without spaces around it. To delete it, use Remove."
)
TRANSLATION_NAME_CONTROL = "The name cannot contain line breaks or control characters."
ARTICLE_MAY_NOT_FIT = (
    "You changed the name, and the article “{article}” belonged to the old one. Choose the "
    "article for the new name, or “No article”."
)
ARTICLE_CHOICE_REQUIRED = "Choose an article, or “No article”."
TRANSLATION_OUT_OF_DATE = "This page is out of date. Reload it and try again."
TRANSLATION_NAME_REQUIRED = (
    "Enter the Spanish name, without spaces around it. To delete it, use Remove."
)
TRANSLATION_NAME_CONTROL = "The name cannot contain line breaks or control characters."
ARTICLE_MAY_NOT_FIT = (
    "You changed the name, and the article “{article}” belonged to the old one. Choose the "
    "article for the new name, or “No article”."
)
ARTICLE_CHOICE_REQUIRED = "Choose an article, or “No article”."
WIKIDATA_INVALID = "Use the Wikidata item id, such as Q5451."
WIKIDATA_TAKEN = "Another region already uses the Wikidata item {wikidata_id}."
PARENT_UNKNOWN = "That parent no longer exists. Reload the page and choose again."
CONFIRM_SAME_NAME = "Confirm that this is a different region, or qualify the slug."

DESTINATION_REQUIRED = "Choose where the region goes."
UNAVAILABLE = "This destination is unavailable: {}."
DESTINATION_UNKNOWN = "That destination no longer exists. Reload the page and choose again."
REGION_GONE = "{} no longer exists, so nothing was changed."
IN_USE = (
    "{name} was not deleted: it still has {children} and {mountains}. Move or delete the child "
    "regions and reassign the mountains first."
)

VIOLATION_FIELDS = {
    MountainRegionViolation.SLUG_INVALID: ("slug", SLUG_MESSAGE),
    MountainRegionViolation.NAME_EN_BLANK: ("name_en", NAME_REQUIRED),
    MountainRegionViolation.WIKIDATA_ID_INVALID: ("wikidata_id", WIKIDATA_INVALID),
}

MOVE_REFUSALS = {
    MoveRefusal.ITSELF: "this is the region you are moving",
    MoveRefusal.INSIDE: "it is inside this region, which would end up inside itself",
    MoveRefusal.CURRENT_PARENT: "it is already the parent",
    MoveRefusal.NAME_TAKEN: "it already has a region named “{name}”",
}


def name_taken(parent: str, error, holder: str | None) -> str:
    """The refusal of a sibling name, in the words of the language it clashes in. holder is the
    label of the sibling that serves the name, when it is still known."""
    if error.locale is None:
        return NAME_TAKEN.format(parent=parent, name=error.name)
    who = "another region" if holder is None else holder
    kind = HOLDER_FALLBACK if error.holder_is_fallback else HOLDER_TRANSLATED

    return NAME_TAKEN_IN_SPANISH.format(
        parent=parent, name=error.name, holder=kind.format(holder=who)
    )


def move_refusal(refusal: MoveRefusal, name: str) -> str:
    return MOVE_REFUSALS[refusal].format(name=name)


def plural(count: int, noun: str) -> str:
    return f"{count} {noun}" if count == 1 else f"{count} {noun}s"


def moved(name: str, descendant_regions: int, mountains: int) -> str:
    travelled = [
        plural(count, noun)
        for count, noun in ((descendant_regions, "descendant region"), (mountains, "mountain"))
        if count
    ]
    if not travelled:
        return f"{name} was moved."

    return f"{name} was moved, with {' and '.join(travelled)} below it."


TRANSLATION_SAVED = "The Spanish name of {name} was saved. Readers of Spanish see it now."
TRANSLATION_REVIEWED = "The Spanish name of {name} was marked as reviewed."
TRANSLATION_REMOVED = (
    "The Spanish name of {name} was removed. Readers of Spanish now get the English name."
)
TRANSLATION_CHANGED = (
    "The Spanish name of {name} changed after you opened the page, so nothing was done. The "
    "page shows what is saved now."
)
TRANSLATION_ENGLISH_CHANGED = (
    "The English name of {name} changed after you opened the page, so nothing was done. The "
    "page shows the current English name."
)
TRANSLATION_NONE = "{name} has no Spanish name, so there is nothing to change."
