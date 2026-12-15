import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	API_PORT,
	COMPOSE_PROJECT,
	DB_VOLUME,
	LEGACY_DB_VOLUME,
	LOG_DIR,
	PID_DIR,
	ROOT,
	SERVICES,
	WEB_PORT,
	composeArgs,
	confirmDestructiveReset,
	cwdIsInWorktree,
} from './dev-lib.mjs';

const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const COMPOSE = readFileSync(join(ROOT, 'docker-compose.yml'), 'utf8');

function runNode(script, args = [], { input = null, env = {} } = {}) {
	return new Promise((resolve) => {
		const child = spawn(process.execPath, [join(ROOT, 'scripts', script), ...args], {
			cwd: ROOT,
			env: { ...process.env, ...env },
			stdio: ['pipe', 'pipe', 'pipe'],
		});
		let stdout = '';
		let stderr = '';
		child.stdout.on('data', (chunk) => {
			stdout += chunk;
		});
		child.stderr.on('data', (chunk) => {
			stderr += chunk;
		});
		if (input != null) child.stdin.end(input);
		else child.stdin.end();
		child.on('close', (code) => {
			resolve({ code: code ?? 1, stdout, stderr, output: `${stdout}${stderr}` });
		});
	});
}

describe('compose project identity', () => {
	test('compose pins the shared project and canonical volume', () => {
		assert.match(COMPOSE, /^name:\s*serendipeak-v2\s*$/m);
		assert.doesNotMatch(COMPOSE, /container_name:/);
		assert.match(COMPOSE, /name:\s*serendipeak-v2_db-data/);
		assert.match(COMPOSE, /127\.0\.0\.1:\$\{POSTGRES_PORT:-5434\}:5432/);
		assert.equal(COMPOSE_PROJECT, 'serendipeak-v2');
		assert.equal(DB_VOLUME, 'serendipeak-v2_db-data');
		assert.equal(LEGACY_DB_VOLUME, 'serendipeak_db-data');
	});

	test('composeArgs always select the shared project and this worktree directory', () => {
		assert.deepEqual(composeArgs('up', '-d', '--wait'), [
			'compose',
			'-p',
			'serendipeak-v2',
			'--project-directory',
			ROOT,
			'up',
			'-d',
			'--wait',
		]);
		assert.deepEqual(composeArgs('down'), [
			'compose',
			'-p',
			'serendipeak-v2',
			'--project-directory',
			ROOT,
			'down',
		]);
		assert.deepEqual(composeArgs('down', '-v').slice(-2), ['down', '-v']);
	});
});

describe('npm command contract', () => {
	test('exposes infra and lifecycle commands without baking --yes into reset', () => {
		assert.equal(PKG.scripts['dev:start'], 'node scripts/dev-start.mjs');
		assert.equal(PKG.scripts['dev:restart'], 'node scripts/dev-restart.mjs');
		assert.equal(PKG.scripts['dev:stop'], 'node scripts/dev-stop.mjs');
		assert.equal(PKG.scripts['dev:stop:all'], 'node scripts/dev-stop.mjs --all');
		assert.equal(PKG.scripts['dev:reset'], 'node scripts/dev-reset.mjs');
		assert.doesNotMatch(PKG.scripts['dev:reset'], /--yes/);
		assert.equal(PKG.scripts['infra:start'], 'node scripts/infra.mjs start');
		assert.equal(PKG.scripts['infra:stop'], 'node scripts/infra.mjs stop');
		assert.equal(PKG.scripts['infra:status'], 'node scripts/infra.mjs status');
		assert.doesNotMatch(PKG.scripts['dev:start'], /docker compose up/);
		assert.doesNotMatch(PKG.scripts['dev:stop'], /--all/);
	});
});

describe('worktree path helpers', () => {
	test('cwdIsInWorktree accepts this tree and rejects siblings', () => {
		assert.equal(cwdIsInWorktree(ROOT), true);
		assert.equal(cwdIsInWorktree(join(ROOT, 'services/api')), true);
		assert.equal(cwdIsInWorktree('/tmp'), false);
		assert.equal(cwdIsInWorktree(`${ROOT}-other`), false);
		assert.equal(cwdIsInWorktree(''), false);
	});
});

