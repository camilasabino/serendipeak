import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { diffRange, gateProblems, route, selectRouting } from './ci-changes.mjs';

const ALL = { api: true, web: true, contracts: true, scripts: true };
const NONE = { api: false, web: false, contracts: false, scripts: false };

describe('route', () => {
	test('documentation-only commit runs no application job', () => {
		assert.deepEqual(
			route([
				'README.md',
				'docs/media/README.md',
				'docs/media/atlas.en.webp',
				'docs/media/mountain-view.en.webp',
			]),
			NONE,
		);
	});

	test('frontend-only change runs Web only', () => {
		assert.deepEqual(route(['apps/web/src/stage/Stage.tsx', 'apps/web/package.json']), {
			...NONE,
			web: true,
		});
	});

	test('backend-only change runs API only', () => {
		assert.deepEqual(route(['services/api/serendipeak/catalog/slug.py', 'services/api/uv.lock']), {
			...NONE,
			api: true,
		});
	});

	test('backup services run Scripts only', () => {
		assert.deepEqual(route(['services/backup/backup.sh', 'services/offsite-backup/Dockerfile']), {
			...NONE,
			scripts: true,
		});
	});

	test('contract changes run every consumer of the fixtures', () => {
		assert.deepEqual(route(['contracts/v1/catalog.json']), {
			api: true,
			web: true,
			contracts: true,
			scripts: false,
		});
	});

	test('scripts changes run Scripts and Contracts', () => {
		assert.deepEqual(route(['scripts/contracts-lib.mjs']), {
			...NONE,
			contracts: true,
			scripts: true,
		});
	});

	test('mixed documentation and frontend commit runs Web only', () => {
		assert.deepEqual(route(['README.md', 'apps/web/src/index.ts']), { ...NONE, web: true });
	});

	test('mixed frontend and backend commit runs both', () => {
		assert.deepEqual(route(['apps/web/src/index.ts', 'services/api/manage.py']), {
			...NONE,
			web: true,
			api: true,
		});
	});

	for (const path of [
		'.github/workflows/ci.yml',
		'package.json',
		'package-lock.json',
		'.nvmrc',
		'.python-version',
		'commitlint.config.mjs',
		'docker-compose.yml',
		'.husky/commit-msg',
		'.env.example',
		'.gitignore',
		'CLAUDE.md',
		'new-top-level/file.txt',
	]) {
		test(`unclassified or shared path runs everything: ${path}`, () => {
			assert.deepEqual(route(['README.md', path]), ALL);
		});
	}

	test('a path that only resembles a documentation prefix is not documentation', () => {
		assert.deepEqual(route(['docs-tooling/run.sh']), ALL);
		assert.deepEqual(route(['README.md.bak']), ALL);
	});

	test('an empty diff cannot be classified and runs everything', () => {
		assert.deepEqual(route([]), ALL);
	});
});

describe('selectRouting', () => {
	test('a push to main runs every job even when the commit is documentation', () => {
		assert.deepEqual(
			selectRouting({
				eventName: 'push',
				ref: 'refs/heads/main',
				files: ['docs/deployment.md', 'README.md'],
			}),
			ALL,
		);
	});

	test('a push with no ref fails closed to every job', () => {
		assert.deepEqual(selectRouting({ eventName: 'push', files: ['docs/deployment.md'] }), ALL);
		assert.deepEqual(
			selectRouting({ eventName: 'push', ref: '', files: ['apps/web/src/index.ts'] }),
			ALL,
		);
	});

	test('a pull request keeps path routing', () => {
		assert.deepEqual(
			selectRouting({
				eventName: 'pull_request',
				ref: 'refs/pull/12/merge',
				files: ['docs/deployment.md'],
			}),
			NONE,
		);
		assert.deepEqual(
			selectRouting({
				eventName: 'pull_request',
				ref: 'refs/heads/main',
				files: ['services/api/manage.py'],
			}),
			{ ...NONE, api: true },
		);
	});

	test('a documentation push to main cannot pass the gate while application jobs are skipped', () => {
		const routing = selectRouting({
			eventName: 'push',
			ref: 'refs/heads/main',
			files: ['docs/deployment.md'],
		});
		const outputs = Object.fromEntries(
			Object.entries(routing).map(([job, selected]) => [job, String(selected)]),
		);
		const problems = gateProblems({
			changes: { result: 'success', outputs },
			commitlint: { result: 'success' },
			contracts: { result: 'skipped' },
			api: { result: 'skipped' },
			web: { result: 'skipped' },
			scripts: { result: 'skipped' },
		});

		assert.deepEqual(routing, ALL);
		assert.deepEqual(problems.sort(), [
			'api: skipped, expected success',
			'contracts: skipped, expected success',
			'scripts: skipped, expected success',
			'web: skipped, expected success',
		]);
	});
});

