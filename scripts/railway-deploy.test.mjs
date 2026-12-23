import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { runRailwayDeploy, summarize } from './railway-deploy.mjs';
import {
	CRON_QUIET_BEFORE_MS,
	CRON_SCHEDULE_SKEW_MS,
	DEPLOY_POLL_TIMEOUT_MS,
	SERVICES,
	assessCron,
	commitHashOf,
	hasPendingMigration,
	matchesWatch,
	parseCiJobs,
	parseCiRuns,
	parseGraphql,
	pathsFromNameStatus,
	planDeployment,
	pollDeployment,
	recoverDeployment,
	relationshipOf,
	selectBaseline,
} from './railway-deploy-plan.mjs';

function sha(label) {
	return Buffer.from(label).toString('hex').padEnd(40, '0').slice(0, 40);
}

const base = sha('base');
const apiCommit = sha('api1');
const webCommit = sha('web1');
const backupCommit = sha('bak1');
const docs = sha('docs');

// Equality on the parsed host. A trusted name placed in the userinfo, path, query, or a
// lookalike hostname is a different host and must not select that API.
function requestHostname(url) {
	try {
		return new URL(url).hostname;
	} catch {
		return null;
	}
}

function isGitHubApiHost(url) {
	return requestHostname(url) === 'api.github.com';
}

function isRailwayApiHost(url) {
	return requestHostname(url) === 'backboard.railway.com';
}

describe('request host classification', () => {
	test('recognizes the GitHub and Railway API hosts', () => {
		assert.equal(isGitHubApiHost('https://api.github.com/repos/acme/app/actions/runs?per_page=1'), true);
		assert.equal(isGitHubApiHost(new URL('https://api.github.com/repos/acme/app')), true);
		assert.equal(isRailwayApiHost('https://backboard.railway.com/graphql/v2'), true);
		assert.equal(isRailwayApiHost(new URL('https://backboard.railway.com/graphql/v2')), true);
	});

	test('rejects hostnames that only embed a trusted domain', () => {
		assert.equal(isGitHubApiHost('https://api.github.com.evil.example/hooks'), false);
		assert.equal(isGitHubApiHost('https://evilapi.github.com/repos/acme/app'), false);
		assert.equal(isRailwayApiHost('https://backboard.railway.com.attacker.test/graphql/v2'), false);
		assert.equal(isRailwayApiHost('https://notbackboard.railway.com/graphql/v2'), false);
		assert.equal(isGitHubApiHost('https://api.github.com@evil.example/repos/acme/app'), false);
		assert.equal(isRailwayApiHost('https://backboard.railway.com@evil.example/graphql/v2'), false);
	});

	test('rejects a trusted domain that appears only in the query or fragment', () => {
		assert.equal(
			isGitHubApiHost('https://evil.example/callback?next=https://api.github.com/repos/acme/app'),
			false,
		);
		assert.equal(
			isRailwayApiHost('https://evil.example/hook?url=https://backboard.railway.com/graphql/v2'),
			false,
		);
		assert.equal(isGitHubApiHost('https://evil.example/#https://api.github.com'), false);
		assert.equal(isRailwayApiHost('https://evil.example/#https://backboard.railway.com'), false);
	});

	test('rejects malformed URLs instead of treating them as a trusted host', () => {
		const malformed = [
			'',
			'not a url',
			'https://',
			'://api.github.com',
			'api.github.com',
			'https://api.github.com:notaport',
		];
		for (const url of malformed) {
			assert.equal(requestHostname(url), null);
			assert.equal(isGitHubApiHost(url), false);
			assert.equal(isRailwayApiHost(url), false);
		}
	});
});

const history = [
	{ sha: base, files: ['README.md'] },
	{ sha: apiCommit, files: ['services/api/serendipeak/catalog/slug.py'] },
	{ sha: webCommit, files: ['apps/web/src/stage/Stage.tsx'] },
	{ sha: backupCommit, files: ['services/backup/backup.sh'] },
	{ sha: docs, files: ['docs/deployment.md'] },
];

const GREEN_JOBS = { api: 'success', web: 'success', contracts: 'success', scripts: 'success' };

function lineIndex(line) {
	const index = new Map(line.map((item, position) => [item, position]));

	return (ancestor, descendant) => {
		const from = index.get(ancestor);
		const to = index.get(descendant);

		if (from === undefined || to === undefined) {
			return null;
		}

		return from <= to;
	};
}

function filesBetween(commits, from, to) {
	const start = commits.findIndex((commit) => commit.sha === from);
	const end = commits.findIndex((commit) => commit.sha === to);

	return commits.slice(start + 1, end + 1).flatMap((commit) => commit.files);
}

function planAt(service, candidate, baselineSha, extra = {}) {
	const line = history.map((commit) => commit.sha);
	const isAncestor = lineIndex(line);

	return planDeployment({
		enabled: extra.enabled ?? true,
		service,
		candidateSha: candidate,
		onMain: extra.onMain ?? true,
		ci: extra.ci ?? 'success',
		baseline: extra.baseline ?? { status: 'known', sha: baselineSha, id: 'live' },
		relationship: extra.relationship ?? relationshipOf(baselineSha, candidate, isAncestor),
		changedFiles: extra.changedFiles ?? filesBetween(history, baselineSha, candidate),
		inProgress: extra.inProgress ?? [],
		isAncestor,
		ciJobs: extra.ciJobs === undefined ? GREEN_JOBS : extra.ciJobs,
		migrationApproved: extra.migrationApproved ?? false,
		laterGreenSha: extra.laterGreenSha,
	});
}

function json(status, body) {
	return { status, json: async () => body };
}

function ciRun(head, conclusion = 'success', extra = {}) {
	return {
		id: extra.id ?? 100,
		run_number: extra.run_number ?? 1,
		head_sha: head,
		event: 'push',
		head_branch: 'main',
		conclusion,
		path: '.github/workflows/ci.yml',
		...extra,
	};
}

function deployment(id, status, commit, createdAt) {
	return { id, status, createdAt, meta: { commitHash: commit } };
}

function clock() {
	let now = 0;

	return {
		now: () => now,
		sleep: async (ms) => {
			now += ms;
		},
	};
}

function gitFor(line, nameStatus = '') {
	const index = new Map(line.map((item, position) => [item, position]));
	const tip = line.at(-1);

	return async (args) => {
		if (args[0] === 'merge-base' && args[1] === '--is-ancestor') {
			const ancestor = args[2];
			const descendant = args[3] === 'origin/main' ? tip : args[3];
			const from = index.get(ancestor);
			const to = index.get(descendant);

			if (from === undefined || to === undefined) {
				return { code: 128, stdout: '' };
			}

			return { code: from <= to ? 0 : 1, stdout: '' };
		}

		if (args[0] === 'diff') {
			return {
				code: 0,
				stdout: typeof nameStatus === 'function' ? nameStatus(args) : nameStatus,
			};
		}

		return { code: 128, stdout: '' };
	};
}

