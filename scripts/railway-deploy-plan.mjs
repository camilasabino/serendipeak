import { route } from './ci-changes.mjs';

// Git paths. Railway stores the same patterns with a leading slash.
export const SERVICES = {
	web: {
		watch: ['apps/web/**'],
		ciJobs: ['web', 'contracts'],
	},
	api: {
		watch: ['services/api/**'],
		ciJobs: ['api', 'contracts'],
		migrations: true,
	},
	backup: {
		watch: ['services/backup/**'],
		ciJobs: ['scripts'],
		cron: true,
	},
};

export const CI_JOB_NAMES = {
	API: 'api',
	Web: 'web',
	Contracts: 'contracts',
	Scripts: 'scripts',
};

export const IN_PROGRESS_STATUSES = [
	'INITIALIZING',
	'QUEUED',
	'WAITING',
	'BUILDING',
	'DEPLOYING',
	'NEEDS_APPROVAL',
];

export const TERMINAL_FAILURE_STATUSES = [
	'FAILED',
	'CRASHED',
	'REMOVED',
	'REMOVING',
	'SKIPPED',
	'SLEEPING',
];

// Cron executions are not deployments. A backup deploy must not start while
// one of these is open, and must not overlap the minutes around 03:30 UTC.
export const CRON_BUSY_STATUSES = [
	'CREATED',
	'INITIALIZING',
	'RESTARTING',
	'RUNNING',
	'UNRESPONSIVE',
];

export const CRON_FINISHED_STATUSES = [
	'EXITED',
	'CRASHED',
	'SKIPPED',
	'STOPPED',
	'REMOVED',
	'REMOVING',
];

export const DEPLOY_POLL_TIMEOUT_MS = 20 * 60 * 1000;
export const DEPLOY_POLL_INTERVAL_MS = 15 * 1000;
export const SUCCESS_PAGE_SIZE = 20;
export const IN_PROGRESS_PAGE_SIZE = 20;
export const CRON_EXECUTION_PAGE_SIZE = 20;
// Railway does not fire cron on an exact minute. Hold for the full deploy
// poll plus slack, so a deployment this job starts finishes polling before
// the nominal schedule. A build that outlives the poll, or a run that starts
// earlier than this slack, can still overlap.
export const CRON_SCHEDULE_SKEW_MS = 10 * 60 * 1000;
export const CRON_QUIET_BEFORE_MS = DEPLOY_POLL_TIMEOUT_MS + CRON_SCHEDULE_SKEW_MS;
export const CRON_QUIET_AFTER_MS = 10 * 60 * 1000;
export const CRON_RUN_MATCH_MS = 2 * 60 * 1000;

const SHA = /^[0-9a-f]{40}$/;
const MIGRATION_FILE = /^services\/api\/(?:.*\/)?migrations\/(?!__init__\.py$).+\.py$/;

export function isFullSha(value) {
	return typeof value === 'string' && SHA.test(value);
}

export function deploymentEnabled(value) {
	return value === 'true';
}

export function migrationBackupConfirmed(value) {
	return value === 'true';
}

function globToRegExp(pattern) {
	const converted = pattern.split('**').map((part) => {
		let expression = '';

		for (const char of part) {
			if (char === '*') {
				expression += '[^/]*';
			} else if ('\\^$+?.()|[]{}'.includes(char)) {
				expression += `\\${char}`;
			} else {
				expression += char;
			}
		}

		return expression;
	});

	return new RegExp(`^${converted.join('.*')}$`);
}

export function matchesWatch(file, patterns) {
	let included = false;

	for (const pattern of patterns) {
		const negated = pattern.startsWith('!');
		const body = negated ? pattern.slice(1) : pattern;

		if (!globToRegExp(body).test(file)) {
			continue;
		}

		if (negated) {
			return false;
		}

		included = true;
	}

	return included;
}

export function watchedChanges(files, service) {
	const patterns = SERVICES[service]?.watch;

	if (!patterns || !Array.isArray(files)) {
		return [];
	}

	return files.filter((file) => matchesWatch(file, patterns));
}

export function hasPendingMigration(files) {
	return Array.isArray(files) && files.some((file) => MIGRATION_FILE.test(file));
}