describe('destructive reset confirmation', () => {
	test('confirmDestructiveReset aborts without a TTY when --yes is absent', async () => {
		const fakeStdin = { isTTY: false };
		await assert.rejects(
			() => confirmDestructiveReset({ assumeYes: false, stdin: fakeStdin }),
			/requires explicit confirmation/
		);
	});

	test('confirmDestructiveReset accepts --yes without reading stdin', async () => {
		await confirmDestructiveReset({ assumeYes: true, stdin: { isTTY: false } });
	});

	test('dev:reset without --yes aborts in non-interactive shells before docker', async () => {
		const result = await runNode('dev-reset.mjs', [], { input: 'y\n' });
		assert.equal(result.code, 1, result.output);
		assert.match(result.output, /requires explicit confirmation/);
		assert.match(result.output, /npm run dev:reset -- --yes/);
		assert.doesNotMatch(result.output, /Resetting shared SerendiPeak infra/);
		assert.doesNotMatch(result.output, /down -v/);
	});
});

describe('script entrypoints', () => {
	test('infra.mjs rejects unknown commands', async () => {
		const result = await runNode('infra.mjs', ['nope']);
		assert.equal(result.code, 1);
		assert.match(result.output, /Unknown infra command/);
	});

	test('dev-stop.mjs --help path is absent; --all is the only flag', async () => {
		const source = readFileSync(join(ROOT, 'scripts/dev-stop.mjs'), 'utf8');
		assert.match(source, /--all/);
		assert.doesNotMatch(source, /compose', 'stop'/);
		assert.match(source, /stopInfra/);
		const stopOnly = readFileSync(join(ROOT, 'scripts/dev-stop.mjs'), 'utf8');
		assert.match(stopOnly, /if \(stopAll\)/);
	});

	test('db-refresh imports composeArgs for the shared project', () => {
		const source = readFileSync(join(ROOT, 'scripts/db-refresh.mjs'), 'utf8');
		assert.match(source, /composeArgs,\s*confirmDestructiveAction \} from '\.\/dev-lib\.mjs'/);
		assert.match(source, /composeArgs\('up', '-d', '--wait'\)/);
		assert.match(source, /composeArgs\('ps', '-q', 'db'\)/);
		assert.match(source, /composeArgs\('port', 'db', '5432'\)/);
	});

	test('dev-start wires infra then app restart', () => {
		const source = readFileSync(join(ROOT, 'scripts/dev-start.mjs'), 'utf8');
		assert.match(source, /ensureInfraUp/);
		assert.match(source, /restartApp/);
	});

	test('dev-restart starts or reuses infra before restarting the app', () => {
		const source = readFileSync(join(ROOT, 'scripts/dev-restart.mjs'), 'utf8');
		assert.match(source, /ensureInfraUp/);
		assert.match(source, /restartApp/);
	});

	test('dev-reset only removes volumes after confirmation helpers', () => {
		const source = readFileSync(join(ROOT, 'scripts/dev-reset.mjs'), 'utf8');
		assert.match(source, /confirmDestructiveReset/);
		assert.match(source, /resetSharedInfra/);
		assert.match(source, /ensureInfraUp/);
	});

	test('db-refresh requires --yes outside dry-run', () => {
		const source = readFileSync(join(ROOT, 'scripts/db-refresh.mjs'), 'utf8');
		assert.match(source, /confirmDestructiveAction/);
		assert.match(source, /yes: \{ type: 'boolean'/);
		assert.match(source, /assumeYes: values\.yes/);
	});
});

describe('readiness and ownership contracts', () => {
	test('services declare readiness URLs and pid files under .dev-logs', () => {
		assert.equal(SERVICES.length, 2);
		assert.equal(SERVICES[0].port, API_PORT);
		assert.equal(SERVICES[1].port, WEB_PORT);
		assert.match(SERVICES[0].readyUrl, /\/healthz$/);
		assert.ok(SERVICES[0].pidFile.startsWith(PID_DIR));
		assert.ok(SERVICES[0].logFile.startsWith(LOG_DIR));
	});

	test('restartApp cleans up started services when readiness fails', () => {
		const source = readFileSync(join(ROOT, 'scripts/dev-lib.mjs'), 'utf8');
		assert.match(source, /waitForUrl/);
		assert.match(source, /best-effort cleanup/);
		assert.match(source, /stopOwnService/);
		assert.match(source, /cwdIsInWorktree/);
		assert.match(source, /assertInfraPortReusable/);
	});
});

describe('package root path', () => {
	test('ROOT resolves to the repository that owns these scripts', () => {
		assert.equal(ROOT, fileURLToPath(new URL('..', import.meta.url)).replace(/\/$/, ''));
		assert.ok(COMPOSE.includes('postgis/postgis:18-3.6'));
	});
});
