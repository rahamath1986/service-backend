const express = require('express');
const { hashPassword, verifyPassword } = require('../utils/password');
const { getDb, saveStore, generateId, sanitizeUser, attachFavorite } = require('../db/store');
const { signToken, requireAuth } = require('../middleware/auth');

const router = express.Router();

// POST /api/auth/register
router.post('/register', (req, res) => {
  const {
    name = '',
    email = '',
    phone = '',
    password = '',
    role = 'buyer',
    city = 'Surat',
    area = 'Vesu',
    companyName = '',
    reraNumber = '',
  } = req.body || {};

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanPhone = String(phone).trim();
  const cleanName = String(name).trim();

  if (!cleanName || (!cleanEmail && !cleanPhone) || !password) {
    return res.status(400).json({
      success: false,
      message: 'Name, email or phone, and password are required',
    });
  }

  const db = getDb();
  const exists = db.users.find(
    (u) =>
      (cleanEmail && u.email.toLowerCase() === cleanEmail) ||
      (cleanPhone && u.phone === cleanPhone)
  );
  if (exists) {
    return res.status(409).json({
      success: false,
      message: 'An account with this email or mobile number already exists',
    });
  }

  const safeRole = role === 'seller' ? 'seller' : 'buyer';
  const user = {
    _id: generateId('usr'),
    name: cleanName,
    email: cleanEmail,
    phone: cleanPhone,
    passwordHash: hashPassword(String(password)),
    role: safeRole,
    city: String(city || 'Surat').trim(),
    area: String(area || 'Vesu').trim(),
    companyName: String(companyName || '').trim(),
    reraNumber: String(reraNumber || '').trim(),
    isVerified: true,
    searchHistory: [],
    recentlyViewed: [],
    favorites: [],
    createdAt: new Date().toISOString(),
  };

  db.users.push(user);
  saveStore();

  const token = signToken(user);
  res.status(201).json({ success: true, token, user: sanitizeUser(user) });
});

// POST /api/auth/login
router.post('/login', (req, res) => {
  const { identifier = '', email = '', phone = '', password = '', role = 'any' } = req.body || {};
  const idVal = String(identifier || email || phone).trim().toLowerCase();

  if (!idVal || !password) {
    return res.status(400).json({
      success: false,
      message: 'Email/phone and password are required',
    });
  }

  const db = getDb();
  const user = db.users.find(
    (u) =>
      (u.email && u.email.toLowerCase() === idVal) ||
      (u.phone && u.phone.toLowerCase() === idVal)
  );

  if (!user || !verifyPassword(String(password), user.passwordHash)) {
    return res.status(401).json({
      success: false,
      message: 'Invalid email/phone or password',
    });
  }

  if (role && role !== 'any' && user.role !== role && user.role !== 'admin') {
    return res.status(403).json({
      success: false,
      message: `Account is registered as ${user.role}, not ${role}`,
    });
  }

  const token = signToken(user);
  res.json({ success: true, token, user: sanitizeUser(user) });
});

// POST /api/auth/otp/send
router.post('/otp/send', (req, res) => {
  const { phone = '', purpose = 'login' } = req.body || {};
  const cleanPhone = String(phone).trim();
  if (!cleanPhone) {
    return res.status(400).json({ success: false, message: 'Mobile number is required' });
  }

  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const db = getDb();
  db.otps[cleanPhone] = {
    otp,
    purpose,
    expiresAt: Date.now() + 10 * 60 * 1000,
  };
  saveStore();

  res.json({
    success: true,
    message: `OTP sent to ${cleanPhone}`,
    devOtp: otp,
  });
});

