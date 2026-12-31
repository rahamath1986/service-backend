const express = require('express');
const { getDb, saveStore, generateId, attachFavorite } = require('../db/store');
const { requireAuth, optionalAuth } = require('../middleware/auth');

const router = express.Router();

// GET /api/favorites
router.get('/favorites', requireAuth, (req, res) => {
  const db = getDb();
  const favIds = Array.isArray(req.user.favorites) ? req.user.favorites : [];
  const props = favIds
    .map((id) => db.properties.find((p) => p._id === id && p.isActive !== false))
    .filter(Boolean)
    .map((p) => ({ ...p, isFavorite: true }));
  res.json({ success: true, data: props });
});

// POST /api/favorites/toggle/:propertyId
router.post('/favorites/toggle/:propertyId', requireAuth, (req, res) => {
  const { propertyId } = req.params;
  if (!Array.isArray(req.user.favorites)) req.user.favorites = [];
  const idx = req.user.favorites.indexOf(propertyId);
  let isFavorite;
  if (idx === -1) {
    req.user.favorites.unshift(propertyId);
    isFavorite = true;
  } else {
    req.user.favorites.splice(idx, 1);
    isFavorite = false;
  }
  saveStore();
  res.json({ success: true, isFavorite });
});

// GET /api/notifications
router.get('/notifications', requireAuth, (req, res) => {
  const db = getDb();
  const list = db.notifications
    .filter((n) => n.userId === req.user._id || n.userId === 'all')
    .sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  res.json({ success: true, data: list });
});

// PATCH /api/notifications/:id/read
router.patch('/notifications/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  const notif = db.notifications.find(
    (n) => n._id === req.params.id && (n.userId === req.user._id || n.userId === 'all')
  );
  if (!notif) {
    return res.status(404).json({ success: false, message: 'Notification not found' });
  }
  notif.isRead = true;
  saveStore();
  res.json({ success: true, data: notif });
});

// POST /api/enquiries
router.post('/enquiries', optionalAuth, (req, res) => {
  const body = req.body || {};
  const buyerName = String(body.buyerName || req.user?.name || '').trim();
  const buyerPhone = String(body.buyerPhone || req.user?.phone || '').trim();
  const message = String(body.message || '').trim();

  if (!buyerName || !buyerPhone || !message) {
    return res.status(400).json({
      success: false,
      message: 'Name, mobile number, and message are required',
    });
  }

  const db = getDb();
  const enquiry = {
    _id: generateId('enq'),
    propertyId: String(body.propertyId || ''),
    propertyTitle: String(body.propertyTitle || ''),
    buyerId: String(body.buyerId || req.user?._id || ''),
    buyerName,
    buyerPhone,
    buyerEmail: String(body.buyerEmail || req.user?.email || '').trim(),
    sellerId: String(body.sellerId || ''),
    message,
    enquiryType: body.enquiryType === 'support' ? 'support' : 'property',
    status: 'new',
    createdAt: new Date().toISOString(),
  };

  db.enquiries.unshift(enquiry);
  saveStore();
  res.status(201).json({ success: true, data: enquiry });
});

// GET /api/settings
router.get('/settings', (_req, res) => {
  const db = getDb();
  res.json({ success: true, data: db.settings });
});

// GET /api/categories & /api/locations (convenience public endpoints)
router.get('/categories', (_req, res) => {
  res.json({ success: true, data: getDb().categories });
});

router.get('/locations', (_req, res) => {
  res.json({ success: true, data: getDb().locations });
});

module.exports = router;
