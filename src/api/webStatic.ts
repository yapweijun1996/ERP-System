import express from 'express';
import path from 'node:path';

export function createWebRouter(dist: string) {
  const router = express.Router();
  const assets = express.static(dist, {
    index: false,
    redirect: false,
    setHeaders(res, file) {
      const name = path.basename(file);
      if (/\.(?:html|webmanifest)$/i.test(name) || name === 'sw.js') {
        res.setHeader('Cache-Control', 'no-cache');
      } else if (/-[A-Za-z0-9_-]{8}\.(?:css|js)$/.test(name) && /[A-Z0-9]/.test(name.slice(-11, -3))) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else {
        res.setHeader('Cache-Control', 'public, max-age=300');
      }
    },
  });
  router.use((req, res, next) => {
    if (/^\/(?:api|health)(?:\/|$)/i.test(req.path)) {
      next();
      return;
    }
    assets(req, res, next);
  });
  router.use((req, res, next) => {
    if (!['GET', 'HEAD'].includes(req.method) || !req.accepts('html')
      || /^\/(?:api|health|assets|icons)(?:\/|$)/i.test(req.path) || path.extname(req.path)) {
      next();
      return;
    }
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(dist, 'index.html'));
  });
  return router;
}
