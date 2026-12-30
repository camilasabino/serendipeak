/*
 * Draws the site's Open Graph images and the repository's social preview from the approved artwork.
 *
 *     node scripts/brand/draw.mjs [output directory]
 *
 * Without a directory the published files are replaced. docs/media/README.md says when a new name is
 * needed instead.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { chromium } from '@playwright/test';
// Next installs it for its own image route.
import sharp from 'sharp';

const web = resolve(import.meta.dirname, '../..');
const repository = resolve(web, '../..');
const output = process.argv[2] && resolve(process.argv[2]);

const dataUrl = (type, path) => `data:${type};base64,${readFileSync(path).toString('base64')}`;
const published = (name) => join(web, 'public', name);

const mark = dataUrl('image/svg+xml', published('brand/pass.svg'));
const logo = dataUrl('image/svg+xml', join(repository, 'docs/brand/pass-horizontal.svg'));
const engraving = (name) => dataUrl('image/avif', published(`relief/v1/${name}.avif`));
const face = (family, file) => `@font-face {
	font-family: '${family}';
	font-weight: 400 650;
	font-stretch: 100% 112.5%;
	src: url('${dataUrl('font/woff2', published(`fonts/v1/${file}.woff2`))}');
}`;

const tokens = readFileSync(join(web, 'src/shell/tokens.css'), 'utf8');

const page = ({ width, height }, css, body) => `<!doctype html><meta charset="utf-8"><style>
${tokens}
${face('Archivo SP', 'archivo-latin')}
${face('SP Serif', 'sp-serif-latin')}
* { box-sizing: border-box; margin: 0; }
body {
	position: relative;
	width: ${width}px;
	height: ${height}px;
	overflow: hidden;
	background: var(--sp-basalt);
	color: var(--sp-snow);
	font-family: var(--sp-face-ui);
}
img { display: block; }
/* Drawn pale on black: screened, only the strokes remain. */
.engraving { position: absolute; mix-blend-mode: screen; }
.credit {
	position: absolute;
	left: 72px;
	bottom: 32px;
	color: var(--sp-snow-muted);
	font-size: 16px;
}
${css}
</style>${body}`;

const IMAGES = [
	{
		files: [
			published('brand/serendipeak-mark-v3.png'),
			// The address of the deployment health check, and of links older than the versioned names.
			published('brand/serendipeak-mark.png')
		],
		size: { width: 1200, height: 1200 },
		css: '.mark { position: absolute; left: 280px; top: 325px; width: 640px; }',
		body: `<img class="mark" src="${mark}" alt="">`
	},
	{
		files: [published('brand/serendipeak-mountain-social-v3.png')],
		size: { width: 1200, height: 630 },
		// Fuji, as on every page without a mountain of its own.
		css: `
.engraving {
	right: -80px;
	top: -45px;
	width: 720px;
	mask-image: radial-gradient(closest-side, black 55%, transparent 98%);
}
.logo { position: absolute; left: 72px; top: 276px; height: 78px; }`,
		body: `<img class="engraving" src="${engraving('plan/mount-fuji')}" alt="">
<img class="logo" src="${logo}" alt="">
<p class="credit">© Mapterhorn</p>`
	},
	{
		files: [join(repository, 'docs/brand/social-preview.png')],
		size: { width: 1280, height: 640 },
		css: `
.engraving { right: -150px; top: -40px; width: 720px; }
.text { position: absolute; left: 72px; top: 0; height: 100%; display: grid; align-content: center; }
.logo { height: 68px; }
h1 {
	margin-top: 60px;
	font: var(--sp-weight-display) 54px/1.04 var(--sp-face-display);
	font-stretch: var(--sp-stretch-display);
	letter-spacing: var(--sp-tracking-display);
}
.lede { margin-top: 24px; color: var(--sp-snow-muted); font: 400 25px/1.4 var(--sp-face-read); }
.address { margin-top: 36px; color: var(--sp-ochre-light); font-size: 22px; font-weight: 600; }`,
		body: `<img class="engraving" src="${engraving('planet/globe')}" alt="">
<div class="text">
	<img class="logo" src="${logo}" alt="">
	<h1>A world of mountains<br>to explore.</h1>
	<p class="lede">Interactive 3D terrain, topographic maps,<br>curated geography and real photography.</p>
	<p class="address">serendipeak.com</p>
</div>
<p class="credit">Relief: Mapterhorn</p>`
	}
];

if (output) {
	mkdirSync(output, { recursive: true });
}

const browser = await chromium.launch();
try {
	for (const { files, size, css, body } of IMAGES) {
		const tab = await browser.newPage({ viewport: size });
		await tab.setContent(page(size, css, body));
		await tab.evaluate(async () => {
			await document.fonts.ready;
			await Promise.all([...document.images].map((image) => image.decode()));
		});
		// An opaque palette keeps the files far below the size at which WhatsApp drops a preview.
		const png = await sharp(await tab.screenshot())
			.removeAlpha()
			.png({ palette: true, colours: 256, effort: 10, dither: 0.6 })
			.toBuffer();
		await tab.close();

		for (const file of files) {
			const target = output ? join(output, basename(file)) : file;
			writeFileSync(target, png);
			console.log(`${target} ${size.width}x${size.height} ${Math.round(png.length / 1024)} KiB`);
		}
	}
} finally {
	await browser.close();
}
