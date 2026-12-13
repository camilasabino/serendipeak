from collections.abc import Callable, Collection, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from enum import StrEnum
from typing import Protocol
from uuid import UUID

from serendipeak.catalog.entities import (
    CandidateMountain,
    CanonicalCamera,
    Continent,
    Coordinates,
    Country,
    Mountain,
    MountainIndexEntry,
    MountainStatus,
    PrimaryImage,
)
from serendipeak.catalog.mountain_update import MountainUpdate
from serendipeak.catalog.new_mountain import NewMountain
from serendipeak.catalog.preview_claims import PreviewClaims
from serendipeak.catalog.publication import PublicationViolation
from serendipeak.catalog.region_changes import MountainRegionUpdate, NewMountainRegion
from serendipeak.catalog.regions import MountainRegion
from serendipeak.catalog.relocation import RelocationOutcome, RelocationRule
from serendipeak.catalog.status_transitions import Gate, StatusTransition
from serendipeak.catalog.translation_coverage import (
    MountainTranslationCoverage,
    RegionTranslationCoverage,
)
from serendipeak.catalog.translations import MountainTranslationState, RegionTranslationState


class MountainRepository(Protocol):
    """Public reads. Each takes the locale its reader asked for, one of PUBLIC_LOCALES: the
    mountain's English texts and, for another locale, the published translation of that locale
    in its slot of LocalizedText, never a working draft or any other locale's text. A region name
    holds its translation in that locale, with its article; continent and country names hold
    every language they are stored in."""

    def find_public_by_slug(self, slug: str, locale: str) -> Mountain | None:
        """Return the active or inactive mountain whose slug equals slug exactly, with its image.

        Returns None for an unknown slug and for a draft mountain.
        """

    def find_public_by_former_slug(self, slug: str, locale: str) -> Mountain | None:
        """Return the active or inactive mountain that once had slug as its public slug, with its
        image, under its current slug.

        Returns None when no mountain ever had slug, for a draft mountain, and for the slug of a
        mountain that has taken it back, which find_public_by_slug answers.
        """

    def list_active_candidates(self) -> Sequence[CandidateMountain]:
        """Return the id and slug of every active mountain, ordered by slug code points.

        Returns an empty sequence when no mountain is active.
        """

    def list_active_index(self, locale: str) -> Sequence[MountainIndexEntry]:
        """Return the index entry of every active mountain, with its continent, countries and
        region path, ordered by slug code points, in a number of queries that does not grow with
        the catalog or depend on the locale.

        Returns an empty sequence when no mountain is active.
        """


class MountainCatalogReader(Protocol):
    """Reads for the editorial screens: every status is visible, drafts included."""

    def list_all(self) -> Sequence[Mountain]:
        """Return every mountain with its image, continent, countries and region path, in no
        particular order. Returns an empty sequence for an empty catalog."""

    def find_by_slug(self, slug: str) -> Mountain | None:
        """Return the mountain whose slug equals slug exactly, whatever its status.

        Returns None for an unknown slug.
        """

    def find_by_id(self, mountain_id: UUID) -> Mountain | None:
        """Return the mountain with this id, whatever its status.

        Returns None for an unknown id.
        """

    def find_by_id_in_locale(self, mountain_id: UUID, locale: str) -> Mountain | None:
        """Return the mountain with this id, whatever its status, as a reader of locale sees its
        geography: continent and country names, and the names and articles of its regions that
        are translated.

        Its own name, summary and description are the English ones only: no translated text,
        published or draft, is read, so the caller supplies whichever it means to show.

        Returns None for an unknown id.
        """


class Clock(Protocol):
    def now(self) -> datetime:
        """Return the current instant as an aware UTC datetime."""


class PreviewTokens(Protocol):
    """Capability tokens that let the holder read one mountain's saved draft for a short time."""

    def issue(self, mountain_id: UUID, now: datetime) -> str:
        """Return a token for the English draft of this mountain that stops working after the
        preview lifetime."""

    def issue_translation(self, mountain_id: UUID, locale: str, now: datetime) -> str:
        """Return a token for the saved translation draft of this mountain in locale, which stops
        working after the preview lifetime and is good for nothing else."""

    def verify(self, token: str, now: datetime) -> PreviewClaims | None:
        """Return what the token grants, or None when it is forged, malformed, expired or of
        another kind. The reasons are deliberately not distinguished."""


