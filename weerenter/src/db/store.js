const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { ensureSampleImages, buildSeedData } = require('./seed');

const DATA_DIR = path.join(__dirname, '..', '..', 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const UPLOADS_DIR = path.join(__dirname, '..', '..', 'uploads');

let db = null;

function initStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(path.join(UPLOADS_DIR, 'properties'), { recursive: true });
  ensureSampleImages(UPLOADS_DIR);

  if (fs.existsSync(DB_FILE)) {
    try {
      const raw = fs.readFileSync(DB_FILE, 'utf8');
      db = JSON.parse(raw);
      // Ensure required collections exist
      const seed = buildSeedData();
      for (const key of Object.keys(seed)) {
        if (db[key] === undefined) db[key] = seed[key];
      }
      return db;
    } catch (err) {
      console.warn('Could not parse db.json, re-seeding:', err.message);
    }
  }
  db = buildSeedData();
  saveStore();
  return db;
}

function getDb() {
  if (!db) initStore();
  return db;
}

function saveStore() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(db, null, 2), 'utf8');
  fs.renameSync(tmpFile, DB_FILE);
}

function generateId(prefix = 'id') {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return {
    ...safe,
    searchHistory: Array.isArray(safe.searchHistory) ? safe.searchHistory : [],
    recentlyViewed: Array.isArray(safe.recentlyViewed) ? safe.recentlyViewed : [],
  };
}

function attachFavorite(property, user) {
  const favs = user && Array.isArray(user.favorites) ? user.favorites : [];
  return {
    ...property,
    isFavorite: favs.includes(property._id),
  };
}

function addNotification(userId, { title, message, type = 'info' }) {
  if (!userId) return null;
  const store = getDb();
  const notif = {
    _id: generateId('notif'),
    userId,
    title,
    message,
    type,
    isRead: false,
    createdAt: new Date().toISOString(),
  };
  store.notifications.unshift(notif);
  saveStore();
  return notif;
}

module.exports = {
  initStore,
  getDb,
  saveStore,
  generateId,
  sanitizeUser,
  attachFavorite,
  addNotification,
  UPLOADS_DIR,
};
