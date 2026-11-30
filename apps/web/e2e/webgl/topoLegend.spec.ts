import type { Page } from '@playwright/test';
import {
	ACONCAGUA,
	DESKTOP,
	expect,
	expectReadyStage,
	test,
	type StageProbe
} from './support/stage';

const STYLE_URL = 'https://styles.maptoolkit.org/hiking-en.json';
const SUMMIT = { latitude: -32.6531487, longitude: -70.0119607 };

// A style carrying the provider's legend contract: one tagged line across the summit, so the legend
// has exactly one entry to list. The published style is exercised by hand, not by this suite.
const LEGEND_STYLE = {
	version: 8,
	name: 'e2e',
	metadata: {
		'maptoolkit:legend': {
			version: 1,
			groups: { border: { label: { en: 'Borders' }, order: 30 } },
			entries: { 'border:admin_province': { label: { en: 'Province border' }, order: 101 } }
		}
	},
	sources: {
		line: {
			type: 'geojson',
			data: {
				type: 'Feature',
				properties: {},
				geometry: {
					type: 'LineString',
					coordinates: [
						[SUMMIT.longitude - 0.5, SUMMIT.latitude],
						[SUMMIT.longitude + 0.5, SUMMIT.latitude]
					]
				}
			}
		}
	},
	layers: [
		{ id: 'ground', type: 'background', paint: { 'background-color': '#2b3a2f' } },
		{
			id: 'border_admin_province',
			type: 'line',
			source: 'line',
			paint: { 'line-color': '#9a4f9a', 'line-width': 2 },
			metadata: { 'maptoolkit:legend': { role: 'main', group: 'border', key: 'admin_province' } }
		}
	]
};

const region = (page: Page) => page.getByRole('region', { name: /^Topographic map around/ });
const toggle = (page: Page) =>
	region(page).getByRole('button', { name: 'Show or hide the legend' });
const panel = (page: Page) => region(page).locator('.maplibre-legend-control-panel');

async function openTopo(page: Page, probe: StageProbe) {
	probe.tolerate({ requests: /hiking-en\.json \(net::ERR_ABORTED\)/ });
	await page.route(STYLE_URL, (route) => route.fulfill({ json: LEGEND_STYLE }));
	await page.goto(`/mountains/${ACONCAGUA.slug}`);
	await expectReadyStage(page);
	await page.getByRole('button', { name: 'Topo map' }).click();
	await expect(toggle(page)).toBeVisible({ timeout: 60_000 });
}

test.describe('@webgl @lifecycle topographic map legend', () => {
	test('lists what the style tags in view, closes with Escape and leaves nothing behind', async ({
		page,
		probe
	}) => {
		await page.setViewportSize(DESKTOP);
		await openTopo(page, probe);

		await test.step('starts closed', async () => {
			await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
			await expect(panel(page)).toBeHidden();
		});

		await test.step('opens onto the entries of the current view', async () => {
			await toggle(page).click();
			await expect(toggle(page)).toHaveAttribute('aria-expanded', 'true');
			await expect(panel(page)).toContainText('Borders');
			await expect(panel(page)).toContainText('Province border');
		});

		await test.step('Escape closes it and hands the focus back to the button', async () => {
			await page.keyboard.press('Escape');
			await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
			await expect(toggle(page)).toBeFocused();
		});

		await test.step('the close button closes it too', async () => {
			await toggle(page).click();
			await region(page).getByRole('button', { name: 'Close the legend' }).click();
			await expect(toggle(page)).toHaveAttribute('aria-expanded', 'false');
		});

		await test.step('leaving the topographic view removes the control', async () => {
			await page.getByRole('button', { name: '3D terrain' }).click();
			await expect(region(page)).toHaveCount(0);
			await expect(page.locator('.maplibre-legend-control')).toHaveCount(0);
		});
	});
});
