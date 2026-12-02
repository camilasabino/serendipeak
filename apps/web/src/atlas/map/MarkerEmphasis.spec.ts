import { describe, expect, it } from 'vitest';
import { MarkerEmphasis } from './MarkerEmphasis';

describe('MarkerEmphasis', () => {
	it('tells a late subscriber the current mountain, then each change, until unsubscribed', () => {
		const emphasis = new MarkerEmphasis();
		emphasis.set('olympus');
		const heard: (string | undefined)[] = [];

		const stop = emphasis.subscribe((slug) => heard.push(slug));
		emphasis.set('olympus');
		emphasis.set(undefined);
		stop();
		emphasis.set('aconcagua');

		expect(heard).toEqual(['olympus', undefined]);
	});
});
