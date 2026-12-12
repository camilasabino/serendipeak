from dataclasses import dataclass

from serendipeak.accounts.roles import Role
from serendipeak.studio.access import StudioAccess


@dataclass(frozen=True, slots=True)
class NavigationItem:
    label: str
    url_name: str
    access: StudioAccess
    # Pages that belong to the section, so the item stays marked on them.
    section_url_names: tuple[str, ...] = ()


NAVIGATION = (
    NavigationItem("Overview", "studio:landing", StudioAccess.VIEWER),
    NavigationItem(
        "Mountains",
        "studio:mountain_list",
        StudioAccess.VIEWER,
        section_url_names=(
            "studio:mountain_detail",
            "studio:mountain_new",
            "studio:mountain_edit",
            "studio:mountain_unlist",
            "studio:mountain_delete",
            "studio:mountain_translation",
            "studio:mountain_translation_edit",
            "studio:mountain_translation_copy",
            "studio:mountain_translation_review",
            "studio:mountain_translation_publish",
            "studio:mountain_translation_discard",
            "studio:mountain_translation_withdraw",
        ),
    ),
    NavigationItem(
        "Regions",
        "studio:region_list",
        StudioAccess.VIEWER,
        section_url_names=(
            "studio:region_detail",
            "studio:region_new",
            "studio:region_edit",
            "studio:region_translation",
            "studio:region_translation_edit",
            "studio:region_translation_review",
            "studio:region_translation_remove",
            "studio:region_move",
            "studio:region_delete",
        ),
    ),
    NavigationItem("Daily discoveries", "studio:discovery_list", StudioAccess.VIEWER),
    NavigationItem(
        "Users",
        "studio:user_list",
        StudioAccess.EDITOR,
        section_url_names=("studio:user_edit", "studio:user_password"),
    ),
)


def navigation_for(role: Role) -> tuple[NavigationItem, ...]:
    return tuple(
        item for item in NAVIGATION if item.access is not StudioAccess.EDITOR or role.can_write
    )


def sections_for(role: Role) -> tuple[NavigationItem, ...]:
    return tuple(item for item in navigation_for(role) if item.url_name != "studio:landing")