export function pathsFromNameStatus(stdout) {
	const paths = [];

	for (const line of stdout.split('\n')) {
		if (line === '') {
			continue;
		}

		const tab = line.indexOf('\t');

		if (tab === -1) {
			continue;
		}

		for (const path of line.slice(tab + 1).split('\t')) {
			if (path !== '') {
				paths.push(path);
			}
		}
	}

	return paths;
}

export function parseGraphql(httpStatus, body) {
	if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus >= 300) {
		return { ok: false, reason: 'http' };
	}

	if (body === null || typeof body !== 'object' || Array.isArray(body)) {
		return { ok: false, reason: 'malformed' };
	}

	if (Array.isArray(body.errors) && body.errors.length > 0) {
		return { ok: false, reason: 'graphql' };
	}

	if (body.data === null || typeof body.data !== 'object') {
		return { ok: false, reason: 'malformed' };
	}

	return { ok: true, data: body.data };
}

export function commitHashOf(meta) {
	let value = meta;

	if (typeof value === 'string') {
		try {
			value = JSON.parse(value);
		} catch {
			return null;
		}
	}

	if (value === null || typeof value !== 'object' || Array.isArray(value)) {
		return null;
	}

	return isFullSha(value.commitHash) ? value.commitHash : null;
}

export function selectBaseline(activeDeployments) {
	if (!Array.isArray(activeDeployments)) {
		return { status: 'unreadable' };
	}

	if (activeDeployments.length === 0) {
		return { status: 'unknown' };
	}

	let sha = null;
	let id = null;

	for (const deployment of activeDeployments) {
		if (
			deployment === null ||
			typeof deployment !== 'object' ||
			deployment.status !== 'SUCCESS' ||
			typeof deployment.id !== 'string' ||
			deployment.id === ''
		) {
			return { status: 'unreadable' };
		}

		const commit = commitHashOf(deployment.meta);

		if (!commit) {
			return { status: 'unreadable' };
		}

		if (sha === null) {
			sha = commit;
			id = deployment.id;
			continue;
		}

		if (commit !== sha) {
			return { status: 'unreadable' };
		}
	}

	return { status: 'known', sha, id };
}

export function parseCiRuns(httpStatus, body, sha) {
	if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus >= 300) {
		return { ok: false, reason: 'github-error' };
	}

	if (body === null || typeof body !== 'object' || !Array.isArray(body.workflow_runs)) {
		return { ok: false, reason: 'github-error' };
	}

	const matches = body.workflow_runs.filter(
		(run) =>
			run?.head_sha === sha &&
			run.event === 'push' &&
			run.head_branch === 'main' &&
			run.conclusion === 'success' &&
			run.path === '.github/workflows/ci.yml',
	);

	if (matches.length === 0) {
		return { ok: true, success: false };
	}

	const ranked = [...matches].sort((left, right) => (right.run_number ?? 0) - (left.run_number ?? 0));
	const runId = ranked[0].id;

	if (typeof runId !== 'number') {
		return { ok: false, reason: 'github-error' };
	}

	return { ok: true, success: true, runId };
}

export function parseCiJobs(httpStatus, body) {
	if (!Number.isInteger(httpStatus) || httpStatus < 200 || httpStatus >= 300) {
		return { ok: false, reason: 'github-error' };
	}

	if (body === null || typeof body !== 'object' || !Array.isArray(body.jobs)) {
		return { ok: false, reason: 'github-error' };
	}

	if (typeof body.total_count === 'number' && body.total_count > body.jobs.length) {
		return { ok: false, reason: 'github-error' };
	}

	const jobs = {};

	for (const job of body.jobs) {
		const key = CI_JOB_NAMES[job?.name];

		if (!key) {
			continue;
		}

		jobs[key] = job.conclusion;
	}

	return { ok: true, jobs };
}

export function requiredCiJobs(service, files) {
	const gates = SERVICES[service]?.ciJobs ?? [];
	const routed = route(files);

	return gates.filter((job) => routed[job]);
}

export function parseCronPayload(data) {
	const nextCronRunAt = data?.serviceInstance?.nextCronRunAt ?? null;
	const edges = data?.deploymentInstanceExecutions?.edges;

	if (!Array.isArray(edges)) {
		return null;
	}

	const executions = [];

	for (const edge of edges) {
		const node = edge?.node;

		if (!node || typeof node.id !== 'string' || node.id === '' || typeof node.status !== 'string') {
			return null;
		}

		executions.push({ id: node.id, status: node.status, createdAt: node.createdAt });
	}

	return { nextCronRunAt, executions };
}

