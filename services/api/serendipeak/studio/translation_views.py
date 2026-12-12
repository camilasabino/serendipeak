from dataclasses import dataclass

from django.contrib import messages
from django.http import HttpResponseRedirect
from django.shortcuts import render
from django.urls import reverse
from django.views import View

from serendipeak.accounts.roles import Role
from serendipeak.catalog.errors import MountainSlugNotFound, UnknownMountain
from serendipeak.catalog.get_mountain_detail import GetMountainDetail
from serendipeak.catalog.mountain_translations import (
    DiscardTranslationDraft,
    GetMountainTranslation,
    PublishTranslation,
    ReviewTranslationDraft,
    SaveTranslationDraft,
    StartTranslationWorkingCopy,
    WithdrawTranslation,
)
from serendipeak.catalog.translation_changes import (
    DiscardLosesOnlyCopy,
    EmptyTranslationDraft,
    EnglishSourceChanged,
    InvalidTranslation,
    NoPublishedTranslation,
    NoTranslationDraft,
    TranslationChanged,
    TranslationDraftExists,
    TranslationNotReviewable,
    WithdrawalLosesPublishedText,
)
from serendipeak.catalog.translations import (
    MountainTranslationState,
    TranslatedField,
    TranslationNotPublishable,
    TranslationViolationKind,
)
from serendipeak.studio import security_log
from serendipeak.studio import translation_messages as texts
from serendipeak.studio import translation_representations as representations
from serendipeak.studio import translation_tokens as tokens
from serendipeak.studio.mountain_views import mountain_gone, not_found
from serendipeak.studio.translation_forms import (
    REVIEW_FIELDS,
    LossConfirmationForm,
    MountainTranslationForm,
    submitted_texts,
)

LOCALE = "es"

PUBLISHED, WITHDRAWN = "published", "withdrawn"
FIELDS_BY_NAME = {field.value: field for field in TranslatedField}


@dataclass(frozen=True, slots=True)
class TranslationAdministration:
    """The use cases the Studio's translation screens read and write through."""

    get_translation: GetMountainTranslation
    save: SaveTranslationDraft
    review: ReviewTranslationDraft
    start_working_copy: StartTranslationWorkingCopy
    publish: PublishTranslation
    discard: DiscardTranslationDraft
    withdraw: WithdrawTranslation


def _page_url(slug: str) -> str:
    return reverse("studio:mountain_translation", args=[slug])


def _redirect(slug: str) -> HttpResponseRedirect:
    return HttpResponseRedirect(_page_url(slug))


class _TranslationView(View):
    get_mountain_detail: GetMountainDetail | None = None
    administration: TranslationAdministration | None = None

    def _load(self, slug):
        """The mountain and its Spanish state, read together; None for an unknown slug."""
        try:
            mountain = self.get_mountain_detail.execute(slug).mountain
            state = self._read(mountain)
        except (MountainSlugNotFound, UnknownMountain):
            return None

        return mountain, state

    def _read(self, mountain) -> MountainTranslationState:
        return self.administration.get_translation.execute(mountain.id, LOCALE)

    def _page(self, request, mountain, state, **extra):
        context = representations.page_context(
            mountain, state, can_write=Role(request.user.role).can_write, **extra
        )

        return render(request, "studio/mountain_translation.html", context)

    def _refused(self, request, mountain, message: str, **fields: str):
        """A change made from a page that is no longer current, or that has nothing to act on:
        nothing was written, and the page shown is the one that is current."""
        messages.error(request, message.format(name=mountain.name.en, **fields))

        return _redirect(mountain.slug)

    def _log_publication(self, request, mountain, action: str, *, lost_text: bool, had_draft: bool):
        security_log.log_security_event(
            security_log.TRANSLATION_PUBLICATION_CHANGED,
            user_id=str(request.user.pk),
            role=request.user.role,
            slug=mountain.slug,
            locale=LOCALE,
            action=action,
            lost_text=lost_text,
            had_draft=had_draft,
        )


class MountainTranslationView(_TranslationView):
    """The Spanish translation as it is stored, for anyone who may read the Studio."""

    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded

        return self._page(request, mountain, state)


