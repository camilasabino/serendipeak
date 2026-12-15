#!/usr/bin/env node
import { DevError, ensureInfraUp, restartApp } from './dev-lib.mjs';

try {
	// Restart reuses PostGIS when it is already up, and starts it when it is not.
	ensureInfraUp();
	await restartApp();
	console.log('✓ App restarted');
} catch (error) {
	console.error(error instanceof DevError ? error.message : error);
	process.exit(1);
}
