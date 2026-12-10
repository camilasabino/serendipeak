// SerendiPeak's live-API verifier. It descends from the vendored contracts/v1/verify-api.mjs,
// which stays untouched and describes the v1 API, and differs from it exactly where SerendiPeak's
// own contract does: a photograph has one `author` instead of `attribution` and `creator`, and
// no `sourceIdentifier`; a mountain serves no `prominenceMeters` and no `sources.wikipedia`, a
// `continent` object, `countries` as `{code, name}` objects instead of names, and a `region`
// (always present, null without one) with its ancestors instead of `rangeName`. The curated
// identity of each of the 73 photographs is its source page and its dimensions.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

const COORDINATE_TOLERANCE = 1e-7;
const CAMERA_TOLERANCE = 1e-9;
const CONTINENT_CODES = new Set(["AF", "AN", "AS", "EU", "NA", "OC", "SA"]);
const COUNTRY_CODE = /^[A-Z]{2}$/;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

// Pinned samples, not a naming table: enough to tell that Spanish names are served at all, and
// that South America is not given its CLDR name.
const SPANISH_CONTINENT_SAMPLES = {
  EU: "Europa",
  NA: "América del Norte",
  SA: "América del Sur",
};
const SPANISH_COUNTRY_SAMPLES = { CH: "Suiza", US: "Estados Unidos" };
const REGION_ARTICLES = new Set(["el", "la", "los", "las"]);
const EDITORIAL_FIELDS = ["summary", "description"];
const UNSUPPORTED_LOCALES = ["pt", "ES", "es-AR", ""];

const STATEFUL_TODAY_FLAG = "--include-stateful-today";
const LOCALIZED_FLAG = "--localized-reads";
const GEOGRAPHY_FLAG = "--geography";
const GEOGRAPHY_SHA256_FLAG = "--geography-sha256";
const USAGE = `usage: node scripts/verify-api.mjs <api-base-url> [${STATEFUL_TODAY_FLAG}]
  [${LOCALIZED_FLAG}] [${GEOGRAPHY_FLAG} <file> ${GEOGRAPHY_SHA256_FLAG} <sha256>]

Read-only by default: GET /api/v1/mountains/today is NOT requested.
${STATEFUL_TODAY_FLAG}  also request today. On a new UTC date the API persists that
  date's discovery. Use it only against a disposable or test database, or when
  that mutation is intended.
${LOCALIZED_FLAG}  also check the reads that name a locale. Needs an API that serves them; it
  does not need any mountain to have a published translation.
${GEOGRAPHY_FLAG} and ${GEOGRAPHY_SHA256_FLAG}  also compare the continent, countries and region of
  the mountains the private geography input covers. The shapes are always checked; without
  the input the comparison of values is skipped, and the output says so.`;

const rawArgs = process.argv.slice(2);
const options = {};
const args = [];
for (let index = 0; index < rawArgs.length; index += 1) {
  if (
    rawArgs[index] === GEOGRAPHY_FLAG ||
    rawArgs[index] === GEOGRAPHY_SHA256_FLAG
  ) {
    options[rawArgs[index]] = rawArgs[(index += 1)];
  } else {
    args.push(rawArgs[index]);
  }
}
const unknownFlags = args.filter(
  (arg) =>
    arg.startsWith("-") &&
    arg !== STATEFUL_TODAY_FLAG &&
    arg !== LOCALIZED_FLAG,
);
if (unknownFlags.length > 0) {
  console.error(`unknown option: ${unknownFlags.join(", ")}\n${USAGE}`);
  process.exit(2);
}
if (
  (options[GEOGRAPHY_FLAG] === undefined) !==
  (options[GEOGRAPHY_SHA256_FLAG] === undefined)
) {
  console.error(
    `${GEOGRAPHY_FLAG} and ${GEOGRAPHY_SHA256_FLAG} go together\n${USAGE}`,
  );
  process.exit(2);
}
const includeStatefulToday = args.includes(STATEFUL_TODAY_FLAG);
const includeLocalized = args.includes(LOCALIZED_FLAG);
const positional = args.filter((arg) => !arg.startsWith("-"));
const baseUrl = (positional[0] ?? process.env.API_BASE_URL ?? "").replace(
  /\/+$/,
  "",
);
if (!baseUrl || positional.length > 1) {
  console.error(USAGE);
  process.exit(2);
}