class EditMountainTranslationView(_TranslationView):
    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded
        if state.published is not None and state.draft is None:
            return self._refused(request, mountain, texts.START_WORKING_COPY)

        return self._page(request, mountain, state, form=MountainTranslationForm(state=state))

    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded

        try:
            version = tokens.read_version(request.POST)
            source = tokens.read_source(request.POST)
        except tokens.MalformedTokens:
            return self._conflict(request, mountain, state)
        # Whatever else is wrong with the text, a page that cannot be saved is told so first:
        # correcting its fields would only lead to the conflict one submission later.
        if version != state.version:
            return self._conflict(request, mountain, state)
        if state.published is not None and state.draft is None:
            return self._refused(request, mountain, texts.START_WORKING_COPY)
        if source != state.source.revision:
            return self._english_changed(request, mountain, state, version)

        form = MountainTranslationForm(request.POST, state=state)
        if not form.is_valid():
            return self._page(request, mountain, state, form=form)

        try:
            saved = self.administration.save.execute(
                mountain.id, LOCALE, form.texts(), seen_version=version, seen_source=source
            )
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._after_race(
                request, mountain, lambda current: self._conflict(request, mountain, current)
            )
        except EnglishSourceChanged:
            return self._after_race(
                request,
                mountain,
                lambda current: self._english_changed(request, mountain, current, version),
            )
        except InvalidTranslation as invalid:
            self._add_violations(form, invalid)

            return self._page(request, mountain, state, form=form)
        except EmptyTranslationDraft:
            form.add_error(None, texts.EMPTY_DRAFT)

            return self._page(request, mountain, state, form=form)

        unchanged = saved.draft == state.draft
        messages.success(
            request,
            (texts.NOTHING_TO_SAVE if unchanged else texts.SAVED).format(name=mountain.name.en),
        )

        return _redirect(mountain.slug)

    @staticmethod
    def _add_violations(form, invalid: InvalidTranslation) -> None:
        for violation in invalid.violations:
            name = violation.field.value
            written = form.cleaned_data.get(name) or ""
            if violation.kind is TranslationViolationKind.WITHOUT_ENGLISH:
                form.add_error(name, texts.NOTHING_TO_TRANSLATE.format(field=name))
                continue
            for rule in violation.rules:
                form.add_error(name, texts.rule_message(violation.field, rule, written))

    def _after_race(self, request, mountain, respond):
        """Answer a change that lost a race, from the records as they are now."""
        try:
            current = self._read(mountain)
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)

        return respond(current)

    def _conflict(self, request, mountain, state):
        """The stored records have moved on. What was written is shown beside them, with no form
        and no token, so it cannot be submitted again as it is."""
        return self._page(request, mountain, state, conflict=submitted_texts(request.POST))

    def _english_changed(self, request, mountain, state, version):
        """Only the English moved. The text written stays in the form, beside the English that is
        current, and the editor saves again knowing it. The page vouches for the version the
        editor saw, so a change to the translation in the meantime still refuses that save."""
        form = MountainTranslationForm(request.POST, state=state)

        return self._page(
            request,
            mountain,
            state,
            form=form,
            english_changed=True,
            changed=tokens.changed_english_fields(request.POST, state.source),
            seen_version=version,
        )


class ReviewMountainTranslationView(_TranslationView):
    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded

        try:
            version = tokens.read_version(request.POST)
            source = tokens.read_source(request.POST)
        except tokens.MalformedTokens:
            return self._refused(request, mountain, texts.CHANGED)
        if version != state.version:
            return self._refused(request, mountain, texts.CHANGED)

        names = request.POST.getlist(REVIEW_FIELDS)
        if not names:
            return self._refused(request, mountain, texts.REVIEW_NOTHING_SELECTED)
        if any(name not in FIELDS_BY_NAME for name in names):
            return self._refused(request, mountain, texts.REVIEW_UNKNOWN_FIELD)
        fields = tuple(FIELDS_BY_NAME[name] for name in dict.fromkeys(names))

        try:
            self.administration.review.execute(
                mountain.id, LOCALE, fields, seen_version=version, seen_source=source
            )
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._refused(request, mountain, texts.CHANGED)
        except EnglishSourceChanged:
            return self._refused(request, mountain, texts.ENGLISH_CHANGED)
        except NoTranslationDraft:
            return self._refused(request, mountain, texts.NO_DRAFT)
        except TranslationNotReviewable:
            return self._refused(request, mountain, texts.REVIEW_NOT_REVIEWABLE)

        labels = ", ".join(representations.LABELS[field].lower() for field in fields)
        messages.success(request, texts.REVIEWED.format(fields=labels))

        return _redirect(mountain.slug)


class StartMountainTranslationCopyView(_TranslationView):
    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded

        try:
            version = tokens.read_version(request.POST)
        except tokens.MalformedTokens:
            return self._refused(request, mountain, texts.CHANGED)
        if version != state.version:
            return self._refused(request, mountain, texts.CHANGED)

        try:
            self.administration.start_working_copy.execute(
                mountain.id, LOCALE, seen_version=version
            )
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._refused(request, mountain, texts.CHANGED)
        except TranslationDraftExists:
            return self._refused(request, mountain, texts.DRAFT_EXISTS)
        except NoPublishedTranslation:
            return self._refused(request, mountain, texts.NO_PUBLISHED)

        messages.success(request, texts.WORKING_COPY_STARTED.format(name=mountain.name.en))

        return HttpResponseRedirect(reverse("studio:mountain_translation_edit", args=[slug]))


