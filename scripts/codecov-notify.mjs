import { appendFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// A missing upload is safe to publish only when path routing skipped the job.
// A failed suite and a failed upload withhold the notification: Codecov would
// otherwise carry the previous report forward and present it for this commit.
export function codecovDecision({ apiResult = '', apiUpload = '', webResult = '', webUpload = '' }) {
	const api = classifyJob(apiResult, apiUpload);
	const web = classifyJob(webResult, webUpload);
	const ready = (state) => state === 'skipped' || state === 'uploaded';
	return {
		api,
		web,
		notify: ready(api) && ready(web) && (api === 'uploaded' || web === 'uploaded'),
	};
}

function classifyJob(result, upload) {
	// An explicit step outcome wins. A routing skip has no upload outcome.
	if (upload === 'failure') {
		return 'upload-failed';
	}
	if (upload === 'cancelled') {
		return 'cancelled';
	}
	if (result === 'skipped') {
		return 'skipped';
	}
	// outcome success means the wrapper exited 0, so Codecov accepted the file.
	// A later failure or cancellation in the same job does not unsend it.
	if (upload === 'success') {
		return 'uploaded';
	}
	if (result === 'cancelled') {
		return 'cancelled';
	}
	if (result === 'failure') {
		return 'suite-failed';
	}
	return 'not-uploaded';
}

function main() {
	const decision = codecovDecision({
		apiResult: process.env.API_RESULT,
		apiUpload: process.env.API_UPLOAD,
		webResult: process.env.WEB_RESULT,
		webUpload: process.env.WEB_UPLOAD,
	});
	console.log(`Codecov api: ${decision.api}`);
	console.log(`Codecov web: ${decision.web}`);
	console.log(`Codecov notify: ${decision.notify}`);
	if (process.env.GITHUB_OUTPUT) {
		appendFileSync(process.env.GITHUB_OUTPUT, `notify=${decision.notify}\n`);
	}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	main();
}