@dataclass(frozen=True, slots=True)
class GeographyOptions:
    """The reference data an editor chooses from, in no particular order."""

    continents: Sequence[Continent]
    countries: Sequence[Country]
    regions: Sequence[MountainRegion]


class GeographyOptionsReader(Protocol):
    def read(self) -> GeographyOptions:
        """Return every continent, country and region. A table without rows reads as an empty
        sequence."""


class StatusChangeOutcome(StrEnum):
    APPLIED = "applied"
    NOT_FOUND = "not_found"
    WRONG_STATUS = "wrong_status"
    REJECTED = "rejected"


@dataclass(frozen=True, slots=True)
class StatusChange:
    outcome: StatusChangeOutcome
    status: MountainStatus | None
    violations: tuple[PublicationViolation, ...] = ()


class MountainStatusStore(Protocol):
    def change_status(
        self,
        mountain_id: UUID,
        transition: StatusTransition,
        gate: Gate,
    ) -> StatusChange:
        """Move the mountain from transition.source to transition.target, atomically.

        The mountain is read and written under one lock, so concurrent changes to the same
        mountain run one at a time and the gate judges exactly the state that is then written.
        The gate runs only when the mountain is in transition.source; a non-empty answer
        rejects the change and nothing is written.

        APPLIED carries the new status. NOT_FOUND carries none. WRONG_STATUS and REJECTED carry
        the unchanged status. Any mountain status is addressable, drafts included.
        """


class CameraChange(StrEnum):
    APPLIED = "applied"
    NOT_FOUND = "not_found"
    STALE = "stale"
    LOCATION_CHANGED = "location_changed"


class MountainCameraStore(Protocol):
    def replace_camera(
        self,
        mountain_id: UUID,
        camera: CanonicalCamera,
        expected: CanonicalCamera | None,
        expected_coordinates: Coordinates,
    ) -> CameraChange:
        """Replace the mountain's camera with camera if the mountain is still as it was read.

        The coordinates and the camera are compared and written under one lock, so concurrent
        changes to the same mountain run one at a time and a change based on an outdated reading
        is never written. expected_coordinates are the ones the camera was composed on. They are
        checked on their own, because a move clears the camera and two cameras that are both
        absent compare equal. expected None means the mountain has no camera. Both comparisons
        are exact.

        APPLIED means camera is stored and nothing else about the mountain but its update time
        changed. NOT_FOUND, LOCATION_CHANGED and STALE write nothing; LOCATION_CHANGED wins when
        both comparisons fail. Any mountain status is addressable, drafts included, and the
        status is never changed.
        """


class MountainLocationStore(Protocol):
    def relocate(
        self,
        mountain_id: UUID,
        coordinates: Coordinates,
        rule: RelocationRule,
    ) -> RelocationOutcome:
        """Move the mountain to coordinates and clear its camera, atomically, if rule allows it.

        The mountain is read and written under one lock, so concurrent changes to the same
        mountain run one at a time and the rule judges exactly the state that is then written.
        The rule receives the stored status and coordinates. On APPLIED the new location and the
        removal of the whole camera, framing included, are written together and nothing else but
        the update time changes. Every other outcome writes nothing; NOT_FOUND is the store's
        own. Any mountain status is addressable, drafts included, and the status is never
        changed.
        """


class MountainCreationStore(Protocol):
    def create_draft(self, mountain: NewMountain, image: PrimaryImage | None) -> Mountain:
        """Store mountain as a draft with image as its photograph, atomically, and return it.

        The mountain, its photograph and its country links are written together or not at all.
        With no image the draft has no photograph record.
        The status is draft, the camera is absent and both timestamps are the store's. The
        photograph's own file is not part of mountain: image already describes it. Repeated
        country codes are one link. The returned mountain is what was stored, with its
        continent, countries and region path.

        Raises SlugTaken when a mountain already has the slug or once had it as its public slug,
        UnknownContinent for a continent code, UnknownRegion for a region id and
        UnknownCountries for country codes that reference data does not hold, and writes
        nothing. When several apply, the first of them in this order is raised.
        """