class PublishMountainTranslationView(_TranslationView):
    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded

        try:
            version = tokens.read_version(request.POST)
        except tokens.MalformedTokens:
            return self._refused(request, mountain, texts.CHANGED)
        if version != state.version:
            return self._refused(request, mountain, texts.CHANGED)

        try:
            after = self.administration.publish.execute(mountain.id, LOCALE, seen_version=version)
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._refused(request, mountain, texts.CHANGED)
        except NoTranslationDraft:
            return self._refused(request, mountain, texts.NO_DRAFT)
        except TranslationNotPublishable as refused:
            reasons = " ".join(
                representations.blocker_reasons(
                    refused.violations, None if state.draft is None else state.draft.text
                )
            )

            return self._refused(request, mountain, texts.NOT_PUBLISHED, reasons=reasons)

        replaced = state.published is not None and state.published.text != after.published.text
        self._log_publication(request, mountain, PUBLISHED, lost_text=replaced, had_draft=True)
        messages.success(request, texts.PUBLISHED.format(name=mountain.name.en))

        return _redirect(mountain.slug)


class _ConfirmationView(_TranslationView):
    """A destructive change asks first, on a page of its own bound to the version it shows."""

    template_name = ""
    loss_label = ""

    def _available(self, state: MountainTranslationState) -> bool:
        raise NotImplementedError

    def _unavailable(self) -> str:
        raise NotImplementedError

    def _context(self, mountain, state, form) -> dict:
        raise NotImplementedError

    def _form(self, data=None):
        return LossConfirmationForm(data, label=self.loss_label)

    def _confirmation(self, request, mountain, state, form):
        return render(request, self.template_name, self._context(mountain, state, form))

    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded
        if not self._available(state):
            return self._refused(request, mountain, self._unavailable())

        return self._confirmation(request, mountain, state, self._form())

    def _checked(self, request, mountain, state):
        """The version the confirmation was shown for, or the refusal to answer with."""
        try:
            version = tokens.read_version(request.POST)
        except tokens.MalformedTokens:
            return None, self._refused(request, mountain, texts.CHANGED)
        if version != state.version:
            return None, self._refused(request, mountain, texts.CHANGED)

        return version, None


class DiscardMountainTranslationView(_ConfirmationView):
    template_name = "studio/mountain_translation_discard.html"
    loss_label = "I understand that the draft will be deleted for good"

    def _available(self, state):
        return state.draft is not None

    def _unavailable(self):
        return texts.NO_DRAFT

    def _context(self, mountain, state, form):
        return representations.discard_context(mountain, state, form)

    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded
        version, refusal = self._checked(request, mountain, state)
        if refusal is not None:
            return refusal

        form = self._form(request.POST)
        form.is_valid()
        try:
            self.administration.discard.execute(
                mountain.id,
                LOCALE,
                seen_version=version,
                loss_confirmed=form.cleaned_data["loss_confirmed"],
            )
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._refused(request, mountain, texts.CHANGED)
        except NoTranslationDraft:
            return self._refused(request, mountain, texts.NO_DRAFT)
        except DiscardLosesOnlyCopy:
            form.add_error("loss_confirmed", texts.LOSS_NOT_CONFIRMED_DISCARD)

            return self._confirmation(request, mountain, state, form)

        if state.discard_loses_only_copy:
            security_log.log_security_event(
                security_log.TRANSLATION_TEXT_DISCARDED,
                user_id=str(request.user.pk),
                role=request.user.role,
                slug=mountain.slug,
                locale=LOCALE,
            )
            done = texts.DISCARDED_ONLY_COPY
        else:
            done = texts.DISCARDED_KEEPING_PUBLISHED
        messages.success(request, done.format(name=mountain.name.en))

        return _redirect(mountain.slug)


class WithdrawMountainTranslationView(_ConfirmationView):
    template_name = "studio/mountain_translation_withdraw.html"
    loss_label = "I understand that the published text will be lost"

    def _available(self, state):
        return state.published is not None

    def _unavailable(self):
        return texts.NO_PUBLISHED

    def _context(self, mountain, state, form):
        return representations.withdraw_context(mountain, state, form)

    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return not_found(request)
        mountain, state = loaded
        version, refusal = self._checked(request, mountain, state)
        if refusal is not None:
            return refusal

        form = self._form(request.POST)
        form.is_valid()
        try:
            self.administration.withdraw.execute(
                mountain.id,
                LOCALE,
                seen_version=version,
                loss_confirmed=form.cleaned_data["loss_confirmed"],
            )
        except UnknownMountain:
            return mountain_gone(request, mountain.name.en)
        except TranslationChanged:
            return self._refused(request, mountain, texts.CHANGED)
        except NoPublishedTranslation:
            return self._refused(request, mountain, texts.NO_PUBLISHED)
        except WithdrawalLosesPublishedText:
            form.add_error("loss_confirmed", texts.LOSS_NOT_CONFIRMED_WITHDRAW)

            return self._confirmation(request, mountain, state, form)

        self._log_publication(
            request,
            mountain,
            WITHDRAWN,
            lost_text=state.withdrawal_loses_published_text,
            had_draft=state.draft is not None,
        )
        done = texts.WITHDRAWN_KEEPING_DRAFT if state.draft else texts.WITHDRAWN_TO_DRAFT
        messages.success(request, done.format(name=mountain.name.en))

        return _redirect(mountain.slug)
