from django import forms

from serendipeak.catalog.translations import (
    REGION_ARTICLES,
    NameViolation,
    RegionTranslationState,
    name_violations,
)
from serendipeak.studio import region_messages as messages

EXPLICIT = "explicit"
NO_ARTICLE = "No article"
NAME_VIOLATION_MESSAGES = {
    NameViolation.BLANK: messages.TRANSLATION_NAME_REQUIRED,
    NameViolation.NOT_TRIMMED: messages.TRANSLATION_NAME_REQUIRED,
    NameViolation.CONTROL_CHARACTER: messages.TRANSLATION_NAME_CONTROL,
}


class RegionTranslationForm(forms.Form):
    """The Spanish name of one region and its article, with the version of the translation and
    the English name the editor was looking at. The tokens are the ones of the state the page was
    built from, so a submission always says what it was written against."""

    name = forms.CharField(
        label="Spanish name",
        error_messages={"required": messages.TRANSLATION_NAME_REQUIRED},
        widget=forms.TextInput(attrs={"lang": "es", "autocomplete": "off"}),
    )
    article = forms.ChoiceField(
        label="Definite article",
        required=False,
        choices=[("", NO_ARTICLE), *((article, article) for article in REGION_ARTICLES)],
        widget=forms.RadioSelect,
        help_text=(
            "The article the name takes inside a sentence, such as “de los Andes” or “del "
            "Himalaya”. Lists, sorting and headings use the name without it."
        ),
    )
    article_decision = forms.CharField(required=False, widget=forms.HiddenInput)
    seen_revision = forms.CharField(widget=forms.HiddenInput)
    seen_english_name = forms.CharField(widget=forms.HiddenInput)

    def __init__(self, data=None, *, state: RegionTranslationState):
        stored = state.translation
        initial = {
            "name": "" if stored is None else stored.name,
            "article": "" if stored is None or stored.article is None else stored.article,
            "seen_revision": state.revision,
            "seen_english_name": state.english_name,
        }
        super().__init__(data, initial=initial)
        self.state = state
        self.article_requires_choice = False

    def clean_name(self):
        name = self.cleaned_data["name"]
        for violation in name_violations(name):
            raise forms.ValidationError(NAME_VIOLATION_MESSAGES[violation])

        return name

    def clean_article(self):
        return self.cleaned_data["article"] or None

    def clean(self):
        cleaned = super().clean()
        stored = self.state.translation
        name = cleaned.get("name")
        if name is None or "article" in self.errors or stored is None or stored.article is None:
            return cleaned

        # The article belongs to one name. A form that offers the old article beside a new name
        # would carry it over without anyone deciding, so the choice has to be made again.
        decided = self.data.get("article_decision") == EXPLICIT
        if name != stored.name and not decided:
            self._require_a_choice(messages.ARTICLE_MAY_NOT_FIT.format(article=stored.article))
        elif decided and "article" not in self.data:
            self._require_a_choice(messages.ARTICLE_CHOICE_REQUIRED)

        return cleaned

    def _require_a_choice(self, message: str) -> None:
        self.article_requires_choice = True
        self.add_error("article", message)
        data = self.data.copy()
        data.pop("article", None)
        data["article_decision"] = EXPLICIT
        self.data = data
