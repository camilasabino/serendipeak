from urllib.parse import urlencode

from django.contrib import messages
from django.http import HttpResponseRedirect
from django.shortcuts import redirect, render
from django.views import View

from serendipeak.catalog.errors import MountainNotInDraft, MountainSlugNotFound
from serendipeak.catalog.issue_preview_token import IssuePreviewToken
from serendipeak.catalog.issue_translation_preview_token import IssueTranslationPreviewToken
from serendipeak.catalog.translation_changes import NoTranslationDraft
from serendipeak.studio import security_log


class MountainPreviewView(View):
    """Hands a signed-in user to the web preview of a draft.

    Issuing writes nothing, so a GET is enough. The token travels in the URL fragment, which the
    browser never sends to any server or as a Referer; the web page exchanges it for a cookie
    and removes it from the address bar.
    """

    issue_preview: IssuePreviewToken | None = None
    web_origin: str = ""

    def get(self, request, slug):
        try:
            grant = self.issue_preview.execute(slug)
        except MountainSlugNotFound:
            return render(request, "studio/mountain_not_found.html", status=404)
        except MountainNotInDraft:
            messages.info(
                request, "This mountain is already public, so there is nothing to preview."
            )

            return redirect("studio:mountain_detail", slug=slug)

        security_log.log_security_event(
            security_log.PREVIEW_ISSUED,
            user_id=str(request.user.pk),
            role=request.user.role,
            slug=grant.slug,
        )
        fragment = urlencode({"token": grant.token, "slug": grant.slug})

        return HttpResponseRedirect(f"{self.web_origin}/preview#{fragment}")


class MountainTranslationPreviewView(View):
    """Hands a signed-in user to the web preview of the saved Spanish translation draft.

    Like the preview of a draft mountain, issuing writes nothing and the token travels in the URL
    fragment. The locale is part of the Studio address, not read from the request, and it is the
    signed token, not the fragment, that the API trusts.
    """

    issue_preview: IssueTranslationPreviewToken | None = None
    web_origin: str = ""
    locale: str = "es"

    def get(self, request, slug):
        try:
            grant = self.issue_preview.execute(slug, self.locale)
        except MountainSlugNotFound:
            return render(request, "studio/mountain_not_found.html", status=404)
        except NoTranslationDraft:
            messages.info(
                request, "There is no saved Spanish draft to preview. Save a draft to preview it."
            )

            return redirect("studio:mountain_translation", slug=slug)

        # The event names who asked and for what, never the token or any translated text.
        security_log.log_security_event(
            security_log.TRANSLATION_PREVIEW_ISSUED,
            user_id=str(request.user.pk),
            role=request.user.role,
            slug=grant.slug,
            locale=grant.locale,
        )
        fragment = urlencode({"token": grant.token, "slug": grant.slug, "locale": grant.locale})

        return HttpResponseRedirect(f"{self.web_origin}/preview#{fragment}")
