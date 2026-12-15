#!/usr/bin/env node
import {
	COMPOSE_PROJECT,
	DB_HOST_PORT,
	DevError,
	ensureInfraUp,
	printInfraStatus,
	stopInfra,
} from './dev-lib.mjs';

function usage() {
	console.log(`Usage: node scripts/infra.mjs <start|stop|status>
  Shared Compose project: ${COMPOSE_PROJECT}
  start   Create or reuse PostGIS; wait until healthy.
  stop    Stop containers without deleting volumes.
  status  Show containers, volumes, and legacy orphan volumes.
  App lifecycle (npm run dev:start / dev:stop / dev:restart) calls start automatically;
  npm run dev:stop leaves this infrastructure running.`);
}

const cmd = process.argv[2] ?? '';

try {
	switch (cmd) {
		case 'start':
			console.log('==> Starting shared SerendiPeak infra');
			ensureInfraUp();
			console.log(`✓ Infra is up (127.0.0.1:${DB_HOST_PORT} PostGIS)`);
			break;
		case 'stop':
			console.log('==> Stopping shared SerendiPeak infra');
			stopInfra();
			break;
		case 'status':
			printInfraStatus();
			break;
		case '-h':
		case '--help':
		case 'help':
			usage();
			break;
		case '':
			usage();
			process.exit(1);
			break;
		default:
			console.error(`Unknown infra command: ${cmd}`);
			usage();
			process.exit(1);
	}
} catch (error) {
	console.error(error instanceof DevError ? error.message : error);
	process.exit(1);
}
