# Hosting ERP on Pomelo Cloud Run

This guide records the legacy static Pomelo build, which stores ERP data in the
browser with PGlite and IndexedDB. For the current API-mode satellite image and
company database routing, use [Pomelo satellite deployment](POMELO-TENANT-DB.md).

| Component | Configuration |
| --- | --- |
| Cloud Run | Service `erp`, project `pomelo-stem`, region `asia-southeast1` |
| Image | The root Dockerfile builds the demo for `/`. Node 22 serves it as the non-root `node` user on port 8080 |
| Framing | CSP allows the same origin and `https://os.pomelostem.com` |
| Caching | Hashed Vite files under `/assets/bundled/` are immutable for one year. The HTML, service worker, manifest and classic scripts revalidate |
| Release identification | `/release.txt` contains the build's source revision |
| Health | `GET /healthz` returns `200 OK` |

## Local verification

Run these commands from the repository root with Node 22.

```sh
npm ci
npm ci --prefix web
npm --prefix web run build:demo -- --base / --assetsDir assets/bundled
node hosting/server.mjs
```

Open `http://localhost:8080/`. Extensionless routes serve the SPA. Missing assets
return 404, so an incorrect WASM or data URL cannot return the HTML shell. The
service worker registers at scope `/`. Chrome DevTools shows its status under
Application → Service Workers. The [integration guide](POMELO-INTEGRATION.md)
describes localhost mock sign-in and the production sign-in gate.

## Deploy

Push the candidate to a new `release/erp-static-*` branch. This runs CI
without publishing Pages. Run the repository gates, including CI on the
intended source and
`node --test tests/e2e/hosting.test.mjs`. Use the Mac mini Colima builder
for linux/amd64. Never submit a source build. Use the existing registry
and deploy by digest with a zero-traffic candidate and unique tag.
Keep the existing IAM, runtime configuration and domain unchanged.

For a server-only rollout, record the immutable source of both layers.
Use the verified serving image digest as the base, replace only
`/app/hosting/server.mjs` and `/app/public/release.txt`, and stamp the
revision that supplied the server. Do not rebuild the Demo bundle for
this path. Compare all public paths and hashes except the release marker.
Rehearse the previous image, the replacement and rollback without network
access. Check fresh and retained browser data, conditional GET and HEAD,
the root worker, embedding policy, health and the exact release marker.

Before promotion, verify that the serving revision still owns 100 percent
of traffic and the candidate resolves to the tested digest. Promote by
explicit revision name. Repeat the public checks. If acceptance fails
while the candidate owns traffic, restore the previous named revision and
verify its marker and health. Never switch over another release.

The GitHub Pages workflow continues to publish the separate Pages demo.
The existing `web/Dockerfile` and Compose deployments keep their current
build and hosting paths.

## Prior lessons checked

- Searched: "ERP-System erp Cloud Run release hosting/server.mjs Mac mini Colima static Demo rollback deployment" without a project filter. Early Demo notes describe local PGlite builds. Verify the current running image and static server against Git instead of assuming it is an API image.
- Searched: "ERP-System erp Cloud Run release hosting/server.mjs Mac mini Colima static Demo rollback deployment" in the Skill Registry. The platform release procedure reinforces immutable identity, isolated testing and a named rollback. There is no domain migration in this release.
