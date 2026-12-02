import type { Coordinates } from '../api/contract';
import type { ScreenPoint } from '../stage/globe/atlasMarkers';

/** The place under a right-click, and where on the view the menu for it is drawn. */
export interface ContextMenuState {
	place: Coordinates;
	at: ScreenPoint;
}

/**
 * The menu of actions for one place on one view, open or not. Opening again replaces the place, and
 * closing a menu that is not open announces nothing; the snapshot is the same object until it
 * changes.
 */
export class PlaceContextMenu {
	private readonly listeners = new Set<() => void>();
	private state: ContextMenuState | undefined;

	snapshot(): ContextMenuState | undefined {
		return this.state;
	}

	subscribe(listener: () => void): () => void {
		this.listeners.add(listener);

		return () => this.listeners.delete(listener);
	}

	open(state: ContextMenuState): void {
		this.move(state);
	}

	close(): void {
		if (this.state !== undefined) {
			this.move(undefined);
		}
	}

	dispose(): void {
		this.state = undefined;
		this.listeners.clear();
	}

	private move(next: ContextMenuState | undefined): void {
		this.state = next;
		for (const listener of [...this.listeners]) {
			listener();
		}
	}
}
