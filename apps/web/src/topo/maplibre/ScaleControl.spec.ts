import { describe, expect, it, vi } from 'vitest';
import { ScaleControl } from './ScaleControl';

// MapLibre's scale as far as this control relies on it: it writes the figure on its own events.
vi.mock('maplibre-gl', () => ({
	ScaleControl: class {
		readonly options: { maxWidth: number };
		private container = { textContent: '' };

		constructor(options: { maxWidth: number }) {
			this.options = options;
		}

		onAdd(map: FakeMap) {
			const container = Object.assign(this.container, {
				classList: { add: () => {} },
				setAttribute: () => {}
			});
			map.on('move', this.write);
			map.on('projectiontransition', this.write);
			return container;
		}

		onRemove() {}

		setUnit() {
			this.write();
		}

		private readonly write = () => {
			this.container.textContent = '3000\u00a0mi';
		};
	}
}));

class FakeMap {
	private readonly listeners = new Map<string, Set<() => void>>();

	on(event: string, listener: () => void) {
		this.listeners.set(event, (this.listeners.get(event) ?? new Set()).add(listener));
	}

	off(event: string, listener: () => void) {
		this.listeners.get(event)?.delete(listener);
	}

	fire(event: string) {
		this.listeners.get(event)?.forEach((listener) => listener());
	}
}

function addedTo(map: FakeMap, locale: 'en' | 'es') {
	const control = new ScaleControl('imperial', locale, 120);
	const container = control.onAdd(map as never);

	return { control, container };
}

describe('ScaleControl wording', () => {
	it.each(['move', 'projectiontransition'])('words the figure MapLibre writes on %s', (event) => {
		const map = new FakeMap();
		const { container } = addedTo(map, 'es');

		map.fire(event);

		expect(container.textContent).toBe('3\u202f000\u00a0mi');
	});

	it("goes back to MapLibre's own figure in English", () => {
		const map = new FakeMap();
		const { control, container } = addedTo(map, 'es');
		map.fire('move');

		control.setLocale('en');

		expect(container.textContent).toBe('3000\u00a0mi');
	});
});
