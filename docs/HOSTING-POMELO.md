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

Run from an authorized workstation with Google Cloud access. Stamp the build
from a clean checkout so `/release.txt` identifies the source used by Cloud Build.

```sh
git rev-parse --short HEAD > hosting/release.txt
P=pomelo-stem
gcloud run deploy erp --project "$P" --region asia-southeast1 --source . \
  --allow-unauthenticated --port 8080 --cpu 1 --memory 512Mi --min-instances 0 --max-instances 3 \
  --service-account "site-runtime@$P.iam.gserviceaccount.com" \
  --build-service-account "projects/$P/serviceAccounts/site-builder@$P.iam.gserviceaccount.com" --quiet
```

Map `erp.pomelostem.com` to service `erp` and apply the DNS records returned by
Cloud Run when configuring the custom domain. After deployment, check
`/healthz`, `/release.txt`, the root service worker and embedding from Pomelo OS.

The GitHub Pages workflow continues to publish the separate Pages demo.
The existing `web/Dockerfile` and Compose deployments keep their current build and
hosting paths.
