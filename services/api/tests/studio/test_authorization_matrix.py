import pytest
from django.test import Client, RequestFactory, override_settings
from django.urls import get_resolver, reverse

from serendipeak.accounts.roles import Role
from serendipeak.persistence.models import (
    MountainRegionRecord,
    MountainTranslationDraftRecord,
    MountainTranslationRecord,
    UserRecord,
)
from serendipeak.studio.access import ACCESS_ATTRIBUTE, StudioAccess, declare_access
from serendipeak.studio.middleware import StudioAccessMiddleware
from tests.studio.region_support import parents, region_of, seed
from tests.studio.support import LOGIN_URL
from tests.support.records import mountain_record
from tests.support.region_taxonomy import region
from tests.support.users import create_user

ANONYMOUS = "anonymous"
INACTIVE = "inactive"
VIEWER = "viewer"
EDITOR = "editor"
ACTORS = (ANONYMOUS, INACTIVE, VIEWER, EDITOR)

UNKNOWN_USER = "6f1f1f0e-0000-4000-8000-000000000001"
ALLOWED = ("status", 200)
FORBIDDEN = ("status", 403)


# Every Studio URL name, the request that exercises it, the access it must declare and the
# outcome for each kind of caller. A URL missing here fails test_the_matrix_lists_every_url,
# so adding a page means deciding who may use it.
MATRIX = {
    "studio:landing": {
        "method": "get",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/"),
        VIEWER: ALLOWED,
        EDITOR: ALLOWED,
    },
    "studio:mountain_list": {
        "method": "get",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/"),
        VIEWER: ALLOWED,
        EDITOR: ALLOWED,
    },
    "studio:mountain_detail": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/"),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:mountain_new": {
        "method": "get",
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/new-mountain/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/new-mountain/"),
        VIEWER: FORBIDDEN,
        EDITOR: ALLOWED,
    },
    "studio:mountain_edit": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/edit/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/edit/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_camera": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/camera/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/camera/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_preview": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/preview/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/preview/"),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:mountain_publish": {
        "method": "post",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", LOGIN_URL),
        INACTIVE: ("redirect", LOGIN_URL),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_unlist": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/unlist/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/unlist/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_relist": {
        "method": "post",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", LOGIN_URL),
        INACTIVE: ("redirect", LOGIN_URL),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_delete": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/delete/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/delete/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_translation": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/",
        ),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/"),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:mountain_translation_preview": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/preview/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/preview/",
        ),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:mountain_translation_edit": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/edit/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/edit/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_translation_copy": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/copy/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/copy/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 405),
    },
    "studio:mountain_translation_review": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/review/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/review/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 405),
    },
    "studio:mountain_translation_publish": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/publish/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/publish/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 405),
    },
    "studio:mountain_translation_discard": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/discard/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/discard/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:mountain_translation_withdraw": {
        "method": "get",
        "kwargs": {"slug": "no-such-peak"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/withdraw/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/mountains/no-such-peak/translations/es/withdraw/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:region_list": {
        "method": "get",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/"),
        VIEWER: ALLOWED,
        EDITOR: ALLOWED,
    },
    "studio:region_new": {
        "method": "get",
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/new-region/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/new-region/"),
        VIEWER: FORBIDDEN,
        EDITOR: ALLOWED,
    },
    "studio:region_detail": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/"),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:region_edit": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/edit/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/edit/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:region_move": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/move/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/move/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:region_delete": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/delete/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/delete/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:region_translation": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/"),
        VIEWER: ("status", 404),
        EDITOR: ("status", 404),
    },
    "studio:region_translation_edit": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/edit/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/edit/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:region_translation_review": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/review/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/review/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 405),
    },
    "studio:region_translation_remove": {
        "method": "get",
        "kwargs": {"slug": "no-such-range"},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/remove/",
        ),
        INACTIVE: (
            "redirect",
            f"{LOGIN_URL}?next=/studio/regions/no-such-range/translations/es/remove/",
        ),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:discovery_list": {
        "method": "get",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/daily-discoveries/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/daily-discoveries/"),
        VIEWER: ALLOWED,
        EDITOR: ALLOWED,
    },
    "studio:user_list": {
        "method": "get",
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/users/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/users/"),
        VIEWER: FORBIDDEN,
        EDITOR: ALLOWED,
    },
    "studio:user_edit": {
        "method": "get",
        "kwargs": {"user_id": UNKNOWN_USER},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/users/{UNKNOWN_USER}/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/users/{UNKNOWN_USER}/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:user_password": {
        "method": "get",
        "kwargs": {"user_id": UNKNOWN_USER},
        "declares": StudioAccess.EDITOR,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/users/{UNKNOWN_USER}/password/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/users/{UNKNOWN_USER}/password/"),
        VIEWER: FORBIDDEN,
        EDITOR: ("status", 404),
    },
    "studio:login": {
        "method": "get",
        "declares": StudioAccess.PUBLIC,
        ANONYMOUS: ALLOWED,
        INACTIVE: ALLOWED,
        VIEWER: ("redirect", "/studio/"),
        EDITOR: ("redirect", "/studio/"),
    },
    "studio:logout": {
        "method": "post",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", LOGIN_URL),
        INACTIVE: ("redirect", LOGIN_URL),
        VIEWER: ("redirect", LOGIN_URL),
        EDITOR: ("redirect", LOGIN_URL),
    },
    "studio:password_change": {
        "method": "get",
        "declares": StudioAccess.VIEWER,
        ANONYMOUS: ("redirect", f"{LOGIN_URL}?next=/studio/password/"),
        INACTIVE: ("redirect", f"{LOGIN_URL}?next=/studio/password/"),
        VIEWER: ALLOWED,
        EDITOR: ALLOWED,
    },
}


