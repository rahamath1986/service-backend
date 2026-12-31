const jwt = require('jsonwebtoken');
const { getDb } = require('../db/store');

const JWT_SECRET = process.env.JWT_SECRET || 'weerenter-surat-dev-secret-key';

function signToken(user) {
  return jwt.sign(
    { sub: user._id, role: user.role, email: user.email },
    JWT_SECRET,
    { expiresIn: '30d' }
  );
}

function extractUserFromRequest(req) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const token = authHeader.slice(7).trim();
  if (!token) return null;
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const db = getDb();
    return db.users.find((u) => u._id === payload.sub) || null;
  } catch {
    return null;
  }
}

function optionalAuth(req, _res, next) {
  req.user = extractUserFromRequest(req);
  next();
}

function requireAuth(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Authentication required' });
  }
  req.user = user;
  next();
}

function requireAdmin(req, res, next) {
  const user = extractUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ success: false, message: 'Admin authentication required' });
  }
  if (user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Admin access required' });
  }
  req.user = user;
  next();
}

module.exports = { signToken, optionalAuth, requireAuth, requireAdmin };
