# Deployment and operations

How SerendiPeak runs in production on Railway, Cloudflare and PostgreSQL/PostGIS, how to change it safely, and how to recover it. It also describes how to initialize a new environment from a catalog snapshot, which is the path for disaster recovery and for a second environment.

Nothing in this file is a credential. Values in `<angle brackets>` are chosen by the operator and never committed. Commands run from the repository root unless a `cd` says otherwise. For environment variables and application behavior see the [developer reference](engineering/developer-reference.md).

## Rules that apply to every operation

- **Secrets live in two places only**: Railway variables, and an _operator environment file_ kept outside the repository (see "Operator shell"). Never in Git, in a chat, in shell history or in a command-line argument.
- **Confirm the target before every command that writes**: `railway status` for Railway, and the printed database and bucket names for the management commands. Several commands print their target on purpose; read it.
- **A failed catalog load is recreated, never patched**: drop the database, `migrate`, load again.
- **The snapshot file is private editorial data.** It lives in a directory outside the repository that the owner backs up, next to a note of its `content_sha256`. The tooling refuses paths inside the repository.

### What stays outside the repository

This runbook documents procedures and shapes. Keep these in the owner's private notes or password manager instead:

- the operator environment file and every real variable value, token and password;
- the inventory of R2 and Railway tokens, their scopes and rotation dates;
- Railway project, environment and service identifiers and the Cloudflare account identifier;
- catalog snapshot files, database dumps, scratch key lists and the notes that record their checksums;
- the Backblaze account, the offsite bucket name, and the inventory of its application keys (scopes, rotation dates), kept apart from the Cloudflare and Railway credentials so that one compromise does not reach both copies.

## Services and names

| Unit                           | What it is                                                                                                           | Public                                      |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------- | ------------------------------------------- |
| `postgres`                     | PostgreSQL with PostGIS, same major version as CI (`postgis/postgis:18-3.6`), on a volume                            | never                                       |
| `api`                          | image built from `services/api/Dockerfile`; serves the API and the Studio                                            | `https://api.serendipeak.com`  |
| `web`                          | image built from `apps/web/Dockerfile`                                                                               | `https://serendipeak.com`      |
| `backup`                       | cron service built from `services/backup`; daily `pg_dump` to a private R2 bucket                                    | never                                       |
| R2 bucket `serendipeak-media`  | public photograph renditions                                                                                         | `https://media.serendipeak.com` |
| R2 bucket `<originals-bucket>` | private original photographs                                                                                         | never                                       |
| `offsite-backup` (not yet created) | cron service built from `services/offsite-backup`; copies the originals, renditions and dumps to Backblaze B2 | never                                       |
| B2 bucket `<offsite-bucket>`   | private independent copy (`originals/`, `media/`, `db-backups/`, `manifests/`)                                       | never                                       |

