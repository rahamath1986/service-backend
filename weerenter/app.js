const path = require('path');
const express = require('express');
const { initStore, UPLOADS_DIR } = require('./src/db/store');
const authRoutes = require('./src/routes/auth');
const propertyRoutes = require('./src/routes/properties');
const miscRoutes = require('./src/routes/misc');
const adminRoutes = require('./src/routes/admin');

function createWeerenterRouter(options = {}) {
  initStore();
  const basePath = options.basePath || '';
  const router = express.Router();
  const publicDir = path.join(__dirname, 'public');

  // CORS headers for Flutter web & cross-origin clients
  router.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Methods', 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS');
    res.header('Access-Control-Allow-Headers', 'Origin, X-Requested-With, Content-Type, Accept, Authorization');
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Health check
  router.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'WeeRenter Surat API',
      status: 'ok',
      basePath: basePath || '/',
      timestamp: new Date().toISOString(),
    });
  });

  // Static uploads
  router.use('/uploads', express.static(UPLOADS_DIR));

  // REST API routes
  router.use('/api/auth', authRoutes);
  router.use('/api/properties', propertyRoutes);
  router.use('/api/admin', adminRoutes);
  router.use('/api', miscRoutes);

  // Public Website & Admin Panel static assets
  router.use(express.static(publicDir));
  router.use('/admin', express.static(publicDir));

  // Clean route for /admin (compatible with Express 4 & 5)
  router.get(/^\/admin(\/.*)?$/, (_req, res) => {
    res.sendFile(path.join(publicDir, 'admin.html'));
  });

  // Public website root (redirect /weerenter -> /weerenter/ so relative assets resolve)
  router.get('/', (req, res) => {
    if (req.baseUrl && !req.originalUrl.split('?')[0].endsWith('/')) {
      return res.redirect(301, `${req.baseUrl}/`);
    }
    res.sendFile(path.join(publicDir, 'index.html'));
  });

  return router;
}

module.exports = { createWeerenterRouter };
