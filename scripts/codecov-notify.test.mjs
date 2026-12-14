import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { codecovDecision } from './codecov-notify.mjs';

const script = fileURLToPath(new URL('./codecov-notify.mjs', import.meta.url));

function decide(apiResult, apiUpload, webResult, webUpload) {
	return codecovDecision({ apiResult, apiUpload, webResult, webUpload });
}

describe('codecovDecision', () => {
	test('publishes when a push to main uploaded both flags', () => {
		assert.deepEqual(decide('success', 'success', 'success', 'success'), {
			api: 'uploaded',
			web: 'uploaded',
			notify: true,
		});
	});

	test('publishes an API-only pull request and marks web as skipped by routing', () => {
		assert.deepEqual(decide('success', 'success', 'skipped', ''), {
			api: 'uploaded',
			web: 'skipped',
			notify: true,
		});
	});

	test('publishes a web-only pull request and marks API as skipped by routing', () => {
		assert.deepEqual(decide('skipped', '', 'success', 'success'), {
			api: 'skipped',
			web: 'uploaded',
			notify: true,
		});
	});

	test('publishes a pull request that ran both suites', () => {
		assert.equal(decide('success', 'success', 'success', 'success').notify, true);
	});

	test('stays quiet when routing ran neither suite', () => {
		assert.deepEqual(decide('skipped', '', 'skipped', ''), {
			api: 'skipped',
			web: 'skipped',
			notify: false,
		});
	});

	test('withholds a failed suite instead of carrying its previous report forward', () => {
		assert.deepEqual(decide('failure', 'skipped', 'success', 'success'), {
			api: 'suite-failed',
			web: 'uploaded',
			notify: false,
		});
		assert.equal(decide('success', 'success', 'failure', 'skipped').notify, false);
		assert.equal(decide('failure', 'skipped', 'failure', 'skipped').notify, false);
		assert.equal(decide('failure', '', 'skipped', '').notify, false);
	});

	test('keeps a real upload when a later step in the same job failed', () => {
		assert.deepEqual(decide('failure', 'success', 'skipped', ''), {
			api: 'uploaded',
			web: 'skipped',
			notify: true,
		});
	});

	test('withholds a failed upload', () => {
		assert.deepEqual(decide('success', 'failure', 'success', 'success'), {
			api: 'upload-failed',
			web: 'uploaded',
			notify: false,
		});
		assert.equal(decide('success', 'failure', 'skipped', '').notify, false);
		assert.equal(decide('skipped', '', 'success', 'failure').notify, false);
	});

	test('withholds a passed suite whose report was not prepared', () => {
		assert.deepEqual(decide('success', 'skipped', 'success', 'success'), {
			api: 'not-uploaded',
			web: 'uploaded',
			notify: false,
		});
	});

	test('withholds a cancelled suite', () => {
		assert.deepEqual(decide('cancelled', 'skipped', 'success', 'success'), {
			api: 'cancelled',
			web: 'uploaded',
			notify: false,
		});
		assert.equal(decide('failure', 'cancelled', 'success', 'success').api, 'cancelled');
	});

	test('keeps an upload that was accepted before the job was cancelled', () => {
		assert.deepEqual(decide('cancelled', 'success', 'skipped', ''), {
			api: 'uploaded',
			web: 'skipped',
			notify: true,
		});
	});

	test('distinguishes a routing skip from a failed, missing, or cancelled upload', () => {
		assert.equal(decide('skipped', '', 'success', 'success').api, 'skipped');
		assert.equal(decide('success', 'failure', 'skipped', '').api, 'upload-failed');
		assert.equal(decide('success', 'skipped', 'skipped', '').api, 'not-uploaded');
		assert.equal(decide('success', '', 'skipped', '').api, 'not-uploaded');
		assert.equal(decide('cancelled', '', 'skipped', '').api, 'cancelled');
		assert.equal(decide('failure', 'skipped', 'skipped', '').api, 'suite-failed');
		assert.equal(decide('skipped', 'failure', 'success', 'success').api, 'upload-failed');
		assert.equal(decide('skipped', 'failure', 'success', 'success').notify, false);
	});
});

describe('codecov.yml', () => {
	const yaml = readFileSync(fileURLToPath(new URL('../codecov.yml', import.meta.url)), 'utf8');

	test('publishes on demand and carries a skipped flag forward', () => {
		const config = yaml
			.split('\n')
			.filter((line) => !line.trimStart().startsWith('#'))
			.join('\n');
		assert.match(config, /manual_trigger:\s*true/);
		assert.match(config, /wait_for_ci:\s*false/);
		assert.match(config, /require_ci_to_pass:\s*false/);
		assert.match(config, /show_carryforward_flags:\s*true/);
		assert.match(config, /informational:\s*true/);
		assert.doesNotMatch(config, /after_n_builds/);
		assert.match(config, /api:[\s\S]*paths:[\s\S]*services\/api\/[\s\S]*carryforward:\s*true/);
		assert.match(config, /web:[\s\S]*paths:[\s\S]*apps\/web\/[\s\S]*carryforward:\s*true/);
	});
});

describe('CLI', () => {
	test('records the decision for the workflow', () => {
		const dir = mkdtempSync(join(tmpdir(), 'codecov-notify-'));
		const output = join(dir, 'github-output');

		const result = spawnSync(process.execPath, [script], {
			encoding: 'utf8',
			env: {
				...process.env,
				API_RESULT: 'success',
				API_UPLOAD: 'success',
				WEB_RESULT: 'skipped',
				WEB_UPLOAD: '',
				GITHUB_OUTPUT: output,
			},
		});

		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, /Codecov api: uploaded/);
		assert.match(result.stdout, /Codecov web: skipped/);
		assert.match(result.stdout, /Codecov notify: true/);
		assert.equal(readFileSync(output, 'utf8'), 'notify=true\n');
	});
});