function railwayEnv(candidate, overrides = {}) {
	return {
		RAILWAY_DEPLOY_ENABLED: 'true',
		RAILWAY_SERVICE: 'api',
		CANDIDATE_SHA: candidate,
		GITHUB_TOKEN: 'github-token',
		GITHUB_REPOSITORY: 'camilasabino/serendipeak',
		RAILWAY_TOKEN: 'project-token-secret',
		RAILWAY_PROJECT_ID: 'project',
		RAILWAY_ENVIRONMENT_ID: 'environment',
		RAILWAY_WEB_SERVICE_ID: 'web-service',
		RAILWAY_API_SERVICE_ID: 'api-service',
		RAILWAY_BACKUP_SERVICE_ID: 'backup-service',
		...overrides,
	};
}

const defaultJobs = [
	{ name: 'API', conclusion: 'success' },
	{ name: 'Web', conclusion: 'success' },
	{ name: 'Contracts', conclusion: 'success' },
	{ name: 'Scripts', conclusion: 'success' },
];

const defaultCron = {
	serviceInstance: { nextCronRunAt: '2099-01-01T00:00:00.000Z' },
	deploymentInstanceExecutions: { edges: [] },
};

describe('watch patterns', () => {
	test('matches each service root and ignores the others', () => {
		assert.deepEqual(SERVICES.web.watch, ['apps/web/**']);
		assert.deepEqual(SERVICES.api.watch, ['services/api/**']);
		assert.deepEqual(SERVICES.backup.watch, ['services/backup/**']);
		assert.equal(matchesWatch('apps/web/src/stage/Stage.tsx', SERVICES.web.watch), true);
		assert.equal(matchesWatch('apps/web/Dockerfile', SERVICES.web.watch), true);
		assert.equal(matchesWatch('services/api/manage.py', SERVICES.web.watch), false);
		assert.equal(matchesWatch('services/api/Dockerfile', SERVICES.api.watch), true);
		assert.equal(matchesWatch('contracts/v1/catalog.json', SERVICES.api.watch), false);
		assert.equal(matchesWatch('docs/deployment.md', SERVICES.api.watch), false);
		assert.equal(matchesWatch('services/backup/backup.sh', SERVICES.backup.watch), true);
		assert.equal(matchesWatch('services/offsite-backup/Dockerfile', SERVICES.backup.watch), false);
		assert.equal(matchesWatch('apps/web/README.md', ['apps/web/**', '!apps/web/README.md']), false);
	});
});

describe('tree diff parsing', () => {
	test('collects every path in a rename, not only the last commit name', () => {
		const paths = pathsFromNameStatus(
			['M\tservices/api/serendipeak/catalog/slug.py', 'R100\tapps/web/old.tsx\tapps/web/new.tsx', 'D\tservices/backup/backup.sh', ''].join(
				'\n',
			),
		);

		assert.deepEqual(paths, [
			'services/api/serendipeak/catalog/slug.py',
			'apps/web/old.tsx',
			'apps/web/new.tsx',
			'services/backup/backup.sh',
		]);
	});
});

describe('GraphQL responses', () => {
	test('rejects an errors array even when HTTP status is 200 and data is present', () => {
		const parsed = parseGraphql(200, {
			errors: [{ message: 'project-token-secret' }],
			data: { deployments: { edges: [] } },
		});

		assert.deepEqual(parsed, { ok: false, reason: 'graphql' });
	});

	test('rejects non-2xx and malformed bodies', () => {
		assert.equal(parseGraphql(401, { data: {} }).reason, 'http');
		assert.equal(parseGraphql(200, null).reason, 'malformed');
		assert.equal(parseGraphql(200, { data: null }).reason, 'malformed');
	});

	test('reads a full commit hash and ignores a short one', () => {
		assert.equal(commitHashOf({ commitHash: base }), base);
		assert.equal(commitHashOf(JSON.stringify({ commitHash: base })), base);
		assert.equal(commitHashOf({ commitHash: 'abc' }), null);
	});
});

describe('CI runs', () => {
	test('accepts only a successful push of ci.yml on main for that SHA', () => {
		assert.equal(parseCiRuns(200, { workflow_runs: [ciRun(base)] }, base).success, true);
		assert.equal(parseCiRuns(200, { workflow_runs: [ciRun(base, 'failure')] }, base).success, false);
		assert.equal(parseCiRuns(200, { workflow_runs: [ciRun(base, 'cancelled')] }, base).success, false);
		assert.equal(parseCiRuns(200, { workflow_runs: [] }, base).success, false);
		assert.equal(parseCiRuns(500, {}, base).reason, 'github-error');
		assert.equal(
			parseCiRuns(200, { workflow_runs: [{ ...ciRun(base), event: 'pull_request' }] }, base).success,
			false,
		);
		assert.equal(
			parseCiRuns(200, { workflow_runs: [{ ...ciRun(base), head_branch: 'feature' }] }, base).success,
			false,
		);
		assert.equal(
			parseCiRuns(200, { workflow_runs: [{ ...ciRun(base), path: '.github/workflows/deploy-railway.yml' }] }, base)
				.success,
			false,
		);
		assert.equal(parseCiRuns(200, { workflow_runs: [ciRun(docs)] }, base).success, false);
	});

	test('uses the newest successful push run', () => {
		const parsed = parseCiRuns(
			200,
			{
				workflow_runs: [
					ciRun(base, 'success', { id: 1, run_number: 1 }),
					ciRun(base, 'failure', { id: 9, run_number: 9 }),
					ciRun(base, 'success', { id: 4, run_number: 4 }),
				],
			},
			base,
		);

		assert.equal(parsed.success, true);
		assert.equal(parsed.runId, 4);
	});

	test('rejects a jobs page that does not contain every job', () => {
		assert.equal(
			parseCiJobs(200, { total_count: 2, jobs: [{ name: 'API', conclusion: 'success' }] }).reason,
			'github-error',
		);
		assert.deepEqual(
			parseCiJobs(200, { total_count: 1, jobs: [{ name: 'API', conclusion: 'skipped' }] }).jobs,
			{ api: 'skipped' },
		);
	});
});

