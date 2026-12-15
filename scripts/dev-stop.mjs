#!/usr/bin/env node
import { DevError, stopApp, stopInfra } from './dev-lib.mjs';

const stopAll = process.argv.includes('--all');

try {
	await stopApp();
	if (stopAll) {
		stopInfra();
	}
	console.log(stopAll ? '✓ App and infra stopped (volumes kept)' : '✓ App stopped (infra left running)');
} catch (error) {
	console.error(error instanceof DevError ? error.message : error);
	process.exit(1);
}
