#!/usr/bin/env node
import {
	COMPOSE_PROJECT,
	DB_VOLUME,
	DevError,
	confirmDestructiveReset,
	ensureInfraUp,
	resetSharedInfra,
	stopApp,
	stopInfra,
} from './dev-lib.mjs';

const args = process.argv.slice(2);
let assumeYes = false;

for (const arg of args) {
	switch (arg) {
		case '--yes':
		case '-y':
			assumeYes = true;
			break;
		case '-h':
		case '--help':
			console.log(`Usage: node scripts/dev-reset.mjs [--yes]
  Stops this worktree's app, deletes the shared PostGIS volume, and starts empty infra again.
  Deletes Docker volume ${DB_VOLUME} (Compose project ${COMPOSE_PROJECT}).
  That wipe applies to every Git worktree, not only this directory.
  --yes skips the confirmation prompt (npm run dev:reset -- --yes).
  Without --yes, a TTY is required; non-interactive shells abort without deleting anything.
  Migrations and catalog data are not restored automatically; run migrate / db:refresh yourself.`);
			process.exit(0);
			break;
		default:
			console.error(`Unknown argument: ${arg}`);
			process.exit(1);
	}
}

try {
	await confirmDestructiveReset({ assumeYes });
	console.log('==> Resetting shared SerendiPeak infra');
	await stopApp();
	try {
		stopInfra();
	} catch {
		/* infra may already be down */
	}
	resetSharedInfra();
	ensureInfraUp();
	console.log('✓ Shared PostGIS volume wiped and container is up (empty cluster)');
	console.log('  Next: migrate and reload catalog data from the worktree you intend to use.');
} catch (error) {
	console.error(error instanceof DevError ? error.message : error);
	process.exit(1);
}