def studio_routes(patterns=None, namespace=None):
    patterns = get_resolver().url_patterns if patterns is None else patterns
    for pattern in patterns:
        if hasattr(pattern, "url_patterns"):
            yield from studio_routes(pattern.url_patterns, pattern.namespace or namespace)
        elif namespace == "studio":
            yield f"studio:{pattern.name}", pattern.callback


def client_for(actor):
    client = Client()
    if actor == ANONYMOUS:
        return client
    if actor == INACTIVE:
        user = create_user("former-editor", Role.EDITOR)
        client.force_login(user)
        UserRecord.objects.filter(pk=user.pk).update(is_active=False)
    else:
        client.force_login(create_user(actor, Role(actor)))

    return client


def test_the_matrix_lists_every_url():
    routes = dict(studio_routes())

    assert set(routes) == set(MATRIX), (
        "every Studio URL must have a row in the authorization matrix; "
        f"missing: {sorted(set(routes) - set(MATRIX))}, stale: {sorted(set(MATRIX) - set(routes))}"
    )


@pytest.mark.parametrize("name", sorted(MATRIX))
def test_every_view_declares_the_access_the_matrix_expects(name):
    callback = dict(studio_routes())[name]

    assert getattr(callback, ACCESS_ATTRIBUTE) is MATRIX[name]["declares"]


def assert_outcome(response, expected):
    kind, value = expected
    if kind == "status":
        assert response.status_code == value
    else:
        assert response.status_code == 302
        assert response.headers["Location"] == value


@pytest.mark.parametrize("actor", ACTORS)
@pytest.mark.parametrize("name", sorted(MATRIX))
def test_each_caller_gets_the_outcome_the_matrix_lists(db, name, actor):
    row = MATRIX[name]
    client = client_for(actor)

    response = getattr(client, row["method"])(reverse(name, kwargs=row.get("kwargs")))

    assert_outcome(response, row[actor])


def test_a_viewer_is_refused_an_editor_only_page_and_an_editor_is_not(db):
    def view(request):
        return None

    declare_access(StudioAccess.EDITOR, view)
    middleware = StudioAccessMiddleware(lambda request: None)

    outcomes = {}
    for role in Role:
        request = RequestFactory().get("/studio/anything/")
        request.user = create_user(f"{role.value}-user", role)
        response = middleware.process_view(request, view, (), {})
        outcomes[role] = None if response is None else response.status_code

    assert outcomes == {Role.EDITOR: None, Role.VIEWER: 403}


@override_settings(ROOT_URLCONF="tests.studio.undeclared_urls")
@pytest.mark.parametrize("actor", ACTORS)
def test_a_view_that_declares_no_access_is_refused_for_everyone(db, actor):
    response = client_for(actor).get("/studio/undeclared/")

    assert response.status_code == 403
    assert b"reached" not in response.content


@pytest.mark.parametrize("actor", ACTORS)
def test_an_unknown_studio_url_is_a_plain_404(db, actor):
    assert client_for(actor).get("/studio/no-such-page/").status_code == 404


@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
def test_an_anonymous_write_is_sent_to_sign_in_without_a_return_address(db, method):
    response = getattr(Client(), method)(reverse("studio:password_change"))

    assert response.status_code == 302
    assert response.headers["Location"] == LOGIN_URL


def test_the_public_api_is_not_behind_the_studio_gate(db):
    assert Client().get("/healthz").status_code in (200, 503)


USER_WRITES = (
    ("studio:user_edit", {"role": "viewer", "is_active": "on", "shown": "viewer:active"}),
    ("studio:user_password", {"new_password1": "x", "new_password2": "x"}),
)


@pytest.mark.parametrize("actor", [ANONYMOUS, INACTIVE, VIEWER])
@pytest.mark.parametrize(("name", "data"), USER_WRITES)
def test_only_an_active_editor_can_post_to_the_user_screens(db, name, data, actor):
    target = create_user("target", Role.VIEWER)
    before = UserRecord.objects.values_list("role", "is_active", "password").get(pk=target.pk)

    response = client_for(actor).post(reverse(name, kwargs={"user_id": target.pk}), data)

    assert response.status_code in (302, 403)
    if response.status_code == 302:
        assert response.headers["Location"] == LOGIN_URL
    assert (
        UserRecord.objects.values_list("role", "is_active", "password").get(pk=target.pk) == before
    )