describe('active deployment baseline', () => {
	test('uses the active deployment even when its createdAt is older', () => {
		const selected = selectBaseline([deployment('rollback', 'SUCCESS', base, '2026-12-13T07:00:00.000Z')]);

		assert.deepEqual(selected, { status: 'known', sha: base, id: 'rollback' });
	});

	test('treats replicas of the same commit as one baseline', () => {
		const selected = selectBaseline([
			deployment('replica-a', 'SUCCESS', base, '2026-12-13T08:00:00.000Z'),
			deployment('replica-b', 'SUCCESS', base, '2026-12-13T08:00:01.000Z'),
		]);

		assert.equal(selected.status, 'known');
		assert.equal(selected.sha, base);
	});

	test('fails closed when two active deployments have different commits', () => {
		const selected = selectBaseline([
			deployment('current', 'SUCCESS', docs, '2026-12-13T09:00:00.000Z'),
			deployment('rollback', 'SUCCESS', base, '2026-12-13T09:01:00.000Z'),
		]);

		assert.equal(selected.status, 'unreadable');
	});

	test('fails closed when no deployment is active or its commit cannot be read', () => {
		assert.equal(selectBaseline([]).status, 'unknown');
		assert.equal(
			selectBaseline([deployment('building', 'DEPLOYING', base, '2026-12-13T08:00:00.000Z')]).status,
			'unreadable',
		);
		assert.equal(
			selectBaseline([{ id: 'live', status: 'SUCCESS', createdAt: '2026-12-13T08:00:00.000Z', meta: {} }])
				.status,
			'unreadable',
		);
	});
});

describe('reconciliation plan', () => {
	test('deploys each service for its own commit and carries accumulated files forward', () => {
		assert.equal(planAt('api', apiCommit, base).action, 'deploy');
		assert.equal(planAt('web', apiCommit, base).reason, 'no-watched-changes');
		assert.equal(planAt('backup', apiCommit, base).reason, 'no-watched-changes');
		assert.equal(planAt('web', webCommit, base).action, 'deploy');
		assert.equal(planAt('api', docs, base).action, 'deploy');
		assert.equal(planAt('web', docs, base).action, 'deploy');
		assert.equal(planAt('backup', docs, base).action, 'deploy');
		assert.equal(planAt('api', docs, apiCommit).reason, 'no-watched-changes');
		assert.equal(planAt('web', docs, webCommit).reason, 'no-watched-changes');
		assert.equal(planAt('backup', docs, webCommit).action, 'deploy');
		assert.equal(planAt('backup', docs, backupCommit).reason, 'no-watched-changes');
	});

	test('deploys when the tip commit is unrelated and earlier deploys were skipped or failed', () => {
		const decision = planAt('api', docs, base);

		assert.equal(decision.action, 'deploy');
		assert.equal(decision.reason, 'pending-changes');
		assert.deepEqual(filesBetween(history, base, docs), [
			'services/api/serendipeak/catalog/slug.py',
			'apps/web/src/stage/Stage.tsx',
			'services/backup/backup.sh',
			'docs/deployment.md',
		]);
	});

	test('does not skip only because a later SHA already has green CI', () => {
		const decision = planAt('api', apiCommit, base, { laterGreenSha: docs });

		assert.equal(decision.action, 'deploy');
		assert.equal(decision.sha, apiCommit);
	});

	test('does not deploy an obsolete SHA over a newer success', () => {
		const decision = planAt('api', apiCommit, docs);

		assert.equal(decision.action, 'skip');
		assert.equal(decision.reason, 'obsolete');
	});

	test('does not deploy a SHA that is already the active success', () => {
		const decision = planAt('api', docs, docs, {
			changedFiles: ['services/api/serendipeak/catalog/slug.py'],
		});

		assert.equal(decision.reason, 'already-active');
	});

	test('does not accept the active SHA while an older deployment is still queued', () => {
		const decision = planAt('api', docs, docs, {
			inProgress: [{ id: 'queued-old', sha: base, status: 'QUEUED' }],
		});

		assert.equal(decision.action, 'wait');
		assert.equal(decision.reason, 'older-in-progress');
		assert.equal(decision.deploymentId, 'queued-old');
	});

	test('adopts an in-progress deployment of the same SHA', () => {
		const decision = planAt('api', docs, base, {
			inProgress: [{ id: 'building', sha: docs, status: 'BUILDING' }],
		});

		assert.deepEqual(decision, {
			action: 'adopt',
			reason: 'already-in-progress',
			sha: docs,
			deploymentId: 'building',
		});
	});

	test('waits on a newer in-progress deployment instead of deploying over it', () => {
		const decision = planAt('api', apiCommit, base, {
			inProgress: [{ id: 'newer', sha: docs, status: 'DEPLOYING' }],
		});

		assert.equal(decision.action, 'wait');
		assert.equal(decision.reason, 'newer-in-progress');
		assert.equal(decision.deploymentId, 'newer');
	});

	test('waits on an older in-progress deployment without treating it as stale', () => {
		const decision = planAt('api', docs, base, {
			inProgress: [{ id: 'migrate', sha: apiCommit, status: 'DEPLOYING' }],
		});

		assert.equal(decision.reason, 'older-in-progress');
		assert.equal(decision.deploymentId, 'migrate');
	});

	test('refuses failed, cancelled, missing, or non-main CI', () => {
		for (const ci of ['failure', 'cancelled', 'missing', 'pending']) {
			assert.equal(planAt('api', docs, base, { ci }).reason, 'ci-not-green');
		}

		assert.equal(planAt('api', docs, base, { onMain: false }).reason, 'not-on-main');
	});

	test('stays disabled even when watched files are pending', () => {
		assert.equal(planAt('api', docs, base, { enabled: false }).reason, 'disabled');
	});

	test('fails closed on an unknown baseline, an unreadable one, or diverged history', () => {
		assert.equal(planAt('api', docs, base, { baseline: { status: 'unknown' } }).reason, 'baseline-unknown');
		assert.equal(
			planAt('api', docs, base, { baseline: { status: 'unreadable' } }).reason,
			'baseline-unreadable',
		);
		assert.equal(planAt('api', docs, base, { relationship: 'diverged' }).reason, 'history-diverged');
		assert.equal(planAt('api', docs, base, { relationship: 'unknown' }).reason, 'history-unknown');
	});

	test('a successful CI that skipped the api job cannot deploy accumulated api changes', () => {
		const decision = planAt('api', docs, base, {
			ciJobs: { api: 'skipped', web: 'success', contracts: 'success', scripts: 'success' },
		});

		assert.equal(decision.action, 'refuse');
		assert.equal(decision.reason, 'ci-jobs-skipped');
	});

	test('an api deploy does not require the web job when the web tree also changed', () => {
		const decision = planAt('api', docs, base, {
			ciJobs: { api: 'success', web: 'skipped', contracts: 'skipped', scripts: 'skipped' },
		});

		assert.equal(decision.action, 'deploy');
	});

	test('contract changes do not redeploy api unless api itself changed, and then contracts must have run', () => {
		assert.equal(
			planAt('api', docs, base, { changedFiles: ['contracts/v1/catalog.json'] }).reason,
			'no-watched-changes',
		);
		assert.equal(
			planAt('web', docs, base, { changedFiles: ['contracts/v1/catalog.json'] }).reason,
			'no-watched-changes',
		);

		const files = ['services/api/serendipeak/catalog/slug.py', 'contracts/v1/catalog.json'];

		assert.equal(
			planAt('api', docs, base, { changedFiles: files, ciJobs: { api: 'success', contracts: 'skipped' } })
				.reason,
			'ci-jobs-skipped',
		);
		assert.equal(
			planAt('api', docs, base, { changedFiles: files, ciJobs: { api: 'success', contracts: 'success' } })
				.action,
			'deploy',
		);
	});

	test('a commit outside every watch path deploys nothing', () => {
		const files = ['README.md', 'package.json', 'services/offsite-backup/Dockerfile'];

		assert.equal(planAt('web', docs, base, { changedFiles: files }).reason, 'no-watched-changes');
		assert.equal(planAt('api', docs, base, { changedFiles: files }).reason, 'no-watched-changes');
		assert.equal(planAt('backup', docs, base, { changedFiles: files }).reason, 'no-watched-changes');
	});
});

