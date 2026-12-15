import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
	existsSync,
	mkdirSync,
	openSync,
	readFileSync,
	realpathSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { createInterface } from 'node:readline';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';

export const ROOT = realpathSync(join(dirname(fileURLToPath(import.meta.url)), '..'));

// Fixed Compose project for every worktree. Matches top-level `name:` in docker-compose.yml.
export const COMPOSE_PROJECT = 'serendipeak-v2';
export const DB_VOLUME = 'serendipeak-v2_db-data';
export const LEGACY_DB_VOLUME = 'serendipeak_db-data';
export const DB_SERVICE = 'db';
export const DB_HOST_PORT = 5434;

export const API_PORT = 8000;
export const WEB_PORT = 3000;
export const STARTUP_TIMEOUT_MS = Number(process.env.STARTUP_TIMEOUT_MS ?? 60_000);
export const INFRA_TIMEOUT_MS = Number(process.env.INFRA_TIMEOUT_MS ?? 120_000);

export const LOG_DIR = join(ROOT, '.dev-logs');
export const PID_DIR = join(LOG_DIR, 'pids');

export const SERVICES = [
	{
		name: 'api',
		port: API_PORT,
		cwd: join(ROOT, 'services/api'),
		command: 'uv',
		args: ['run', '--env-file', '../../.env', 'python', 'manage.py', 'runserver'],
		readyUrl: `http://127.0.0.1:${API_PORT}/healthz`,
		pidFile: join(PID_DIR, 'api.pid'),
		logFile: join(LOG_DIR, 'api.log'),
	},
	{
		name: 'web',
		port: WEB_PORT,
		cwd: join(ROOT, 'apps/web'),
		command: 'npm',
		args: ['run', 'dev'],
		readyUrl: `http://127.0.0.1:${WEB_PORT}/`,
		pidFile: join(PID_DIR, 'web.pid'),
		logFile: join(LOG_DIR, 'web.log'),
	},
];

export class DevError extends Error {}

export function composeArgs(...args) {
	return ['compose', '-p', COMPOSE_PROJECT, '--project-directory', ROOT, ...args];
}

export function runDocker(args, { stdio = 'pipe', timeout } = {}) {
	const result = spawnSync('docker', args, {
		cwd: ROOT,
		encoding: 'utf8',
		stdio,
		timeout,
	});
	if (result.error) {
		throw new DevError(`docker ${args[0]} failed: ${result.error.message}`);
	}
	return {
		code: result.status ?? 1,
		stdout: result.stdout ?? '',
		stderr: result.stderr ?? '',
	};
}

export function runCompose(args, options) {
	return runDocker(composeArgs(...args), options);
}

export function assertDockerAvailable() {
	if (!commandExists('docker')) {
		throw new DevError('Docker is required for shared PostGIS.');
	}
	const info = runDocker(['info'], { stdio: 'ignore' });
	if (info.code !== 0) {
		throw new DevError('Docker is not reachable. Start Docker Desktop (or the daemon) and retry.');
	}
}

function commandExists(name) {
	try {
		execFileSync('which', [name], { stdio: 'ignore' });
		return true;
	} catch {
		return false;
	}
}

export function listenerPids(port) {
	try {
		const out = execFileSync('lsof', ['-nP', `-tiTCP:${port}`, '-sTCP:LISTEN'], {
			encoding: 'utf8',
		});
		return out
			.split('\n')
			.map((line) => line.trim())
			.filter(Boolean)
			.map(Number)
			.filter((pid) => Number.isInteger(pid) && pid > 0);
	} catch {
		return [];
	}
}

export function processCwd(pid) {
	try {
		const out = execFileSync('lsof', ['-a', '-nP', '-p', String(pid), '-d', 'cwd', '-Fn'], {
			encoding: 'utf8',
		});
		for (const line of out.split('\n')) {
			if (line.startsWith('n')) return line.slice(1);
		}
	} catch {
		/* process may have exited */
	}
	return '';
}