MOUNTAIN_TRANSLATION_WRITES = (
    ("studio:mountain_translation_edit", {"name": "Cumbre"}),
    ("studio:mountain_translation_copy", {}),
    ("studio:mountain_translation_review", {"fields": "name"}),
    ("studio:mountain_translation_publish", {}),
    ("studio:mountain_translation_discard", {"loss_confirmed": "on"}),
    ("studio:mountain_translation_withdraw", {"loss_confirmed": "on"}),
)


@pytest.mark.parametrize("actor", [ANONYMOUS, INACTIVE, VIEWER])
@pytest.mark.parametrize(("name", "data"), MOUNTAIN_TRANSLATION_WRITES)
def test_only_an_active_editor_can_post_to_the_translation_screens(db, name, data, actor):
    record = mountain_record(slug="lone-peak", name_en="Lone Peak")
    record.save()
    before = translation_rows()

    response = client_for(actor).post(reverse(name, kwargs={"slug": "lone-peak"}), data)

    assert response.status_code in (302, 403)
    if response.status_code == 302:
        assert response.headers["Location"] == LOGIN_URL
    assert translation_rows() == before


def translation_rows():
    return (
        MountainTranslationRecord.objects.count(),
        MountainTranslationDraftRecord.objects.count(),
    )


REGION_WRITES = (
    ("studio:region_new", {}, {"name_en": "Karakoram"}),
    ("studio:region_edit", {"slug": "lone-range"}, {"name_en": "Renamed"}),
    ("studio:region_move", {"slug": "lone-range"}, {"parent": "root", "confirmed": "yes"}),
    ("studio:region_delete", {"slug": "lone-range"}, {}),
    ("studio:region_translation_edit", {"slug": "lone-range"}, {"name": "Solitaria"}),
    ("studio:region_translation_review", {"slug": "lone-range"}, {}),
    ("studio:region_translation_remove", {"slug": "lone-range"}, {}),
)


@pytest.mark.parametrize("actor", [ANONYMOUS, INACTIVE, VIEWER])
@pytest.mark.parametrize(("name", "kwargs", "data"), REGION_WRITES)
def test_only_an_active_editor_can_post_to_the_region_screens(db, name, kwargs, data, actor):
    seed([region("andes"), region("lone-range")])
    before = (parents(), region_of("lone-range").name_en, MountainRegionRecord.objects.count())

    response = client_for(actor).post(reverse(name, kwargs=kwargs), data)

    assert response.status_code in (302, 403)
    if response.status_code == 302:
        assert response.headers["Location"] == LOGIN_URL
    assert (
        parents(),
        region_of("lone-range").name_en,
        MountainRegionRecord.objects.count(),
    ) == before


@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
@pytest.mark.parametrize(
    ("name", "actor", "status"),
    [
        ("studio:region_list", VIEWER, 405),
        ("studio:region_list", EDITOR, 405),
        ("studio:region_detail", VIEWER, 405),
        ("studio:region_detail", EDITOR, 405),
    ],
)
def test_the_region_list_and_pages_accept_no_write(db, name, actor, status, method):
    seed([region("andes")])
    kwargs = {"slug": "andes"} if name == "studio:region_detail" else None

    response = getattr(client_for(actor), method)(reverse(name, kwargs=kwargs))

    assert response.status_code == status


@pytest.mark.parametrize("method", ["put", "patch", "delete"])
@pytest.mark.parametrize(
    "name",
    ["studio:region_new", "studio:region_edit", "studio:region_move", "studio:region_delete"],
)
def test_no_region_can_be_replaced_or_deleted_by_a_bare_http_verb(db, name, method):
    seed([region("andes"), region("lone-range")])
    kwargs = None if name == "studio:region_new" else {"slug": "lone-range"}

    response = getattr(client_for(EDITOR), method)(reverse(name, kwargs=kwargs))

    assert response.status_code == 405
    assert MountainRegionRecord.objects.filter(slug="lone-range").exists()


@pytest.mark.parametrize("method", ["post", "put", "patch", "delete"])
@pytest.mark.parametrize(
    ("name", "actor", "status"),
    [
        ("studio:discovery_list", VIEWER, 405),
        ("studio:discovery_list", EDITOR, 405),
        ("studio:user_list", VIEWER, 403),
        ("studio:user_list", EDITOR, 405),
    ],
)
def test_daily_discoveries_and_the_user_list_accept_no_write(db, name, actor, status, method):
    response = getattr(client_for(actor), method)(reverse(name))

    assert response.status_code == status


@pytest.mark.parametrize("method", ["put", "patch", "delete"])
def test_no_user_can_be_deleted_or_replaced_through_the_studio(db, method):
    target = create_user("target", Role.VIEWER)
    client = client_for(EDITOR)

    for name in ("studio:user_edit", "studio:user_password"):
        response = getattr(client, method)(reverse(name, kwargs={"user_id": target.pk}))

        assert response.status_code == 405
    assert UserRecord.objects.filter(pk=target.pk).exists()
