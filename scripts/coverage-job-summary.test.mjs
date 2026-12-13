import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { summaryMarkdown } from './coverage-job-summary.mjs';

const script = fileURLToPath(new URL('./coverage-job-summary.mjs', import.meta.url));

describe('summaryMarkdown', () => {
	test('formats an Istanbul summary with four metrics', () => {
		const markdown = summaryMarkdown('Web', {
			total: {
				lines: { pct: 81.5, covered: 163, total: 200 },
				statements: { pct: 80, covered: 160, total: 200 },
				branches: { pct: 70, covered: 70, total: 100 },
				functions: { pct: 'Unknown', covered: 0, total: 0 },
			},
		});

		assert.match(markdown, /^### Web coverage\n/);
		assert.match(markdown, /\| Lines \| 81\.5% \(163\/200\) \|/);
		assert.match(markdown, /\| Statements \| 80% \(160\/200\) \|/);
		assert.match(markdown, /\| Branches \| 70% \(70\/100\) \|/);
		assert.match(markdown, /\| Functions \| n\/a \(0\/0\) \|/);
	});

	test('formats coverage.py lines, branches, and combined coverage separately', () => {
		const markdown = summaryMarkdown('API', {
			totals: {
				covered_lines: 90,
				num_statements: 100,
				percent_statements_covered_display: '90',
				percent_covered_display: '87',
				covered_branches: 40,
				num_branches: 50,
				percent_branches_covered_display: '80',
			},
		});

		assert.match(markdown, /### API coverage/);
		assert.match(markdown, /\| Lines \| 90% \(90\/100\) \|/);
		assert.match(markdown, /\| Branches \| 80% \(40\/50\) \|/);
		assert.match(markdown, /\| Combined \| 87% \(130\/150\) \|/);
		assert.doesNotMatch(markdown, /\| Lines \| 87%/);
		assert.doesNotMatch(markdown, /Functions/);
	});

	test('does not present percent_covered as line coverage when branches are absent', () => {
		const markdown = summaryMarkdown('API', {
			totals: {
				covered_lines: 90,
				num_statements: 100,
				percent_statements_covered_display: '90',
				percent_covered_display: '90',
			},
		});

		assert.match(markdown, /\| Lines \| 90% \(90\/100\) \|/);
		assert.doesNotMatch(markdown, /Combined/);
		assert.doesNotMatch(markdown, /Branches/);
	});

	test('rejects a summary it cannot read', () => {
		assert.throws(() => summaryMarkdown('Web', {}), /Unrecognized coverage summary/);
	});
});

describe('CLI', () => {
	test('prints markdown for a summary file', () => {
		const dir = mkdtempSync(join(tmpdir(), 'coverage-summary-'));
		const file = join(dir, 'coverage-summary.json');
		writeFileSync(
			file,
			JSON.stringify({
				total: {
					lines: { pct: 50, covered: 1, total: 2 },
					statements: { pct: 50, covered: 1, total: 2 },
					branches: { pct: 0, covered: 0, total: 1 },
					functions: { pct: 100, covered: 1, total: 1 },
				},
			}),
		);

		const result = spawnSync(process.execPath, [script, 'Web', file], { encoding: 'utf8' });

		assert.equal(result.status, 0, result.stderr);
		assert.match(result.stdout, /### Web coverage/);
		assert.match(result.stdout, /\| Lines \| 50% \(1\/2\) \|/);
	});

	test('exits when the title or file is missing', () => {
		const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
		assert.equal(result.status, 1);
		assert.match(result.stderr, /usage:/);
	});
});

describe('coverage configuration', () => {
	const read = (path) => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

	test('plain pytest does not measure coverage and nothing fails under a percentage', () => {
		const pyproject = read('../services/api/pyproject.toml');
		const addopts = pyproject.match(/^addopts = .+$/m)[0];
		assert.equal(addopts, `addopts = "-ra --strict-markers -m 'not r2_smoke'"`);
		assert.match(pyproject, /branch = true/);
		assert.doesNotMatch(pyproject, /fail_under/);
	});

	test('web coverage has no required threshold', () => {
		const vitest = read('../apps/web/vitest.config.ts');
		assert.match(vitest, /provider: 'v8'/);
		assert.match(vitest, /reportOnFailure: true/);
		assert.doesNotMatch(vitest, /thresholds/);
	});
});