class MountainUpdateStore(Protocol):
    def update(
        self,
        mountain_id: UUID,
        update: MountainUpdate,
        gate: Gate,
        image: PrimaryImage | None = None,
    ) -> Mountain:
        """Write the content and geography of the mountain, atomically, and return it as stored.

        The mountain is locked first, so concurrent changes to the same mountain run one at a
        time, and the state the gate judges is exactly the one written. The columns of update
        and the country links change together or not at all; repeated country codes are one
        link, and a mountain whose state already equals update is not written. The status, the
        coordinates, the camera and the translated texts are never touched. When image is
        given it replaces the stored photograph, whose row is created for a mountain that has
        none, in the same write; its objects are already in storage and update.photograph
        (the uploaded file) is not read here. When image is None and update.credit is given, the
        credit columns of the stored photograph change and its file does not. When
        update.remove_photograph is set, the photograph record is deleted, with its credit, and
        the objects it pointed to are left alone. Otherwise the photograph is untouched. The
        gate receives the mountain as it would be stored, whatever its status, and a non-empty
        answer rejects the update.

        A change of slug on an active or inactive mountain keeps the old slug as one of its former
        slugs, for good, in the same write; a draft's old slug is released. A mountain may take
        back one of its own former slugs.

        The summary length limit is judged here, under the lock, against the summary the mountain
        has: update.stored_summary is only what spares the earlier check, and never decides.

        Raises UnknownMountain, InvalidMountain (SUMMARY_INVALID) for a changed summary over the
        length limit, SlugTaken (the current or former slug of another mountain),
        UnknownContinent, UnknownRegion and UnknownCountries for references that reference data
        does not hold, MountainHasNoPhotograph for a credit given to a mountain without a
        photograph row, and PublicationRejected with the gate's answer, and writes nothing. When
        several apply, the first of them in this order is raised.
        """


class MountainTranslationStore(Protocol):
    def read(self, mountain_id: UUID, locale: str) -> MountainTranslationState:
        """Return the English, published translation and draft of the mountain in locale, all as
        of the same instant. Raises UnknownMountain."""

    def change(
        self,
        mountain_id: UUID,
        locale: str,
        change: Callable[[MountainTranslationState], MountainTranslationState],
    ) -> MountainTranslationState:
        """Apply change to the state of the mountain in locale, atomically, and return the result.

        The mountain is locked first, so changes of its translations, its English and its status
        run one at a time, and change receives the state as it is under that lock. The published
        translation and the draft it returns are stored, and the per-language columns follow them,
        all together or not at all; its English is ignored. A state returned unchanged writes
        nothing, and no other locale is touched.

        Raises UnknownMountain, and whatever change raises, writing nothing.
        """

    def change_many(
        self,
        locale: str,
        mountain_ids: Collection[UUID],
        change: Callable[
            [Mapping[UUID, MountainTranslationState]], Mapping[UUID, MountainTranslationState]
        ],
    ) -> Mapping[UUID, MountainTranslationState]:
        """Apply change to the states of several mountains in locale, all or none.

        The mountains that exist are locked in a fixed order, so two calls over overlapping
        mountains never wait for each other in a cycle, and so are the other writers of each
        mountain as in change. change receives their states as they are under the locks, of one
        instant; an id with no mountain is absent from them. It returns the states to store, and
        a mountain it leaves out or returns unchanged writes nothing. The per-language columns
        follow, all in one transaction: whatever change raises, or any write fails, writes
        nothing.
        """


class TranslationCoverageReader(Protocol):
    """Reads of every mountain's and region's translation state in one locale, for the screens
    and audits that look at the whole catalog. Neither operation locks, and each is one read of
    its own instant."""

    def read_mountains(self, locale: str) -> Sequence[MountainTranslationCoverage]:
        """Return every mountain, of any status, with its published translation and draft in
        locale beside its current English, ordered by slug. Returns an empty sequence for an
        empty catalog."""

    def read_regions(self, locale: str) -> Sequence[RegionTranslationCoverage]:
        """Return every region with its translation in locale and the number of published
        mountains that point at it directly, ordered by slug. Returns an empty sequence for an
        empty taxonomy."""