`WEB_ORIGIN` and `CORS_ALLOWED_ORIGIN` are single origins and must name the web origin in use. The web build inlines the API origin, so changing the API host needs a new web build. A custom domain on an R2 bucket needs the zone, or a Cloudflare-supported partial setup for that hostname, on Cloudflare. `www.serendipeak.com` is not one of these origins; it redirects to the apex ([Public DNS](#public-dns)).

### Former hostnames

Production origins are `https://serendipeak.com` (web), `https://api.serendipeak.com` (API) and `https://media.serendipeak.com` (media). `MEDIA_PUBLIC_BASE_URL` is `https://media.serendipeak.com`. `ALLOWED_HOSTS` is `api.serendipeak.com,healthcheck.railway.app`. The public rendition bucket is `serendipeak-media`.

The three former SerendiPeak hostnames under `camilasabino.dev` are retired. DNS resolution returns no records for each of them. None is attached to Railway or R2, and none appears in application configuration. `https://camilasabino.dev/` is the author's portfolio and is separate from these hostnames.

| Former hostname                      | What retirement did                                                                                                                                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `serendipeak.camilasabino.dev`       | Removed the Cloudflare 301 to `https://serendipeak.com` and its DNS record. The application never listed this hostname. `CORS_ALLOWED_ORIGIN` and `WEB_ORIGIN` remain `https://serendipeak.com`. Its origin was removed from the Cesium ion token allowlist (see "Cesium ion token"). |
| `api.serendipeak.camilasabino.dev`   | Removed from `ALLOWED_HOSTS`, redeployed `api`, detached the Railway custom domain, and removed the Cloudflare DNS records. `healthcheck.railway.app` stays in `ALLOWED_HOSTS`.                                     |
| `media.serendipeak.camilasabino.dev` | Detached from `serendipeak-media`. Objects stayed in the bucket. The application publishes `https://media.serendipeak.com`.                                                                                         |

Rendition responses are `public, max-age=31536000, immutable`, so a client that saved an absolute URL on the former media host can still hold that URL for up to a year. That host no longer resolves. Detaching it copied or deleted nothing.

The operator's DNS checks returned no records for all three names. `https://serendipeak.com` and `https://api.serendipeak.com/healthz` returned HTTP 200. An existing photograph on `https://media.serendipeak.com` returned HTTP 200, `image/jpeg`, and `cache-control: public, max-age=31536000, immutable`.

**Rollback** restores a former hostname and needs no database restore and no object copy.

- **Media.** Reattach `media.serendipeak.camilasabino.dev` to `serendipeak-media`. Leave `MEDIA_PUBLIC_BASE_URL` at `https://media.serendipeak.com` unless the application should publish the former host again; only then set the variable and restart `api`.
- **API.** Restore its Cloudflare DNS record, add the hostname to `ALLOWED_HOSTS`, redeploy `api`, and reattach the Railway custom domain. Leave `healthcheck.railway.app` in the list.
- **Web.** Restore the Cloudflare 301 to `https://serendipeak.com`. Pages still load on that origin, so restoring the redirect does not by itself change the Cesium token. Putting a former origin back on the token allowlist follows "Cesium ion token".

## Public DNS

The zone is on Cloudflare. `serendipeak.com` (apex) and `api.serendipeak.com` are DNS only, so their traffic reaches Railway directly and `TRUSTED_PROXY_HOPS` stays `1` (see [Trusting forwarded headers](#trusting-forwarded-headers)). `media.serendipeak.com` is the R2 custom domain in [R2 buckets and media domain](#3-r2-buckets-and-media-domain).

### www redirect

`www.serendipeak.com` is a proxied Cloudflare A record for `192.0.2.1`. A Cloudflare Single Redirect answers HTTP and HTTPS with `301` to `https://serendipeak.com` and preserves the path and query. The web service does not generate the redirect. `192.0.2.1` is not a Railway origin and the application does not serve it. The record is proxied so Cloudflare answers the redirect. The apex and the API stay DNS only on their own records. Proxying the API would add a hop in front of Railway.

HTTP and HTTPS were both checked. Each returns `301` to `https://serendipeak.com` and keeps the path and query. The commands under [Smoke checks](#smoke-checks) repeat that check.

### DNSSEC

DNSSEC is enabled on Cloudflare. `DNSKEY` and `RRSIG` records at the zone were checked. The chain is not fully validated. Publication of the parent DS record, and authentication by a validating recursive resolver, are still unconfirmed. Until both are confirmed, treat the zone as signed at Cloudflare and not as authenticated to resolvers.

### Mail

`serendipeak.com` does not send or receive mail. These records are published and were checked:

| Name      | Type | Value                                                  |
| --------- | ---- | ------------------------------------------------------ |
| `@`       | TXT  | `v=spf1 -all`                                          |
| `_dmarc`  | TXT  | `v=DMARC1; p=reject; sp=reject; adkim=s; aspf=s`       |
| `@`       | MX   | priority `0`, target `.`                               |

The MX target `.` is a null MX: it announces that the domain accepts no mail. The SPF record authorizes no sending host (`-all`). The DMARC record tells receivers to reject mail that fails DMARC for this name (`p=reject`) and its subdomains (`sp=reject`), using strict DKIM and SPF alignment (`adkim=s`, `aspf=s`). Deploy-failure and monitor mail in this runbook is sent by Railway and Better Stack, not from `serendipeak.com`.

If the domain starts to send or receive mail, revisit these three records before that service is used. Left unchanged, they reject its mail.

## Operator shell

Management commands against production run from a checkout on the operator's machine, with the production values in a file outside the repository. Run them through a clean environment so nothing from a development shell or the repository's own `.env` leaks in (`uv run --env-file` does not override variables that are already set):

```sh
export OPERATOR_ENV=<path to the operator environment file>   # outside the repository, mode 600
prod() { env -i PATH="$PATH" HOME="$HOME" uv run --env-file "$OPERATOR_ENV" "$@"; }
```

`npm run db:refresh` reads the same file through `OPERATOR_ENV` ([developer reference](engineering/developer-reference.md#refreshing-the-local-catalog-from-production)).

The file holds the same variable names as the `api` service with the database URL of the SSH tunnel (`127.0.0.1` and its local port) and the production media settings, plus `GDAL_LIBRARY_PATH` and `GEOS_LIBRARY_PATH` on macOS. `APP_ENV` is `production`. Use a dedicated R2 token for it and revoke the token when the work is done.

Before each production session:

```sh
git status --porcelain            # empty
git rev-parse HEAD                # the commit the deployed images were built from
cd services/api
prod python -c "import os,urllib.parse as u; d=u.urlsplit(os.environ['DATABASE_URL']); print(d.hostname, d.path)"
```

The printed host and database must be the tunnel's local address and the production database name; check that the tunnel, not a development database, is what listens on that port.

## 1. Service configuration

Each service builds from the `Dockerfile` in its directory (Railway root directories `services/api`, `apps/web`, `services/backup` and `services/offsite-backup`). Do not set a custom start command on `api` or `web`: the image's own `CMD` runs the server as PID 1. Config-as-code files are not used.

Generate secrets with at least 32 random characters, all different:

```sh
openssl rand -base64 48   # DJANGO_SECRET_KEY
openssl rand -base64 48   # PREVIEW_SIGNING_KEY
```

**`api`**:

| Variable                                                                        | Value                                                                                                                                    |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `APP_ENV`                                                                       | `production`                                                                                                                             |
| `DATABASE_URL`                                                                  | reference to the Postgres service's private `DATABASE_URL`                                                                               |
| `DJANGO_SECRET_KEY`, `PREVIEW_SIGNING_KEY`                                      | the generated secrets                                                                                                                    |
| `ALLOWED_HOSTS`                                                                 | `api.serendipeak.com,healthcheck.railway.app`. Add the Railway-generated hostname only while it is in use, or remove that domain from the service                                                                                       |
| `CORS_ALLOWED_ORIGIN`, `WEB_ORIGIN`                                             | `https://serendipeak.com` (no path or trailing slash)                                                                       |
| `TRUSTED_PROXY_HOPS`                                                            | `1`, only while the conditions of "Trusting forwarded headers" hold                                                                      |
| `MEDIA_STORE`                                                                   | `s3`                                                                                                                                     |
| `MEDIA_PUBLIC_BASE_URL`                                                         | `https://media.serendipeak.com` (no trailing slash)                                                                                                                     |
| `MEDIA_S3_ENDPOINT_URL`, `MEDIA_S3_ACCESS_KEY_ID`, `MEDIA_S3_SECRET_ACCESS_KEY` | R2 endpoint and a token scoped to the two production buckets only                                                                        |
| `MEDIA_PUBLIC_BUCKET`, `MEDIA_ORIGINALS_BUCKET`                                 | `serendipeak-media`, `<originals-bucket>`                                                                                                |
| `RAILWAY_DEPLOYMENT_DRAINING_SECONDS`                                           | `35` (Gunicorn waits up to 30 s for in-flight requests)                                                                                  |
| `WEB_CONCURRENCY`                                                               | optional, default `2`                                                                                                                    |
| `SECURE_HSTS_SECONDS`                                                           | `31536000` in production. Runtime: the process reads it when it starts, so a change needs a redeploy of the existing image, not a new build. `0` sends `max-age=0`. Unset sends no header. See [Strict-Transport-Security](#strict-transport-security) |

**`web`** (build arguments: a change needs a new build):

| Variable                          | Value                                                                                                                                        |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_API_BASE_URL`        | `https://api.serendipeak.com` (the build fails unless it is an `https` origin)                                                  |
| `NEXT_PUBLIC_CESIUM_ION_TOKEN`    | a Cesium ion token for `https://serendipeak.com` (see "Cesium ion token"). The build fails when empty; the value ships to every browser and is never committed |
| `NEXT_PUBLIC_CESIUM_IMAGERY_MODE` | unset (`world` in production)                                                                                                                |
| `SECURE_HSTS_SECONDS`             | `31536000` in the production image. Build argument, not a runtime variable and not inlined into the browser bundle. Unset or blank sends no header. `0` bakes `max-age=0`. The running container does not read it; changing it needs a new build. See [Strict-Transport-Security](#strict-transport-security) |

### Cesium ion token

Restrict `NEXT_PUBLIC_CESIUM_ION_TOKEN` to the web origins that should load the globe. The production web origin is `https://serendipeak.com`. The former origin `https://serendipeak.camilasabino.dev` was removed from the allowlist. Cesium regenerated the token credentials, and `NEXT_PUBLIC_CESIUM_ION_TOKEN` on the production `web` service was updated with a new build and deployment. The token value is not kept in this repository.

Editing a token's URL restrictions in the Cesium ion dashboard may regenerate its credentials. The regenerated value replaces the previous one, so set it in `NEXT_PUBLIC_CESIUM_ION_TOKEN` and deploy a new `web` build. When the globe must stay available through the change, create a replacement token with the intended restrictions, deploy that value, and only then revoke the previous token. Never write a token value into the repository, a commit, or this runbook.

**`web`** (runtime variable: a change needs a restart, not a build):

| Variable      | Value                                                                                                     |
| ------------- | --------------------------------------------------------------------------------------------------------- |
| `SITE_ORIGIN` | `https://serendipeak.com` (no path or trailing slash); without it no canonical links are published and `/sitemap.xml` answers 500 |
| `LOCALE_STAGE_ES` | unset (Spanish off: every `/es` address answers 404). `hidden` serves the Spanish pages at their address for review, unindexed and linked from nowhere. `public` offers Spanish in the selector and lists it in the sitemap, with canonicals and `hreflang` alternates (see [Languages](engineering/developer-reference.md#languages)). It needs `SITE_ORIGIN`, and the API serving `locale=es`. Setting it back to `off` and restarting `web` withdraws every Spanish page at once; shared caches may keep the previous sitemap and About or Discoveries pages for up to five minutes |

**Service settings:**

| Setting                  | `api`                                                                                                             | `web`                                                                      |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Pre-deploy command       | `python manage.py migrate --noinput`                                                                              | none                                                                       |
| Health check path        | `/healthz`                                                                                                        | `/brand/serendipeak-mark.png` (a static file: the pages depend on the API) |
| Health check timeout     | 120 s                                                                                                             | 120 s                                                                      |
| Memory                   | at least 2 GiB (one photograph upload decodes up to about 0.6 GiB above the idle worker; two editors can overlap) | default                                                                    |
| Public domain            | yes                                                                                                               | yes                                                                        |
| TCP proxy                | never                                                                                                             | none                                                                       |

Never add a TCP proxy to `api`, and do not place a service you do not control in the environment: its private-network traffic could send forged forwarding headers.

## 2. PostgreSQL/PostGIS and backup strategy

Railway's default PostgreSQL service may not ship PostGIS. Use a PostGIS-enabled PostgreSQL service (the `postgis/postgis` image at the CI version) and prove it:

```sh
psql "$DATABASE_URL" -c "select version();" \
  -c "select name, default_version from pg_available_extensions where name = 'postgis';" \
  -c "select rolsuper from pg_roles where rolname = current_user;"
```

The `postgis` extension must be available and the role must be a superuser: the first migration runs `CREATE EXTENSION postgis`. With the `postgis/postgis` image at major 18 the volume mounts at `/var/lib/postgresql` (the data directory is a versioned subdirectory), not at `/var/lib/postgresql/data`. The image offers no TLS, which is fine because nothing connects to it over the public internet.

The database is reached from the `api` service over the private network (`DATABASE_URL` reference) and from the operator's machine through an SSH tunnel. It never gets a TCP proxy.

**Operator access.** The Railway CLI looks for a `DATABASE_URL` variable on the service, so give `postgres` one built from references to its own variables (private domain, port 5432). Register an SSH key with `railway ssh keys`, then open the tunnel and read the local address it prints (host `127.0.0.1`, an ephemeral or `-P` port); it stays open until interrupted, and the first connection can take about half a minute:

```sh
railway connect postgres --tunnel-only -P <local-port>
```

The tunnel is encrypted by SSH, so neither a TCP proxy nor server-side TLS is needed. The client must be PostgreSQL 18; Docker provides one without installing anything (`host.docker.internal` reaches the tunnel from a container on macOS). Close the tunnel when done: the `ssh` process it spawns survives an interrupted parent, so confirm the port no longer listens.

**Backups**, which together must make a restore possible without Railway:

- **Provider backups**: scheduled and manual volume backups exist only on a plan that offers them (the entry-level plan rejects them), and point-in-time recovery supports only the provider's own PostgreSQL images, not the PostGIS one. Without them, the logical dumps below are the only database backup; do not treat the volume as one.
- **Automated logical dumps**: the `backup` service, below.
- **Manual logical dumps**: `pg_dump --format=custom` through the tunnel, before every deploy that ships a migration. Store dumps outside Railway, in the directory the owner backs up, with their SHA-256. Deploy Railway does not take this dump and does not treat a green CI run as a substitute: an `api` deploy whose diff contains a Django migration stops until the dump is confirmed (see [Continuous deployment](#continuous-deployment)).

  ```sh
  docker run --rm -e PGPASSWORD -v "<custody>":/out postgis/postgis:18-3.6 \
    pg_dump -h host.docker.internal -p <local-port> -U <user> -d <database> \
    --format=custom --no-owner --file /out/serendipeak-<date>.dump
  shasum -a 256 "<custody>/serendipeak-<date>.dump"
  ```

- **Catalog snapshots**: `export_catalog_snapshot` is read-only and verifies itself; exporting production regularly gives an editorial backup that the tooling can load and verify. It holds no users and no sessions.
- **Proof**: a backup counts only after it has been restored once into a disposable database and `check_catalog` passed on it.

### Automated database backups

The `backup` service is a Railway cron service built from `services/backup` (Dockerfile builder). It runs `pg_dump --format=custom` against `postgres` over the private network, checks the archive with `pg_restore --list`, writes a SHA-256 file next to it and uploads both to a private R2 bucket under `daily/`. On Sundays (UTC) it also writes `weekly/`. Each upload is checked by size, and once everything is uploaded the job downloads the newest `daily/` dump and runs the same verification as `backup check` on it, which must be the dump it just wrote. Retention is the bucket's lifecycle rules, not the job: `daily/` expires after 14 days and `weekly/` after 60 days, so the job holds no delete permission. R2 applies lifecycle rules asynchronously, so an object can outlive its limit by about a day.

| Setting                                                  | Value                                                                                                          |
| -------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Schedule                                                 | `30 3 * * *` (UTC)                                                                                             |
| Restart policy                                           | never (a cron service must exit; the next run is the retry)                                                    |
| Public domain, TCP proxy                                 | none                                                                                                           |
| `PGHOST`, `PGUSER`, `PGPASSWORD`, `PGDATABASE`           | references to `postgres` (`RAILWAY_PRIVATE_DOMAIN`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`)       |
| `PGPORT`                                                 | `5432`                                                                                                         |
| `BACKUP_S3_ENDPOINT_URL`                                 | `https://<account-id>.r2.cloudflarestorage.com`                                                                |
| `BACKUP_BUCKET`                                          | `<backup-bucket>`, private, with lifecycle rules for `daily/` and `weekly/`                                    |
| `BACKUP_S3_ACCESS_KEY_ID`, `BACKUP_S3_SECRET_ACCESS_KEY` | an R2 API token with Object Read & Write on the backup bucket only. It must not reach the media buckets        |
| `BACKUP_HEARTBEAT_URL` (optional)                        | the Better Stack heartbeat URL, a secret; see "Monitoring and alerts". Unset, the job runs without reporting   |

- **No overlap.** Railway does not start a scheduled run while the previous one is still active, and `pg_dump` is bounded by `BACKUP_DUMP_TIMEOUT_SECONDS` (default 1500), so a hung run ends before it can block the next days for long.
- **Failure is visible.** Any error (database unreachable, dump or upload failure, size mismatch, a dump that cannot be read back) exits non-zero and Railway shows the run as failed. Enable deploy-failure notifications for the project so it reaches the owner by email; the heartbeat below adds a second, independent alert.
- **A missed run produces no failure on Railway**, so the heartbeat below alerts when the daily ping does not arrive. Independently, `backup check` fails unless the newest `daily/` dump is at most `BACKUP_MAX_AGE_SECONDS` old (default 36 h), its checksum matches and `pg_restore --list` reads it. Run it at least weekly, and after any change to the service, from any machine with Docker and the backup token (it needs no database access):

  ```sh
  docker build -t serendipeak-backup services/backup
  docker run --rm --env-file <file with BACKUP_S3_* and BACKUP_BUCKET> serendipeak-backup check
  ```

  The R2 dashboard (bucket, objects) shows the same thing: one `daily/` dump and checksum per day. `backup check` never sends a heartbeat, so running it by hand or from a script cannot hide a missed run. Keep the weekly check: the heartbeat proves the job finished, and the check proves the bucket still holds a readable dump.

- **Restore.** Download a dump and its `.sha256` from the bucket (dashboard or any S3 client), run `shasum -a 256 -c` on it, then restore into an empty PostGIS 18 database (`pg_restore --no-owner --exit-on-error --dbname <target> <file>`). The archive carries the `postgis` extension and no roles. Run `check_catalog` on the result before relying on it.
- **Credentials.** Rotate the R2 token by creating a new one, updating the two variables and running the service once; then revoke the old one.

### Offsite media and database copy

R2 holds the photographs and the dumps, and so does the account that could lose them. The `offsite-backup` service copies all of it to one private Backblaze B2 bucket, under another provider and other credentials, so that a lost or compromised Cloudflare account, a mistaken deletion or a corrupted object does not take the only copy with it.

**Status.** Three things are separate. (1) *Implemented:* the job, its image and its tests are in this repository. (2) *Not deployed:* a read-only `railway status` of `serendipeak/production` on 2026-11-24 listed only `web`, `api`, `postgres` and `backup`, so no `offsite-backup` service runs and nothing alerts on it. (3) *Not verified from the repository:* whether the Backblaze bucket and key, the read-only R2 token and the Better Stack heartbeat exist. Their absence is not implied by the missing service; confirm them in their own consoles and skip the setup steps below that are already done. The service counts as live only when `railway status` lists it and a run has logged `offsite ok:`.

It is a cron service with its own root directory, `services/offsite-backup`, and its own `Dockerfile` (Dockerfile builder, like the other services). It needs only `curl` and `rclone`, no PostgreSQL client and no database credentials. It shares no file with the `backup` service, so a change to either one redeploys only that service: keep the watch path of each at its own directory (`/services/backup/**` and `/services/offsite-backup/**`). It reads R2 with a read-only token and writes B2 with a key that cannot delete.

| Offsite prefix | Copied from                       | Verified by                                                                                                                   |
| -------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `originals/`   | `<originals-bucket>`              | the SHA-256 that is part of every key (`photographs/<sha256>/original.<ext>`), recomputed from the bytes stored in B2          |
| `media/`       | `<public-bucket>`                 | a hash of the source object compared with a hash of the B2 object, then recorded in the manifest                              |
| `db-backups/`  | `<backup-bucket>` (`daily/`, `weekly/`) | the `.sha256` file the dump job wrote, compared with the dump stored in B2; the checksum file is copied byte for byte    |
| `manifests/`   | written by the job                | `offsite-<UTC stamp>.sha256`, one per run, listing `sha256  <prefix>/<key>` for everything verified so far                    |

Keys are preserved under their prefix. The bucket has one prefix besides the three copies, `manifests/`: renditions are keyed by their original's digest, not their own, so without a recorded checksum nothing independent of R2 could verify them later.

**What a run does** (`offsite-backup run`):

1. Copies each source bucket with `rclone copy --ignore-existing`. A key that already exists offsite is never read, compared or replaced, so a repeat run transfers only what is new. A failed copy is retried (`OFFSITE_COPY_ATTEMPTS`, default 3, `OFFSITE_RETRY_DELAY_SECONDS`, default 30) and then fails the run.
2. Lists both sides with sizes. It fails on any source key or manifest key that is missing offsite, and on any key whose size differs from the source. Offsite-only objects (deleted at the source later) are expected and kept. A dump without its checksum file, or the reverse, fails too.
3. Hashes every object that is not yet in the manifest, reading the bytes back from B2: originals against their key, renditions against the source object, dumps against their checksum file.
4. Only if all of that passed, writes a new manifest and reads it back. A failed run writes no manifest, so the same objects are verified again next time.
5. Reports to its own heartbeat: success on exit status 0, `/fail` on any other outcome, nothing on `check` or `deep-check`.

`rclone` is reached through one function that accepts only `copy`, `copyto`, `lsf` and `hashsum`. The job has no `sync`, `delete`, `purge` or `cleanup` anywhere, and the B2 key has no `deleteFiles`, so neither a script change nor a stolen job credential can remove a backup. A source deletion therefore never propagates, and the offsite bucket only grows (see "Costs").

**Other commands**, both read-only and without heartbeat:

- `offsite-backup check` (cheap, run it weekly and after any change): every source and manifest key exists offsite with the same size, the newest manifest is at most `OFFSITE_MAX_AGE_SECONDS` old (default 36 h), and the newest `daily/` dump still matches its checksum.
- `offsite-backup deep-check` (reads every object back, so it costs egress and download transactions; run it monthly, and before a restore drill only if the account limits allow it, see "B2 limits and daily caps"): re-hashes everything in the manifest. This is what finds a stored object that changed without changing size, which a routine `run` does not re-read.

**What each operation reads from B2**, which is what spends download bandwidth and read transactions:

| Operation                | Reads from B2                                                                              | Proves                                                                                  | Cost to the daily limits                          |
| ------------------------ | ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `run`                    | listings, the latest manifest, and the bytes of objects **not yet** in the manifest         | new objects were copied and hash correctly; the manifest grew                           | small and proportional to what is new             |
| `check`                  | listings, the latest manifest, the newest `daily/` dump and its checksum file               | coverage (nothing missing, sizes match), freshness, and that the newest dump is intact  | one dump, regardless of the catalog size          |
| `deep-check`             | every object in the manifest                                                                | every stored byte still matches what was verified when it was copied                    | the whole bucket                                  |
| Targeted restore drill   | the newest `daily/` dump, its checksum, and three originals                                 | the dump restores and `check_catalog` passes; originals match their keys' SHA-256       | a dump plus three photographs                     |
| Full restore drill       | the whole bucket                                                                            | a complete recovery from B2 alone, checked against the newest manifest                  | the whole bucket, like `deep-check`               |

A full restore drill already re-verifies every object with the manifest, so after one a separate `deep-check` adds nothing.

**Settings of the `offsite-backup` service**

| Setting                                                                           | Value                                                                                                     |
| --------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Schedule                                                                          | `0 5 * * *` (UTC)                                                                                         |
| Restart policy                                                                    | never                                                                                                     |
| Public domain, TCP proxy                                                          | none                                                                                                      |
| `OFFSITE_SRC_ENDPOINT_URL`                                                        | `https://<account-id>.r2.cloudflarestorage.com`                                                           |
| `OFFSITE_SRC_ACCESS_KEY_ID`, `OFFSITE_SRC_SECRET_ACCESS_KEY`                      | an R2 token with **Object Read only** on the three source buckets, and nothing else                       |
| `OFFSITE_SRC_ORIGINALS_BUCKET`, `OFFSITE_SRC_PUBLIC_BUCKET`, `OFFSITE_SRC_BACKUP_BUCKET` | `<originals-bucket>`, `<public-bucket>`, `<backup-bucket>`                                         |
| `OFFSITE_DST_ENDPOINT_URL`, `OFFSITE_DST_REGION`                                  | the bucket's S3 endpoint, `https://s3.<region>.backblazeb2.com`, and the same `<region>`. Both endpoint variables must be `https://<host>` without a path: the job refuses anything else, and never prints the value                  |
| `OFFSITE_DST_ACCESS_KEY_ID`, `OFFSITE_DST_SECRET_ACCESS_KEY`                      | a B2 application key restricted to `<offsite-bucket>`, see below                                          |
| `OFFSITE_DST_BUCKET`                                                              | `<offsite-bucket>`                                                                                        |
| `OFFSITE_HEARTBEAT_URL` (optional)                                                | its own Better Stack heartbeat URL, a secret. Unset, the job runs without reporting                       |

No `PG*` variable, no production database credential and none of the `MEDIA_*` write tokens belong on this service. Credentials reach `rclone` through a configuration file inside a private temporary directory, are removed from the environment, and appear in no argument list, log line or message. The heartbeat URL is handled exactly as in "Monitoring and alerts", and is a different URL from the dump job's.

**Schedule.** The dump job starts at 03:30 UTC. `pg_dump` is bounded by `BACKUP_DUMP_TIMEOUT_SECONDS` (1500 s), so even a dump that runs to its limit ends by about 03:55, and its uploads and verification add a few minutes on a healthy day. Running the copy at **05:00 UTC** leaves over an hour of margin, so the day's dump is complete, checksum included, when it is copied. A dump caught half-uploaded would fail the run loudly rather than be copied wrongly, and the next run would pick it up. The heartbeat (period 24 h, grace 3 h) alerts around 08:00 UTC at the latest. Railway does not start a run while the previous one is active.

**Initial backfill and first-time setup** (once, from the operator's machine, nothing of this is committed):

1. In Backblaze create a private bucket with default encryption, no public access and versioning left on (the default). B2 keeps every version of a file, which is the only protection against an overwrite until Object Lock is adopted; do not set a lifecycle rule that deletes old versions.
2. Create the B2 application key restricted to that bucket with exactly the capabilities `listBuckets`, `listAllBucketNames`, `listFiles`, `readFiles` and `writeFiles`: not `deleteFiles`, not any `writeBucket*` or `deleteBucket*` capability (they include lifecycle rules, which could expire old versions) and no key administration. The Backblaze web console only offers the presets "Read and Write" (which includes `deleteFiles`), "Read Only" and "Write Only" (which cannot list or read), so create it with the B2 command-line tool, authorized interactively so no key appears in an argument: `b2 key create --bucket <offsite-bucket> <key name> listBuckets,listAllBucketNames,listFiles,readFiles,writeFiles` (the exact syntax depends on the tool's version). Note the key ID, the secret and the region; the secret is shown once. Put the values in a private file outside the repository (mode 600) with one `NAME=value` per line, no quotes, and with the endpoint as `https://s3.<region>.backblazeb2.com`.
3. In Cloudflare create the read-only R2 token for the three buckets (permission "Object Read only", scoped to exactly those buckets).
4. **Check the key's permissions, read-only, before anything is written.** The key's own description is authoritative and a check changes nothing. Use API version 4, because version 3 refuses keys that are restricted by bucket in a way it cannot represent. The credentials go to `curl` through standard input, never in an argument:

   ```sh
   set -a; . <env file>; set +a
   printf 'user = "%s:%s"\n' "$OFFSITE_DST_ACCESS_KEY_ID" "$OFFSITE_DST_SECRET_ACCESS_KEY" |
     curl --config - --silent https://api.backblazeb2.com/b2api/v4/b2_authorize_account |
     jq '.apiInfo.storageApi.allowed | {capabilities, buckets: [.buckets[].name], namePrefix}'
   ```

   The response also carries an authorization token, so print only the part above. `capabilities` must be exactly the five listed, `buckets` must be exactly `<offsite-bucket>`, and there must be no `deleteFiles`. If anything else is present, create a replacement key and delete the old one; do not carry on and do not test deletion to find out.
5. **Prove the key works with `rclone` before the service exists.** This uploads one small, uniquely named object under `_probe/`, a prefix the job ignores, lists it and reads it back through the same calls the job uses:

   ```sh
   docker build -t serendipeak-offsite services/offsite-backup
   docker run --rm --env-file <env file> --entrypoint sh serendipeak-offsite -c '
     umask 077
     printf "[dst]\ntype = s3\nprovider = Other\nendpoint = %s\nregion = %s\naccess_key_id = %s\nsecret_access_key = %s\nno_check_bucket = true\n" \
       "$OFFSITE_DST_ENDPOINT_URL" "$OFFSITE_DST_REGION" "$OFFSITE_DST_ACCESS_KEY_ID" "$OFFSITE_DST_SECRET_ACCESS_KEY" >/tmp/r.conf
     name="probe-$(date -u +%Y%m%dT%H%M%SZ)-$(head -c 4 /dev/urandom | od -An -tx1 | tr -d " \n").txt"
     echo "offsite probe $name" >/tmp/probe
     rclone --config /tmp/r.conf copyto --ignore-existing /tmp/probe "dst:$OFFSITE_DST_BUCKET/_probe/$name"
     rclone --config /tmp/r.conf lsf --format ps --separator ";" "dst:$OFFSITE_DST_BUCKET/_probe"
     echo "$name" >/tmp/one
     rclone --config /tmp/r.conf hashsum sha256 --download --files-from /tmp/one "dst:$OFFSITE_DST_BUCKET/_probe"
     sha256sum /tmp/probe
   '
   ```

   The two hashes must be equal. If the upload or listing is refused, adjust the key's capabilities, not the job. If `rclone` and the S3 endpoint do not get along at all, the fallback is rclone's native `b2` backend, which needs the job's remote definition changed and its tests rerun. The configuration file lives only inside this throwaway container. The probe object stays in the bucket: the job never deletes, and the key cannot. Remove it later with an administrative key. The probe is a few bytes, so it does not exercise multipart uploads; the first backfill does, with originals of up to 30 MiB.
6. Create the Railway service on the same project with root directory `services/offsite-backup`, the watch path `/services/offsite-backup/**`, the variables above and the schedule. Confirm the target with `railway status`. Do not enable the schedule yet.
7. **Backfill**: run the service once from Railway (or `docker run --rm --env-file <env file> serendipeak-offsite run` with the real values) and read the log to its `offsite ok:` line. The first run reads every object three times (source read, copy, B2 read-back); on a few GB that is minutes to tens of minutes, which is also why the first run is not left to the cron. Fix the cause of any failure (see below) and run again: copies resume where they stopped.
8. `offsite-backup check`, then the first scheduled run, then the `deep-check` below. Only then turn the heartbeat on.

**Incremental checks.** After every upload session of photographs, a second `run` is not needed: the next scheduled run picks the new objects up. To confirm immediately, run `check`: it fails with "objects missing from the offsite bucket" until a `run` has delivered them. Every run's log ends with `offsite ok: originals=<n> media=<n> db-backups=<n> newly-verified=<n>`; `originals` is one object per photograph, and `media` is the page and viewer renditions of every version kept, so compare both with the counts of the source buckets.

**When a run fails.** The message names the step and lists up to 20 keys.

| Message                                                                  | Meaning and action                                                                                                                                                                                       |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `copy of <name> failed after N attempts`                                  | A transfer problem: credentials, endpoint, network, a B2 incident or an account cap. Check the key and Caps & Alerts, then run again.                                                                    |
| `hashing objects under <remote> failed`                                   | `rclone` could not read the objects back. A `403` in the lines above it points to an exhausted download cap, not to corruption: see "B2 limits and daily caps". No verdict about the data was reached.   |
| `<name>: objects missing from the offsite bucket`                         | A key the source has, or an earlier run verified, is absent offsite. If the source still has it the next run copies it again. If it is gone from both, the object is **lost**: stop and see "Recovery".   |
| `<name>: objects whose size differs from the source`                      | An existing offsite object is truncated or different. It is never overwritten. Investigate with B2's file versions, then remove the bad object with an administrative key, outside the job, and run again. |
| `<name>: objects that are missing or do not match their checksum`         | Corrupt in transit or at rest. Same handling. For `db-backups/`, compare with the source before touching anything.                                                                                        |
| `originals: keys that are not content-addressed`                          | An object in the originals bucket does not follow `photographs/<sha256>/original.<ext>`. Find out how it got there; it cannot be verified.                                                              |
| `media: offsite objects absent from the source, so there is nothing to verify them against` | An unverified offsite object whose source is gone. Verify it by hand, then record it by hand or remove it.                                                         |
| `<manifest> has malformed lines`, `does not read back as written`          | The manifest is damaged. Do not delete it: an earlier manifest in `manifests/` is the fallback, and the file version history shows what changed.                                                         |

The job never repairs or removes anything on its own, so a failure repeats every day until someone has looked at it. That is intended.

**Recovery from the offsite copy.** Use a read-only B2 key (`listFiles`, `readFiles`) and, for databases or media, a scratch directory or empty environment, never the production buckets first:

1. Download the bucket to a scratch directory outside the repository. `rclone copy` with the S3 remote configured through environment variables, as in "Media transfer", is enough: `rclone copy dst:<offsite-bucket> <scratch>/offsite --checksum`.
2. Verify with the newest manifest, from the bucket's root:

   ```sh
   cd <scratch>/offsite
   latest="$(ls manifests | sort | tail -1)"
   shasum -a 256 -c "manifests/$latest"      # every line must say OK
   ```

   This needs neither R2 nor any credential, and proves the restored set is what the last run recorded.
3. **Originals and renditions**: copy `originals/photographs/…` into `<originals-bucket>` and `media/photographs/…` into `<public-bucket>` with `rclone copy --immutable --header-upload "Cache-Control: public, max-age=31536000, immutable"` for the public one, then follow steps 3 and 4 of "Media transfer" (`check_photograph_media --deep --checksums`, the headers check). The offsite copy does not preserve object metadata, so the `Cache-Control` header must be set again, as the command does.
4. **Database**: a dump and its checksum are at `db-backups/daily/` and `db-backups/weekly/`. Verify with `shasum -a 256 -c`, then restore as in "Automated database backups". The offsite bucket keeps dumps the R2 lifecycle rules have already expired.
5. Run the restored environment's checks (`check_catalog`, the smoke tests that apply).

**Isolated restore drill** (once after the first backfill, then at least twice a year, and after any change to the job). Record the date, the manifest used and the result in the owner's notes. A backup counts only after it has been restored once. There are two sizes, and they are scheduled apart (see "B2 limits and daily caps"):

- **Targeted drill**: on a machine with Docker, restore the newest `daily/` dump into a disposable PostGIS 18 container and run `check_catalog` on it (steps 2 and 4 above, for that one dump), then download the originals of three photographs into a scratch directory and compare each with its key's SHA-256. It reads a dump and three photographs, so it fits inside almost any daily limit.
- **Full drill**: steps 1 to 5 above for the whole bucket, verified against the newest manifest. It reads every object once, as `deep-check` does, so it replaces a `deep-check` of the same day.

### B2 limits and daily caps

Three different things decide whether B2 lets the job read. Exceeding the first two costs money; reaching the third stops the traffic:

- **Storage and egress allowances.** A free amount of storage, and a free amount of download bandwidth tied to the stored volume, after which the provider bills per GB. The allowances and prices are provider-dependent and change; read them on Backblaze's current pricing page, not in this file.
- **Transaction classes.** Backblaze counts API calls in classes with their own daily free allowance. Reading an object is a download transaction, and listing a bucket is a different class. `rclone hashsum --download` costs one read transaction per object plus its bytes, so a catalog of a few hundred objects spends a few hundred of them. Check the classification on Backblaze's transaction page.
- **Daily caps.** Limits the account owner sets (Caps & Alerts in the Backblaze console) on storage, download bandwidth and each transaction class. A cap is not a bill: it is a stop. It applies even when the usage would have been free, and a cap set or defaulted below the free allowance blocks earlier than the allowance would. Raising a cap above the free allowance may require a payment method on the account. Values and defaults are the owner's choice and the provider's, so record the ones in force in the owner's notes.

**Which limit was reached.** In the console open Caps & Alerts: each cap shows its daily limit and today's usage, and the one at 100% is the cause (download bandwidth, or the transaction class that covers reads). Both are raised in the same page.

**What the `403` means.** Reads (`hashsum --download`, `copy` from B2) fail with `403` while uploads and listings may still work, because only the exhausted resource is refused. The key, its capabilities and the bucket are fine, so do not rotate or recreate the key. The job reports the step (`hashing objects under <remote> failed`, or a failed copy) and never reaches a verdict on the data: a `403` is not corruption, and no object was compared. Nothing is written or deleted by the failure, and the next run or check starts clean.

**Reset.** Caps are daily and reset at midnight UTC according to Backblaze's current documentation; confirm that on the console. Verify downloads are available again before starting anything large by reading one small object, for example the newest manifest in `manifests/`, and checking in Caps & Alerts that today's usage is back near zero. Then start with the cheap operation (`check`), not the whole drill.

**Scheduling under restrictive limits.** When the daily download cap is smaller than the bucket, a full `deep-check` or full drill cannot finish in one day, and a run that reaches the cap halfway proves nothing about the objects it did not reach while spending the whole day's allowance, which also starves the next scheduled `run` and `check`. Therefore:

- Run `deep-check` and the full drill on a day chosen for it, outside the cron window (05:00 UTC), never on the day of another large read, and never together: the drill already re-verifies everything.
- Before starting, compare the cap with the bucket: the bucket's size from the console against the daily download cap, and its object count against the read-transaction cap. If either does not fit, raise the cap for that day (below) or do the targeted drill instead.
- Never use a failed large read as evidence of a bad backup, and never retry it the same day.

**Emergency recovery when the cap blocks the download.** Recovering matters more than the cap. Decide deliberately, in this order:

1. Confirm with Caps & Alerts that a cap, and not the key or the bucket, is the cause (the `403` above), and which cap.
2. If the data needed is small (one dump, a few photographs), wait for the reset or download only that: the newest `daily/` dump and its `.sha256` are one object each.
3. If the full bucket is needed now, raise only the exhausted cap, to a value a little above the bucket's size or object count, and leave the others. Estimate the cost first from the pricing page: the downloaded volume beyond the free egress allowance, times the current per-GB price, plus any transaction above its free allowance. For a few GB the cost is expected to be negligible, but it is the owner's call and the account's billing applies.
4. Download with the read-only key (`rclone copy --checksum`, as in "Recovery from the offsite copy"), verify against the newest manifest, and only then restore.
5. When the recovery is finished, put the cap back to its previous value and note the date, the old and new values and the reason in the owner's notes. A cap left high removes the protection against a runaway read or a stolen key that downloads in a loop.

**Recommended cadence**, sized so that routine operations stay far below any daily limit:

| Operation                       | How often                                                                | Download load                                  |
| ------------------------------- | ------------------------------------------------------------------------ | ---------------------------------------------- |
| `run`                           | daily, from the cron                                                     | only what is new                               |
| `check`                         | weekly, and after any change to the job                                  | one dump                                       |
| Targeted drill                  | after the first backfill, then every quarter, and after any change       | one dump and three photographs                 |
| `deep-check`                    | monthly while the bucket fits the daily limits; otherwise every quarter, on a day set aside for it | the whole bucket      |
| Full drill                      | once a year, or after an incident or a provider change, on a day set aside for it, replacing that day's `deep-check` | the whole bucket |

If the bucket outgrows caps that cannot be raised, a verification that stops at the cap is worthless: accept the targeted drill as the routine proof and raise the cap only on the day a full one is needed.

**Monitoring.** `serendipeak-offsite` heartbeat (see "Monitoring and alerts"), plus the `check` and `deep-check` of the cadence above, from any machine with Docker and the offsite variables:

```sh
docker run --rm --env-file <env file> serendipeak-offsite check
docker run --rm --env-file <env file> serendipeak-offsite deep-check
```

Both exit non-zero on any problem and never send a heartbeat, so running them cannot hide a missed run.

**Credentials.** Rotate by creating the new key first, updating the two variables, running the service once and `check`, then deleting the old key in its provider's console. A source token stolen from this service can read the media but not change it; a B2 key stolen from it can add objects, not remove them. `writeFiles` still allows a new version of an existing name and, in a bucket with versions, a delete marker that hides a file: every earlier version stays in the bucket and can be restored, which is why versions are kept and why the key must never have `deleteFiles` or any `writeBucket*` capability. Rotate the R2 and B2 credentials together after any incident, and never reuse the dump job's R2 token here.

**Rollback.** The service is additive. Stop it by removing its schedule (and the heartbeat, or pause the monitor); delete the Railway service if it is no longer wanted. Nothing in the production R2 buckets, the database or the existing `backup` service depends on it. The offsite bucket and its manifests stay and can be deleted from the Backblaze console, deliberately, as a separate step. A faulty release of the script is rolled back like any service, and an older manifest remains valid.

**Costs.** The figures in this paragraph are Backblaze's at the time of writing and are provider-dependent: confirm them on its pricing page. B2 charged $6.95 per TB per month for storage with the first 10 GB free, and its egress was free up to three times the average monthly stored data (then $0.01 per GB). Listing and download requests were free or inside the daily free allowance at this volume, unless a daily cap is set lower (see "B2 limits and daily caps"). The catalog is about 74 mountains with at most a 30 MiB original each plus renditions, a few GB at worst: **storage is zero to a few cents a month** and stays inside the free tier for a long time. The dumps are small and are kept forever offsite, a negligible, steadily growing amount. The daily run reads from B2 only the objects that are new, so egress is a small fraction of the free allowance; `deep-check` and a full restore read everything once, which a few GB of storage covers many times over. The Railway service runs for minutes a day and adds cents at most to the project's usage, which has a soft and a hard limit: check usage after the first backfill. R2 egress to the job is free.

**Limits to keep in mind.** The copy is not a point-in-time snapshot: an object created after the listing waits for the next run. Same-size corruption at rest of an object already in the manifest is caught by `deep-check`, not by `run`. Deletions never propagate, so deleted or replaced production objects accumulate offsite; clearing them is a manual administrative step. Object Lock is not enabled, so an attacker holding an administrative B2 key could still delete versions; keep that key out of the service and out of automation.

### Monitoring and alerts

Monitoring uses the Better Stack free plan and no additional infrastructure: one heartbeat per backup job and two uptime monitors. Alerts go to the owner by email. Nothing here needs a code change to the application.

| Monitor              | Type      | Target                                              | Alert when                                                                 |
| -------------------- | --------- | --------------------------------------------------- | -------------------------------------------------------------------------- |
| `serendipeak-web`    | uptime    | `GET https://serendipeak.com/`         | the response is not 2xx, or does not arrive in time                        |
| `serendipeak-api`    | uptime    | `GET https://api.serendipeak.com/healthz` | the response is not 2xx, or does not arrive in time                     |
| `serendipeak-backup` | heartbeat | the URL Better Stack generates for it               | no ping arrives for 24 h plus the grace period, or a `/fail` ping arrives |
| `serendipeak-offsite` | heartbeat | its own URL, never the one of `serendipeak-backup`  | no ping arrives for 24 h plus the grace period, or a `/fail` ping arrives |

- **Uptime monitors use `GET`.** `/healthz` accepts only `GET` (a `HEAD` is answered 405) and runs `SELECT 1`, so the API monitor also proves the database is reachable. The web monitor is the one that proves pages render.
- **Heartbeat**: period 24 h, grace 3 h. The job runs at 03:30 UTC and finishes within minutes, so a healthy day pings long before the limit and a missed or hung run alerts around 06:30 UTC at the latest.
- **What the job sends.** On exit status 0 (dump, archive check, checksum, uploads and the verification of the newest `daily/` dump all passed) it requests the URL, once. On any other outcome it requests the same URL with `/fail` appended, and exits with its original status. This includes a missing setting and `SIGTERM`/`SIGINT`. It does not send `/start`: how Better Stack treats it is not confirmed, and the 24 h period with a grace period does not need it.
- **Delivery problems never change the result.** The request is bounded (10 s, 3 retries). If it still fails the job logs `heartbeat delivery failed (curl exit N)` and keeps its own exit status. A good backup with an undelivered ping shows up as a late-heartbeat alert, not as a failed run, so the Railway log tells the two apart.
- **The URL is a secret.** It lives only in the `BACKUP_HEARTBEAT_URL` variable of the `backup` service, never in Git, a chat or an argument list. The job reads it from the environment, removes it from the environment of `pg_dump` and `curl`, and passes it to `curl` on standard input, so it appears in no process list and no log line. A URL that is not `https://`, has a query string, a quote or whitespace is skipped with a warning that does not print it, and the backup still runs.
- **Known limit.** A `SIGTERM` is handled when the command in progress returns, so a long `pg_dump` delays the `/fail` ping, bounded by `BACKUP_DUMP_TIMEOUT_SECONDS`. If Railway ends the container first, no `/fail` arrives and the missing ping raises the alert after the grace period.
- **Rotating the URL.** Rotate it whenever it has been pasted outside Railway (a chat, a ticket, shell history, a screenshot). It authorizes pings only: whoever holds it can hide a missed backup or raise a false alert, and cannot read any data. Better Stack gives a heartbeat a fixed URL, so rotating means replacing the heartbeat:
  1. In Better Stack create a new heartbeat with the same period, grace and alert policy. Copy its URL from the dashboard.
  2. Confirm the target with `railway status`, then set the variable on `backup` without putting the value in an argument: `pbpaste | railway variable set BACKUP_HEARTBEAT_URL --stdin --service backup`, and clear the clipboard afterwards (`pbcopy </dev/null`). The variable editor in the Railway dashboard works too.
  3. Pause the old heartbeat so it does not alert while the new one waits for its first run. The old URL keeps working until that heartbeat is deleted.
  4. After the next scheduled run, check that the `backup` log has neither `heartbeat delivery failed` nor `heartbeat skipped` and that the new heartbeat shows its ping. Then delete the old heartbeat, which is what invalidates the old URL.

**Configure once**

1. In Better Stack create the monitors above with an email alert policy (the `serendipeak-offsite` heartbeat only once the offsite service exists). Create each heartbeat first and copy its URL.
2. In Railway, on the `backup` service only, set `BACKUP_HEARTBEAT_URL` to the URL of `serendipeak-backup`, and on `offsite-backup` only, `OFFSITE_HEARTBEAT_URL` to the URL of `serendipeak-offsite`. Confirm the target with `railway status` before writing.
3. Check each monitor shows its first result: the uptime monitors immediately, the heartbeats after the next scheduled run.

**GitHub** (repository settings, Code security): secret scanning, push protection, Dependabot alerts and Dependabot security updates stay on. Push protection blocks a push that contains a detected secret, and a bypass is a deliberate choice of the person pushing.

The ruleset **Protect main** is active on the default branch. A read-only check on 2026-12-13 found that it blocks deleting `main` and force-pushing to it, that its bypass list is empty, and that it requires neither a pull request nor a status check. Classic branch protection is not enabled, so a direct push to `main` is still allowed. The ruleset was not changed.

The rule still to add is a required status check with context `CI`, from GitHub Actions. That context is the aggregate job, the check run named `CI`. Do not also require `API`, `Web`, `Contracts`, `Scripts`, `Changes` or `Commit messages`: path routing skips a job whose paths did not change, and the aggregate job already fails when a routed job fails, is cancelled or is skipped, or when a job that routing skipped actually ran. For a repository one person maintains, leave two choices as they are. Do not require the pull request branch to be up to date before merging: that re-runs the whole gate, including the SSR and no-WebGL suites, on every move of `main`, and the maintainer can update the branch when `main` has changed in paths the pull request also touches. Leave the bypass list empty. A standing bypass for the admin would let a pull request merge while CI is pending or failing; an emergency is a temporary edit of the ruleset, removed afterwards. Direct pushes stay allowed, and this check gates pull request merges only. Dependency and feature work goes through pull requests, and those are not merged while the aggregate check is pending or failing.

**Respond to an alert**

| Alert                                        | First look                                                                                                          | Recovery                                                                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| Heartbeat `/fail`                            | The latest `backup` run in Railway. Its last log lines name the failing step and the exit status.                   | Fix the cause (database unreachable, R2 token, bucket), then run the service once and confirm the heartbeat recovers.                       |
| Heartbeat late, run succeeded in Railway     | The log shows `heartbeat delivery failed`. The URL is wrong, revoked or Better Stack was unreachable.               | Re-copy the URL into `BACKUP_HEARTBEAT_URL` if it changed; otherwise wait for the next run.                                                   |
| Heartbeat late, no run in Railway            | The cron schedule (`30 3 * * *`), whether the service is paused or removed, and the project's plan and usage.      | Restore the schedule or service, run it once, then `backup check`.                                                                            |
| Offsite heartbeat `/fail`                    | The latest `offsite-backup` run in Railway: its last lines name the failing step and the keys involved.            | "Offsite media and database copy", "When a run fails". Never re-run blindly: a corrupt object stays corrupt until it is dealt with.        |
| Offsite heartbeat late, no run in Railway    | The cron schedule (`0 5 * * *`), whether the service is paused or removed, and the project's plan and usage.       | Restore the schedule, run it once, then `offsite-backup check`.                                                                              |
| Log says `heartbeat skipped`                 | The variable is not an `https://` URL, or has a query string, quote or whitespace.                                  | Paste the bare URL Better Stack shows. The backup itself was not affected.                                                                    |
| Web or API monitor down                      | The monitor's incident (status code or timeout), then the service's deploy and runtime logs in Railway.             | Roll back as described in "Rollback and recovery". Confirm the smoke tests that apply.                                                        |

To pause alerts for planned work, pause the monitor in Better Stack and resume it afterwards. To stop reporting from the job, remove `BACKUP_HEARTBEAT_URL`: the job runs unchanged, and the heartbeat then alerts until it is paused or deleted.

### Daily discovery retention

Daily discoveries are kept permanently: after migration `0026_daily_discovery_permanent` the database refuses to delete any of them, and the table grows by one row a day. No scheduled job is needed. The repository defines none, and the environment holds only `web`, `api`, `postgres` and `backup` (plus `offsite-backup` once it is created). `python manage.py prune_daily_discoveries` remains as a no-op that deletes nothing and exits successfully, so a cron service created outside the repository to run it would keep succeeding. Check the Railway project for any service or cron that runs it and delete it; then the command can be removed. See the [developer reference](engineering/developer-reference.md#daily-discovery-retention).

## 3. R2 buckets and media domain

1. The production public bucket is `serendipeak-media`. Where a copy or offsite procedure writes `<public-bucket>`, that is this bucket. `<originals-bucket>` is the private originals bucket. `r2.dev` access is disabled on both; the originals bucket has no public access of any kind.
2. `media.serendipeak.com` is the custom domain attached to `serendipeak-media` and the origin the application publishes. No CORS rules, no workers, no cache rules: the objects carry their own `Cache-Control`. The former media hostname is recorded under "Former hostnames".
3. A token with Object Read & Write on exactly those two buckets goes to the `api` variables. The operator token of "Operator shell" is a second token with the same scope.
4. Check the exposure of a bucket before any object exists there:

   ```sh
   curl -sI https://<media-host>/photographs/none/original.jpg | head -1      # 404, not a listing
   curl -s  https://<media-host>/ | head -c 200                                 # no bucket listing
   ```

**Backups of the media.** Objects are content-addressed and the application never overwrites or deletes them, so an incremental copy is safe to repeat. The `offsite-backup` service keeps an independent copy of both buckets and of the database dumps at another provider; see "Offsite media and database copy".

## 4. Deploying changes

Every deploy of `api` runs `python manage.py migrate --noinput` as the pre-deploy command, in a separate container with the service's variables and private network, before the new version starts. A non-zero exit cancels the deploy and the previous deployment stays live. While the migration runs the previous version keeps serving, so a migration must be compatible with it (add before use, remove after). Take a dump first for any deploy that ships a migration. `migrate` is forward-only; a rollback of the image does not undo it.

Until the cutover below is done, a push to `main` can still deploy before CI finishes. On 2026-12-13 the production deployment triggers for `web`, `api` and `backup` (GitHub, branch `main`, `camilasabino/serendipeak`) had `checkSuites` set to false, and `postgres` had no trigger. That flag lives on the deployment trigger; `source` no longer has the field. With it false, Railway does not wait for GitHub check suites. `validCheckSuites` was 2 and was not a wait. Nothing in this repository was changed on Railway.

### Continuous deployment

`.github/workflows/deploy-railway.yml` ("Deploy Railway") deploys `web`, `api` and `backup` from the SHA that CI validated. It stays off until the repository variable `RAILWAY_DEPLOY_ENABLED` is exactly `true`. Any other value, including an unset variable, skips the job before it calls GitHub or Railway. Merging the workflow does not deploy and does not turn autodeploy off.

The workflow runs from `workflow_run` after the "CI" workflow completes on a push to `main`, and only when that conclusion is `success`. `workflow_dispatch` takes a full SHA and runs the same checks again: the SHA must still be an ancestor of `origin/main`, and a push of `.github/workflows/ci.yml` for that SHA must have concluded `success`. A pull request run, another branch, or another workflow does not authorize it. Dispatch does not bypass the flag, the branch, or CI. CodeQL, Dependabot and any other workflow are not this gate.

The job checks out `main` and does not persist credentials, so the script it runs is the default branch, not the candidate tree. Both steps pass the same SHA (`workflow_run.head_sha` after a push, or the dispatch input). The Railway mutation deploys that SHA only after those checks accept it.

Pushes to `main` run every CI job. Pull requests stay path-routed. A green workflow conclusion is not enough when the accumulated diff still needs a suite the run skipped. The reconcile step reads that run's jobs and refuses the deploy (`ci-jobs-skipped`) unless every job that `scripts/ci-changes.mjs` would require for those paths finished `success`. Running the whole gate on `main` is what makes the conclusion cover changes that landed in earlier commits and are still waiting to deploy. Trusting an older green job would need a second copy of the routing rules, to prove the later commits did not touch that job's inputs. The full gate is the same rule the aggregate job already enforces, and a push to `main` is the only event that can authorize a deploy.

The diff is `git diff` from the active deployment's commit to the candidate: the tree difference, not the last commit and not the push range. A change still present in the candidate is included when an intermediate deployment was skipped, cancelled or failed. A service deploys only when that diff touches its watch path. On 2026-12-13 those paths, and the rest of the effective config, were:

| Service | Root | Watch path | Health check | What else stays |
| --- | --- | --- | --- | --- |
| `web` | `apps/web` | `/apps/web/**` | `/brand/serendipeak-mark.png`, 120 s | restart `ON_FAILURE`, no pre-deploy command |
| `api` | `services/api` | `/services/api/**` | `/healthz`, 120 s | pre-deploy `python manage.py migrate --noinput`, draining 35 s, restart `ON_FAILURE` |
| `backup` | `services/backup` | `/services/backup/**` | none | cron `30 3 * * *` UTC, restart `NEVER` |

Each service builds from the `Dockerfile` in that root. The active deployment manifests record builder `DOCKERFILE` and `dockerfilePath` `Dockerfile`. On the same read, the service instance `builder` field was `RAILPACK`. The workflow does not send a builder, a start command, a watch path or a health check, and this repository has no Railway config-as-code file, so neither value is changed. `postgres` is not deployed from here. `offsite-backup` is not a service in the project and this workflow does not create one.

The baseline is `serviceInstance.activeDeployments` for that service. Every row must be `SUCCESS` with the same full `meta.commitHash`. Replicas of that commit are one baseline. An empty list is an unknown baseline. Two commits, a non-`SUCCESS` row or an unreadable hash stops the job, which covers the overlap while a rollback is still promoting. A historical `SUCCESS` is not the baseline, including one whose `createdAt` is later than the deployment a rollback left active.

Automatic and manual runs share one group per service: `deploy-railway-web`, `deploy-railway-api` and `deploy-railway-backup`. GitHub keeps one running job and one pending job in that group. A newer pending job replaces the previous pending job. `cancel-in-progress` is false, so a running migration or a backup wait is not cancelled. The job that survives diffs from the active deployment through its own SHA, which still contains the commits the replaced run would have shipped. An older SHA does not deploy over a newer active deployment or a newer in-progress deployment. An in-progress deployment of the same SHA is polled instead of creating another. An in-progress deployment is not ignored because its commit is older than the active one, including when it is still queued. The job polls it to a terminal status and computes the plan again. It does not cancel it. A mutation is sent at most once. Immediately before it, the job reads the state of its own workflow (`GET /actions/workflows/deploy-railway.yml`, covered by `actions: read`). Unless the state is `active`, the mutation is not sent and the job reports `workflow-disabled`. If the read fails, the job refuses and the mutation is not sent. The job does not read `RAILWAY_DEPLOY_ENABLED` again: the step environment keeps the value the job started with, and `GITHUB_TOKEN` cannot be granted access to repository variables. See [Stopping a deployment](#stopping-a-deployment). A mutation that already left is not sent again. If the response is missing, malformed or the connection drops, the script lists deployments again and adopts the single in-progress or `SUCCESS` deployment for that SHA. If it cannot find exactly one, it stops without sending the mutation again. Each poll is 15 seconds and capped at 20 minutes. The job timeout is 70 minutes so one waited deployment, the backup quiet window and the deployment this job starts can each use that cap.

Logs are one JSON line with the service, action, reason, SHA, deployment id and status. A `github-error` also carries `source`, the read that failed (`ci-runs`, `ci-jobs` or `workflow-state`), and `httpStatus`, which is absent when GitHub did not answer. The script does not print the token, variable values or response bodies, and it does not call a variable or log API.

### Secrets and variables

| Name | Where | Value |
| --- | --- | --- |
| `RAILWAY_DEPLOY_ENABLED` | repository variable | `true` only after the cutover below. Any other value skips the job. It does not stop a job that is already running |
| `RAILWAY_TOKEN` | Actions secret | a project token scoped to the production environment. Not an account or workspace token. Not created by landing this workflow |
| `RAILWAY_PROJECT_ID` | repository variable | `f20e8933-569b-4c85-8f0b-eb1642b35d42` |
| `RAILWAY_ENVIRONMENT_ID` | repository variable | `f69558dc-9d8c-4f0a-8721-0abb65ef06c0` (`production`) |
| `RAILWAY_WEB_SERVICE_ID` | repository variable | `395f2c69-cf2d-4f0b-86ab-905b297e28c4` |
| `RAILWAY_API_SERVICE_ID` | repository variable | `c2043957-db33-4f25-b633-03931f7c23bf` |
| `RAILWAY_BACKUP_SERVICE_ID` | repository variable | `c5384ca2-ff27-4851-8839-72bfe57d1950` |

The ids were read on 2026-12-13 from project `serendipeak`. Confirm them with `railway status` before writing the variables. Do not commit the token.

### Stopping a deployment

| Control | Stops | Does not stop |
| --- | --- | --- |
| `gh workflow disable deploy-railway.yml` | New runs, and a running or waiting job that has not sent its mutation: it reads the workflow state immediately before | A mutation already sent to Railway |
| `gh variable set RAILWAY_DEPLOY_ENABLED --body false` | Runs triggered after the change | A job already running. Do not count on it for a run that is already queued |

In an emergency, do both, disabling the workflow first. Disabling does not cancel existing runs; the state read is what stops them. Do not cancel a job that has sent its mutation: the `api` pre-deploy command may be migrating, and a backup job may be waiting out a run.

Before `gh workflow enable deploy-railway.yml`, check that `gh run list --workflow=deploy-railway.yml` shows nothing queued or in progress. A job still waiting would read `active` again and continue.

### Releasing commits in stages

While `RAILWAY_DEPLOY_ENABLED` is `true`, every successful "CI" push run on `main` deploys that push's commit, together with everything still pending before it. A `workflow_dispatch` needs the same value, so the variable cannot allow manual runs and hold automatic ones. To ship pending commits one SHA at a time:

1. Keep the variable off while merging. Wait until "CI" on `main` has finished and the "Deploy Railway" run it triggered shows as skipped.
2. Freeze `main` until the last stage: no push, no merge, and no re-run of a "CI" or "Deploy Railway" run on `main`.
3. Confirm that no "CI" run on `main` is queued or in progress. One that finishes after the next step deploys its commit.
4. Set the variable to `true` and dispatch the oldest SHA. Wait for the run to finish and verify the services before dispatching the next one. A SHA newer than the active deployment and older than the tip of `main` is a valid candidate.
5. To stop between stages, set the variable back to a value other than `true`.

### Activating it

Do this only after the workflow is on `main` and a push to `main` has run the full CI gate. Until step 6, autodeploy is still the deployer.

1. Leave `RAILWAY_DEPLOY_ENABLED` unset, or set to a value other than `true`. The workflow skips.
2. Store the project token as the Actions secret `RAILWAY_TOKEN`.
3. Set the five id variables above.
4. Disable automatic deployments for `web`, `api` and `backup` without redeploying. On the Blendify cutover the control was staged and then confirmed with Alt held, so the running deployment stayed. Read each service's active deployment id before and after; it must be the same id.
5. Read the triggers. An empty list is the steady state. `checkSuites` is a field of the trigger, so deleting the trigger removes it. The GitHub repository, branch `main`, root directory and watch patterns stay connected. Do not turn Wait for CI back on to keep the workflow as the only deployer: that setting is absent once the trigger is gone, and turning it on recreates the trigger.

   ```sh
   railway api 'query { project(id: "f20e8933-569b-4c85-8f0b-eb1642b35d42") { deploymentTriggers { edges { node { id branch provider repository checkSuites serviceId environmentId } } } } }'
   ```

6. Set `RAILWAY_DEPLOY_ENABLED` to `true` only after those triggers are gone. Setting it earlier runs a second deployer beside autodeploy.
7. Validate with `workflow_dispatch` of the `main` SHA whose "CI" push concluded `success` and whose jobs were not skipped. On 2026-12-13 the active commits were web `d776cc25fe65159fe414b628d52f0c8b7f34c7f7`, api `da68b150eae11940d28fa26d9527409ecd9ddd4f` and backup `473685d2743d74be72b600a82ed4b3468642572a`. The tree at `a5925ca5a5cd1065916355429e1bfbee247e6f54` had no watched changes against those commits, and the workflow's own files sit outside the watch paths, so dispatching a SHA that only adds this mechanism skips every service (`no-watched-changes`). That skip is the expected first result, not a failed deploy. The first real deployment is a later commit that touches a watch path. Do not replay older SHAs by hand.
8. A deployment this job creates must reach `SUCCESS`. If it is created and then left `WAITING` or `SKIPPED`, stop. Do not send the mutation again. Roll back as below.

### Backup service

`backup` is included. It is a cron, not a long-running server. Between runs the active deployment stays `SUCCESS`; the runs are executions of that deployment, not new deployments. On 2026-12-13 the active backup deployment was the one created on 2026-11-15, and every later run in the retained history was an `EXITED` execution of it around 03:30 UTC, on the schedule `30 3 * * *`. From 2026-11-10 on, a new backup deployment was not followed by an off-schedule run: the next execution was the scheduled one. The script never calls the API that starts a run outside the schedule.

Before it deploys, it reads the newest executions and `nextCronRunAt`. It waits, without deploying, while an execution is `CREATED`, `INITIALIZING`, `RESTARTING`, `RUNNING` or `UNRESPONSIVE`, and while the clock is inside the quiet window: 30 minutes before the next scheduled time, or the 10 minutes after it, unless that run has already finished. The 30 minutes are the 20 minute deployment poll cap plus 10 minutes of slack. Railway does not fire the cron on an exact minute (retained runs have started a few minutes after 03:30), and a build can keep going after this job stops polling, so the window only lowers the chance that a deploy this job starts is still in progress when the schedule fires. It does not guarantee the two will not overlap. The wait uses the same 20 minute cap. If the cap expires the job stops and leaves the running backup alone; a dump can take up to `BACKUP_DUMP_TIMEOUT_SECONDS` (1500), which is longer than the cap, so a deploy that arrives during a slow dump refuses and can be repeated by the next green CI or a dispatch. `SUCCESS` on this deploy means the new image is the one the scheduler will use. It does not mean a dump ran, and it does not send the heartbeat. After it, `railway cron list --service backup` must show no extra run. The schedule, the restart policy `NEVER`, and `backup check` stay as they are.

`SKIPPED` rows in the backup history are autodeploy ignoring commits outside `/services/backup/**`. They are not the active deployment. If the deployment this job is polling becomes `SKIPPED`, `CRASHED` or `FAILED`, the job stops.

### Migrations

The `api` pre-deploy command stays `python manage.py migrate --noinput`. CI does not dump the database. If the accumulated diff contains a `services/api/**/migrations/*.py` file other than `__init__.py`, a `workflow_run` deploy refuses with `migration-backup-required` and does not call the deploy mutation. Take the dump under [Manual logical dumps](#2-postgresqlpostgis-and-backup-strategy), then `workflow_dispatch` that same SHA with `migration_backup_confirmed` set. The input does not bypass CI, the branch check or a skipped job. `web` and `backup` are not held for it. A migration must still be compatible with the version that keeps serving while it runs. Rolling the image back does not undo it.

There is no Railway approval gate to turn on for this, and none was added. The confirmation is the dispatch input, after the dump, because the dump cannot be checked from the workflow without reading production data.

### Rolling this deployer back

1. Disable the workflow and set `RAILWAY_DEPLOY_ENABLED` to a value other than `true` first ([Stopping a deployment](#stopping-a-deployment)). A job that has already sent its one mutation keeps the concurrency lock until Railway reaches a terminal status or the poll cap. Do not cancel it.
2. Let that already-started mutation settle before restoring native autodeploy. Wait until the deployment is no longer `INITIALIZING`, `QUEUED`, `WAITING`, `BUILDING`, `DEPLOYING` or `NEEDS_APPROVAL`. Re-enabling autodeploy while it is still in progress runs two deployers against the same service.
3. Do not restore autodeploy while the diff from the active `api` deployment to `main` still contains a Django migration that has not been reviewed and dumped. Native autodeploy, including Wait for CI (`checkSuites`), does not read `migration_backup_confirmed` and does not check that the dump exists. Shipping that diff through autodeploy would run `migrate` without the confirmation this workflow enforces. Take the dump and ship those commits, or revert them, first.
4. Re-enable autodeploy for `web`, `api` and `backup`. Then read `deploymentTriggers` and confirm each service has its GitHub trigger again with `checkSuites: true`. That check is required: disabling autodeploy removes the triggers, so Wait for CI returns only when re-enabling autodeploy recreates them. If the triggers are still absent, the previous gate is not restored. `checkSuites: true` still does not enforce the dump confirmation in step 3.
5. To undo a SHA the workflow already shipped, roll that service back in the Railway dashboard to the previous successful deployment. If the release shipped a migration, the older image must still work with the new schema; otherwise roll forward, or restore the dump taken before the release. Do not apply a Railway config file as part of this. This repository does not have one.

**Former mountain slugs.** The migration that adds `mountain_slug_alias` is additive and touches no mountain row, so the previous version keeps working against it (it does not read the table, and the triggers record a rename it makes). Deploy it, and the web release that issues the redirects, before any editorial work that changes the slug of a published mountain: only renames made after the migration are remembered, so a slug changed earlier has no former address to redirect. The web release can go out before or after the API one; until the API one is live, a former slug simply answers 404 as it did. Take a dump before the deploy (the table is in it, so a restore keeps every former slug); a catalog snapshot does not carry former slugs, so loading one into an environment starts with none. Reversing the migration drops the table and every former slug in it; roll forward instead.

**Mountain description and the summary limit.** The migration that adds `description_en`, `description_es` and `description_pt` is additive: three nullable columns and checks that every existing row satisfies, with no row rewritten, so the previous version keeps working against the new schema (it neither reads nor writes them). The API release serves a `description` member only for a mountain that has one, and the web parser ignores members it does not know, so the web release can go out before or after the API one; until both are live a description simply does not show. Deploy the API before anyone writes a description in the Studio, and take a dump first. The summary limit changed from 200 to 130 characters without touching data: stored summaries are never truncated or rewritten, a longer one stays valid, editable and publishable until an editor shortens it (the Studio flags it, and `check_catalog` lists the slugs). Catalog snapshots exported after the API release are version 2; version 1 files still load and verify, but the previous version cannot read a version 2 file, so after a rollback of the image restore from the dump taken before the release, not from a snapshot made after it. Run the export (including `db:refresh`) only against a database that has applied the migration.

**Editorial translations.** The migration that creates `mountain_translation` (published translations), `mountain_translation_draft` (private working drafts) and `mountain_region_translation` is additive: it copies every non-null Spanish and Portuguese column of a mountain into a `mountain_translation_draft` row that was never reviewed (never into `mountain_translation`, so nothing is published by the migration), and every non-null region name into a `mountain_region_translation` row that was never reviewed, under a `SHARE` lock that holds writes to those two tables for the moment of the copy, and leaves the columns as they are. The API serves the same responses before and after. Before deploying, take a dump and run the read-only audit below against production through the operator tunnel (a read-only session), so the counts of the copy are known; production may hold Spanish region names written in the Studio even where a local copy has none:

```sql
SELECT count(*) FILTER (WHERE name_es IS NOT NULL) AS name_es,
       count(*) FILTER (WHERE name_pt IS NOT NULL) AS name_pt,
       count(*) FILTER (WHERE summary_es IS NOT NULL) AS summary_es,
       count(*) FILTER (WHERE summary_pt IS NOT NULL) AS summary_pt,
       count(*) FILTER (WHERE description_es IS NOT NULL) AS description_es,
       count(*) FILTER (WHERE description_pt IS NOT NULL) AS description_pt,
       count(*) FILTER (WHERE name_es IS NULL AND name_pt IS NULL
                        AND (summary_es IS NOT NULL OR summary_pt IS NOT NULL
                             OR description_es IS NOT NULL OR description_pt IS NOT NULL))
         AS text_without_name
FROM mountain;
SELECT count(*) FILTER (WHERE name_es IS NOT NULL) AS name_es,
       count(*) FILTER (WHERE name_pt IS NOT NULL) AS name_pt
FROM mountain_region;
```

After the deploy, the same counts by locale appear on the `Translations:` line of `export_catalog_snapshot` (as mountain drafts, with no published mountain translation), and `SELECT locale, count(*) FROM mountain_translation_draft GROUP BY locale` (and the same for regions) must match them. While the previous version runs against the new schema (between `migrate` and the new version going live, or after a rollback of the image) it keeps reading and writing only the columns, so: do not edit region names in the Studio then, because such an edit would not reach the rows; and deleting a draft mountain or a region that has a translation or a translation draft fails until the new version is live, because the rows protect their owner. The new version writes the rows and the columns together. The columns mirror, per mountain and locale, the published translation when there is one and the draft otherwise, so editing a working draft never changes them while a published translation exists; they are a compatibility copy and are never the source of a published text. If region names were edited in such a window, the rows lag behind the columns, and nothing that reads the columns notices: list the differences with the query below, set each listed row's `name` to its column (with `name_source` null, or delete the row when the column is null) by hand, and only then export or reverse.

```sql
SELECT r.slug, l.locale
FROM mountain_region r
CROSS JOIN (VALUES ('es'), ('pt')) AS l(locale)
LEFT JOIN mountain_region_translation t ON t.region_id = r.id AND t.locale = l.locale
WHERE CASE l.locale WHEN 'es' THEN r.name_es ELSE r.name_pt END IS DISTINCT FROM t.name;
```

Catalog snapshots exported after the release are version 3, which carries per mountain and locale the published translation and the working draft separately, with their review sources and dates; versions 1 and 2 still load and verify, their Spanish and Portuguese texts read as drafts never reviewed, but the previous version cannot read version 3, so after a rollback restore from the dump, or from a snapshot exported by the previous version just before the deploy. Run the export, including `db:refresh`, which runs the local code against production, only when the database it reads has applied the migration. Reversing the migration refuses, naming the rows, while a working draft differs from the published translation beside it (its text is in no column) or while any column disagrees with the row it mirrors, and otherwise drops the three tables with the publication state, the review sources and the dates in them: roll forward instead. Dropping the columns is a later, separate migration, after the audit and a comparison of columns and rows in production.

**English removed under a translation.** A mountain's summary or description may be removed in English while its translations keep their text; the translation rows are never touched by that edit and the per-language column of that member is empty until the English returns. Snapshot format version 3 is unchanged: the file still holds the English as plain strings and each translation with its own text, and the state is representable in it.

Three states matter, and they are independent:

- *Repository.* The release with this state is the first whose loader and verifier accept it. It reads every snapshot an earlier release of version 3 wrote, and every version 1 and 2 file.
- *Deployment.* A release that predates it refuses a version 3 file in which a translation holds a summary or description the English lacks, so its `verify_catalog_snapshot`, `load_catalog_snapshot` and `db:refresh` (which runs the local code against the production database) fail on that catalog, and its `export_catalog_snapshot` fails its own read-back when the database holds the state. Reversing the translation tables migration also refuses it, as a disagreement between columns and rows. Roll back only the application image, never the schema, and roll forward instead of reversing.
- *Backups.* The PostgreSQL dumps and the offsite copies are physical or logical copies of the tables and do not depend on the snapshot format: they restore the state as it was, whichever release took them. Procedures are unchanged. A snapshot file is only needed where a dump is not.

After rolling the application back, do not edit a mountain's English summary or description in the Studio while a translation holds text for that member: an older writer that restores the English text writes the English column alone, leaving the translation rows and the per-language column disagreeing (the column stays empty while the row has text). The rows are authoritative: before exporting or reversing, set the column to the mirrored text of the published translation (the draft when there is none) for each such member, or, with the new release running, remove that English member and enter it again, which rewrites the columns from the rows.

**Localized reads.** The migration that adds `article` to `mountain_region_translation` is additive: one nullable column and a CHECK that every existing row satisfies, with no row rewritten, so the previous version keeps working against it (it neither reads nor writes the column). The API release serves Spanish only when a request names `locale=es`, and an answer without `locale` is unchanged, so the release changes nothing a current client sees. Deploy the API first, then the web; either order is safe: the previous web never names a locale, and the new web against the previous API sends `locale` only from Spanish pages, which that API ignores, answering English documents without `contentLocale` that the web shows as English, with the notice that the text is not yet translated. Spanish pages stay behind `LOCALE_STAGE_ES`, so with the stage `off` in production nothing requests a localized read. A snapshot written by the release carries a region article only where one exists; until an article is entered the file is identical to what the previous version writes and reads, and once one is, the previous version refuses the file, so after a rollback restore from the dump.

Rolling back that release means two different things. Rolling back the application code (Railway's previous deployment) leaves the schema as it is: the column and every article in it stay, the previous version ignores them, and a later redeploy finds them again. Reversing the migration changes the schema and deletes every region article, which no snapshot taken before they were entered can restore; do not do it, roll forward instead.

**Topographic map (web).** The **Topo** view is already deployed. Whether an independent developer qualifies for the Maptoolkit Community License's small-organisation tier (see the README's [Topographic map provider](../README.md#topographic-map-provider)) has not been confirmed with Maptoolkit and remains open; settle it, and do not treat the view as approved, until Maptoolkit answers. Changes that touch the map must keep meeting the terms listed there, in particular the always-visible attribution and no static map imagery. The map needs no new environment variable or build argument. After each deploy that touches the map, open a mountain page with **Topo** active and check that the Maptoolkit logo and the full attribution line are visible, and read the console for blocked origins (see [Web security headers](#web-security-headers)).

A healthy `api` deploy shows every pending migration applied, then Gunicorn listening on `[::]:$PORT`, then the health check passing (`/healthz` answers 200 from the host `healthcheck.railway.app` over plain HTTP, which is exempt from the HTTPS redirect).

## 5. Catalog snapshots and initializing an environment

The catalog is edited in the Studio and lives in the database. A private snapshot moves it between environments and restores it. Initializing an empty environment takes: `migrate`, `create_editor`, `load_catalog_snapshot`, the media transfer below, then `check_catalog` and `check_photograph_media --deep --checksums`.

### Export

On the source database (the command is read-only), with writers stopped so nothing changes during the export:

```sh
cd services/api
uv run --env-file ../../.env python manage.py export_catalog_snapshot \
  --output "<custody>/catalog-a.json" \
  [--exclude-slug <slug>] [--exclude-region <slug>] \
  [--include-discoveries]
uv run --env-file ../../.env python manage.py export_catalog_snapshot \
  --output "<custody>/catalog-b.json" [same options]
cmp "<custody>/catalog-a.json" "<custody>/catalog-b.json" && echo identical
```

Every mountain or region that must not reach the target is named by slug; the command reports each exclusion and any region left without mountains, and refuses a kept mountain that points at an excluded region. Both exports must print the same `content_sha256` and be byte-identical (a difference means something wrote in between). Keep one file, delete the other, and record `content_sha256` next to it with the date and the source database.

Review the report (counts of mountains, regions, country links, photographs with media and discoveries, exclusions, empty regions) and read the file, not only the tooling's word for it:

```sh
jq -r '"mountains \(.content.mountains|length), regions \(.content.regions|length), discoveries \(.content.daily_discoveries|length), media \([.content.mountains[].image.media? | select(. != null)]|length)"' "<custody>/catalog.json"
jq -r '.content.mountains[] | "\(.status) \(.slug)"' "<custody>/catalog.json" | sort | less
```

### Rehearsal on a disposable database

Rehearse a load before doing it for real. Use a local PostGIS (`docker compose up -d --wait`) with a bare database, so the migration has to create the extension itself:

```sh
docker exec serendipeak-v2-db-1 psql -U serendipeak -d postgres -c "CREATE DATABASE serendipeak_dryrun"
export DRYRUN_URL=postgres://serendipeak:serendipeak@localhost:5434/serendipeak_dryrun   # local container only
cd services/api
run() { env -i PATH="$PATH" HOME="$HOME" DATABASE_URL="$DRYRUN_URL" uv run --env-file ../../.env "$@"; }
```

A variable that is already set wins over the env file, so `run` points every command at the dry-run database and not at the development one. Prove it first: `run python manage.py showmigrations catalog | head -3` must list every migration unapplied (`[ ]`).

```sh
run python manage.py migrate --noinput
run python manage.py load_catalog_snapshot --input "<custody>/catalog.json" --sha256 <content_sha256>
run python manage.py verify_catalog_snapshot --input "<custody>/catalog.json" --sha256 <content_sha256>
run python manage.py check_catalog
run python manage.py load_catalog_snapshot --input "<custody>/catalog.json" --sha256 <content_sha256>   # must be refused: not empty
```

Then `pg_dump` the dry-run database, restore it into a second disposable database and run `check_catalog` there. Also run the production image's `migrate` against a bare database once:

```sh
docker build -t serendipeak-api services/api
docker run --rm --env-file <env file with APP_ENV=production and the api variables> serendipeak-api python manage.py migrate --noinput
```

Drop the disposable databases and delete the dry-run files.

### Import into a target environment

The target schema must exist and be empty (an `api` deploy has migrated it). Take a dump of the empty database first, open the tunnel, repeat the "Before each production session" checks and confirm the target is empty:

```sh
psql "$DATABASE_URL" -tAc "select count(*) from mountain"        # 0
cd services/api
prod python manage.py load_catalog_snapshot --input "<custody>/catalog.json" --sha256 <content_sha256>
prod python manage.py verify_catalog_snapshot --input "<custody>/catalog.json" --sha256 <content_sha256>
prod python manage.py check_catalog
```

`load_catalog_snapshot` prints the database it is about to write; read it. If load or verify fails, stop, recreate the database (see "Rollback and recovery") and start again from the rehearsal. Then create the first Editor, with the password from the environment and never from an argument or the screen:

```sh
read -s SERENDIPEAK_EDITOR_PASSWORD && export SERENDIPEAK_EDITOR_PASSWORD
prod python manage.py create_editor <username>
unset SERENDIPEAK_EDITOR_PASSWORD
```

Close the tunnel afterwards, delete its URL from `OPERATOR_ENV` and revoke the operator R2 token if no further transfer is planned.

### Media transfer

Copy exactly the objects the snapshot references, nothing else: a source bucket can also hold objects of excluded mountains and orphans of replaced photographs, and they must not reach the target.

1. Key lists from the snapshot:

   ```sh
   jq -r '.content.mountains[].image.media? | select(. != null) | .original_key' "<custody>/catalog.json" | sort -u > "<scratch>/originals.txt"
   jq -r '.content.mountains[].image.media? | select(. != null) | .page_key, .viewer_key' "<custody>/catalog.json" | sort -u > "<scratch>/public.txt"
   wc -l "<scratch>/"*.txt     # three objects per photograph
   ```

2. Copy with `rclone`, with the source and destination remotes defined through environment variables (type `s3`, provider `Cloudflare`, the R2 endpoint and the credentials of each token), never in an argument or a committed file. Dry-run first:

   ```sh
   rclone copy src:<source-originals-bucket> dst:<originals-bucket> --files-from "<scratch>/originals.txt" --metadata --checksum --immutable --s3-no-check-bucket --dry-run
   rclone copy src:<source-public-bucket>    dst:<public-bucket>    --files-from "<scratch>/public.txt"    --metadata --checksum --immutable --s3-no-check-bucket --dry-run
   ```

   Review the listing, repeat without `--dry-run`. `--immutable` makes an existing different object an error instead of an overwrite.

3. Compare and prove, in this order:

   ```sh
   rclone check src:<source-originals-bucket> dst:<originals-bucket> --files-from "<scratch>/originals.txt"
   rclone check src:<source-public-bucket>    dst:<public-bucket>    --files-from "<scratch>/public.txt"
   cd services/api
   prod python manage.py check_photograph_media --deep --checksums
   ```

   `--deep --checksums` is the authority: every referenced original and rendition exists in the target buckets and every original still hashes to its checksum.

4. Check the headers the application normally writes:

   ```sh
   curl -sI "https://<media-host>/$(head -1 "<scratch>/public.txt")" | grep -i -E '^(HTTP|content-type|cache-control)'
   ```

   Expect `200`, `image/jpeg` and `public, max-age=31536000, immutable`. If `cache-control` is missing, repeat the public copy with `--header-upload "Cache-Control: public, max-age=31536000, immutable"`. The original must not be readable through the media host. Delete the scratch lists.

## 6. Smoke tests

Set `API=https://api.serendipeak.com`, `WEB=https://serendipeak.com`, `MEDIA=https://media.serendipeak.com`. All are read-only except the Studio session and, on a new UTC date, today's discovery, which the first request for it persists (that is the product working, not a test artifact).

**HTTPS, hosts and forwarded headers**

```sh
curl -sI  "http://serendipeak.com/" | head -1                        # 301 to https
curl -sI  "http://api.serendipeak.com/healthz" | head -1            # 301 to https
curl -si  "$API/healthz" | head -1                                               # 200
curl -s -o /dev/null -w '%{http_code}\n' -H 'Host: evil.example' "$API/healthz" # 400 or an edge error, never 200
curl -s -o /dev/null -w '%{http_code}\n' -H 'X-Forwarded-Host: evil.example' "$API/studio/login/"   # 200, and no link in the page names evil.example
curl -s -o /dev/null -w '%{http_code} %{redirect_url}\n' -H 'X-Forwarded-Proto: http' "$API/studio/login/"   # 200: the edge overwrites the header
```

The last line is the check that Railway's edge replaces a client-supplied `X-Forwarded-Proto`. If it answers a `301` to the same address, the edge passed the forged value on instead of replacing it: Studio forms would be refused. Treat that as a failure (see "Trusting forwarded headers").

**Client address seen by sign-in throttling** (proves `TRUSTED_PROXY_HOPS`): from a known public address, post a sign-in with a wrong password for a name that does not exist while sending a forged `X-Forwarded-For: 203.0.113.9`, then read the `login_failed` line in the `api` logs. Its `address` must be your own public address: not `203.0.113.9`, not an address of Railway or of another proxy. If it is a proxy's address, `TRUSTED_PROXY_HOPS` is lower than the real number of proxies and every visitor shares one throttle bucket.

**Public API**

```sh
curl -s "$API/api/v1/mountains/today" | jq '{date, slug: .mountain.slug}'
curl -si "$API/api/v1/mountains/today" | grep -i '^cache-control'            # no-store
for i in $(seq 1 40); do curl -s "$API/api/v1/mountains/random" | jq -r .slug; done | sort | uniq -c | sort -rn | head
curl -s -o /dev/null -w '%{http_code}\n' "$API/api/v1/mountains/<draft-slug>"   # 404, a draft is never public
curl -si -H "Origin: $WEB" "$API/api/v1/mountains/<slug>" | grep -i '^access-control-allow-origin'   # exactly $WEB
curl -si -H 'Origin: https://other.example' "$API/api/v1/mountains/<slug>" | grep -ci '^access-control-allow-origin'   # 0
```

`node scripts/verify-api.mjs "$API"` compares the live catalog with the frozen v1 fixtures. It only fits a catalog that still matches the original one: a photograph or a value edited on purpose appears as a difference to classify, not a regression. It does not request today's mountain unless asked. After a release that serves localized reads, add `--localized-reads`; its failures are independent of how far the catalog has drifted from the fixtures, and it needs no published translation.

**Studio** (a browser, over HTTPS): sign in at `$API/studio/` with an Editor; the overview loads with its styles and fonts (no unstyled page); open a mountain; a failed sign-in shows the form error, not a CSRF page; the session and CSRF cookies are `Secure`, `HttpOnly`, `SameSite=Lax`, path `/studio/`; sign out. After a change to photograph handling, upload the largest allowed photograph (30 MiB, and a 25-megapixel WebP) to a draft in a scratch region and watch the service memory: no restart, no 502 from the edge. Delete the scratch draft; the objects it stored stay in the buckets, because nothing removes them automatically, so note their keys and delete them by hand.

**Photographs**: `curl -s "$API/api/v1/mountains/<slug>"` shows `primaryImage.url` and `thumbnailUrl` under `$MEDIA`, and the page of that mountain shows its photograph from `$MEDIA`. `curl -I` on a rendition shows `200`, `image/jpeg` and `cache-control: public, max-age=31536000, immutable`. The same key requested as an original (`…/original.jpg`) through `$MEDIA` is not found.

**Web and WebGL** (Chromium with WebGL2): `$WEB/` and `$WEB/mountains/<slug>` render; the globe loads, flies to the mountain and shows the curated camera framing; the browser console has no error; the network list shows only `$WEB`, `$API`, `$MEDIA` and the Cesium ion and imagery hosts. With the API stopped for a moment the pages show their unavailable state (HTTP 503), not a blank page.

**Search and sharing**: the checks below are read-only. Set `SLUG` to a published mountain and `OLD` to a former slug of a renamed one, if any exists.

```sh
curl -si "$WEB/sitemap.xml" | head -12                                              # 200, application/xml, /, /atlas, /about and one /mountains/<slug> per active mountain
curl -s  "$WEB/sitemap.xml" | grep -c '<loc>'                                       # the active mountain count plus 3
curl -s  "$WEB/robots.txt"                                                          # Disallow: /api/, /editorial/, /preview and Sitemap: $WEB/sitemap.xml
curl -s  "$WEB/mountains/$SLUG" | grep -o '<link rel="canonical"[^>]*>'             # href is $WEB/mountains/$SLUG
curl -s  "$WEB/mountains/$SLUG" | grep -o '<meta property="og:[a-z:]*"[^>]*>'       # og:url, og:title, og:description, og:image
curl -sI "$WEB/mountains/$OLD" | grep -iE '^(HTTP|location|cache-control)'          # 308, Location: /mountains/<current slug>, Cache-Control: no-store
curl -sI "$WEB/atlas" | head -1                                                     # 200
curl -si "$API/api/v1/mountains" | grep -iE '^(HTTP|cache-control)'                 # 200, public, max-age=300
```

A sitemap that answers 500 means `SITE_ORIGIN` is missing or invalid on `web`; a 503 with `Retry-After` means the API's mountain index was unreachable (see the [developer reference](engineering/developer-reference.md#sitemap-and-robotstxt)). Neither publishes a partial sitemap. Google Search Console is configured for the production site and the production sitemap (`$WEB/sitemap.xml`) has been submitted successfully. Use it to see which pages Google has discovered and indexed, and to re-check the sitemap after a change to its rules. The ownership verification token and account details are not kept in this repository.

**Preview**: in the Studio, preview a draft from its page. The web opens it with the draft visible; a fresh browser context requesting the same URL gets the public 404; the preview cookie is `Secure; HttpOnly`, scoped to that mountain and expires in 15 minutes; no token appears in a URL or in the page source.

**Translation preview**: in the Studio, open a mountain's Spanish translation with a saved draft and use **Preview translation**. The tab opens `/es/mountains/<slug>` with the draft text and a notice naming the fields shown in English, even with `LOCALE_STAGE_ES=off`. A fresh browser context requesting the same URL gets `404`, as does every other `/es` address, and the English page and the public API are unchanged. The cookies are `Secure; HttpOnly`, scoped to `/es/mountains/<slug>` and expire in 15 minutes. There is no new variable, migration or service; `PREVIEW_SIGNING_KEY` signs both kinds of grant. A translation preview needs a saved draft: a stale published translation must first be copied to a working draft.

*Order.* For a coordinated forward deployment, release the web before the API. The Studio, which belongs to the API, then offers **Preview translation** only once the web can open it. Railway does not promise that two services deploy in a given order, so either order must be safe, and it is: the draft text is never shown to anyone without a valid grant in either order. What differs is what an editor sees in between, checked with real requests between the old and the new code:

| Mixed state | What happens |
| --- | --- |
| New web, old API | The Studio has no **Preview translation** action. A grant minted earlier by a newer API is not understood: the web gets a non-JSON `404` from the missing door and shows no private page. With Spanish off the editor sees the site's `404`; with Spanish hidden or public, the ordinary published page. |
| Old web, new API | The Studio offers the action, and the old web reads the grant as an English one. It presents the translation token at the English door, which answers `401`, so the old web serves the ordinary English page of the mountain (the site's `404` for a mountain that is not public). The editor sees that page instead of the Spanish draft; no draft text is returned. |
| API rolled back after the web | Translation previews stop working until the API returns; grants and links already issued fail as in the first row. |
| English draft previews | Unchanged in every combination: their tokens keep the scope they always had, and the old web, the old API and the new code all accept them. |

A web deployment may also end the editor's existing Preview Mode sessions (the cookies are bound to the build), so an editor reopens the preview from the Studio after a deployment.

**HSTS.** Production `api` reads `SECURE_HSTS_SECONDS=31536000` when the process starts. Production `web` was built with the same value, so the header is fixed in that image. On the verified HTTPS endpoints the header appears exactly once, as `max-age=31536000`, without `includeSubDomains` or `preload`. Plain HTTP to the production web and API hosts answers `301` to HTTPS and does not carry the header. The platform health check on `healthcheck.railway.app` stays exempt.

```sh
curl -sI "$WEB/" | grep -ci '^strict-transport-security:'                 # 1, exactly max-age=31536000, once
curl -sI "$API/healthz" | grep -ci '^strict-transport-security:'          # 1, the same value
curl -sI "$API/api/v1/mountains" | grep -ci '^strict-transport-security:'  # 1, the same value
curl -sI "http://serendipeak.com/" | grep -ci '^strict-transport-security:'  # 0; status 301
curl -sI "http://api.serendipeak.com/healthz" | grep -ci '^strict-transport-security:'  # 0; status 301
```

The value must not contain `includeSubDomains` or `preload`. `www` and `$MEDIA` are checked with the full procedure under [Strict-Transport-Security](#strict-transport-security). The application does not add a header on either host. A header from Cloudflare or R2, if one is present, stays as it is.

## 7. Rollback and recovery

| Situation                                        | Action                                                                                                                                                                                                                                                                                                 |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Build, pre-deploy or health check fails          | The previous deployment keeps serving. Fix and redeploy.                                                                                                                                                                                                                                               |
| Deploy Railway must stop                         | Disable the workflow, then turn the variable off ([Stopping a deployment](#stopping-a-deployment)). Before restoring autodeploy, follow [Rolling this deployer back](#rolling-this-deployer-back).                                                                                                                                                        |
| A released version misbehaves                    | Turn `RAILWAY_DEPLOY_ENABLED` off, or the next green CI on `main` deploys it again. Then use Railway's rollback for that service. After a migration, the older version must work with the new schema; if not, roll forward or restore the dump.                                                        |
| A load or import is wrong or half done           | Recreate the database: new `postgres` service or empty database, `migrate`, load again and repeat the media transfer. Never patch a loaded catalog.                                                                                                                                                    |
| The database is lost or corrupt                  | Restore the latest provider backup or logical dump (see "Automated database backups") into a new database, point `DATABASE_URL` at it, then run `check_catalog`. Users and sessions come back with the dump; from a snapshot only, run `create_editor` again.                                          |
| Photographs are missing or damaged               | Re-copy the referenced keys from the offsite bucket ("Recovery from the offsite copy") or another bucket that holds them ("Media transfer"), then `check_photograph_media --deep --checksums`.                                                                                                          |
| No usable Editor                                 | `create_editor` from the operator shell through a new tunnel; close it again.                                                                                                                                                                                                                          |
| A secret is exposed                              | `DJANGO_SECRET_KEY`: replace and redeploy (ends every Studio session). `PREVIEW_SIGNING_KEY`: replace (ends outstanding previews). R2 token: create a new one, update the variables, redeploy, revoke the old one. Backblaze key or `OFFSITE_*` variable: see "Offsite media and database copy". Database password: rotate in Railway and redeploy every service that references it. |
| A former hostname must answer again              | Media: reattach `media.serendipeak.camilasabino.dev` to `serendipeak-media` and leave `MEDIA_PUBLIC_BASE_URL` unchanged unless the application should publish that host. API: restore its Cloudflare DNS record, add it to `ALLOWED_HOSTS`, redeploy `api` and reattach the Railway custom domain. Web: restore the Cloudflare 301 to `https://serendipeak.com`. No database restore and no object copy. See "Former hostnames". |
| A browser must drop a stored HSTS policy         | Set `SECURE_HSTS_SECONDS=0` on `api` and rebuild `web` with the same value, so HTTPS responses send `max-age=0`. Unsetting the variable, or rolling back to a deployment that omits the header, does not clear a policy a browser already stored. See [Strict-Transport-Security](#strict-transport-security). |

Reversing the first migration drops the `postgis` extension and fails if other objects depend on it; do not migrate backwards on a database that holds data. The way back is a restore.

## Trusting forwarded headers

Django believes `X-Forwarded-Proto` only when `TRUSTED_PROXY_HOPS` is above `0` (`SECURE_PROXY_SSL_HEADER`), and uses the same value to pick the client address out of `X-Forwarded-For`. Gunicorn is configured not to derive the scheme from any header, `X-Forwarded-Host` is never trusted, and `ALLOWED_HOSTS` is an exact list. On Railway, `TRUSTED_PROXY_HOPS=1` is correct while **all** of these are true:

1. **Every outside request passes through Railway's HTTP edge.** The edge states `X-Forwarded-Proto: https` for what it forwards and redirects plain HTTP (a plain POST is turned into a GET and redirected), so a request that reaches the service from the internet was received over HTTPS. The `api` service has no TCP proxy and no other public route.
2. **The private network is a trust boundary.** Services in the same environment reach `api` without passing the edge and can send any header. The environment holds only services the owner controls (`postgres`, `web` and `backup`, and `offsite-backup` once it is created). `web` calls the API through its public HTTPS address, not through the private one.
3. **The edge replaces the header; Django fails closed otherwise.** Django compares the whole header value with `https`. `http`, an empty value or a list such as `http, https` make the request insecure, which turns into a redirect or a refused form post, never into a request treated as secure. A forged `X-Forwarded-Proto: https` from the internet is harmless, because the edge only forwards requests that really arrived over HTTPS. The smoke test above checks that the edge does not pass a client's `http` through.
4. **The hop count matches the proxies that append to `X-Forwarded-For`.** One for Railway's edge. Django reads the entry that many places from the right, so a client-supplied left-hand entry is ignored. Railway's documentation does not say whether the edge strips or appends client-supplied `X-Forwarded-For` values; reading from the right works in both cases. Adding another proxy in front (a Cloudflare-proxied record for the API host) makes it `2`. A wrong count is visible in the throttling check of the smoke tests.
5. **The health check needs none of this.** It arrives over plain HTTP from `healthcheck.railway.app`, carries no forwarding header, and is exempt from the redirect.

Verified in the production image with a bare client: no header and a forged `http` redirect to HTTPS; `https` is accepted; `http, https` redirects; a forged `X-Forwarded-Host` changes nothing; an unknown host is refused with 400; a forged left-hand `X-Forwarded-For` entry is ignored for the sign-in address. If any condition stops holding (a TCP proxy, an untrusted service in the environment, a proxy that forwards the client's value), set `TRUSTED_PROXY_HOPS=0` and list the public origin in `CSRF_TRUSTED_ORIGINS` instead; the redirect and HSTS then have to be handled at the edge, and sign-in throttling counts the proxy's address until the count is fixed.

CSRF stays on for every Studio form, cookies are `Secure` and scoped to `/studio/`, `ALLOWED_HOSTS` rejects unknown names, and the preview token is signed with its own key; none of these settings is relaxed by the deployment.

## Web security headers

The web service sends `X-Content-Type-Options`, `Referrer-Policy: strict-origin-when-cross-origin`, `X-Frame-Options`, `Permissions-Policy` and an enforced Content-Security-Policy limited to `base-uri`, `form-action`, `frame-ancestors` and `object-src`, which fetch nothing and cannot affect the globe. HSTS is a separate header. The production image sends `max-age=31536000` with no `includeSubDomains` and no `preload`, from the build-time setting; see [Strict-Transport-Security](#strict-transport-security).

A fuller policy (`script-src`, `worker-src`, `connect-src`, `img-src`) is sent as `Content-Security-Policy-Report-Only`. It has no reporting endpoint, so violations show only in a browser console. Before enforcing it, load a mountain page (also with its **Topo** map open) and the camera editor on the production origin with the real Cesium ion token and read the console: every ion, imagery, terrain and media origin that is blocked must be added first. Enforcing without `'unsafe-inline'` for scripts additionally needs per-request nonces, which turns the statically built pages into dynamic ones.

## Strict-Transport-Security

`api` and `web` each send `Strict-Transport-Security` for their own host. The header is `max-age=<seconds>` and nothing else: `includeSubDomains` and `preload` stay off. The hosts are independent. A policy stored for `serendipeak.com` does not apply to `api.serendipeak.com`, `www.serendipeak.com` or `media.serendipeak.com`, and a policy stored for the API does not apply to the apex.

Production is `max-age=31536000` (one year) on both services. The two settings are not the same kind of variable. On `api`, `SECURE_HSTS_SECONDS` is read when the process starts. On `web`, the same name is a build argument: `headers()` stores the header in the image, and the running container does not read it.

The variable is `SECURE_HSTS_SECONDS`.

| Value | What is sent |
| ----- | ------------ |
| unset | No header. This is the default for local development, tests, CI and preview services. Production `api` and `web` are set. |
| `0` | `max-age=0` on HTTPS responses. This is how a browser is told to drop a policy it already stored. |
| a positive integer | `max-age` of that many seconds. Production is `31536000`. |

Browsers ignore the header on plain HTTP. Taking the header away later does not clear a policy a browser has already stored. It keeps using that policy until the stored lifetime ends, or until an HTTPS response for that same host carries `max-age=0`.

On the verified production HTTPS endpoints the header is present exactly once, as `strict-transport-security: max-age=31536000`, without `includeSubDomains` or `preload`. Plain HTTP to the public web and API hosts answers `301` to HTTPS and carries no HSTS header. `300` (five minutes) was checked before the lifetime was set directly to one year. The one-day and seven-day values were not deployed.

### API

The process reads the variable when it starts. Redeploying the existing image is enough; the value is not baked into the image. Production `api` is `SECURE_HSTS_SECONDS=31536000`, next to `TRUSTED_PROXY_HOPS=1`. Django adds the header only to requests it considers HTTPS. That is still `TRUSTED_PROXY_HOPS` above `0` and `X-Forwarded-Proto` equal to `https`, as in [Trusting forwarded headers](#trusting-forwarded-headers). `http`, an empty value or a list such as `http, https` stays insecure, is redirected, and carries no HSTS header. Nothing here trusts a client-supplied forwarding header beyond that one exact value, and `X-Forwarded-Host` stays untrusted.

The platform health check arrives over plain HTTP with no forwarding header, is exempt from the HTTPS redirect, and has no HSTS header. The same path through the public HTTPS edge does carry the header, because that request is HTTPS. Public plain HTTP to `api.serendipeak.com` answers `301` to HTTPS. Studio pages and public API responses on HTTPS carry the same host header. Cookies, CSRF, CORS and the Studio's own headers are unchanged. The security middleware still does not add `X-Content-Type-Options`, `Referrer-Policy` or `Cross-Origin-Opener-Policy` to the public API.

The variable is refused at startup in development, and in production when `TRUSTED_PROXY_HOPS` is `0`. A blank value is also refused. A positive lifetime that the process could never send would be a silent skip, and so is an explicit `0` that would never be sent. `SECURE_HSTS_INCLUDE_SUBDOMAINS` and `SECURE_HSTS_PRELOAD` stay false. Django itself omits the header when the lifetime is `0`, so the middleware sends `max-age=0` only in that case, and only when the header is not already present.

Do not add a TCP proxy and do not place another proxy in front of Railway. If the conditions in "Trusting forwarded headers" stop holding, set `TRUSTED_PROXY_HOPS=0`, list the public origin in `CSRF_TRUSTED_ORIGINS`, and leave `SECURE_HSTS_SECONDS` unset. The process refuses the combination. HSTS would then have to be added at an edge this deployment does not use.

### Web

`headers()` runs during `next build`. Next stores the list in the build, and `next start` serves that list. Changing the variable on a running container does nothing until the image is built again. The Dockerfile declares `SECURE_HSTS_SECONDS` as a build argument beside `NEXT_PUBLIC_API_BASE_URL`. It is not a `NEXT_PUBLIC_` value, so it is not inlined into the browser bundle, and the runtime stage does not receive it. On `api` the process reads the same variable at startup, and a redeploy of the existing image applies a new value.

Production `web` was built with `SECURE_HSTS_SECONDS=31536000`. A different lifetime needs that variable on the `web` service at build time and a new image. Leave it unset on preview services and in local development. An omitted or blank build argument sends no header: an omitted Docker argument arrives as a blank, and a blank is the same as unset so an ordinary image build keeps working. Any other malformed value fails the build. `next dev` and the test runner refuse a set value, so a development shell cannot look configured while sending nothing. The camera editor (`/editorial/camera`) and the preview routes are covered by the site-wide rule. Their `Cache-Control`, `X-Robots-Tag`, referrer policy and content-security policies are unchanged, and the HSTS header is not repeated on those extra rules.

The web service does not read `X-Forwarded-Proto`. Railway terminates TLS, and this header list is static in the same way as the other security headers. Browsers ignore the header on the plain-HTTP health check (`/brand/serendipeak-mark.png`). Public responses are HTTPS because the edge redirects plain HTTP to HTTPS with `301` before it reaches the application.

### Optional rollout

A longer lifetime can be introduced in steps, so a problem shows up while browsers still hold only a short policy. A browser that has stored a long lifetime keeps it until that lifetime ends or until it receives `max-age=0` over HTTPS. These steps are optional. Production did not use the middle ones: `300` was checked, then the value was set directly to `31536000`.

To follow the steps on a new environment, or when raising the lifetime again after a rollback, set one step on `api` and `web` together. Redeploy `api` (it reads the variable at startup) and build `web` again (it bakes the variable). Run the smoke checks before the next step.

1. `300` (five minutes).
2. `86400` (one day), after the five-minute policy has been in use without an HTTPS failure.
3. `604800` (seven days).
4. `31536000` (one year). Stop here.

Leave `includeSubDomains` and `preload` off at every step.

### Smoke checks

After a change to the lifetime, with `API`, `WEB` and `MEDIA` set as in [Smoke tests](#6-smoke-tests). The production lifetime these checks compare against is `31536000`:

```sh
curl -sI "$WEB/" | grep -i '^strict-transport-security:'
curl -sI "$WEB/editorial/camera" | grep -i '^strict-transport-security:'
curl -sI "$API/healthz" | grep -i '^strict-transport-security:'
curl -sI "$API/api/v1/mountains" | grep -i '^strict-transport-security:'
```

Each matching line is exactly `strict-transport-security: max-age=<seconds>`, once. It does not contain `includeSubDomains` or `preload`. A second line would mean the header was added twice. The web response still carries `x-content-type-options`, `x-frame-options`, `content-security-policy` and `permissions-policy`. An API response still carries `access-control-allow-origin` only for `$WEB` and does not gain `x-content-type-options` from the security middleware. `http://serendipeak.com/` and `http://api.serendipeak.com/healthz` are `301` redirects to HTTPS and do not carry the header. Studio sign-in over HTTPS still sets the `Secure` cookies and still answers a valid form post.

```sh
curl -sI "$MEDIA/<a public rendition key>" | grep -iE '^(HTTP|strict-transport-security|cache-control)'
curl -sI "http://www.serendipeak.com/atlas?x=1" | grep -iE '^(HTTP|location|strict-transport-security)'
curl -sI "https://www.serendipeak.com/atlas?x=1" | grep -iE '^(HTTP|location|strict-transport-security)'
```

The rendition is still `200` with `cache-control: public, max-age=31536000, immutable`. Both `www` responses are Cloudflare's `301` to `https://serendipeak.com/atlas?x=1` ([www redirect](#www-redirect)). The application does not send the redirect. Whether `www` or the media host also sends `Strict-Transport-Security` was not part of the verified application check. If that header is present, it comes from Cloudflare or R2 and stays as it is. Do not add `includeSubDomains` on the apex to cover those hosts.

### Rollback

Set `SECURE_HSTS_SECONDS=0` on production `api` and rebuild production `web` with `SECURE_HSTS_SECONDS=0`. Confirm the HTTPS checks show exactly `max-age=0` on both hosts, still without `includeSubDomains` or `preload`. `api` takes the new value on redeploy; `web` takes it only from the new build.

Keep serving `0` so a browser that comes back drops the policy. A browser that never requests the host again keeps the previous lifetime until it expires. `max-age=0` does nothing over plain HTTP, and it does nothing for a browser that does not see it. Unsetting the variable, redeploying an older image that omits the header, or removing the header in any other way stops sending it and leaves the stored policy in place.

The lifetime production sends is one year (`31536000`). Leave `0` in place at least that long, so a browser that stored the one-year policy and returns only at the end of it still observes the rollback. Then unset the variable and deploy again (`api` redeploy, `web` rebuild). The header disappears. Leave `includeSubDomains` and `preload` off throughout.

### www and the media host

Do not turn on `includeSubDomains` to cover `www` or the media host. On the apex that flag would also apply the apex policy to `api.serendipeak.com` and `media.serendipeak.com` in any browser that had loaded the apex. Each host is pinned on its own, or not at all.

`www.serendipeak.com` redirects as described in [www redirect](#www-redirect). The redirect is not generated by the web service, and the HSTS settings leave that redirect, its proxy status and the DNS records unchanged. The apex policy does not cover `www`, because `includeSubDomains` is off. After a browser follows the redirect it can store a policy for the apex. A plain-HTTP request to `www`, before that redirect, is outside the apex policy. The application does not send HSTS for `www`; a header on the redirect response would be Cloudflare's and was not part of the verified application check.

`media.serendipeak.com` is Cloudflare R2. The application publishes `https` URLs for it and does not set a response header there. Pinning that host would be a change to Cloudflare or to the bucket, which this deployment does not make. Photograph responses keep `Cache-Control: public, max-age=31536000, immutable`.
