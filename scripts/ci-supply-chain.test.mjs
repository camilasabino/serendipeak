import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

const workflow = read('../.github/workflows/ci.yml');
const webgl = read('../.github/workflows/webgl.yml');
const dependabot = read('../.github/dependabot.yml');
const reference = read('../docs/engineering/developer-reference.md');

const PINS = {
	'actions/checkout': ['3d3c42e5aac5ba805825da76410c181273ba90b1', 'v7.0.1'],
	'actions/setup-node': ['8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce', 'v7.2.0'],
	'actions/upload-artifact': ['cf430e030ddbb5b0abf93d22962f4752f3646cd9', 'v7.0.2'],
	'astral-sh/setup-uv': ['36300bab3f61b84e19f32b6bd26b7897f3c7e951', 'v10.4.2'],
	'codecov/codecov-action': ['303a32d7a59b442fa8d48b6a1cc6825c09c847a5', 'v7.1.1'],
};

function jobBlock(name) {
	const block = workflow.split(new RegExp(`^  ${name}:$`, 'm'))[1]?.split(/^  \w[\w-]*:$/m)[0];
	assert.ok(block, `job ${name} not found`);
	return block;
}

describe('action pins', () => {
	test('every external action is pinned to the current release SHA', () => {
		for (const source of [workflow, webgl]) {
			const uses = [...source.matchAll(/uses: (\S+) # (\S+)/g)];
			const everyUse = [...source.matchAll(/uses: \S+/g)];
			assert.equal(everyUse.length, uses.length);
			assert.ok(uses.length > 0);
			for (const [, ref, comment] of uses) {
				const at = ref.lastIndexOf('@');
				const action = ref.slice(0, at);
				const pin = ref.slice(at + 1);
				assert.ok(PINS[action], action);
				assert.equal(pin, PINS[action][0], action);
				assert.equal(comment, PINS[action][1], action);
			}
			assert.doesNotMatch(source, /uses: \S+@v\d/);
		}
	});

	test('every checkout refuses to persist credentials', () => {
		for (const [source, count] of [
			[workflow, 8],
			[webgl, 2],
		]) {
			const steps = source.split(/\n(?=      - )/);
			const checkouts = steps.filter((step) => step.includes('actions/checkout@'));
			assert.equal(checkouts.length, count);
			for (const step of checkouts) {
				assert.match(step, /persist-credentials: false/);
				assert.doesNotMatch(step, /persist-credentials: true/);
			}
		}
	});

	test('workflow permissions stay read-only', () => {
		assert.match(workflow, /^permissions:\n  contents: read\n/m);
		assert.doesNotMatch(workflow, /contents: write/);
	});

	test('each job has a timeout and the long suites keep headroom', () => {
		assert.match(jobBlock('changes'), /timeout-minutes: 10/);
		assert.match(jobBlock('commitlint'), /timeout-minutes: 10/);
		assert.match(jobBlock('contracts'), /timeout-minutes: 10/);
		assert.match(jobBlock('scripts'), /timeout-minutes: 10/);
		assert.match(jobBlock('ci'), /timeout-minutes: 10/);
		assert.match(jobBlock('api'), /timeout-minutes: 30/);
		assert.match(jobBlock('web'), /timeout-minutes: 30/);
		assert.match(jobBlock('web'), /npm run test:ssr/);
		assert.match(jobBlock('web'), /npm run test:nogl/);
	});

	test('the aggregate gate and path routing are unchanged', () => {
		assert.match(workflow, /cancel-in-progress: true/);
		assert.match(workflow, /needs: \[changes, commitlint, contracts, api, web, scripts\]/);
		assert.match(jobBlock('ci'), /if: always\(\)/);
		assert.doesNotMatch(workflow, /^\s+paths(-ignore)?:/m);
		for (const job of ['contracts', 'api', 'web', 'scripts']) {
			assert.match(jobBlock(job), new RegExp(`needs\\.changes\\.outputs\\.${job} == 'true'`));
		}
	});
});

describe('webgl workflow', () => {
	test('runs only by hand, with read-only access and no secrets', () => {
		assert.match(webgl, /^on:\n  workflow_dispatch:\n\npermissions:\n  contents: read\n/m);
		assert.doesNotMatch(webgl, /contents: write/);
		assert.doesNotMatch(webgl, /secrets\./);
	});

	test('splits the production suite in six bounded shards', () => {
		assert.match(webgl, /shard: \[1, 2, 3, 4, 5, 6\]/);
		assert.match(webgl, /--shard=\$\{\{ matrix\.shard \}\}\/6/);
		assert.match(webgl, /fail-fast: false/);
		assert.equal(webgl.match(/timeout-minutes: \d+/g).length, 2);
		assert.equal(webgl.match(/--global-timeout=\d+/g).length, 2);
		assert.doesNotMatch(webgl, /--retries|WEBGL_LIVE|test:webgl:live/);
	});
});

describe('dependabot', () => {
	test('vitest and @vitest/* move together ahead of the generic dev group', () => {
		const web = dependabot.split('directory: /apps/web')[1].split('package-ecosystem: uv')[0];
		const vitest = web.indexOf('\n      vitest:\n');
		const generic = web.indexOf('\n      npm-dev-minor-patch:\n');
		assert.ok(vitest !== -1 && generic !== -1 && vitest < generic);
		assert.match(web, /patterns:\n          - 'vitest'\n          - '@vitest\/\*'/);
		assert.match(web, /- 'vitest'\n          - '@vitest\/\*'\n          - '@playwright\/test'/);
		assert.doesNotMatch(dependabot.split('directory: /apps/web')[0], /\n      vitest:\n/);
	});

	test('coverage and pytest-cov stay in the shared dev group', () => {
		const uv = dependabot.split('package-ecosystem: uv')[1].split('package-ecosystem:')[0];
		assert.match(uv, /not a lockstep group/);
		assert.match(uv, /coverage\[toml\]>=7\.10\.6/);
		assert.doesNotMatch(uv, /- 'pytest-cov'/);
		assert.doesNotMatch(uv, /- 'coverage'/);
		assert.match(uv, /py-dev-minor-patch:/);
	});

	test('preserves schedules, cooldown, the Django line, and no automerge', () => {
		const blocks = dependabot.split(/\n  - package-ecosystem: /).slice(1);
		assert.equal(blocks.length, 4);
		const block = (ecosystem, directory) => {
			const found = blocks.filter(
				(entry) =>
					entry.startsWith(`${ecosystem}\n`) &&
					entry.includes(`\n    directory: ${directory}\n`),
			);
			assert.equal(found.length, 1, `${ecosystem} ${directory}`);
			return found[0];
		};
		const semverCooldown = [
			'    cooldown:',
			'      default-days: 7',
			'      semver-major-days: 30',
			'      semver-minor-days: 14',
			'      semver-patch-days: 7',
		].join('\n');
		const rootNpm = block('npm', '/');
		const webNpm = block('npm', '/apps/web');
		const uv = block('uv', '/services/api');
		const actions = block('github-actions', '/');

		for (const entry of [rootNpm, webNpm, uv, actions]) {
			assert.match(entry, /\n    schedule:\n      interval: monthly\n/);
			assert.doesNotMatch(entry, /interval: weekly/);
			assert.match(entry, /time: '06:00'\n/);
			assert.match(entry, /timezone: America\/Argentina\/Buenos_Aires\n/);
			assert.doesNotMatch(entry, /^\s*day:/m);
			assert.doesNotMatch(entry, /default-days: 3/);
		}
		for (const entry of [rootNpm, webNpm, uv]) {
			assert.ok(entry.includes(semverCooldown), entry.slice(0, 40));
		}
		assert.match(actions, /\n    cooldown:\n      default-days: 7\n/);
		assert.doesNotMatch(actions, /semver-(major|minor|patch)-days:/);
		assert.equal(dependabot.match(/interval: monthly/g).length, 4);
		assert.equal(dependabot.match(/default-days: 7/g).length, 4);
		assert.equal(dependabot.match(/semver-major-days: 30/g).length, 3);
		assert.equal(dependabot.match(/semver-minor-days: 14/g).length, 3);
		assert.equal(dependabot.match(/semver-patch-days: 7/g).length, 3);
		assert.doesNotMatch(dependabot, /^\s*day:/m);
		assert.doesNotMatch(dependabot, /interval: weekly/);
		assert.doesNotMatch(dependabot, /default-days: 3/);
		assert.doesNotMatch(dependabot, /multi-ecosystem-groups/);
		assert.match(
			webNpm,
			/dependency-name: '@types\/node'\n {8}update-types: \['version-update:semver-major'\]/,
		);
		assert.match(uv, /dependency-name: django/);
		assert.match(uv, /version-update:semver-major/);
		assert.match(uv, /version-update:semver-minor/);
		assert.match(uv, /django>=6\.1\.2,<6\.2/);
		assert.match(dependabot, /dependency-name: django/);
		assert.match(dependabot, /version-update:semver-major/);
		assert.match(dependabot, /version-update:semver-minor/);
		assert.match(dependabot, /django>=6\.1\.2,<6\.2/);
		assert.doesNotMatch(dependabot, /^\s*auto-merge:/m);
		assert.match(dependabot, /This file does not enable\n# automerge\./);
		assert.match(dependabot, /while its CI is pending or failing/);
	});

	test('the developer reference records the review and merge rules', () => {
		assert.match(reference, /first day of each month/);
		assert.match(reference, /06:00 `America\/Argentina\/Buenos_Aires`/);
		assert.match(
			reference,
			/30 days when it is major, 14 days when it is minor and 7 days when it is a patch/,
		);
		assert.match(reference, /GitHub Actions uses one 7-day cooldown for every version update/);
		assert.match(
			reference,
			/Security updates stay independent of this schedule and of the cooldown/,
		);
		assert.doesNotMatch(reference, /opens weekly update pull requests/);
		assert.doesNotMatch(reference, /three days after release/);
		assert.match(reference, /need an explicit review/);
		assert.match(reference, /No automerge is configured/);
		assert.match(
			reference,
			/Do not merge a Dependabot pull request while the aggregate CI check is pending or failing/,
		);
		assert.match(reference, /minor and major Django updates stay ignored/);
	});
});