describe('diffRange', () => {
	test('pull requests diff against the merge base', () => {
		assert.equal(
			diffRange({ eventName: 'pull_request', baseSha: 'aaa', headSha: 'bbb' }),
			'aaa...bbb',
		);
	});

	test('pushes diff the whole pushed range', () => {
		assert.equal(diffRange({ eventName: 'push', beforeSha: 'aaa', sha: 'bbb' }), 'aaa..bbb');
	});

	test('a new branch or missing before sha has no usable range', () => {
		assert.equal(
			diffRange({ eventName: 'push', beforeSha: '0'.repeat(40), sha: 'bbb' }),
			null,
		);
		assert.equal(diffRange({ eventName: 'push', sha: 'bbb' }), null);
	});

	test('unknown events have no usable range', () => {
		assert.equal(diffRange({ eventName: 'workflow_dispatch' }), null);
	});
});

describe('gateProblems', () => {
	const needs = (routed, results = {}) => ({
		changes: { result: 'success', outputs: routed },
		commitlint: { result: 'success' },
		contracts: { result: 'skipped' },
		api: { result: 'skipped' },
		web: { result: 'skipped' },
		scripts: { result: 'skipped' },
		...results,
	});

	test('passes a documentation-only run where everything else is skipped', () => {
		assert.deepEqual(gateProblems(needs({})), []);
	});

	test('passes when routed jobs succeed', () => {
		assert.deepEqual(
			gateProblems(needs({ web: 'true' }, { web: { result: 'success' } })),
			[],
		);
	});

	test('fails a routed job that failed, was cancelled or was skipped', () => {
		for (const result of ['failure', 'cancelled', 'skipped']) {
			assert.equal(
				gateProblems(needs({ web: 'true' }, { web: { result } })).length,
				1,
				result,
			);
		}
	});

	test('fails an unrouted job that ran', () => {
		assert.equal(gateProblems(needs({}, { api: { result: 'success' } })).length, 1);
	});

	test('fails when commit message validation did not succeed', () => {
		for (const result of ['failure', 'cancelled', 'skipped']) {
			assert.equal(gateProblems(needs({}, { commitlint: { result } })).length, 1, result);
		}
	});

	test('fails when routing itself did not succeed', () => {
		assert.equal(gateProblems({ ...needs({}), changes: { result: 'failure' } }).length, 1);
		assert.equal(gateProblems({}).length, 1);
	});
});