// POST /api/auth/otp/verify
router.post('/otp/verify', (req, res) => {
  const { phone = '', otp = '', role = 'buyer' } = req.body || {};
  const cleanPhone = String(phone).trim();
  const cleanOtp = String(otp).trim();

  if (!cleanPhone || !cleanOtp) {
    return res.status(400).json({ success: false, message: 'Phone and OTP are required' });
  }

  const db = getDb();
  const record = db.otps[cleanPhone];
  if (!record || record.otp !== cleanOtp || Date.now() > record.expiresAt) {
    return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
  }

  delete db.otps[cleanPhone];

  let user = db.users.find((u) => u.phone === cleanPhone);
  if (!user) {
    user = {
      _id: generateId('usr'),
      name: `User ${cleanPhone.slice(-4)}`,
      email: '',
      phone: cleanPhone,
      passwordHash: hashPassword(generateId('pwd')),
      role: role === 'seller' ? 'seller' : 'buyer',
      city: 'Surat',
      area: 'Vesu',
      companyName: '',
      reraNumber: '',
      isVerified: true,
      searchHistory: [],
      recentlyViewed: [],
      favorites: [],
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
  }
  saveStore();

  const token = signToken(user);
  res.json({ success: true, token, user: sanitizeUser(user) });
});

// POST /api/auth/forgot-password
router.post('/forgot-password', (req, res) => {
  const { phone = '', otp = '', newPassword = '' } = req.body || {};
  const cleanPhone = String(phone).trim();
  const cleanOtp = String(otp).trim();

  if (!cleanPhone || !cleanOtp || !newPassword) {
    return res.status(400).json({
      success: false,
      message: 'Phone, OTP, and new password are required',
    });
  }

  const db = getDb();
  const record = db.otps[cleanPhone];
  if (!record || record.otp !== cleanOtp || Date.now() > record.expiresAt) {
    return res.status(400).json({ success: false, message: 'Invalid or expired OTP' });
  }

  const user = db.users.find((u) => u.phone === cleanPhone);
  if (!user) {
    return res.status(404).json({ success: false, message: 'No user found with this mobile number' });
  }

  user.passwordHash = hashPassword(String(newPassword));
  delete db.otps[cleanPhone];
  saveStore();

  res.json({ success: true, message: 'Password updated successfully' });
});

// GET /api/auth/profile
router.get('/profile', requireAuth, (req, res) => {
  res.json({ success: true, user: sanitizeUser(req.user) });
});

// PUT /api/auth/profile
router.put('/profile', requireAuth, (req, res) => {
  const { name, area, companyName, reraNumber, role } = req.body || {};
  const user = req.user;

  if (name !== undefined && String(name).trim()) user.name = String(name).trim();
  if (area !== undefined) user.area = String(area).trim();
  if (companyName !== undefined) user.companyName = String(companyName).trim();
  if (reraNumber !== undefined) user.reraNumber = String(reraNumber).trim();
  if (role && (role === 'buyer' || role === 'seller') && user.role !== 'admin') {
    user.role = role;
  }

  saveStore();
  res.json({ success: true, user: sanitizeUser(user) });
});

// POST /api/auth/search-history
router.post('/search-history', requireAuth, (req, res) => {
  const query = String(req.body?.query || '').trim();
  if (!query) {
    return res.json({ success: true, searchHistory: req.user.searchHistory || [] });
  }
  const hist = Array.isArray(req.user.searchHistory) ? req.user.searchHistory : [];
  req.user.searchHistory = [query, ...hist.filter((q) => q.toLowerCase() !== query.toLowerCase())].slice(0, 15);
  saveStore();
  res.json({ success: true, searchHistory: req.user.searchHistory });
});

// DELETE /api/auth/search-history
router.delete('/search-history', requireAuth, (req, res) => {
  req.user.searchHistory = [];
  saveStore();
  res.json({ success: true, searchHistory: [] });
});

// POST /api/auth/recently-viewed/:propertyId
router.post('/recently-viewed/:propertyId', requireAuth, (req, res) => {
  const { propertyId } = req.params;
  const list = Array.isArray(req.user.recentlyViewed) ? req.user.recentlyViewed : [];
  req.user.recentlyViewed = [propertyId, ...list.filter((id) => id !== propertyId)].slice(0, 20);
  saveStore();
  res.json({ success: true });
});

// GET /api/auth/recently-viewed
router.get('/recently-viewed', requireAuth, (req, res) => {
  const db = getDb();
  const ids = Array.isArray(req.user.recentlyViewed) ? req.user.recentlyViewed : [];
  const props = ids
    .map((id) => db.properties.find((p) => p._id === id && p.isActive !== false))
    .filter(Boolean)
    .map((p) => attachFavorite(p, req.user));
  res.json({ success: true, data: props });
});

module.exports = router;
