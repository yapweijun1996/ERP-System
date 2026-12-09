# Hosting: erp.pomelostem.com

ERP is Pomelo satellite app `erp`, served by Cloud Run service `erp` in project `pomelo-stem`, region `asia-southeast1`.

```sh
git rev-parse --short HEAD > hosting/release.txt
P=pomelo-stem
gcloud run deploy erp --project $P --region asia-southeast1 --source . \
  --allow-unauthenticated --port 8080 --cpu 1 --memory 512Mi --min-instances 0 --max-instances 3 \
  --service-account site-runtime@$P.iam.gserviceaccount.com \
  --build-service-account projects/$P/serviceAccounts/site-builder@$P.iam.gserviceaccount.com --quiet
```

`hosting/server.mjs` provides SPA fallback, PGlite wasm MIME, OS-only framing, and cache policy. No GitHub Actions deployment is introduced.