export function cwdIsInWorktree(cwd, root = ROOT) {
	if (!cwd) return false;
	let resolved = cwd;
	try {
		resolved = realpathSync(cwd);
	} catch {
		/* keep raw cwd */
	}
	return resolved === root || resolved.startsWith(`${root}/`);
}

export function processState(pid) {
	try {
		const out = execFileSync('ps', ['-p', String(pid), '-o', 'stat='], { encoding: 'utf8' }).trim();
		if (!out) return 'missing';
		if (out.startsWith('Z')) return 'zombie';
		return 'alive';
	} catch {
		return 'missing';
	}
}

export function describeListeners(port) {
	const lines = [];
	for (const pid of listenerPids(port)) {
		let args = '';
		try {
			args = execFileSync('ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' }).trim();
		} catch {
			args = 'unknown command';
		}
		if (args.length > 160) args = `${args.slice(0, 157)}...`;
		const cwd = processCwd(pid) || 'unknown';
		lines.push(`  pid ${pid}  cwd ${cwd}  ${args}`);
	}
	return lines.join('\n');
}

export function infraPublisherProject(port) {
	const ids = spawnSync('docker', ['ps', '-q', '--filter', `publish=${port}`], {
		encoding: 'utf8',
	});
	const cid = (ids.stdout ?? '').trim().split('\n').filter(Boolean)[0];
	if (!cid) return '';
	const inspected = spawnSync(
		'docker',
		['inspect', '-f', '{{index .Config.Labels "com.docker.compose.project"}}', cid],
		{ encoding: 'utf8' }
	);
	return (inspected.stdout ?? '').trim();
}

export function assertInfraPortReusable(port = DB_HOST_PORT) {
	const pids = listenerPids(port);
	if (pids.length === 0) return;

	const project = infraPublisherProject(port);
	if (project === COMPOSE_PROJECT) return;

	const detail = [
		`PostGIS port ${port} is already in use by something other than Compose project ${COMPOSE_PROJECT}.`,
		project ? `  Current Compose project on that port → ${project}` : null,
		describeListeners(port),
		'  Stop that listener, or run: npm run infra:status',
	]
		.filter(Boolean)
		.join('\n');
	throw new DevError(detail);
}

export function ensureInfraUp({ log = console.log } = {}) {
	assertDockerAvailable();
	assertInfraPortReusable();
	log(`→ Docker infra (Compose project ${COMPOSE_PROJECT})`);
	const up = runCompose(['up', '-d', '--wait'], { stdio: 'inherit', timeout: INFRA_TIMEOUT_MS });
	if (up.code !== 0) {
		throw new DevError(`docker compose up failed for project ${COMPOSE_PROJECT}`);
	}
	log(`✓ PostGIS is up on 127.0.0.1:${DB_HOST_PORT} (volume ${DB_VOLUME})`);
}

export function stopInfra({ log = console.log } = {}) {
	assertDockerAvailable();
	log(`→ Stopping Docker infra (Compose project ${COMPOSE_PROJECT}; volumes kept)`);
	const down = runCompose(['down'], { stdio: 'inherit' });
	if (down.code !== 0) {
		throw new DevError(`docker compose down failed for project ${COMPOSE_PROJECT}`);
	}
	log('✓ Infra stopped (volumes kept)');
}

export function printInfraStatus({ log = console.log } = {}) {
	assertDockerAvailable();
	log(`Compose project: ${COMPOSE_PROJECT}`);
	log(`Compose file:    ${join(ROOT, 'docker-compose.yml')}`);
	log(`PostGIS volume:  ${DB_VOLUME}`);
	log(`Host port:       127.0.0.1:${DB_HOST_PORT}`);
	log('');
	runCompose(['ps'], { stdio: 'inherit' });
	log('');

	const volume = runDocker([
		'volume',
		'inspect',
		'-f',
		'{{.Name}} created={{.CreatedAt}}',
		DB_VOLUME,
	]);
	log('Volumes:');
	log(`  ${volume.code === 0 ? volume.stdout.trim() : `${DB_VOLUME} (missing)`}`);

	const legacy = runDocker([
		'volume',
		'inspect',
		'-f',
		'{{.Name}} created={{.CreatedAt}} labels={{json .Labels}}',
		LEGACY_DB_VOLUME,
	]);
	if (legacy.code === 0) {
		log('');
		log('Legacy volumes (not used by the shared project; left untouched):');
		log(`  ${legacy.stdout.trim()}`);
	}
}