export function assessCron({ now, nextCronRunAt, executions }) {
	if (!Array.isArray(executions)) {
		return { ready: false, reason: 'cron-unreadable' };
	}

	for (const run of executions) {
		if (!run || typeof run.status !== 'string') {
			return { ready: false, reason: 'cron-unreadable' };
		}

		if (CRON_BUSY_STATUSES.includes(run.status)) {
			return { ready: false, reason: 'cron-running' };
		}

		if (!CRON_FINISHED_STATUSES.includes(run.status)) {
			return { ready: false, reason: 'cron-unreadable' };
		}
	}

	if (typeof nextCronRunAt !== 'string') {
		return { ready: false, reason: 'cron-unreadable' };
	}

	const at = Date.parse(nextCronRunAt);

	if (Number.isNaN(at)) {
		return { ready: false, reason: 'cron-unreadable' };
	}

	const delta = at - now;
	const inside = delta <= CRON_QUIET_BEFORE_MS && delta >= -CRON_QUIET_AFTER_MS;

	if (inside) {
		const covered = executions.some((run) => {
			const created = Date.parse(run.createdAt);

			return (
				!Number.isNaN(created) &&
				created >= at - CRON_RUN_MATCH_MS &&
				CRON_FINISHED_STATUSES.includes(run.status)
			);
		});

		if (!covered) {
			return { ready: false, reason: 'cron-window' };
		}
	}

	return { ready: true };
}

export function relationshipOf(baseline, candidate, isAncestor) {
	if (baseline === candidate) {
		return 'same';
	}

	const baselineFirst = isAncestor(baseline, candidate);
	const candidateFirst = isAncestor(candidate, baseline);

	if (baselineFirst === null || candidateFirst === null) {
		return 'unknown';
	}

	if (baselineFirst && candidateFirst) {
		return 'unknown';
	}

	if (baselineFirst) {
		return 'descendant';
	}

	if (candidateFirst) {
		return 'ancestor';
	}

	return 'diverged';
}

function latestDated(items) {
	if (items.length === 0) {
		return null;
	}

	if (items.length === 1) {
		return items[0];
	}

	const dated = items.map((item) => [item, Date.parse(item.createdAt)]);

	if (dated.some(([, at]) => Number.isNaN(at))) {
		return { unreadable: true };
	}

	dated.sort((left, right) => right[1] - left[1]);

	return dated[0][0];
}

function relationTo(sha, candidate, isAncestor) {
	if (sha === candidate) {
		return 'same';
	}

	const compared = relationshipOf(sha, candidate, isAncestor);

	if (compared === 'descendant') {
		return 'older';
	}

	if (compared === 'ancestor') {
		return 'newer';
	}

	return compared;
}

function classifyRunning(inProgress, candidate, isAncestor) {
	const relevant = [];

	for (const deployment of inProgress) {
		const sha = deployment.sha;

		if (!isFullSha(sha)) {
			return { error: 'deployment-unreadable' };
		}

		const relation = relationTo(sha, candidate, isAncestor);

		if (relation === 'unknown') {
			return { error: 'history-unknown' };
		}

		if (relation === 'diverged') {
			return { error: 'history-diverged' };
		}

		if (!IN_PROGRESS_STATUSES.includes(deployment.status)) {
			return { error: 'deployment-unreadable' };
		}

		relevant.push({ ...deployment, relation });
	}

	return { relevant };
}

function coverageRefusal(service, changedFiles, ciJobs) {
	const required = requiredCiJobs(service, changedFiles);

	if (required.length === 0) {
		return 'ci-jobs-skipped';
	}

	if (!ciJobs || typeof ciJobs !== 'object') {
		return 'ci-jobs-unknown';
	}

	for (const job of required) {
		if (ciJobs[job] !== 'success') {
			return 'ci-jobs-skipped';
		}
	}

	return null;
}

