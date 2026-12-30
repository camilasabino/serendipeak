import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ScreenBox } from '../stage/globe/atlasMarkers';
import { boxWithin, runsUnder, stageBoxes } from '../stage/stageBoxes';
import { findTitleSpot, type TitleSpot } from './titleSpot';
import { REST_MS, viewMotion } from '../stage/ViewMotion';

/** The canvas and the buttons that send the camera somewhere; the mode switch and the panels are neither. */
const MOVERS = 'canvas, [data-view-controls] button';
const RETURNS_HOME = '[data-returns-home]';
/** Marks that stand on a real place, and so go before the title. */
const PLACES =
	'[data-summit-sign]:not([data-away]), [data-nearby-slug][data-mode="summit"] [data-part="disc"], [data-nearby-slug][data-mode="summit"]:not([data-label="none"]) [data-part="label"]';
/** Chips keep clear of the title's place, but not of any other it may take. */
const CHIPS = '[data-nearby-slug]:is([data-mode="edge"], [data-mode="bearing"]) [data-part="chip"]';
/** While the title is not in its own place, how often the place is looked at again. */
const RECHECK_MS = 500;
const EDGE_PX = 12;
/** The title signs the foot of the view, so it never rises into the upper part of the stage. */
const HIGHEST = 0.4;
/** How many times its own place is looked at again after a rest: names and finer terrain settle in that time. */
const HOME_LOOKS = 6;
/** The title's fade out, during which it must not move. */
const FADE_MS = 140;

type Place = TitleSpot | 'home' | 'none';

/**
 * The day's title steps aside while the reader moves the view and comes back once it rests: to its own
 * place if no mark on a real place came to rest there, or else to the nearest free one near the
 * stage's foot. It keeps its size and style, so without room for it there it stays out until there
 * is. In the view each mountain opens with, and after Reset, the title keeps its own place. It only
 * ever moves unseen.
 *
 * Closing the details sheet dismisses the title too, however the view moves meanwhile. Opening it
 * counts as a movement: the title returns after the same rest, to the place the same rules give it.
 */
export function useTitleAway(
	title: RefObject<HTMLElement | null>,
	/** The mountain presented, or undefined while there is no title to look after, as over the map. */
	slug: string | undefined,
	/** Whether the reader closed the details sheet. */
	dismissed = false
): boolean {
	const dismissedNow = useRef(dismissed);
	const comeBack = useRef<() => void>(undefined);
	const [returning, setReturning] = useState(false);
	const [wasDismissed, setWasDismissed] = useState(dismissed);
	// Adjusted while rendering, so the title never paints between the sheet opening and its rest.
	if (dismissed !== wasDismissed) {
		setWasDismissed(dismissed);
		setReturning(!dismissed && slug !== undefined);
	}
	const [moving, setMoving] = useState(false);
	const [homeless, setHomeless] = useState(false);
	const lastPlace = useRef<{ slug: string; place: Place; toHome: boolean }>(undefined);

	useEffect(() => {
		const element = title.current;
		const stage = element?.closest<HTMLElement>('[data-stage]');
		if (slug === undefined || !element || !stage) return;
		let place: Place = 'home';
		// The terrain keeps its view while the map is up, so its title comes back to the same place.
		const last = lastPlace.current?.slug === slug ? lastPlace.current : undefined;
		let toHome = last?.toHome ?? true;
		let looks = 0;
		let recheck: ReturnType<typeof setTimeout> | undefined;

		const take = (next: Place) => {
			place = next;
			lastPlace.current = { slug, place, toHome };
			stand(element, stage, next);
			setHomeless(next === 'none');
			clearTimeout(recheck);
			looks = toHome ? 0 : HOME_LOOKS;
			if (next !== 'home' || looks > 0) recheck = setTimeout(lookAgain, RECHECK_MS);
		};
		const lookAgain = () => {
			if (viewMotion.isMoving() || dismissedNow.current) return;
			if (place !== 'none' && isFree(element, stage, place)) {
				if (place !== 'home' || --looks > 0) recheck = setTimeout(lookAgain, RECHECK_MS);
				return;
			}
			if (place === 'none') return take(choose(element, stage));
			setHomeless(true);
			recheck = setTimeout(() => {
				if (!viewMotion.isMoving() && !dismissedNow.current) take(choose(element, stage));
			}, FADE_MS);
		};

		const asked = (event: Event) =>
			event.target instanceof Element ? event.target.closest(MOVERS) : null;
		const press = (event: PointerEvent) => {
			const mover = asked(event);
			if (!mover) return;
			toHome = mover.querySelector(RETURNS_HOME) !== null;
			viewMotion.press(event.pointerId);
		};
		const nudge = (event: Event) => {
			const mover = asked(event);
			if (!mover) return;
			toHome = mover.querySelector(RETURNS_HOME) !== null;
			viewMotion.touched();
		};
		const release = (event: PointerEvent) => viewMotion.release(event.pointerId);
		const unsubscribe = viewMotion.subscribe(() => {
			const now = viewMotion.isMoving();
			if (now) clearTimeout(recheck);
			else settle();
			setMoving(now);
		});
		// While dismissed there is nothing to place: it is worked out on return, for the view of that moment.
		const settle = () => {
			if (!dismissedNow.current) take(toHome ? 'home' : choose(element, stage));
			else lastPlace.current = { slug, place, toHome };
		};
		comeBack.current = () => {
			if (!viewMotion.isMoving()) settle();
		};
		const size = new ResizeObserver(() => {
			viewMotion.resized();
			if (place !== 'home' && !viewMotion.isMoving()) {
				clearTimeout(recheck);
				recheck = setTimeout(lookAgain, RECHECK_MS);
			}
		});
		size.observe(stage);
		const options = { capture: true, passive: true };
		stage.addEventListener('pointerdown', press, options);
		stage.addEventListener('wheel', nudge, options);
		stage.addEventListener('keydown', nudge, options);
		window.addEventListener('pointerup', release, options);
		window.addEventListener('pointercancel', release, options);

		take(last?.place ?? 'home');

		return () => {
			stage.removeEventListener('pointerdown', press, options);
			stage.removeEventListener('wheel', nudge, options);
			stage.removeEventListener('keydown', nudge, options);
			window.removeEventListener('pointerup', release, options);
			window.removeEventListener('pointercancel', release, options);
			size.disconnect();
			unsubscribe();
			clearTimeout(recheck);
			viewMotion.reset();
			stand(element, stage, 'home');
			setMoving(false);
			setHomeless(false);
		};
	}, [title, slug]);

	useEffect(() => {
		dismissedNow.current = dismissed;
		if (!returning) return;
		const rest = setTimeout(() => {
			comeBack.current?.();
			setReturning(false);
		}, REST_MS);
		return () => clearTimeout(rest);
	}, [dismissed, returning]);

	return dismissed || returning || moving || homeless;
}