export function readPidFile(path) {
	if (!existsSync(path)) return null;
	const raw = readFileSync(path, 'utf8').trim();
	const pid = Number(raw);
	return Number.isInteger(pid) && pid > 0 ? pid : null;
}

export function writePidFile(path, pid) {
	mkdirSync(dirname(path), { recursive: true });
	writeFileSync(path, `${pid}\n`);
}

export function clearPidFile(path) {
	rmSync(path, { force: true });
}

export function classifyRecordedPid(pid) {
	const state = processState(pid);
	if (state === 'missing' || state === 'zombie') return state;
	const cwd = processCwd(pid);
	if (!cwdIsInWorktree(cwd)) return 'foreign';
	return 'own';
}

export async function stopOwnService(service, { log = console.log } = {}) {
	const recorded = readPidFile(service.pidFile);
	if (recorded != null) {
		const kind = classifyRecordedPid(recorded);
		if (kind === 'own') {
			try {
				process.kill(recorded, 'SIGTERM');
			} catch {
				/* already gone */
			}
			for (let attempt = 0; attempt < 50 && processState(recorded) === 'alive'; attempt++) {
				await sleep(100);
			}
			if (processState(recorded) === 'alive') {
				try {
					process.kill(recorded, 'SIGKILL');
				} catch {
					/* ignore */
				}
			}
		} else if (kind === 'foreign') {
			throw new DevError(
				[
					`${service.name}: pid ${recorded} is still running, but its working directory is not this worktree.`,
					`  Worktree → ${ROOT}`,
					`  cwd → ${processCwd(recorded) || 'unknown'}`,
				].join('\n')
			);
		}
		clearPidFile(service.pidFile);
	}

	const listeners = listenerPids(service.port);
	for (const pid of listeners) {
		if (cwdIsInWorktree(processCwd(pid))) {
			try {
				process.kill(pid, 'SIGTERM');
			} catch {
				/* ignore */
			}
		}
	}

	for (let attempt = 0; attempt < 50; attempt++) {
		const remaining = listenerPids(service.port).filter((pid) =>
			cwdIsInWorktree(processCwd(pid))
		);
		if (remaining.length === 0) break;
		await sleep(100);
	}

	const stillOwn = listenerPids(service.port).filter((pid) => cwdIsInWorktree(processCwd(pid)));
	if (stillOwn.length > 0) {
		throw new DevError(
			`${service.name}: port ${service.port} is still in use by PID ${stillOwn.join(', ')}`
		);
	}

	const foreign = listenerPids(service.port).filter((pid) => !cwdIsInWorktree(processCwd(pid)));
	if (foreign.length > 0) {
		log(
			[
				`${service.name}: stopped for this worktree; port ${service.port} still has listeners outside it:`,
				describeListeners(service.port),
			].join('\n')
		);
		return;
	}

	log(`${service.name}: stopped`);
}

export async function stopApp({ log = console.log } = {}) {
	let failed = false;
	for (const service of SERVICES) {
		try {
			const listeners = listenerPids(service.port);
			const ownListeners = listeners.filter((pid) => cwdIsInWorktree(processCwd(pid)));
			const recorded = readPidFile(service.pidFile);
			if (ownListeners.length === 0 && recorded == null) {
				if (listeners.length > 0) {
					log(
						[
							`${service.name}: not running in this worktree; port ${service.port} is used elsewhere:`,
							describeListeners(service.port),
						].join('\n')
					);
				} else {
					log(`${service.name}: not running on :${service.port}`);
				}
				clearPidFile(service.pidFile);
				continue;
			}
			await stopOwnService(service, { log });
		} catch (error) {
			console.error(error instanceof Error ? error.message : error);
			failed = true;
		}
	}
	if (failed) throw new DevError('Failed to stop one or more app processes.');
}