describe('migration gate', () => {
	const migration = 'services/api/serendipeak/persistence/migrations/0028_region_translation_article.py';

	test('recognises a Django migration and ignores the package init', () => {
		assert.equal(hasPendingMigration([migration]), true);
		assert.equal(hasPendingMigration(['services/api/serendipeak/persistence/migrations/__init__.py']), false);
		assert.equal(hasPendingMigration(['services/backup/backup.sh']), false);
	});

	test('refuses an api deploy that contains a migration until the dump is confirmed', () => {
		const files = [migration, 'services/api/serendipeak/catalog/slug.py'];

		assert.equal(planAt('api', docs, base, { changedFiles: files }).reason, 'migration-backup-required');
		assert.equal(
			planAt('api', docs, base, { changedFiles: files, migrationApproved: true }).action,
			'deploy',
		);
		assert.equal(
			planAt('web', docs, base, { changedFiles: [...files, 'apps/web/src/stage/Stage.tsx'] }).action,
			'deploy',
		);
	});

	test('a skipped api job wins over the migration confirmation', () => {
		const decision = planAt('api', docs, base, {
			changedFiles: [migration],
			migrationApproved: true,
			ciJobs: { api: 'skipped', contracts: 'success' },
		});

		assert.equal(decision.reason, 'ci-jobs-skipped');
	});
});

describe('backup cron hold', () => {
	const scheduled = Date.parse('2026-12-14T03:30:00.000Z');

	function execution(status, createdAt) {
		return { id: 'run-1', status, createdAt };
	}

	test('the pre-cron window covers the deployment poll and scheduler slack', () => {
		assert.equal(CRON_QUIET_BEFORE_MS, DEPLOY_POLL_TIMEOUT_MS + CRON_SCHEDULE_SKEW_MS);
		assert.ok(CRON_QUIET_BEFORE_MS > DEPLOY_POLL_TIMEOUT_MS);
		assert.equal(
			assessCron({
				now: scheduled - DEPLOY_POLL_TIMEOUT_MS,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [],
			}).reason,
			'cron-window',
		);
	});

	test('waits while a run is open or the schedule is about to fire', () => {
		assert.equal(
			assessCron({
				now: scheduled - CRON_QUIET_BEFORE_MS - 60_000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [],
			}).ready,
			true,
		);
		assert.equal(
			assessCron({
				now: scheduled - 10 * 60 * 1000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [],
			}).reason,
			'cron-window',
		);
		assert.equal(
			assessCron({
				now: scheduled + 5 * 60 * 1000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [execution('EXITED', '2026-12-13T03:33:00.000Z')],
			}).reason,
			'cron-window',
		);
		assert.equal(
			assessCron({
				now: scheduled + 5 * 60 * 1000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [execution('EXITED', '2026-12-14T03:33:19.000Z')],
			}).ready,
			true,
		);
		assert.equal(
			assessCron({
				now: scheduled + 11 * 60 * 1000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [],
			}).ready,
			true,
		);
		assert.equal(
			assessCron({
				now: scheduled + 60 * 60 * 1000,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [execution('RUNNING', '2026-12-14T03:33:00.000Z')],
			}).reason,
			'cron-running',
		);
	});

	test('fails closed on an unknown execution status or a missing schedule', () => {
		assert.equal(
			assessCron({
				now: scheduled,
				nextCronRunAt: '2026-12-14T03:30:00.000Z',
				executions: [execution('ACTIVE', '2026-12-14T03:30:00.000Z')],
			}).reason,
			'cron-unreadable',
		);
		assert.equal(
			assessCron({ now: scheduled, nextCronRunAt: null, executions: [] }).reason,
			'cron-unreadable',
		);
	});
});

describe('mutation recovery', () => {
	test('adopts the single deployment created for the SHA and refuses anything else', () => {
		const created = [deployment('created', 'BUILDING', docs, '2026-12-13T09:00:00.000Z')];

		assert.equal(recoverDeployment(docs, created).deploymentId, 'created');
		assert.equal(recoverDeployment(docs, []).reason, 'mutation-ambiguous');
		assert.equal(
			recoverDeployment(docs, [
				deployment('one', 'BUILDING', docs, '2026-12-13T09:00:00.000Z'),
				deployment('two', 'QUEUED', docs, '2026-12-13T09:01:00.000Z'),
			]).reason,
			'mutation-ambiguous',
		);
	});
});