export function planDeployment(input) {
	if (input.enabled !== true) {
		return { action: 'skip', reason: 'disabled' };
	}

	if (!SERVICES[input.service] || !isFullSha(input.candidateSha)) {
		return { action: 'refuse', reason: 'invalid-input' };
	}

	if (input.ci !== 'success') {
		return { action: 'refuse', reason: 'ci-not-green' };
	}

	if (input.onMain !== true) {
		return { action: 'refuse', reason: 'not-on-main' };
	}

	if (!input.baseline || input.baseline.status === 'unknown') {
		return { action: 'refuse', reason: 'baseline-unknown' };
	}

	if (input.baseline.status !== 'known') {
		return { action: 'refuse', reason: 'baseline-unreadable' };
	}

	const relationship = input.relationship;

	if (relationship !== 'same' && relationship !== 'ancestor' && relationship !== 'descendant') {
		return {
			action: 'refuse',
			reason: relationship === 'diverged' ? 'history-diverged' : 'history-unknown',
		};
	}

	const running = classifyRunning(
		input.inProgress ?? [],
		input.candidateSha,
		input.isAncestor ?? (() => null),
	);

	if (running.error) {
		return { action: 'refuse', reason: running.error };
	}

	const same = latestDated(running.relevant.filter((item) => item.relation === 'same'));
	const newer = latestDated(running.relevant.filter((item) => item.relation === 'newer'));
	const older = latestDated(running.relevant.filter((item) => item.relation === 'older'));

	if (same?.unreadable || newer?.unreadable || older?.unreadable) {
		return { action: 'refuse', reason: 'deployment-unreadable' };
	}

	if (same) {
		return {
			action: 'adopt',
			reason: 'already-in-progress',
			sha: input.candidateSha,
			deploymentId: same.id,
		};
	}

	if (newer) {
		return {
			action: 'wait',
			reason: 'newer-in-progress',
			sha: input.candidateSha,
			deploymentId: newer.id,
		};
	}

	if (older) {
		return {
			action: 'wait',
			reason: 'older-in-progress',
			sha: input.candidateSha,
			deploymentId: older.id,
		};
	}

	if (relationship === 'same') {
		return { action: 'skip', reason: 'already-active', sha: input.candidateSha };
	}

	if (relationship === 'ancestor') {
		return { action: 'skip', reason: 'obsolete', sha: input.candidateSha };
	}

	if (!Array.isArray(input.changedFiles)) {
		return { action: 'refuse', reason: 'history-unknown' };
	}

	if (watchedChanges(input.changedFiles, input.service).length === 0) {
		return {
			action: 'skip',
			reason: 'no-watched-changes',
			sha: input.candidateSha,
		};
	}

	const coverage = coverageRefusal(input.service, input.changedFiles, input.ciJobs);

	if (coverage) {
		return { action: 'refuse', reason: coverage, sha: input.candidateSha };
	}

	if (
		SERVICES[input.service].migrations &&
		hasPendingMigration(input.changedFiles) &&
		input.migrationApproved !== true
	) {
		return {
			action: 'refuse',
			reason: 'migration-backup-required',
			sha: input.candidateSha,
		};
	}

	return { action: 'deploy', reason: 'pending-changes', sha: input.candidateSha };
}

export function recoverDeployment(candidateSha, deployments) {
	if (!Array.isArray(deployments)) {
		return { action: 'refuse', reason: 'mutation-ambiguous' };
	}

	const matches = deployments.filter((deployment) => commitHashOf(deployment.meta) === candidateSha);
	const running = matches.filter((deployment) => IN_PROGRESS_STATUSES.includes(deployment.status));
	const live = matches.filter((deployment) => deployment.status === 'SUCCESS');

	if (running.length + live.length !== 1) {
		return { action: 'refuse', reason: 'mutation-ambiguous' };
	}

	const found = running[0] ?? live[0];

	return { action: 'adopt', reason: 'recovered', deploymentId: found.id };
}

export function isTerminalFailure(status) {
	return TERMINAL_FAILURE_STATUSES.includes(status);
}

export async function pollDeployment({ readStatus, sleep, now, timeoutMs, intervalMs }) {
	const started = now();

	for (;;) {
		const read = await readStatus();

		if (!read.ok) {
			return { ok: false, reason: read.reason };
		}

		if (read.status === 'SUCCESS') {
			return { ok: true, status: 'SUCCESS' };
		}

		if (isTerminalFailure(read.status)) {
			return { ok: false, reason: 'terminal', status: read.status };
		}

		if (now() - started >= timeoutMs) {
			return { ok: false, reason: 'timeout', status: read.status };
		}

		const remaining = timeoutMs - (now() - started);
		await sleep(Math.min(intervalMs, remaining));
	}
}