function within(stage: HTMLElement, box: DOMRect): ScreenBox {
	return boxWithin(stage.getBoundingClientRect(), box);
}

/** Puts the title in a place. The terrain's dusk stays at home: elsewhere the title brings its own. */
function stand(title: HTMLElement, stage: HTMLElement, place: Place): void {
	title.style.translate = '';
	delete title.dataset.moved;
	viewMotion.titleHome = undefined;
	if (typeof place === 'string') return;

	const home = within(stage, title.getBoundingClientRect());
	title.style.translate = `${place.left - home.left}px ${place.top - home.top}px`;
	title.dataset.moved = '';
	viewMotion.titleHome = home;
}

function choose(title: HTMLElement, stage: HTMLElement): Place {
	stand(title, stage, 'home');
	if (isFree(title, stage, 'home')) return 'home';
	const home = within(stage, title.getBoundingClientRect());
	const { clientWidth, clientHeight } = stage;
	const area = {
		left: 0,
		top: clientHeight * HIGHEST,
		right: clientWidth - EDGE_PX,
		bottom: clientHeight - EDGE_PX
	};
	const size = { width: home.right - home.left, height: home.bottom - home.top };
	return findTitleSpot(home, size, area, placesOf(stage).concat(others(stage))) ?? 'none';
}

function isFree(title: HTMLElement, stage: HTMLElement, place: Place): boolean {
	const places = placesOf(stage);
	if (place === 'home') {
		return !textBoxes(title, stage).some((box) => runsUnder(box, places));
	}
	return !runsUnder(within(stage, title.getBoundingClientRect()), places.concat(others(stage)));
}

function placesOf(stage: HTMLElement): ScreenBox[] {
	return boxesOf(stage, PLACES).concat(viewMotion.sign);
}

function others(stage: HTMLElement): ScreenBox[] {
	return boxesOf(stage, CHIPS).concat(stageBoxes(stage));
}

function boxesOf(stage: HTMLElement, selector: string): ScreenBox[] {
	return [...stage.querySelectorAll(selector)]
		.filter(
			(mark) =>
				!mark.closest('[inert]') && mark.checkVisibility?.({ visibilityProperty: true }) !== false
		)
		.map((mark) => within(stage, mark.getBoundingClientRect()))
		.filter(({ left, right }) => right > left);
}

/** The title is only its letters, so a mark may stand in the free end of a line. */
function textBoxes(title: HTMLElement, stage: HTMLElement): ScreenBox[] {
	const range = document.createRange();
	return [...title.children].flatMap((line) => {
		range.selectNodeContents(line);
		// A letter's box is taller than its line, which is set tight.
		const { top, bottom } = within(stage, line.getBoundingClientRect());
		return [...range.getClientRects()].map((box) => {
			const text = within(stage, box);
			return { ...text, top: Math.max(text.top, top), bottom: Math.min(text.bottom, bottom) };
		});
	});
}
