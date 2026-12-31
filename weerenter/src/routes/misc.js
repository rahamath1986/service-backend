const express = require('express');
const { getDb, saveStore, generateId, attachFavorite, addNotification } = require('../db/store');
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

// GET /api/sellers/:sellerId (Public Seller Profile + their active listings)
router.get('/sellers/:sellerId', optionalAuth, (req, res) => {
  const db = getDb();
  const seller = db.users.find((u) => u._id === req.params.sellerId);
  if (!seller) {
    return res.status(404).json({ success: false, message: 'Seller not found' });
  }
  const listings = db.properties
    .filter((p) => p.sellerId === seller._id && p.approvalStatus === 'approved' && p.isActive !== false)
    .map((p) => attachFavorite(p, req.user));

  res.json({
    success: true,
    data: {
      seller: {
        _id: seller._id,
        name: seller.name,
        phone: seller.phone,
        city: seller.city,
        area: seller.area,
        companyName: seller.companyName || '',
        reraNumber: seller.reraNumber || '',
        isVerified: seller.isVerified === true,
        createdAt: seller.createdAt,
      },
      listings,
    },
  });
});

// GET /api/chats (User's chat conversations grouped by property + other user)
router.get('/chats', requireAuth, (req, res) => {
  const db = getDb();
  const myId = req.user._id;
  const mine = (db.chats || []).filter((c) => c.senderId === myId || c.receiverId === myId);
  const threadsMap = new Map();

  for (const msg of mine) {
    const otherId = msg.senderId === myId ? msg.receiverId : msg.senderId;
    const otherName = msg.senderId === myId ? msg.receiverName : msg.senderName;
    const key = `${msg.propertyId}__${otherId}`;
    if (!threadsMap.has(key)) {
      threadsMap.set(key, {
        propertyId: msg.propertyId,
        propertyTitle: msg.propertyTitle,
        otherUserId: otherId,
        otherUserName: otherName,
        lastMessage: msg.message,
        lastOfferAmount: msg.offerAmount || null,
        updatedAt: msg.createdAt,
        messages: [],
      });
    }
    const t = threadsMap.get(key);
    t.messages.push(msg);
    if (new Date(msg.createdAt) >= new Date(t.updatedAt)) {
      t.lastMessage = msg.message;
      t.lastOfferAmount = msg.offerAmount || t.lastOfferAmount;
      t.updatedAt = msg.createdAt;
    }
  }

  const threads = Array.from(threadsMap.values()).sort(
    (a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)
  );
  res.json({ success: true, data: threads });
});

// POST /api/chats/send (Send chat message or make an offer)
router.post('/chats/send', requireAuth, (req, res) => {
  const { propertyId = '', receiverId = '', message = '', offerAmount = null } = req.body || {};
  const cleanMsg = String(message).trim();
  if (!propertyId || !cleanMsg) {
    return res.status(400).json({ success: false, message: 'Property and message are required' });
  }

  const db = getDb();
  if (!Array.isArray(db.chats)) db.chats = [];
  const prop = db.properties.find((p) => p._id === propertyId);
  const targetId = receiverId || prop?.sellerId || '';
  if (!targetId) {
    return res.status(400).json({ success: false, message: 'Recipient not found' });
  }
  const receiver = db.users.find((u) => u._id === targetId);

  const chat = {
    _id: generateId('chat'),
    propertyId,
    propertyTitle: prop ? prop.title : 'Property Listing',
    senderId: req.user._id,
    senderName: req.user.name || 'User',
    receiverId: targetId,
    receiverName: receiver ? receiver.name : prop?.sellerName || 'Owner',
    message: cleanMsg,
    offerAmount: offerAmount ? Number(offerAmount) : null,
    createdAt: new Date().toISOString(),
  };

  db.chats.push(chat);
  saveStore();

  addNotification(targetId, {
    title: offerAmount ? `New Offer from ${chat.senderName}` : `New Message from ${chat.senderName}`,
    message: `${chat.propertyTitle}: "${cleanMsg}"`,
    type: 'info',
  });

  res.status(201).json({ success: true, data: chat });
});

// POST /api/reports (OLX-style "Report this ad")
router.post('/reports', optionalAuth, (req, res) => {
  const { propertyId = '', reason = '', details = '', reporterName = '', reporterPhone = '' } = req.body || {};
  if (!propertyId || !String(reason).trim()) {
    return res.status(400).json({ success: false, message: 'Property ID and reason are required' });
  }

  const db = getDb();
  if (!Array.isArray(db.reports)) db.reports = [];
  const prop = db.properties.find((p) => p._id === propertyId);
  const report = {
    _id: generateId('rep'),
    propertyId,
    propertyTitle: prop ? prop.title : 'Unknown Property',
    reporterName: String(reporterName || req.user?.name || 'Anonymous Visitor').trim(),
    reporterPhone: String(reporterPhone || req.user?.phone || '').trim(),
    reason: String(reason).trim(),
    details: String(details || '').trim(),
    status: 'open',
    createdAt: new Date().toISOString(),
  };
  db.reports.unshift(report);
  saveStore();
  res.status(201).json({ success: true, data: report });
});

module.exports = router;
