#!/usr/bin/env node
import { DevError, ensureInfraUp, restartApp } from './dev-lib.mjs';

try {
	ensureInfraUp();
	await restartApp();
	console.log('✓ SerendiPeak is running');
} catch (error) {
	console.error(error instanceof DevError ? error.message : error);
	process.exit(1);
}