describe('polling', () => {
	test('returns success after a non-terminal status and times out when it never finishes', async () => {
		const time = clock();
		let reads = 0;
		const succeeded = await pollDeployment({
			readStatus: async () => {
				reads += 1;
				return { ok: true, status: reads < 3 ? 'BUILDING' : 'SUCCESS' };
			},
			sleep: time.sleep,
			now: time.now,
			timeoutMs: 50,
			intervalMs: 10,
		});
		assert.deepEqual(succeeded, { ok: true, status: 'SUCCESS' });

		const timedOut = await pollDeployment({
			readStatus: async () => ({ ok: true, status: 'BUILDING' }),
			sleep: time.sleep,
			now: time.now,
			timeoutMs: 25,
			intervalMs: 10,
		});

		assert.equal(timedOut.reason, 'timeout');
		assert.equal(timedOut.status, 'BUILDING');
	});

	test('treats skipped and crashed deployments as terminal', async () => {
		for (const status of ['SKIPPED', 'CRASHED', 'FAILED']) {
			const result = await pollDeployment({
				readStatus: async () => ({ ok: true, status }),
				sleep: async () => {},
				now: () => 0,
				timeoutMs: 50,
				intervalMs: 10,
			});

			assert.equal(result.reason, 'terminal');
			assert.equal(result.status, status);
		}
	});
});

