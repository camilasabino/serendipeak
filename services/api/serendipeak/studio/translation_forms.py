from django import forms

from serendipeak.catalog.description import DESCRIPTION_MAX_WORDS, normalize_description
from serendipeak.catalog.summary import SUMMARY_MAX_LENGTH
from serendipeak.catalog.translation_changes import TranslationTexts
from serendipeak.catalog.translations import MountainTranslationState, TranslatedField
from serendipeak.studio.form_fields import ExactCheckbox

REVIEW_FIELDS = "fields"


def edited_text(state: MountainTranslationState, field: TranslatedField) -> str | None:
    """The saved text the editor changes: the draft's, since a published translation is edited
    through a working copy."""
    return None if state.draft is None else getattr(state.draft.text, field.value)


def offered_fields(state: MountainTranslationState) -> tuple[TranslatedField, ...]:
    """The fields the form offers: those the English has, and those that still hold a text the
    English no longer has, so that text is kept and the editor can clear it."""
    return tuple(
        field
        for field in TranslatedField
        if getattr(state.source, field.value) is not None or edited_text(state, field) is not None
    )


class MountainTranslationForm(forms.Form):
    """The Spanish texts of a mountain's working draft. Judging them is the use case's: the form
    only trims and normalizes, so one set of rules decides what a draft may hold."""

    name = forms.CharField(
        label="Spanish name",
        required=False,
        empty_value=None,
        widget=forms.TextInput(attrs={"lang": "es", "autocomplete": "off"}),
    )
    summary = forms.CharField(
        label="Spanish summary",
        required=False,
        empty_value=None,
        widget=forms.Textarea(
            attrs={
                "rows": 3,
                "lang": "es",
                "spellcheck": "true",
                "data-char-counter": "",
                "data-char-limit": SUMMARY_MAX_LENGTH,
            }
        ),
        help_text=(
            f"One sentence of at most {SUMMARY_MAX_LENGTH} characters, with a capitalized first "
            "word and a final period. Spanish often runs longer than English: a longer text is "
            "never cut, it is refused when you save."
        ),
    )
    description = forms.CharField(
        label="Spanish description",
        required=False,
        empty_value=None,
        widget=forms.Textarea(
            attrs={
                "rows": 14,
                "lang": "es",
                "spellcheck": "true",
                "data-word-counter": "",
                "data-word-limit": DESCRIPTION_MAX_WORDS,
            }
        ),
        help_text=(
            f"Plain text of at most {DESCRIPTION_MAX_WORDS} words. Separate paragraphs with an "
            "empty line. No markup."
        ),
    )

    def __init__(self, data=None, *, state: MountainTranslationState):
        initial = {field.value: edited_text(state, field) or "" for field in TranslatedField}
        super().__init__(data, initial=initial)
        self.state = state
        self.offered = offered_fields(state)
        for field in TranslatedField:
            if field not in self.offered:
                del self.fields[field.value]
                continue
            # The help and the review line are read with the control; the counter script adds its
            # own.
            described = [f"id_{field.value}_review"]
            if self.fields[field.value].help_text:
                described.insert(0, f"id_{field.value}_helptext")
            self.fields[field.value].widget.attrs["aria-describedby"] = " ".join(described)

    def clean_description(self):
        description = self.cleaned_data["description"]
        if description is None:
            return None

        # A browser posts line breaks as carriage returns and line feeds.
        return normalize_description(description)

    def texts(self) -> TranslationTexts:
        """What the editor wants the draft to hold. A field the form does not offer is as it is
        stored: absent, since only an offered field can hold text."""
        return TranslationTexts(
            **{field.value: self.cleaned_data.get(field.value) for field in TranslatedField}
        )


def submitted_texts(data) -> dict[str, str]:
    """The texts as posted, for showing back beside what is saved after a conflict."""
    return {field.value: data.get(field.value, "") for field in TranslatedField}


class LossConfirmationForm(forms.Form):
    """The explicit acknowledgement a destructive confirmation asks for."""

    loss_confirmed = forms.BooleanField(required=False, widget=ExactCheckbox)

    def __init__(self, data=None, *, label: str):
        super().__init__(data)
        self.fields["loss_confirmed"].label = label