describe('workflow wiring', () => {
	const workflow = readFileSync(
		fileURLToPath(new URL('../.github/workflows/ci.yml', import.meta.url)),
		'utf8',
	);

	test('does not filter the workflow by paths, which would leave required checks pending', () => {
		assert.doesNotMatch(workflow, /^\s+paths(-ignore)?:/m);
	});

	for (const job of ['contracts', 'api', 'web', 'scripts']) {
		test(`${job} is gated on its routing output`, () => {
			const block = workflow.split(new RegExp(`^  ${job}:$`, 'm'))[1]?.split(/^  \w[\w-]*:$/m)[0];
			assert.ok(block, `job ${job} not found`);
			assert.match(block, new RegExp(`needs\\.changes\\.outputs\\.${job} == 'true'`));
		});
	}

	test('fetches full history so push and pull request ranges resolve', () => {
		const changes = workflow.split(/^  changes:$/m)[1].split(/^  \w[\w-]*:$/m)[0];
		assert.match(changes, /fetch-depth: 0/);
		assert.match(changes, /GITHUB_REF: \$\{\{ github\.ref \}\}/);
	});

	test('the gate consumes every other job', () => {
		assert.match(workflow, /needs: \[changes, commitlint, contracts, api, web, scripts\]/);
	});

	test('coverage is collected inside the existing api and web jobs', () => {
		const api = workflow.split(/^  api:$/m)[1]?.split(/^  \w[\w-]*:$/m)[0];
		const web = workflow.split(/^  web:$/m)[1]?.split(/^  \w[\w-]*:$/m)[0];
		const occurrences = (text, needle) => text.split(needle).length - 1;
		// `!cancelled()` is a status function, so GitHub does not also apply
		// success(). A bare outcome comparison would skip publication after a
		// failed assertion. Success does not consult hashFiles, so a green suite
		// with no report still runs the steps and fails them. Failure publishes
		// only when the report is already on disk.
		const publishIf = (reportPath) =>
			`\${{ !cancelled() && (steps.unit.outcome == 'success' || (steps.unit.outcome == 'failure' && hashFiles('${reportPath}') != '')) }}`;

		assert.match(api, /uv run pytest --cov /);
		assert.match(api, /name: coverage-api/);
		assert.match(api, /retention-days: 7/);
		assert.match(api, /if-no-files-found: error/);
		assert.equal(occurrences(api, publishIf('services/api/coverage/coverage.json')), 2);
		assert.equal(occurrences(api, publishIf('services/api/coverage/**')), 1);
		assert.match(api, /actions\/setup-node@/);
		assert.doesNotMatch(api, /if: steps\.unit\.outcome == 'success'/);
		assert.doesNotMatch(api.split('Prepare API coverage for Codecov')[0], /continue-on-error/);

		assert.match(web, /npm run test:cov/);
		assert.match(web, /name: coverage-web/);
		assert.match(web, /retention-days: 7/);
		assert.match(web, /if-no-files-found: error/);
		assert.equal(occurrences(web, publishIf('apps/web/coverage/coverage-summary.json')), 1);
		assert.equal(occurrences(web, publishIf('apps/web/coverage/**')), 1);
		assert.doesNotMatch(web, /if: steps\.unit\.outcome == 'success'/);
		assert.match(web, /npm run test:ssr/);
		assert.match(web, /npm run test:nogl/);
		assert.doesNotMatch(web, /test:webgl/);
		assert.doesNotMatch(web.split('Prepare web coverage for Codecov')[0], /continue-on-error/);

		assert.doesNotMatch(workflow, /r2_smoke/);
		assert.doesNotMatch(workflow, /coveralls|sonarqube/i);
	});

	test('successful coverage uploads one explicit LCOV report and notifies once', () => {
		const expected = [
			['api', 'services/api', 'lcov-api.info', 'api'],
			['web', 'apps/web', 'lcov-web.info', 'web'],
		];
		const afterSuite = "${{ success() && steps.unit.outcome == 'success' }}";
		const afterPrepare =
			"${{ success() && steps.unit.outcome == 'success' && steps.codecov-lcov.outcome == 'success' }}";

		for (const [job, prefix, report, flag] of expected) {
			const block = workflow.split(new RegExp(`^  ${job}:$`, 'm'))[1]?.split(/^  \w[\w-]*:$/m)[0];
			const steps = block.split(/\n(?= {6}- )/);
			const prepare = steps.find((step) => /Prepare .+ coverage for Codecov/.test(step));
			const upload = steps.find((step) => /Upload .+ coverage to Codecov/.test(step));
			const artifact = steps.find((step) => /name: Upload .+ coverage\n/.test(step));
			const summary = steps.find((step) => /Write .+ coverage summary/.test(step));
			assert.ok(prepare, `${job} prepare`);
			assert.ok(upload, `${job} codecov`);
			assert.match(prepare, /\bid:\s*codecov-lcov\b/, job);
			assert.match(upload, /\bid:\s*codecov-upload\b/, job);
			assert.equal(stepIf(prepare, job), afterSuite, job);
			assert.equal(stepIf(upload, job), afterPrepare, job);
			assert.match(prepare, /continue-on-error:\s*true/, job);
			assert.match(upload, /continue-on-error:\s*true/, job);
			assert.match(upload, /timeout-minutes:\s*5/, job);
			assert.match(prepare, /working-directory:\s*\./, job);
			assert.match(
				prepare,
				new RegExp(
					`node scripts/prepare-codecov-lcov\\.mjs ${prefix}/coverage/lcov\\.info ${prefix} "\\$RUNNER_TEMP/${report}"`,
				),
				job,
			);
			assert.match(upload, /token: \${{ secrets\.CODECOV_TOKEN }}/, job);
			assert.match(upload, /disable_search:\s*true/, job);
			assert.match(upload, /fail_ci_if_error:\s*true/, job);
			assert.doesNotMatch(upload, /fail_ci_if_error:\s*false/, job);
			assert.ok(upload.includes(`files: \${{ runner.temp }}/${report}`), job);
			assert.ok(upload.includes(`flags: ${flag}\n`), job);
			assert.doesNotMatch(upload, /use_oidc|directory:|run_command:/, job);
			assert.doesNotMatch(summary, /continue-on-error/, job);
			assert.doesNotMatch(artifact, /continue-on-error/, job);
			assert.ok(steps.indexOf(artifact) < steps.indexOf(prepare), job);
			assert.ok(steps.indexOf(prepare) < steps.indexOf(upload), job);
			assert.match(block, /codecov_upload: \${{ steps\.codecov-upload\.outcome }}/, job);
			assert.doesNotMatch(block, /codecov-upload\.conclusion/, job);
			assert.match(upload, /override_commit: \${{ github\.event\.pull_request\.head\.sha \|\| github\.sha }}/, job);
			assert.match(upload, /override_pr: \${{ github\.event\.pull_request\.number \|\| '' }}/, job);
		}

		assert.equal(
			[...workflow.matchAll(/codecov\/codecov-action@[a-f0-9]{40} # v7\.1\.1/g)].length,
			3,
		);
		const notify = workflow.split(/^  codecov:$/m)[1]?.split(/^  \w[\w-]*:$/m)[0];
		assert.match(notify, /needs: \[api, web\]/);
		assert.match(notify, /if: \${{ !cancelled\(\) }}/);
		assert.match(notify, /timeout-minutes:\s*10/);
		assert.match(notify, /continue-on-error:\s*true/);
		assert.match(notify, /node scripts\/codecov-notify\.mjs/);
		assert.match(notify, /API_RESULT: \${{ needs\.api\.result }}/);
		assert.match(notify, /API_UPLOAD: \${{ needs\.api\.outputs\.codecov_upload }}/);
		assert.match(notify, /WEB_RESULT: \${{ needs\.web\.result }}/);
		assert.match(notify, /WEB_UPLOAD: \${{ needs\.web\.outputs\.codecov_upload }}/);
		assert.match(notify, /run_command:\s*send-notifications/);
		assert.match(notify, /fail_ci_if_error:\s*true/);
		assert.doesNotMatch(notify, /fail_ci_if_error:\s*false/);
		assert.match(
			notify,
			/override_commit: \${{ github\.event\.pull_request\.head\.sha \|\| github\.sha }}/,
		);
		assert.match(notify, /override_pr: \${{ github\.event\.pull_request\.number \|\| '' }}/);
		assert.match(
			notify,
			/if: \${{ steps\.plan\.outcome == 'success' && steps\.plan\.outputs\.notify == 'true' }}/,
		);
		assert.doesNotMatch(notify, /use_oidc|files:|flags:/);
		assert.equal(workflow.match(/needs: \[changes, commitlint, contracts, api, web, scripts\]/g).length, 1);
		assert.doesNotMatch(workflow, /id-token:|use_oidc|pull_request_target/);
		const gate = workflow.split(/^  ci:$/m)[1];
		assert.doesNotMatch(gate, /codecov/);
	});
});

function stepIf(step, label) {
	const match = step.match(/\n\s+if: (.+)/);
	assert.ok(match, `${label} if`);
	return match[1];
}