const snapshot = JSON.parse(
  readFileSync(
    new URL("../contracts/v1/catalog.json", import.meta.url),
    "utf8",
  ),
);
const frozenSlugs = new Set(snapshot.mountains.map((entry) => entry.slug));
const failures = [];

// The same canonical serialization as the tracked tools: sorted keys, no whitespace.
function canonicalJson(value) {
  if (Array.isArray(value)) {
    return `[${value.map(canonicalJson).join(",")}]`;
  }
  if (typeof value === "object" && value !== null) {
    const members = Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`);
    return `{${members.join(",")}}`;
  }
  return JSON.stringify(value);
}

function loadGeography() {
  if (options[GEOGRAPHY_FLAG] === undefined) {
    return undefined;
  }
  const document = JSON.parse(readFileSync(options[GEOGRAPHY_FLAG], "utf8"));
  const { content_sha256: stated, ...content } = document;
  const actual = createHash("sha256")
    .update(canonicalJson(content))
    .digest("hex");
  if (actual !== stated || actual !== options[GEOGRAPHY_SHA256_FLAG]) {
    console.error("the geography input does not have the expected checksum");
    process.exit(2);
  }
  const regions = new Map(document.regions.map((region) => [region.slug, region]));
  return {
    mountains: new Map(document.mountains.map((entry) => [entry.slug, entry])),
    regions,
  };
}

function regionPathOf(slug, regions) {
  const chain = [];
  for (let current = slug; current !== null; ) {
    const region = regions.get(current);
    chain.push(region);
    current = region.parent;
  }
  const [region, ...above] = chain;
  return { slug: region.slug, ancestors: above.reverse().map((r) => r.slug) };
}

const geography = loadGeography();
let geographyCompared = 0;

function fail(scope, message) {
  failures.push(`${scope}: ${message}`);
}

function near(actual, expected, tolerance) {
  return typeof actual === "number" && Math.abs(actual - expected) <= tolerance;
}

async function get(path) {
  let response;
  try {
    response = await fetch(`${baseUrl}${path}`);
  } catch (error) {
    console.error(
      `${baseUrl} is unreachable: ${error.cause?.code ?? error.message}`,
    );
    process.exit(1);
  }
  let body;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  return { status: response.status, headers: response.headers, body };
}

function checkGeographyShape(scope, mountain) {
  const continent = mountain.continent;
  if (typeof continent !== "object" || continent === null) {
    fail(scope, "continent is missing or not an object");
  } else {
    if (!CONTINENT_CODES.has(continent.code)) {
      fail(
        scope,
        `continent code ${JSON.stringify(continent.code)} is not an approved code`,
      );
    }
    if (typeof continent.name !== "string" || continent.name === "") {
      fail(scope, "continent name is not a non-empty string");
    }
  }

  const countries = mountain.countries;
  if (!Array.isArray(countries)) {
    fail(scope, "countries is not an array");
    return;
  }
  for (const country of countries) {
    if (typeof country !== "object" || country === null) {
      fail(
        scope,
        `country ${JSON.stringify(country)} is not a {code, name} object`,
      );
    } else if (
      typeof country.code !== "string" ||
      !COUNTRY_CODE.test(country.code)
    ) {
      fail(scope, `country code ${JSON.stringify(country.code)} is malformed`);
    } else if (typeof country.name !== "string" || country.name === "") {
      fail(scope, `country ${country.code} has no name`);
    }
  }
  const valid = countries.filter(
    (country) =>
      typeof country?.code === "string" && typeof country?.name === "string",
  );
  if (new Set(valid.map((country) => country.code)).size !== valid.length) {
    fail(scope, "countries repeat a code");
  }
  const ordered = [...valid].sort(
    (a, b) =>
      compareCodePoints(a.name, b.name) || compareCodePoints(a.code, b.code),
  );
  if (valid.some((country, index) => country !== ordered[index])) {
    fail(scope, "countries are not ordered by English name, then code");
  }
  if (mountain.rangeName !== undefined) {
    fail(scope, "rangeName is served, and the region replaces it");
  }
  checkRegionShape(scope, mountain.region);
}

function checkRegionShape(scope, region) {
  if (region === null) {
    return;
  }
  if (typeof region !== "object" || region === undefined) {
    fail(scope, "region is missing: it is an object or null, never absent");
    return;
  }
  const isReference = (value) =>
    typeof value === "object" &&
    value !== null &&
    typeof value.slug === "string" &&
    SLUG.test(value.slug) &&
    typeof value.name === "string" &&
    value.name !== "";
  if (!isReference(region)) {
    fail(scope, "region has no valid slug and name");
  }
  if (!Array.isArray(region.ancestors)) {
    fail(scope, "region.ancestors is not an array");
  } else if (!region.ancestors.every(isReference)) {
    fail(scope, "a region ancestor has no valid slug and name");
  }
}

function compareCodePoints(a, b) {
  const left = [...a];
  const right = [...b];
  for (let index = 0; index < Math.min(left.length, right.length); index += 1) {
    const difference = left[index].codePointAt(0) - right[index].codePointAt(0);
    if (difference !== 0) {
      return difference;
    }
  }
  return left.length - right.length;
}

function checkGeographyValues(scope, served) {
  const entry = geography?.mountains.get(served.slug);
  if (entry === undefined) {
    return;
  }
  geographyCompared += 1;
  if (served.continent?.code !== entry.continent) {
    fail(scope, `continent ${served.continent?.code}, want ${entry.continent}`);
  }
  const codes = (served.countries ?? []).map((country) => country.code).sort();
  const wanted = [...entry.countries].sort();
  if (JSON.stringify(codes) !== JSON.stringify(wanted)) {
    fail(
      scope,
      `countries ${codes.join(",") || "none"}, want ${wanted.join(",") || "none"}`,
    );
  }
  const wantedRegion =
    entry.region === null ? null : regionPathOf(entry.region, geography.regions);
  const servedRegion =
    served.region === null || served.region === undefined
      ? null
      : {
          slug: served.region.slug,
          ancestors: (served.region.ancestors ?? []).map((a) => a.slug),
        };
  if (JSON.stringify(servedRegion) !== JSON.stringify(wantedRegion)) {
    fail(
      scope,
      `region ${JSON.stringify(servedRegion)}, want ${JSON.stringify(wantedRegion)}`,
    );
  }
}

function checkMountainShape(scope, mountain) {
  if (typeof mountain !== "object" || mountain === null) {
    fail(scope, "body is not a mountain object");
    return false;
  }
  for (const field of ["id", "slug", "name"]) {
    if (typeof mountain[field] !== "string" || mountain[field] === "") {
      fail(scope, `${field} is not a non-empty string`);
    }
  }
  if (!Number.isInteger(mountain.elevationMeters)) {
    fail(scope, "elevationMeters is not an integer");
  }
  checkGeographyShape(scope, mountain);
  for (const [field, value] of Object.entries(mountain)) {
    // `region` is the one member served as null when it has no value.
    if (field !== "region" && (value === null || value === "")) {
      fail(scope, `${field} is present without a value`);
    }
  }
  return true;
}

function checkErrorEnvelope(scope, response, status, code) {
  if (response.status !== status) {
    fail(scope, `status ${response.status}, want ${status}`);
  }
  const error = response.body?.error;
  const keys = response.body ? Object.keys(response.body) : [];
  if (keys.length !== 1 || typeof error !== "object" || error === null) {
    fail(scope, "body is not a single error object");
    return;
  }
  if (error.code !== code) {
    fail(scope, `code ${error.code}, want ${code}`);
  }
  if (typeof error.message !== "string" || error.message.trim() === "") {
    fail(scope, "message is not a non-empty string");
  }
}

async function checkCatalog() {
  for (const frozen of snapshot.mountains) {
    const scope = `GET /api/v1/mountains/${frozen.slug}`;
    const response = await get(
      `/api/v1/mountains/${encodeURIComponent(frozen.slug)}`,
    );
    if (response.status !== 200 || !checkMountainShape(scope, response.body)) {
      fail(scope, `status ${response.status}, want 200`);
      continue;
    }
    const served = response.body;
    checkGeographyValues(scope, served);
    if (served.slug !== frozen.slug || served.name !== frozen.name) {
      fail(scope, `identity ${served.slug} / ${served.name}`);
    }
    if (
      !near(
        served.coordinates?.latitude,
        frozen.coordinates.latitude,
        COORDINATE_TOLERANCE,
      ) ||
      !near(
        served.coordinates?.longitude,
        frozen.coordinates.longitude,
        COORDINATE_TOLERANCE,
      )
    ) {
      fail(scope, `coordinates ${JSON.stringify(served.coordinates)}`);
    }
    if (served.elevationMeters !== frozen.elevationMeters) {
      fail(
        scope,
        `elevation ${served.elevationMeters}, want ${frozen.elevationMeters}`,
      );
    }
    const camera = served.camera;
    if (
      !camera ||
      !near(
        camera.headingDegrees,
        frozen.camera.headingDegrees,
        CAMERA_TOLERANCE,
      ) ||
      !near(
        camera.pitchDegrees,
        frozen.camera.pitchDegrees,
        CAMERA_TOLERANCE,
      ) ||
      !near(camera.rangeMeters, frozen.camera.rangeMeters, CAMERA_TOLERANCE) ||
      !near(camera.framing?.x, frozen.camera.framing.x, CAMERA_TOLERANCE) ||
      !near(camera.framing?.y, frozen.camera.framing.y, CAMERA_TOLERANCE)
    ) {
      fail(scope, `camera ${JSON.stringify(camera)}`);
    }
    if (
      served.sources?.osm !== frozen.sources.osm ||
      served.sources?.wikidata !== frozen.sources.wikidata
    ) {
      fail(scope, `sources ${JSON.stringify(served.sources)}`);
    }
    const image = served.primaryImage;
    for (const field of ["sourcePageUrl", "width", "height"]) {
      if (image?.[field] !== frozen.primaryImage[field]) {
        fail(
          scope,
          `primaryImage.${field} ${image?.[field]}, want ${frozen.primaryImage[field]}`,
        );
      }
    }
    for (const field of ["url", "author"]) {
      if (typeof image?.[field] !== "string" || image[field] === "") {
        fail(scope, `primaryImage.${field} is missing`);
      }
    }
    for (const field of ["attribution", "creator", "sourceIdentifier"]) {
      if (image?.[field] !== undefined) {
        fail(
          scope,
          `primaryImage.${field} is served; SerendiPeak has no such member`,
        );
      }
    }
    if (served.prominenceMeters !== undefined) {
      fail(scope, "prominenceMeters is served; SerendiPeak has no such member");
    }
    if (served.sources?.wikipedia !== undefined) {
      fail(
        scope,
        "sources.wikipedia is served; SerendiPeak has no such member",
      );
    }
  }
}

async function checkStatefulToday() {
  const today = await get("/api/v1/mountains/today");
  if (today.status !== 200) {
    fail("GET /api/v1/mountains/today", `status ${today.status}, want 200`);
  } else {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(today.body?.date ?? "")) {
      fail("GET /api/v1/mountains/today", `date ${today.body?.date}`);
    }
    checkMountainShape("GET /api/v1/mountains/today", today.body?.mountain);
  }
  if (today.headers.get("cache-control") !== "no-store") {
    fail("GET /api/v1/mountains/today", "Cache-Control is not no-store");
  }
}

async function checkReadOnlyDiscovery() {
  const random = await get("/api/v1/mountains/random?exclude=aconcagua");
  if (
    random.status !== 200 ||
    !checkMountainShape("GET /api/v1/mountains/random", random.body)
  ) {
    fail("GET /api/v1/mountains/random", `status ${random.status}, want 200`);
  } else if (
    random.body.slug === "aconcagua" ||
    !frozenSlugs.has(random.body.slug)
  ) {
    fail("GET /api/v1/mountains/random", `returned ${random.body.slug}`);
  }
  if (random.headers.get("cache-control") !== "no-store") {
    fail("GET /api/v1/mountains/random", "Cache-Control is not no-store");
  }

  checkErrorEnvelope(
    "GET /api/v1/mountains/not-a-v1-mountain",
    await get("/api/v1/mountains/not-a-v1-mountain"),
    404,
    "MOUNTAIN_NOT_FOUND",
  );
}

// Everything a language must not change: identifiers, measurements and the geography's codes.
function stableMembers(mountain) {
  const region = mountain.region;
  return canonicalJson({
    id: mountain.id ?? null,
    slug: mountain.slug,
    coordinates: mountain.coordinates ?? null,
    elevationMeters: mountain.elevationMeters ?? null,
    camera: mountain.camera ?? null,
    primaryImage: mountain.primaryImage ?? null,
    sources: mountain.sources ?? null,
    continent: mountain.continent?.code,
    countries: (mountain.countries ?? []).map((country) => country.code).sort(),
    region:
      region === null || region === undefined
        ? null
        : [...(region.ancestors ?? []), region].map((ref) => ref.slug),
  });
}

function regionRefs(mountain) {
  const region = mountain.region;
  return region ? [...(region.ancestors ?? []), region] : [];
}

function checkContentLanguage(scope, response, locale) {
  const served = response.headers.get("content-language");
  if (served !== locale) {
    fail(scope, `Content-Language ${served}, want ${locale}`);
  }
}

function checkNoStore(scope, response) {
  if (!(response.headers.get("cache-control") ?? "").includes("no-store")) {
    fail(scope, "Cache-Control is not no-store");
  }
}

function checkUnlocalized(scope, response) {
  if (response.headers.get("content-language") !== null) {
    fail(scope, "Content-Language is served without a locale");
  }
  const body = JSON.stringify(response.body);
  for (const member of ["contentLocale", "fallbackFields", "searchNames", "article"]) {
    if (body.includes(`"${member}":`)) {
      fail(scope, `${member} is served without a locale`);
    }
  }
}

// What holds for any mountain in any shape (document, index entry or archive entry), given the
// same mountain as read without a locale.
function checkLocalizedMountain(scope, served, english, locale) {
  const contentLocale = served.contentLocale;
  if (contentLocale !== "en" && contentLocale !== locale) {
    fail(scope, `contentLocale ${JSON.stringify(contentLocale)}`);
  }
  if (stableMembers(served) !== stableMembers(english)) {
    fail(scope, "an identifier, a measurement or a geography code differs from English");
  }
  if (contentLocale === "en" && served.name !== english.name) {
    fail(scope, "an English contentLocale with a name other than the English one");
  }
  for (const ref of regionRefs(served)) {
    if (ref.article !== undefined && (locale === "en" || !REGION_ARTICLES.has(ref.article))) {
      fail(scope, `region ${ref.slug} has article ${JSON.stringify(ref.article)}`);
    }
  }
  if (locale === "en") {
    const names = (mountain) =>
      canonicalJson([
        mountain.name,
        mountain.continent,
        mountain.countries,
        regionRefs(mountain),
      ]);
    if (names(served) !== names(english)) {
      fail(scope, "English names differ from the ones served without a locale");
    }
    return;
  }
  const continent = served.continent ?? {};
  const wantedContinent = SPANISH_CONTINENT_SAMPLES[continent.code];
  if (wantedContinent !== undefined && continent.name !== wantedContinent) {
    fail(scope, `continent ${continent.name}, want ${wantedContinent}`);
  }
  for (const country of served.countries ?? []) {
    const wanted = SPANISH_COUNTRY_SAMPLES[country.code];
    if (wanted !== undefined && country.name !== wanted) {
      fail(scope, `country ${country.name}, want ${wanted}`);
    }
  }
}

function checkEditorialText(scope, served, english, locale) {
  const fallback = served.fallbackFields;
  if (fallback !== undefined) {
    if (served.contentLocale === "en") {
      fail(scope, "fallbackFields on a document that is English throughout");
    }
    if (
      !Array.isArray(fallback) ||
      fallback.length === 0 ||
      !fallback.every((field) => EDITORIAL_FIELDS.includes(field))
    ) {
      fail(scope, `fallbackFields ${JSON.stringify(fallback)}`);
      return;
    }
  }
  for (const field of EDITORIAL_FIELDS) {
    if ((served[field] === undefined) !== (english[field] === undefined)) {
      fail(scope, `${field} is present in one language only`);
    }
    const inEnglish =
      locale === "en" || served.contentLocale === "en" || fallback?.includes(field);
    if (inEnglish && served[field] !== english[field]) {
      fail(scope, `${field} is said to be English and is not the English text`);
    }
  }
}

async function checkLocalizedDocuments(locale) {
  for (const frozen of snapshot.mountains) {
    const path = `/api/v1/mountains/${encodeURIComponent(frozen.slug)}`;
    const scope = `GET ${path}?locale=${locale}`;
    const english = await get(path);
    const response = await get(`${path}?locale=${locale}`);
    if (response.status !== 200 || english.status !== 200) {
      fail(scope, `status ${response.status}, want 200`);
      continue;
    }
    checkUnlocalized(`GET ${path}`, english);
    checkContentLanguage(scope, response, locale);
    checkLocalizedMountain(scope, response.body, english.body, locale);
    checkEditorialText(scope, response.body, english.body, locale);
  }
}

async function checkLocalizedIndex(locale) {
  const scope = `GET /api/v1/mountains?locale=${locale}`;
  const english = await get("/api/v1/mountains");
  const response = await get(`/api/v1/mountains?locale=${locale}`);
  if (response.status !== 200 || english.status !== 200) {
    fail(scope, `status ${response.status}, want 200`);
    return;
  }
  checkUnlocalized("GET /api/v1/mountains", english);
  checkContentLanguage(scope, response, locale);
  const bySlug = new Map(english.body.mountains.map((entry) => [entry.slug, entry]));
  const served = response.body.mountains;
  const slugs = served.map((entry) => entry.slug);
  if (
    new Set(slugs).size !== slugs.length ||
    slugs.length !== bySlug.size ||
    !slugs.every((slug) => bySlug.has(slug))
  ) {
    fail(scope, "does not list each mountain of the English index exactly once");
    return;
  }
  for (const entry of served) {
    const source = bySlug.get(entry.slug);
    const entryScope = `${scope} [${entry.slug}]`;
    checkLocalizedMountain(entryScope, entry, source, locale);
    const wanted = entry.name === source.name ? undefined : [source.name];
    if (JSON.stringify(entry.searchNames) !== JSON.stringify(wanted)) {
      fail(entryScope, `searchNames ${JSON.stringify(entry.searchNames)}`);
    }
  }
}

async function checkLocalizedArchive(locale) {
  const scope = `GET /api/v1/discoveries?locale=${locale}`;
  const english = await get("/api/v1/discoveries");
  const response = await get(`/api/v1/discoveries?locale=${locale}`);
  if (response.status !== 200 || english.status !== 200) {
    fail(scope, `status ${response.status}, want 200`);
    return;
  }
  checkUnlocalized("GET /api/v1/discoveries", english);
  checkContentLanguage(scope, response, locale);
  const days = (page) =>
    JSON.stringify([
      page.discoveries.map((day) => [day.date, day.mountain?.slug ?? null]),
      page.nextBefore,
    ]);
  if (days(response.body) !== days(english.body)) {
    fail(scope, "the days or their mountains differ from English");
    return;
  }
  response.body.discoveries.forEach((day, index) => {
    if (day.mountain !== null) {
      checkLocalizedMountain(
        `${scope} [${day.date}]`,
        day.mountain,
        english.body.discoveries[index].mountain,
        locale,
      );
    }
  });
}

async function checkLocalizedDiscovery(locale) {
  const scope = `GET /api/v1/mountains/random?locale=${locale}`;
  const response = await get(`/api/v1/mountains/random?exclude=aconcagua&locale=${locale}`);
  if (response.status !== 200 || typeof response.body?.contentLocale !== "string") {
    fail(scope, `status ${response.status} or no contentLocale`);
    return;
  }
  checkContentLanguage(scope, response, locale);
  checkNoStore(scope, response);
  const english = await get(`/api/v1/mountains/${encodeURIComponent(response.body.slug)}`);
  checkLocalizedMountain(scope, response.body, english.body, locale);
  checkEditorialText(scope, response.body, english.body, locale);
}

async function checkUnsupportedLocales() {
  const paths = [
    "/api/v1/mountains",
    "/api/v1/mountains/aconcagua",
    "/api/v1/mountains/random",
    "/api/v1/discoveries",
  ];
  // An API that ignored the locale would store the day's discovery, so today is asked only
  // when that is allowed.
  if (includeStatefulToday) {
    paths.push("/api/v1/mountains/today");
  }
  for (const path of paths) {
    for (const locale of UNSUPPORTED_LOCALES) {
      const scope = `GET ${path}?locale=${locale}`;
      const response = await get(`${path}?locale=${encodeURIComponent(locale)}`);
      checkErrorEnvelope(scope, response, 400, "UNSUPPORTED_LOCALE");
      checkNoStore(scope, response);
    }
  }
}

async function checkStatefulLocalizedToday() {
  const english = await get("/api/v1/mountains/today");
  for (const locale of ["en", "es"]) {
    const scope = `GET /api/v1/mountains/today?locale=${locale}`;
    const response = await get(`/api/v1/mountains/today?locale=${locale}`);
    if (response.status !== 200 || english.status !== 200) {
      fail(scope, `status ${response.status}, want 200`);
      continue;
    }
    checkContentLanguage(scope, response, locale);
    checkNoStore(scope, response);
    if (response.body.date !== english.body.date) {
      fail(scope, `date ${response.body.date}, want ${english.body.date}`);
      continue;
    }
    checkLocalizedMountain(scope, response.body.mountain, english.body.mountain, locale);
    checkEditorialText(scope, response.body.mountain, english.body.mountain, locale);
  }
}

async function checkLocalizedReads() {
  for (const locale of ["en", "es"]) {
    await checkLocalizedDocuments(locale);
    await checkLocalizedIndex(locale);
    await checkLocalizedArchive(locale);
    await checkLocalizedDiscovery(locale);
  }
  await checkUnsupportedLocales();
}

await checkCatalog();
await checkReadOnlyDiscovery();
if (includeStatefulToday) {
  await checkStatefulToday();
}
if (includeLocalized) {
  await checkLocalizedReads();
  if (includeStatefulToday) {
    await checkStatefulLocalizedToday();
  }
}

const geographyNote =
  geography === undefined
    ? `geography: shapes checked; the comparison of values was skipped (pass ${GEOGRAPHY_FLAG} and ${GEOGRAPHY_SHA256_FLAG} to include it).`
    : `geography: shapes checked, and the continent, countries and region of ${geographyCompared} mountains compared with the private input.`;

if (failures.length > 0) {
  console.error(
    `${failures.length} contract difference(s) against ${baseUrl}:`,
  );
  for (const failure of failures) {
    console.error(`- ${failure}`);
  }
  console.error(geographyNote);
  process.exit(1);
}

console.log(
  `${baseUrl} serves the ${snapshot.mountains.length} v1 mountains, the random contract, and the error envelope (read-only checks).`,
);
console.log(geographyNote);
console.log(
  includeLocalized
    ? "localized reads: explicit English and Spanish, fallback metadata and refused locales verified."
    : `localized reads: skipped; pass ${LOCALIZED_FLAG} to include them.`,
);
console.log(
  includeStatefulToday
    ? "stateful check: GET /api/v1/mountains/today requested and verified (may have persisted the current UTC date)."
    : `stateful check: GET /api/v1/mountains/today skipped; pass ${STATEFUL_TODAY_FLAG} to include it.`,
);