export async function waitForUrl(url, { timeoutMs = STARTUP_TIMEOUT_MS, label = url } = {}) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const response = await fetch(url, { redirect: 'manual' });
			if (response.status > 0 && response.status < 500) return;
		} catch {
			/* not ready yet */
		}
		await sleep(250);
	}
	throw new DevError(`Timed out waiting for ${label} after ${Math.round(timeoutMs / 1000)}s`);
}

export async function startService(service, { log = console.log } = {}) {
	mkdirSync(LOG_DIR, { recursive: true });
	mkdirSync(PID_DIR, { recursive: true });

	const foreign = listenerPids(service.port).filter((pid) => !cwdIsInWorktree(processCwd(pid)));
	if (foreign.length > 0) {
		throw new DevError(
			[
				`${service.name}: port ${service.port} is already in use by a process outside this worktree.`,
				`  Worktree → ${ROOT}`,
				describeListeners(service.port),
			].join('\n')
		);
	}

	await stopOwnService(service, { log: () => {} });

	const logFd = openSync(service.logFile, 'w');
	const child = spawn(service.command, service.args, {
		cwd: service.cwd,
		detached: true,
		stdio: ['ignore', logFd, logFd],
		env: process.env,
	});
	child.unref();
	writePidFile(service.pidFile, child.pid);
	log(`${service.name}: started on :${service.port} (logs: .dev-logs/${service.name}.log)`);
	return child.pid;
}

export async function restartApp({ log = console.log } = {}) {
	const started = [];
	try {
		for (const service of SERVICES) {
			const pid = await startService(service, { log });
			started.push({ service, pid });
		}
		for (const service of SERVICES) {
			await waitForUrl(service.readyUrl, { label: `${service.name} (${service.readyUrl})` });
			log(`${service.name}: ready`);
		}
	} catch (error) {
		for (const { service } of started.reverse()) {
			try {
				await stopOwnService(service, { log: () => {} });
			} catch {
				/* best-effort cleanup */
			}
		}
		throw error;
	}
}

export async function confirmDestructiveAction({
	assumeYes = false,
	stdin = process.stdin,
	nonInteractiveHint,
	lines,
} = {}) {
	if (assumeYes) return;

	if (!stdin.isTTY) {
		throw new DevError(
			[
				'This destructive operation requires explicit confirmation.',
				'  Run interactively and answer the prompt, or pass --yes deliberately:',
				`    ${nonInteractiveHint}`,
			].join('\n')
		);
	}

	for (const line of lines) console.log(line);

	const rl = createInterface({ input: stdin, output: process.stdout });
	const reply = await new Promise((resolve) => {
		rl.question('Continue? [y/N] ', resolve);
	});
	rl.close();

	const normalized = String(reply ?? '')
		.trim()
		.toLowerCase();
	if (normalized !== 'y' && normalized !== 'yes') {
		throw new DevError('Cancelled.');
	}
}

export async function confirmDestructiveReset({ assumeYes = false, stdin = process.stdin } = {}) {
	await confirmDestructiveAction({
		assumeYes,
		stdin,
		nonInteractiveHint: 'npm run dev:reset -- --yes',
		lines: [
			"This will STOP this worktree's app and DELETE the shared local PostGIS volume:",
			`  ${DB_VOLUME}`,
			`Every worktree that uses Compose project ${COMPOSE_PROJECT} loses that data.`,
			'Catalog data, migrations history, drafts and PostGIS extensions in that volume are wiped.',
		],
	});
}

export function resetSharedInfra({ log = console.log } = {}) {
	assertDockerAvailable();
	log(`→ Removing Docker volumes for Compose project ${COMPOSE_PROJECT}`);
	const down = runCompose(['down', '-v'], { stdio: 'inherit' });
	if (down.code !== 0) {
		throw new DevError(`docker compose down -v failed for project ${COMPOSE_PROJECT}`);
	}
}