class RegionTranslationStore(Protocol):
    def read_translation(self, region_id: UUID, locale: str) -> RegionTranslationState:
        """Return the English name of the region and its translation in locale. Raises
        UnknownRegion."""

    def change_translation(
        self,
        region_id: UUID,
        locale: str,
        change: Callable[[RegionTranslationState], RegionTranslationState],
    ) -> RegionTranslationState:
        """Apply change to the translation of the region in locale, atomically, and return the
        result.

        It is serialized with every other write of the taxonomy, and change receives the state as
        it is then. The translation it returns is stored, or removed when None, and the
        per-language column follows it. A state returned unchanged writes nothing, and no other
        locale is touched.

        Raises UnknownRegion, RegionNameTaken when a sibling serves the name the region would have
        in locale, ignoring case (roots are exempt), and whatever change raises, writing nothing.

        In an editorial language a region is served under its translation, else its English name,
        so this covers a new or changed translated name against the siblings' translations and
        English names, and a removal against the English name that takes its place.
        """


class DraftMountainDeletionStore(Protocol):
    def delete_draft(self, mountain_id: UUID) -> None:
        """Delete the mountain with its photograph record, country links, published translations
        and translation drafts, atomically.

        The mountain is locked first and its status is judged under that lock, so a concurrent
        publication either finishes before the check or finds the mountain gone. The stored
        photograph objects are not touched.

        Raises UnknownMountain, MountainNotDraft for a mountain that is not a draft and
        MountainReferenced for a mountain that a daily discovery refers to, and deletes nothing.
        """


class MountainRegionStore(Protocol):
    """The writes of the region taxonomy. They share one port because they share one invariant
    and one lock: the structure of the tree, and the sibling names and Wikidata items that
    depend on it, change one write at a time. Each operation is atomic and writes nothing when
    it raises. None of them reassigns a child region or a mountain."""

    def create(self, region: NewMountainRegion) -> MountainRegion:
        """Store region with a new id and return it as stored, without translations.

        Raises UnknownRegion for a parent that does not exist, RegionSlugTaken, RegionNameTaken
        for a sibling that has the English name or, in an editorial language, already serves that
        name as its translation, ignoring case (roots are exempt), and RegionWikidataTaken. When
        several apply, the first of them in this order is raised. The catalog snapshot load does
        not judge sibling names: it restores what was stored.
        """

    def update(self, region_id: UUID, update: MountainRegionUpdate) -> MountainRegion:
        """Replace the English name and the Wikidata item of the region and return it as stored.

        The id, the slug, the parent and every translation (rows, review sources, articles and
        per-language columns) never change here, so an English edit only makes translations need
        review. A region whose state already equals update is not written.

        Raises UnknownRegion, RegionNameTaken (a sibling has the English name, or, when the region
        has no translation in an editorial language and the English name changes, serves it there
        as its translation) and RegionWikidataTaken, in that order. A collision already stored
        never blocks an update that does not change the English name.
        """

    def move(self, region_id: UUID, parent_id: UUID | None) -> MountainRegion:
        """Make parent_id the parent of the region, or a root when it is None, and return it.

        Its descendants and its mountains are not touched: they point at the moved region. A
        region already under that parent is not written.

        Raises UnknownRegion for the region or for the parent, RegionWouldDescendFromItself
        when the parent is the region or one of its descendants, and RegionNameTaken, in that
        order, for the English name, or for the name the region is served under in a language (its
        translation, else its English name) when a child of the parent serves it there.
        """

    def delete(self, region_id: UUID) -> None:
        """Delete the region and its translations.

        Raises UnknownRegion and RegionInUse, with the number of its child regions and
        mountains, when either exists. Nothing is moved or cascaded.
        """


@dataclass(frozen=True, slots=True)
class CountedRegion:
    region: MountainRegion
    # Mountains whose own region is this one, of any status; descendants are not counted.
    direct_mountains: int


@dataclass(frozen=True, slots=True)
class RegionMountain:
    id: UUID
    slug: str
    # English: the only language the Studio shows a mountain in.
    name: str
    status: MountainStatus
    region_id: UUID


class MountainRegionReader(Protocol):
    """Reads of the taxonomy for the editorial screens. Neither operation locks."""

    def read_all(self) -> Sequence[CountedRegion]:
        """Return every region with the number of mountains that point at it, in no particular
        order. Returns an empty sequence for an empty taxonomy."""

    def list_mountains(self, region_ids: Collection[UUID]) -> Sequence[RegionMountain]:
        """Return the mountains of any status whose region is one of region_ids, in no particular
        order. Returns an empty sequence for no ids."""
