from serendipeak.catalog.description import DESCRIPTION_MAX_WORDS, DescriptionViolation, word_count
from serendipeak.catalog.summary import SUMMARY_MAX_LENGTH, SummaryViolation
from serendipeak.catalog.translations import NameViolation, TranslatedField

FIELD_LABELS = {
    TranslatedField.NAME: "Name",
    TranslatedField.SUMMARY: "Summary",
    TranslatedField.DESCRIPTION: "Description",
}

NAME_MESSAGES = {
    NameViolation.BLANK: "Leave the name empty instead of blank.",
    NameViolation.NOT_TRIMMED: "Remove the spaces around the name.",
    NameViolation.CONTROL_CHARACTER: "The name must be one line without control characters.",
}
SUMMARY_MESSAGES = {
    SummaryViolation.BLANK: "Leave the summary empty instead of blank.",
    SummaryViolation.NOT_TRIMMED: "Remove the spaces around the summary.",
    SummaryViolation.CONTROL_CHARACTER: "The summary must be one line without control characters.",
    SummaryViolation.HIDDEN_CHARACTER: "Remove the zero-width space or byte order mark.",
    SummaryViolation.MARKUP: "The summary has no markup: no <, >, backtick, ]( or &entity;.",
    SummaryViolation.NOT_SENTENCE_FORM: (
        "Write the summary in sentence form: a capitalized first word and a final period."
    ),
}
DESCRIPTION_MESSAGES = {
    DescriptionViolation.BLANK: "Leave the description empty instead of blank.",
    DescriptionViolation.NOT_NORMALIZED: (
        "Separate paragraphs with one empty line and leave no spaces at the end of a line."
    ),
    DescriptionViolation.CONTROL_CHARACTER: (
        "The description is plain text: remove tabs and other control characters."
    ),
    DescriptionViolation.HIDDEN_CHARACTER: "Remove the zero-width space or byte order mark.",
    DescriptionViolation.MARKUP: (
        "The description has no markup: no <, >, backtick, ]( or &entity;."
    ),
}

NOTHING_TO_TRANSLATE = (
    "The English has no {field}, so there is nothing to translate. Clear this field."
)
EMPTY_DRAFT = (
    "Write at least one text. A draft with nothing in it is not kept: to delete a draft, "
    "discard it."
)


def summary_too_long(length: int) -> str:
    return (
        f"This summary has {length} characters, more than the {SUMMARY_MAX_LENGTH} allowed. "
        "Shorten it; nothing was truncated."
    )


def description_too_long(words: int) -> str:
    return f"The description has at most {DESCRIPTION_MAX_WORDS} words; this one has {words}."


def rule_message(field: TranslatedField, rule: str, text: str) -> str:
    """The message of an editorial rule a translated text breaks; text is the text judged."""
    match field:
        case TranslatedField.NAME:
            return NAME_MESSAGES[NameViolation(rule)]
        case TranslatedField.SUMMARY:
            if rule == SummaryViolation.TOO_LONG:
                return summary_too_long(len(text))

            return SUMMARY_MESSAGES[SummaryViolation(rule)]
        case TranslatedField.DESCRIPTION:
            if rule == DescriptionViolation.TOO_MANY_WORDS:
                return description_too_long(word_count(text))

            return DESCRIPTION_MESSAGES[DescriptionViolation(rule)]


SAVED = "The Spanish draft of {name} was saved. Readers are not affected until it is published."
NOTHING_TO_SAVE = "No changes to save: the Spanish draft of {name} is as it was."
REVIEWED = "Marked as reviewed against the English now: {fields}."
REVIEW_NOTHING_SELECTED = "Select at least one field to mark as reviewed."
REVIEW_UNKNOWN_FIELD = "Choose only the fields on the page. Nothing was marked as reviewed."
REVIEW_NOT_REVIEWABLE = (
    "Only a field with both Spanish text and English text can be reviewed. Nothing was marked."
)
WORKING_COPY_STARTED = (
    "A working copy of the published Spanish translation of {name} was started. "
    "The published text is unchanged."
)
PUBLISHED = (
    "The Spanish translation of {name} was published. It replaces the previous one and the "
    "draft was removed."
)
DISCARDED_KEEPING_PUBLISHED = (
    "The Spanish draft of {name} was discarded. The published translation is unchanged."
)
DISCARDED_ONLY_COPY = "The Spanish draft of {name} was discarded and its text deleted."
WITHDRAWN_TO_DRAFT = (
    "The Spanish translation of {name} was withdrawn. Its text is kept as a private draft."
)
WITHDRAWN_KEEPING_DRAFT = (
    "The Spanish translation of {name} was withdrawn. Your working draft was kept as it was."
)

CHANGED = (
    "The Spanish translation of {name} changed after you opened the page. Nothing was changed. "
    "Check what is saved now before you act again."
)
ENGLISH_CHANGED = (
    "The English of {name} changed after you opened the page. Nothing was changed. Check the "
    "English that is current before you act again."
)
NO_DRAFT = "There is no Spanish draft of {name}, so there is nothing to do."
NO_PUBLISHED = "There is no published Spanish translation of {name}, so there is nothing to do."
DRAFT_EXISTS = "A Spanish draft of {name} already exists. Edit it, or discard it first."
START_WORKING_COPY = (
    "{name} has a published Spanish translation and no draft. Start a working copy to edit it."
)
NOT_PUBLISHED = "The Spanish translation of {name} was not published. {reasons}"
NOT_REVIEWABLE = "Nothing was marked as reviewed: the draft holds no text for {fields}."
LOSS_NOT_CONFIRMED_DISCARD = (
    "Confirm that the draft is the only copy of this text and will be deleted for good."
)
LOSS_NOT_CONFIRMED_WITHDRAW = (
    "Confirm that the published text will be lost: your draft is kept and the published text is "
    "stored nowhere else."
)