describe('deploy runner', () => {
	const line = history.map((commit) => commit.sha);

	function harness(options) {
		const calls = [];
		let mutations = 0;
		const time = clock();
		const phase = { name: 'initial', held: 'BUILDING' };
		let cronReads = 0;

		const fetch = async (url, init = {}) => {
			calls.push({ url, body: init.body, headers: init.headers });

			if (isGitHubApiHost(url)) {
				// GITHUB_TOKEN has no permission that covers Actions variables.
				if (String(url).includes('/actions/variables/')) {
					return json(403, { message: 'Resource not accessible by integration' });
				}

				if (String(url).endsWith('/actions/workflows/deploy-railway.yml')) {
					if (options.workflowThrows) {
						throw new Error('socket reset');
					}

					return json(
						options.workflowHttpStatus ?? 200,
						options.workflowBody ?? { state: options.workflowState ?? 'active' },
					);
				}

				if (String(url).includes('/jobs')) {
					if (options.jobsStatus) {
						return json(options.jobsStatus, options.jobsBody ?? {});
					}

					const jobs = options.jobs ?? defaultJobs;

					return json(200, { total_count: options.jobsTotal ?? jobs.length, jobs });
				}

				if (options.githubStatus) {
					return json(options.githubStatus, {});
				}

				return json(200, {
					workflow_runs:
						options.workflowRuns ?? [ciRun(options.candidate ?? docs, options.ciConclusion ?? 'success')],
				});
			}

			const body = JSON.parse(init.body);

			if (body.query.includes('serviceInstanceDeployV2')) {
				mutations += 1;

				if (options.mutation === 'throw') {
					phase.name = 'created';
					throw new Error('socket reset');
				}

				if (options.mutation === 'errors') {
					return json(200, {
						errors: [{ message: 'project-token-secret leaked' }],
						data: { serviceInstanceDeployV2: 'should-not-be-used' },
					});
				}

				phase.name = 'created';

				return json(200, { data: { serviceInstanceDeployV2: 'dep-new' } });
			}

			if (options.railwayStatus || options.railwayBody) {
				return json(options.railwayStatus ?? 200, options.railwayBody ?? { data: { deployments: { edges: [] } } });
			}

			if (body.query.includes('deploymentInstanceExecutions')) {
				if (options.cronStatus) {
					return json(options.cronStatus, options.cronBody ?? { errors: [{ message: 'project-token-secret' }] });
				}

				const payloads = options.cronPayloads ?? [options.cronPayload ?? defaultCron];
				const payload = payloads[Math.min(cronReads, payloads.length - 1)];
				cronReads += 1;

				return json(200, { data: payload });
			}

			if (body.query.includes('activeDeployments')) {
				const nodes =
					options.active?.(phase.name) ??
					options.successes?.(phase.name) ?? [deployment('live', 'SUCCESS', base, '2026-12-13T08:00:00.000Z')];

				return json(200, { data: { serviceInstance: { activeDeployments: nodes } } });
			}

			if (body.query.includes('deployment(')) {
				const queued = options.statuses ?? ['SUCCESS'];
				const status = queued.length > 0 ? queued.shift() : phase.held;
				phase.held = status;

				if (status === 'SUCCESS' || status === 'FAILED') {
					phase.name = status;
				}

				return json(200, { data: { deployment: { id: body.variables.id, status } } });
			}

			const statuses = body.variables.input.status.in;
			const successOnly = statuses.length === 1 && statuses[0] === 'SUCCESS';
			const nodes = successOnly
				? (options.successes?.(phase.name) ?? [deployment('live', 'SUCCESS', base, '2026-12-13T08:00:00.000Z')])
				: (options.running?.(phase.name) ?? []);

			return json(200, { data: { deployments: { edges: nodes.map((node) => ({ node })) } } });
		};

		const run = (command, envOverrides = {}) =>
			runRailwayDeploy({
				command,
				env: railwayEnv(options.candidate ?? docs, envOverrides),
				fetch,
				git: options.git ?? gitFor(line, options.nameStatus ?? 'M\tservices/api/serendipeak/catalog/slug.py\n'),
				sleep: time.sleep,
				now: time.now,
				pollTimeoutMs: options.pollTimeoutMs ?? 50,
				pollIntervalMs: options.pollIntervalMs ?? 10,
				requestTimeoutMs: 1000,
			});

		return { calls, run, mutations: () => mutations };
	}

	test('does not call GitHub or Railway while the flag is off', async () => {
		const deploy = harness({});
		const result = await deploy.run('deploy', { RAILWAY_DEPLOY_ENABLED: 'false' });

		assert.equal(result.reason, 'disabled');
		assert.equal(result.exitCode, 0);
		assert.equal(deploy.calls.length, 0);
	});

	test('guard checks main and CI and does not call Railway or the jobs API', async () => {
		const deploy = harness({});
		const result = await deploy.run('guard');

		assert.equal(result.action, 'ready');
		assert.equal(result.exitCode, 0);
		assert.equal(
			deploy.calls.some((call) => isRailwayApiHost(call.url)),
			false,
		);
		assert.equal(
			deploy.calls.some((call) => String(call.url).includes('/jobs')),
			false,
		);
		assert.equal(JSON.stringify(result).includes('project-token-secret'), false);
	});

	test('a pull request success does not authorize the candidate', async () => {
		const deploy = harness({
			workflowRuns: [{ ...ciRun(docs), event: 'pull_request' }],
		});
		const result = await deploy.run('deploy');

		assert.equal(result.reason, 'ci-not-green');
		assert.equal(result.exitCode, 1);
		assert.equal(
			deploy.calls.some((call) => isRailwayApiHost(call.url)),
			false,
		);
		assert.equal(deploy.mutations(), 0);
	});

	test('refuses a failed or cancelled CI run before Railway', async () => {
		for (const ciConclusion of ['failure', 'cancelled']) {
			const deploy = harness({ ciConclusion });
			const result = await deploy.run('deploy');

			assert.equal(result.reason, 'ci-not-green');
			assert.equal(
				deploy.calls.some((call) => isRailwayApiHost(call.url)),
				false,
			);
		}
	});

	test('refuses a GitHub jobs error before Railway and a Railway GraphQL error without mutating', async () => {
		const jobs = harness({ jobsStatus: 500 });
		assert.equal((await jobs.run('deploy')).reason, 'github-error');
		assert.equal(jobs.mutations(), 0);
		assert.equal(
			jobs.calls.some((call) => isRailwayApiHost(call.url)),
			false,
		);

		const github = harness({ githubStatus: 503 });
		assert.equal((await github.run('deploy')).reason, 'github-error');
		assert.equal(github.mutations(), 0);

		const railway = harness({
			railwayStatus: 200,
			railwayBody: {
				errors: [{ message: 'project-token-secret' }],
				data: { deployments: { edges: [] } },
			},
		});
		const result = await railway.run('deploy');

		assert.equal(result.reason, 'graphql');
		assert.equal(result.exitCode, 1);
		assert.equal(railway.mutations(), 0);
		assert.equal(JSON.stringify(result).includes('project-token-secret'), false);
	});

	test('diffs the active SHA against the candidate and deploys that SHA once', async () => {
		const seen = [];
		const deploy = harness({
			git: gitFor(line, (args) => {
				seen.push(args);
				return 'A\tservices/api/serendipeak/catalog/from-skipped.py\nM\tdocs/deployment.md\n';
			}),
			statuses: ['BUILDING', 'SUCCESS'],
		});
		const result = await deploy.run('deploy');

		assert.equal(result.exitCode, 0);
		assert.equal(result.status, 'SUCCESS');
		assert.equal(result.sha, docs);
		assert.equal(deploy.mutations(), 1);
		assert.deepEqual(seen[0].slice(-2), [base, docs]);
		assert.equal(seen[0].includes('docs^'), false);
		const mutation = deploy.calls.find((call) => String(call.body).includes('serviceInstanceDeployV2'));
		assert.equal(JSON.parse(mutation.body).variables.commitSha, docs);
		assert.equal(
			deploy.calls.some((call) => String(call.body).includes('deploymentInstanceExecutions')),
			false,
		);
		assert.equal(
			deploy.calls.some((call) => String(call.body).includes('deploymentInstanceExecutionCreate')),
			false,
		);
	});

	test('a green workflow that skipped the api job does not deploy accumulated api changes', async () => {
		const deploy = harness({
			jobs: [
				{ name: 'API', conclusion: 'skipped' },
				{ name: 'Web', conclusion: 'skipped' },
				{ name: 'Contracts', conclusion: 'skipped' },
				{ name: 'Scripts', conclusion: 'skipped' },
			],
		});
		const result = await deploy.run('deploy');

		assert.equal(result.reason, 'ci-jobs-skipped');
		assert.equal(result.exitCode, 1);
		assert.equal(deploy.mutations(), 0);
	});

	test('refuses an api migration until the dump is confirmed, then deploys once', async () => {
		const nameStatus =
			'M\tservices/api/serendipeak/persistence/migrations/0028_region_translation_article.py\n';
		const held = harness({ nameStatus, statuses: ['SUCCESS'] });
		const refused = await held.run('deploy');

		assert.equal(refused.reason, 'migration-backup-required');
		assert.equal(held.mutations(), 0);

		const confirmed = harness({ nameStatus, statuses: ['SUCCESS'] });
		const deployed = await confirmed.run('deploy', { MIGRATION_BACKUP_CONFIRMED: 'true' });

		assert.equal(deployed.action, 'deploy');
		assert.equal(deployed.status, 'SUCCESS');
		assert.equal(confirmed.mutations(), 1);
	});

	test('reconciles the active rollback SHA when a newer SUCCESS is only historical', async () => {
		const seen = [];
		const deploy = harness({
			active: () => [deployment('rollback', 'SUCCESS', base, '2026-12-13T07:00:00.000Z')],
			successes: () => [deployment('historical', 'SUCCESS', docs, '2026-12-13T09:00:00.000Z')],
			git: gitFor(line, (args) => {
				seen.push(args);
				return 'M\tservices/api/serendipeak/catalog/slug.py\n';
			}),
			statuses: ['SUCCESS'],
		});
		const result = await deploy.run('deploy');

		assert.equal(result.action, 'deploy');
		assert.equal(result.sha, docs);
		assert.deepEqual(seen[0].slice(-2), [base, docs]);
		assert.equal(deploy.mutations(), 1);
	});

	test('after a queued older deployment becomes active, deploys the newer candidate', async () => {
		const deploy = harness({
			active: (phase) =>
				phase === 'SUCCESS'
					? [deployment('old-live', 'SUCCESS', base, '2026-12-13T08:30:00.000Z')]
					: [deployment('live', 'SUCCESS', docs, '2026-12-13T09:00:00.000Z')],
			running: (phase) =>
				phase === 'initial' ? [deployment('queued-old', 'QUEUED', base, '2026-12-13T08:20:00.000Z')] : [],
			statuses: ['SUCCESS'],
			nameStatus: 'M\tservices/api/serendipeak/catalog/slug.py\n',
		});
		const result = await deploy.run('deploy');
		const polled = deploy.calls.find((call) => String(call.body).includes('"id":"queued-old"'));

		assert.ok(polled);
		assert.equal(result.action, 'deploy');
		assert.equal(result.sha, docs);
		assert.equal(deploy.mutations(), 1);
	});

	test('polls an in-progress deployment of the same SHA and does not mutate', async () => {
		const deploy = harness({
			running: () => [deployment('same', 'BUILDING', docs, '2026-12-13T09:00:00.000Z')],
			statuses: ['SUCCESS'],
		});
		const result = await deploy.run('deploy');

		assert.equal(result.action, 'adopt');
		assert.equal(result.deploymentId, 'same');
		assert.equal(result.exitCode, 0);
		assert.equal(deploy.mutations(), 0);
	});

	test('after an older deployment finishes, deploys only the changes still pending', async () => {
		const deploy = harness({
			running: (phase) =>
				phase === 'initial'
					? [deployment('migrate', 'DEPLOYING', apiCommit, '2026-12-13T08:10:00.000Z')]
					: [],
			successes: (phase) =>
				phase === 'SUCCESS'
					? [deployment('migrated', 'SUCCESS', apiCommit, '2026-12-13T08:20:00.000Z')]
					: [deployment('live', 'SUCCESS', base, '2026-12-13T08:00:00.000Z')],
			statuses: ['SUCCESS'],
			nameStatus: 'M\tdocs/deployment.md\n',
		});
		const result = await deploy.run('deploy');
		const polled = deploy.calls.find((call) => String(call.body).includes('"id":"migrate"'));

		assert.ok(polled);
		assert.equal(result.reason, 'no-watched-changes');
		assert.equal(deploy.mutations(), 0);
	});

	test('rechecks the workflow state after a wait and does not mutate unless it is active', async () => {
		for (const workflowState of ['disabled_manually', 'disabled_inactivity', 'disabled_fork', 'deleted']) {
			const deploy = harness({
				workflowState,
				active: (phase) =>
					phase === 'SUCCESS'
						? [deployment('old-live', 'SUCCESS', base, '2026-12-13T08:30:00.000Z')]
						: [deployment('live', 'SUCCESS', docs, '2026-12-13T09:00:00.000Z')],
				running: (phase) =>
					phase === 'initial' ? [deployment('queued-old', 'QUEUED', base, '2026-12-13T08:20:00.000Z')] : [],
				statuses: ['SUCCESS'],
				nameStatus: 'M\tservices/api/serendipeak/catalog/slug.py\n',
			});
			const result = await deploy.run('deploy');
			const pollAt = deploy.calls.findIndex((call) => String(call.body).includes('"id":"queued-old"'));
			const stateAt = deploy.calls.findIndex((call) => String(call.url).endsWith('/deploy-railway.yml'));

			assert.equal(result.action, 'skip');
			assert.equal(result.reason, 'workflow-disabled');
			assert.equal(result.exitCode, 0);
			assert.ok(pollAt >= 0);
			assert.ok(stateAt > pollAt);
			assert.equal(deploy.mutations(), 0);
		}
	});

	test('reads the workflow state, not a repository variable, right before the mutation', async () => {
		const deploy = harness({ statuses: ['SUCCESS'] });
		const result = await deploy.run('deploy');
		const stateAt = deploy.calls.findIndex((call) => String(call.url).endsWith('/deploy-railway.yml'));
		const mutationAt = deploy.calls.findIndex((call) => String(call.body).includes('serviceInstanceDeployV2'));

		assert.equal(result.status, 'SUCCESS');
		assert.ok(stateAt >= 0);
		assert.equal(mutationAt, stateAt + 1);
		assert.equal(deploy.calls[stateAt].headers.Authorization, 'Bearer github-token');
		assert.equal(
			deploy.calls.some((call) => String(call.url).includes('/actions/variables/')),
			false,
		);
	});

	test('does not mutate when the workflow state cannot be read, and reports the HTTP status', async () => {
		const cases = [
			[{ workflowHttpStatus: 403, workflowBody: { message: 'github-token leaked' } }, 403],
			[{ workflowHttpStatus: 404 }, 404],
			[{ workflowHttpStatus: 500, workflowBody: { state: 'active' } }, 500],
			[{ workflowBody: {} }, 200],
			[{ workflowThrows: true }, undefined],
		];

		for (const [options, httpStatus] of cases) {
			const deploy = harness(options);
			const result = await deploy.run('deploy');

			assert.equal(result.exitCode, 1);
			assert.deepEqual(summarize(result), {
				service: 'api',
				action: 'refuse',
				reason: 'github-error',
				sha: docs,
				source: 'workflow-state',
				...(httpStatus !== undefined && { httpStatus }),
			});
			assert.equal(deploy.mutations(), 0);
		}
	});

	test('reports which CI read GitHub rejected', async () => {
		const runs = harness({ githubStatus: 403 });

		for (const command of ['guard', 'deploy']) {
			const result = await runs.run(command);

			assert.equal(result.source, 'ci-runs');
			assert.equal(result.httpStatus, 403);
		}

		const jobs = await harness({ jobsStatus: 403 }).run('deploy');

		assert.equal(jobs.source, 'ci-jobs');
		assert.equal(jobs.httpStatus, 403);
	});

	test('does not deploy an older SHA once a newer deployment has succeeded', async () => {
		const deploy = harness({
			candidate: apiCommit,
			running: (phase) =>
				phase === 'initial' ? [deployment('newer', 'BUILDING', docs, '2026-12-13T09:00:00.000Z')] : [],
			successes: (phase) =>
				phase === 'SUCCESS'
					? [deployment('shipped', 'SUCCESS', docs, '2026-12-13T09:05:00.000Z')]
					: [deployment('live', 'SUCCESS', base, '2026-12-13T08:00:00.000Z')],
			statuses: ['SUCCESS'],
		});
		const result = await deploy.run('deploy');
		const polled = deploy.calls.find((call) => String(call.body).includes('"id":"newer"'));

		assert.ok(polled);
		assert.equal(result.reason, 'obsolete');
		assert.equal(deploy.mutations(), 0);
	});

	test('times out a non-terminal deployment and does not send a second mutation', async () => {
		const deploy = harness({ statuses: ['BUILDING'], pollTimeoutMs: 25, pollIntervalMs: 10 });
		const result = await deploy.run('deploy');

		assert.equal(result.reason, 'timeout');
		assert.equal(result.exitCode, 1);
		assert.equal(deploy.mutations(), 1);
	});

	test('recovers a deployment after an ambiguous mutation and does not retry it', async () => {
		const thrown = harness({
			mutation: 'throw',
			running: (phase) =>
				phase === 'created' ? [deployment('recovered', 'BUILDING', docs, '2026-12-13T09:00:00.000Z')] : [],
			statuses: ['SUCCESS'],
		});
		const recovered = await thrown.run('deploy');

		assert.equal(recovered.action, 'adopt');
		assert.equal(recovered.deploymentId, 'recovered');
		assert.equal(recovered.exitCode, 0);
		assert.equal(thrown.mutations(), 1);

		const empty = harness({ mutation: 'errors' });
		const ambiguous = await empty.run('deploy');

		assert.equal(ambiguous.reason, 'mutation-ambiguous');
		assert.equal(empty.mutations(), 1);
		assert.equal(JSON.stringify(ambiguous).includes('project-token-secret'), false);
	});

	test('deploys backup only after an open cron run finishes, and does not start one', async () => {
		const open = {
			serviceInstance: { nextCronRunAt: '2099-01-01T00:00:00.000Z' },
			deploymentInstanceExecutions: {
				edges: [{ node: { id: 'run-1', status: 'RUNNING', createdAt: '2026-12-14T03:33:00.000Z' } }],
			},
		};
		const done = {
			serviceInstance: { nextCronRunAt: '2099-01-01T00:00:00.000Z' },
			deploymentInstanceExecutions: {
				edges: [{ node: { id: 'run-1', status: 'EXITED', createdAt: '2026-12-14T03:33:00.000Z' } }],
			},
		};
		const deploy = harness({
			nameStatus: 'M\tservices/backup/backup.sh\n',
			statuses: ['SUCCESS'],
			cronPayloads: [open, done],
		});
		const result = await deploy.run('deploy', { RAILWAY_SERVICE: 'backup' });

		assert.equal(result.action, 'deploy');
		assert.equal(result.status, 'SUCCESS');
		assert.equal(deploy.mutations(), 1);
		assert.equal(
			deploy.calls.some((call) => String(call.body).includes('deploymentInstanceExecutionCreate')),
			false,
		);
		const cronCalls = deploy.calls.filter((call) =>
			String(call.body).includes('deploymentInstanceExecutions'),
		);
		assert.equal(cronCalls.length >= 2, true);
	});

	test('does not deploy backup while a run is open or the schedule window is open', async () => {
		const running = harness({
			nameStatus: 'M\tservices/backup/backup.sh\n',
			pollTimeoutMs: 25,
			pollIntervalMs: 10,
			cronPayload: {
				serviceInstance: { nextCronRunAt: '2099-01-01T00:00:00.000Z' },
				deploymentInstanceExecutions: {
					edges: [{ node: { id: 'run-1', status: 'RUNNING', createdAt: '2026-12-14T03:33:00.000Z' } }],
				},
			},
		});
		const busy = await running.run('deploy', { RAILWAY_SERVICE: 'backup' });

		assert.equal(busy.reason, 'cron-running');
		assert.equal(running.mutations(), 0);

		const window = harness({
			nameStatus: 'M\tservices/backup/backup.sh\n',
			pollTimeoutMs: 25,
			pollIntervalMs: 10,
			cronPayload: {
				serviceInstance: { nextCronRunAt: '1970-01-01T00:05:00.000Z' },
				deploymentInstanceExecutions: { edges: [] },
			},
		});
		const held = await window.run('deploy', { RAILWAY_SERVICE: 'backup' });

		assert.equal(held.reason, 'cron-window');
		assert.equal(window.mutations(), 0);
	});

	test('a backup deploy fails closed when the cron schedule cannot be read', async () => {
		const deploy = harness({
			nameStatus: 'M\tservices/backup/backup.sh\n',
			cronStatus: 200,
			cronBody: { errors: [{ message: 'project-token-secret' }], data: { serviceInstance: null } },
		});
		const result = await deploy.run('deploy', { RAILWAY_SERVICE: 'backup' });

		assert.equal(result.reason, 'graphql');
		assert.equal(deploy.mutations(), 0);
		assert.equal(JSON.stringify(result).includes('project-token-secret'), false);
	});

	test('summaries cannot carry the project token', () => {
		assert.deepEqual(
			summarize({
				action: 'skip',
				reason: 'disabled',
				token: 'project-token-secret',
				body: { errors: ['project-token-secret'] },
			}),
			{ action: 'skip', reason: 'disabled' },
		);
	});
});

