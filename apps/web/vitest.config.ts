import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		environment: 'node',
		include: ['src/**/*.spec.{ts,tsx}'],
		expect: { requireAssertions: true },
		coverage: {
			provider: 'v8',
			reporter: ['text', 'text-summary', 'lcov', 'json-summary'],
			reportsDirectory: './coverage',
			// The report still has to exist when assertions fail, so CI can publish it.
			reportOnFailure: true,
			include: ['src/**/*.{ts,tsx}'],
			exclude: [
				'src/**/*.spec.ts',
				'src/**/*.spec.tsx',
				'src/**/test-support/**',
				'src/**/test-support.ts',
				'src/test/**',
				'src/**/*.d.ts'
			]
		}
	}
});
