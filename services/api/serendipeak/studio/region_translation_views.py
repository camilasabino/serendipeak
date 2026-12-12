from django.contrib import messages
from django.http import HttpResponseRedirect
from django.shortcuts import render
from django.urls import reverse
from django.views import View

from serendipeak.accounts.roles import Role
from serendipeak.catalog.region_changes import RegionNameTaken
from serendipeak.catalog.regions import UnknownRegion
from serendipeak.catalog.translation_changes import (
    EnglishSourceChanged,
    InvalidRegionTranslation,
    NoRegionTranslation,
    TranslationChanged,
)
from serendipeak.studio import region_messages as texts
from serendipeak.studio import region_translation_representations as representations
from serendipeak.studio import security_log
from serendipeak.studio.region_refusals import name_taken_message
from serendipeak.studio.region_translation_forms import EXPLICIT, RegionTranslationForm
from serendipeak.studio.region_views import RegionAdministration, region_gone, region_not_found

LOCALE = "es"

SAVED, REVIEWED, REMOVED = "saved", "reviewed", "removed"


def _translation_url(slug: str) -> str:
    return reverse("studio:region_translation", args=[slug])


def _log(request, slug: str, action: str) -> None:
    security_log.log_security_event(
        security_log.REGION_TRANSLATION_CHANGED,
        user_id=str(request.user.pk),
        role=request.user.role,
        slug=slug,
        locale=LOCALE,
        action=action,
    )


class _RegionTranslationView(View):
    administration: RegionAdministration | None = None

    def _load(self, slug):
        """The directory, the region and its Spanish state, read together; None for an unknown
        slug."""
        directory = self.administration.get_directory.execute()
        summary = directory.find(slug)
        if summary is None:
            return None
        state = self.administration.get_translation.execute(summary.id, LOCALE)

        return directory, summary, state

    def _page(self, request, directory, summary, state, **extra):
        context = representations.page_context(
            directory,
            summary,
            state,
            can_write=Role(request.user.role).can_write,
            **extra,
        )

        return render(request, "studio/region_translation.html", context)

    def _gone(self, request, summary):
        return region_gone(request, summary.region.name.en)


class RegionTranslationView(_RegionTranslationView):
    """The Spanish name as it is saved, for anyone who may read the Studio."""

    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        directory, summary, state = loaded

        return self._page(request, directory, summary, state)


class EditRegionTranslationView(_RegionTranslationView):
    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        directory, summary, state = loaded

        return self._page(
            request, directory, summary, state, form=RegionTranslationForm(state=state)
        )

    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        directory, summary, state = loaded

        form = RegionTranslationForm(request.POST, state=state)
        if not form.is_valid():
            seen = request.POST.get("seen_revision")
            if seen and seen != state.revision:
                # Correcting a field of text that can no longer be saved would only lead to the
                # conflict one submission later.
                return self._page(
                    request, directory, summary, state, conflict=representations.conflict(form)
                )

            return self._page(request, directory, summary, state, form=form)

        cleaned = form.cleaned_data
        try:
            self.administration.save_translation.execute(
                summary.id,
                LOCALE,
                cleaned["name"],
                article=cleaned["article"],
                seen_revision=cleaned["seen_revision"],
                seen_english_name=cleaned["seen_english_name"],
            )
        except UnknownRegion:
            return self._gone(request, summary)
        except TranslationChanged:
            # Nothing is offered to resubmit: the text the editor wrote is shown beside what is
            # saved now, and the form is only built again from the saved state.
            return self._page(
                request, directory, summary, state, conflict=representations.conflict(form)
            )
        except EnglishSourceChanged as error:
            return self._page(
                request,
                directory,
                summary,
                state,
                form=self._rebuilt_for_current_english(request, state),
                english_changed_from=cleaned["seen_english_name"],
                error=error,
            )
        except InvalidRegionTranslation:
            form.add_error("name", texts.TRANSLATION_NAME_REQUIRED)

            return self._page(request, directory, summary, state, form=form)
        except RegionNameTaken as error:
            form.add_error("name", name_taken_message(error, directory))

            return self._page(request, directory, summary, state, form=form)

        _log(request, summary.slug, SAVED)
        messages.success(request, texts.TRANSLATION_SAVED.format(name=summary.region.name.en))

        return HttpResponseRedirect(_translation_url(summary.slug))

    @staticmethod
    def _rebuilt_for_current_english(request, state):
        """The submitted text again, now beside the English that is current. The translation did
        not change (that is judged first), so its token is still the current one; only the
        English name the form was written against is replaced, and the editor saves again."""
        data = request.POST.copy()
        data["seen_revision"] = state.revision
        data["seen_english_name"] = state.english_name
        data["article_decision"] = EXPLICIT

        return RegionTranslationForm(data, state=state)


class ReviewRegionTranslationView(_RegionTranslationView):
    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        _, summary, _ = loaded
        name = summary.region.name.en

        try:
            self.administration.review_translation.execute(
                summary.id,
                LOCALE,
                seen_revision=request.POST.get("seen_revision", ""),
                seen_english_name=request.POST.get("seen_english_name", ""),
            )
        except UnknownRegion:
            return self._gone(request, summary)
        except NoRegionTranslation:
            messages.info(request, texts.TRANSLATION_NONE.format(name=name))
        except TranslationChanged:
            messages.error(request, texts.TRANSLATION_CHANGED.format(name=name))
        except EnglishSourceChanged:
            messages.error(request, texts.TRANSLATION_ENGLISH_CHANGED.format(name=name))
        else:
            _log(request, summary.slug, REVIEWED)
            messages.success(request, texts.TRANSLATION_REVIEWED.format(name=name))

        return HttpResponseRedirect(_translation_url(summary.slug))


class RemoveRegionTranslationView(_RegionTranslationView):
    """Asks first: the Spanish name goes, and readers of Spanish get the English one."""

    def get(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        directory, summary, state = loaded
        if state.translation is None:
            messages.info(request, texts.TRANSLATION_NONE.format(name=summary.region.name.en))

            return HttpResponseRedirect(_translation_url(slug))

        return self._confirmation(request, directory, summary, state)

    def post(self, request, slug):
        loaded = self._load(slug)
        if loaded is None:
            return region_not_found(request)
        directory, summary, state = loaded
        name = summary.region.name.en

        try:
            self.administration.remove_translation.execute(
                summary.id, LOCALE, seen_revision=request.POST.get("seen_revision", "")
            )
        except UnknownRegion:
            return self._gone(request, summary)
        except NoRegionTranslation:
            messages.info(request, texts.TRANSLATION_NONE.format(name=name))
        except TranslationChanged:
            messages.error(request, texts.TRANSLATION_CHANGED.format(name=name))
        except RegionNameTaken as error:
            return self._confirmation(
                request, directory, summary, state, refusal=name_taken_message(error, directory)
            )
        else:
            _log(request, summary.slug, REMOVED)
            messages.success(request, texts.TRANSLATION_REMOVED.format(name=name))

        return HttpResponseRedirect(_translation_url(summary.slug))

    def _confirmation(self, request, directory, summary, state, refusal=None):
        context = representations.removal_context(directory, summary, state, refusal)

        return render(request, "studio/region_translation_remove.html", context)