describe('workflow wiring', () => {
	const workflow = readFileSync(
		fileURLToPath(new URL('../.github/workflows/deploy-railway.yml', import.meta.url)),
		'utf8',
	);

	test('stays off unless RAILWAY_DEPLOY_ENABLED is true, and only after CI on main', () => {
		assert.match(workflow, /vars\.RAILWAY_DEPLOY_ENABLED == 'true'/);
		assert.match(workflow, /github\.event\.workflow_run\.conclusion == 'success'/);
		assert.match(workflow, /github\.event\.workflow_run\.event == 'push'/);
		assert.match(workflow, /github\.event\.workflow_run\.head_branch == 'main'/);
		assert.match(workflow, /workflow_dispatch:/);
		assert.match(workflow, /migration_backup_confirmed/);
		assert.match(workflow, /migration_backup_confirmed == 'true'/);
		assert.match(workflow, /node scripts\/railway-deploy\.mjs guard/);
		assert.match(workflow, /node scripts\/railway-deploy\.mjs deploy/);
		assert.match(workflow, /service: \[web, api, backup\]/);
		assert.doesNotMatch(workflow, /offsite-backup|postgres/);
	});

	test('pins actions, keeps least privilege, and isolates the project token', () => {
		assert.match(workflow, /permissions:\n {2}contents: read\n {2}actions: read\n\njobs:/);
		assert.equal(workflow.match(/permissions:/g).length, 1);
		assert.match(workflow, /actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7\.0\.1/);
		assert.match(workflow, /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce # v7\.2\.0/);
		assert.match(workflow, /persist-credentials: false/);
		assert.match(workflow, /fetch-depth: 0/);
		assert.match(workflow, /cancel-in-progress: false/);
		assert.match(workflow, /group: deploy-railway-\$\{\{ matrix\.service \}\}/);
		assert.equal(workflow.match(/concurrency:/g).length, 1);
		assert.match(workflow, /ref: main/);
		assert.doesNotMatch(workflow, /ref: \$\{\{/);
		assert.match(workflow, /timeout-minutes: 70/);

		const candidateSha = [...workflow.matchAll(/CANDIDATE_SHA: (.+)/g)].map((match) => match[1]);

		assert.equal(candidateSha.length, 2);
		assert.equal(candidateSha[0], candidateSha[1]);
		assert.match(candidateSha[0], /workflow_run\.head_sha/);
		assert.match(candidateSha[0], /inputs\.sha/);
		assert.doesNotMatch(workflow, /pull_request_target/);
		assert.doesNotMatch(workflow, /railway up/);
		assert.doesNotMatch(workflow, /checkSuites/);
		assert.doesNotMatch(workflow, /uses: \S+@v\d/);

		const reconcile = workflow.split('name: Reconcile the service')[1];
		const guard = workflow.split('name: Guard the candidate')[1].split('name: Reconcile the service')[0];

		assert.equal(guard.includes('RAILWAY_TOKEN'), false);
		assert.equal(reconcile.includes('secrets.RAILWAY_TOKEN'), true);
		assert.equal(workflow.match(/secrets\.RAILWAY_TOKEN/g).length, 1);
		assert.match(reconcile, /RAILWAY_WEB_SERVICE_ID/);
		assert.match(reconcile, /RAILWAY_API_SERVICE_ID/);
		assert.match(reconcile, /RAILWAY_BACKUP_SERVICE_ID/);
	});
});
