const express = require('express');
const path = require('path');
const multer = require('multer');
const { getDb, saveStore, generateId, attachFavorite, UPLOADS_DIR } = require('../db/store');
const { optionalAuth, requireAuth } = require('../middleware/auth');

const router = express.Router();

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, path.join(UPLOADS_DIR, 'properties')),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '.jpg') || '.jpg';
    cb(null, `prop_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024, files: 10 },
});

function parseExistingImages(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        return Array.isArray(parsed) ? parsed.map(String).filter(Boolean) : [];
      } catch {
        return [trimmed];
      }
    }
    return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

// GET /api/properties/home
router.get('/home', optionalAuth, (req, res) => {
  const db = getDb();
  const areaFilter = String(req.query.area || '').trim().toLowerCase();

  let approved = db.properties.filter(
    (p) => p.approvalStatus === 'approved' && p.isActive !== false
  );
  if (areaFilter) {
    approved = approved.filter(
      (p) =>
        p.area.toLowerCase() === areaFilter ||
        p.locality.toLowerCase().includes(areaFilter)
    );
  }

  const sortedLatest = [...approved].sort(
    (a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0)
  );
  const featured = sortedLatest.filter((p) => p.isFeatured);

  res.json({
    success: true,
    data: {
      banners: db.banners,
      categories: db.categories,
      popularLocations: db.locations.filter((l) => l.isPopular),
      allLocations: db.locations,
      featuredProperties: (featured.length > 0 ? featured : sortedLatest.slice(0, 4)).map((p) =>
        attachFavorite(p, req.user)
      ),
      latestProperties: sortedLatest.slice(0, 20).map((p) => attachFavorite(p, req.user)),
    },
  });
});

// GET /api/properties/my-listings
router.get('/my-listings', requireAuth, (req, res) => {
  const db = getDb();
  const mine = db.properties
    .filter((p) => p.sellerId === req.user._id)
    .sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0))
    .map((p) => attachFavorite(p, req.user));

  res.json({ success: true, data: mine });
});

// GET /api/properties (search & filters)
router.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const {
    q = '',
    area = '',
    locality = '',
    categoryId = '',
    categoryGroup = '',
    listingType = '',
    minPrice = '',
    maxPrice = '',
    bhk = '',
    bathrooms = '',
    minSize = '',
    maxSize = '',
    furnishing = '',
    surveyNumber = '',
    verifiedOnly = '',
    sort = 'latest',
    limit = '50',
    page = '1',
  } = req.query;

  let items = db.properties.filter(
    (p) => p.approvalStatus === 'approved' && p.isActive !== false
  );

  const keyword = String(q).trim().toLowerCase();
  if (keyword) {
    items = items.filter((p) =>
      [p.title, p.description, p.area, p.locality, p.address, p.categoryName, p.surveyNumber]
        .join(' ')
        .toLowerCase()
        .includes(keyword)
    );
  }
  if (area) {
    const a = String(area).trim().toLowerCase();
    items = items.filter((p) => p.area.toLowerCase() === a);
  }
  if (locality) {
    const loc = String(locality).trim().toLowerCase();
    items = items.filter((p) => p.locality.toLowerCase().includes(loc));
  }
  if (categoryId) {
    items = items.filter((p) => p.categoryId === String(categoryId));
  }
  if (categoryGroup) {
    items = items.filter((p) => p.categoryGroup === String(categoryGroup));
  }
  if (listingType) {
    items = items.filter((p) => p.listingType === String(listingType));
  }
  if (minPrice !== '' && !Number.isNaN(Number(minPrice))) {
    items = items.filter((p) => Number(p.price) >= Number(minPrice));
  }
  if (maxPrice !== '' && !Number.isNaN(Number(maxPrice))) {
    items = items.filter((p) => Number(p.price) <= Number(maxPrice));
  }
  if (bhk !== '' && !Number.isNaN(Number(bhk))) {
    items = items.filter((p) => Number(p.bhk) >= Number(bhk));
  }
  if (bathrooms !== '' && !Number.isNaN(Number(bathrooms))) {
    items = items.filter((p) => Number(p.bathrooms) >= Number(bathrooms));
  }
  if (minSize !== '' && !Number.isNaN(Number(minSize))) {
    items = items.filter((p) => Number(p.sizeSqFt) >= Number(minSize));
  }
  if (maxSize !== '' && !Number.isNaN(Number(maxSize))) {
    items = items.filter((p) => Number(p.sizeSqFt) <= Number(maxSize));
  }
  if (furnishing) {
    items = items.filter((p) => p.furnishing === String(furnishing));
  }
  if (surveyNumber) {
    const sn = String(surveyNumber).trim().toLowerCase();
    items = items.filter((p) => (p.surveyNumber || '').toLowerCase().includes(sn));
  }
  if (String(verifiedOnly).toLowerCase() === 'true') {
    items = items.filter((p) => p.isVerified === true);
  }

  // Sorting
  if (sort === 'price_asc' || sort === 'price_low') {
    items.sort((a, b) => Number(a.price) - Number(b.price));
  } else if (sort === 'price_desc' || sort === 'price_high') {
    items.sort((a, b) => Number(b.price) - Number(a.price));
  } else if (sort === 'size_desc') {
    items.sort((a, b) => Number(b.sizeSqFt) - Number(a.sizeSqFt));
  } else if (sort === 'popular') {
    items.sort((a, b) => Number(b.viewsCount || 0) - Number(a.viewsCount || 0));
  } else {
    items.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  }

  const total = items.length;
  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));
  const paged = items.slice((pageNum - 1) * limitNum, pageNum * limitNum);

  res.json({
    success: true,
    total,
    page: pageNum,
    limit: limitNum,
    data: paged.map((p) => attachFavorite(p, req.user)),
  });
});

// GET /api/properties/:id
router.get('/:id', optionalAuth, (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p._id === req.params.id);
  if (!prop) {
    return res.status(404).json({ success: false, message: 'Property not found' });
  }
  prop.viewsCount = (prop.viewsCount || 0) + 1;
  saveStore();
  res.json({ success: true, data: attachFavorite(prop, req.user) });
});

// POST /api/properties
router.post('/', requireAuth, upload.array('images', 10), (req, res) => {
  const db = getDb();
  const body = req.body || {};

  if (!body.title || !body.price) {
    return res.status(400).json({ success: false, message: 'Title and price are required' });
  }

  const cat = db.categories.find((c) => c._id === body.categoryId) || db.categories[0];
  const lat = parseFloat(body.latitude) || 21.1702;
  const lng = parseFloat(body.longitude) || 72.8311;

  const uploadedUrls = (req.files || []).map((f) => `/uploads/properties/${f.filename}`);
  const images = uploadedUrls.length > 0 ? uploadedUrls : ['/uploads/samples/vesu-villa.svg'];

  const now = new Date().toISOString();
  const isAdmin = req.user.role === 'admin';
  const prop = {
    _id: generateId('prop'),
    title: String(body.title).trim(),
    description: String(body.description || '').trim(),
    categoryId: cat ? cat._id : '',
    categoryName: cat ? cat.name : 'Property',
    categoryGroup: cat ? cat.group : 'residential',
    listingType: body.listingType === 'rent' ? 'rent' : 'buy',
    price: Number(body.price) || 0,
    address: String(body.address || '').trim(),
    city: String(body.city || 'Surat').trim(),
    area: String(body.area || 'Vesu').trim(),
    locality: String(body.locality || '').trim(),
    surveyNumber: String(body.surveyNumber || '').trim(),
    sizeSqFt: parseInt(body.sizeSqFt, 10) || 0,
    bhk: parseInt(body.bhk, 10) || 0,
    bathrooms: parseInt(body.bathrooms, 10) || 0,
    floorDetails: String(body.floorDetails || '').trim(),
    furnishing: String(body.furnishing || 'unfurnished').trim(),
    images,
    latitude: lat,
    longitude: lng,
    googleMapsUrl: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`,
    sellerId: req.user._id,
    sellerName: req.user.name || 'Verified Owner',
    sellerPhone: req.user.phone || '',
    sellerWhatsapp: req.user.phone ? (req.user.phone.startsWith('91') ? req.user.phone : `91${req.user.phone}`) : '',
    approvalStatus: isAdmin ? 'approved' : 'pending',
    rejectionReason: '',
    isActive: true,
    isFeatured: isAdmin && body.isFeatured === 'true',
    isVerified: isAdmin && body.isVerified === 'true',
    viewsCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  db.properties.unshift(prop);
  saveStore();
  res.status(201).json({ success: true, data: attachFavorite(prop, req.user) });
});

// PUT /api/properties/:id
router.put('/:id', requireAuth, upload.array('images', 10), (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p._id === req.params.id);
  if (!prop) {
    return res.status(404).json({ success: false, message: 'Property not found' });
  }
  if (prop.sellerId !== req.user._id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized to edit this property' });
  }

  const body = req.body || {};
  if (body.title !== undefined) prop.title = String(body.title).trim();
  if (body.description !== undefined) prop.description = String(body.description).trim();
  if (body.categoryId !== undefined) {
    const cat = db.categories.find((c) => c._id === body.categoryId);
    if (cat) {
      prop.categoryId = cat._id;
      prop.categoryName = cat.name;
      prop.categoryGroup = cat.group;
    }
  }
  if (body.listingType !== undefined) prop.listingType = body.listingType === 'rent' ? 'rent' : 'buy';
  if (body.price !== undefined) prop.price = Number(body.price) || 0;
  if (body.address !== undefined) prop.address = String(body.address).trim();
  if (body.area !== undefined) prop.area = String(body.area).trim();
  if (body.locality !== undefined) prop.locality = String(body.locality).trim();
  if (body.surveyNumber !== undefined) prop.surveyNumber = String(body.surveyNumber).trim();
  if (body.sizeSqFt !== undefined) prop.sizeSqFt = parseInt(body.sizeSqFt, 10) || 0;
  if (body.bhk !== undefined) prop.bhk = parseInt(body.bhk, 10) || 0;
  if (body.bathrooms !== undefined) prop.bathrooms = parseInt(body.bathrooms, 10) || 0;
  if (body.floorDetails !== undefined) prop.floorDetails = String(body.floorDetails).trim();
  if (body.furnishing !== undefined) prop.furnishing = String(body.furnishing).trim();

  if (body.latitude !== undefined || body.longitude !== undefined) {
    prop.latitude = parseFloat(body.latitude) || prop.latitude;
    prop.longitude = parseFloat(body.longitude) || prop.longitude;
    prop.googleMapsUrl = `https://www.google.com/maps/search/?api=1&query=${prop.latitude},${prop.longitude}`;
  }

  const uploadedUrls = (req.files || []).map((f) => `/uploads/properties/${f.filename}`);
  if (body.existingImages !== undefined || uploadedUrls.length > 0) {
    const existing = parseExistingImages(body.existingImages);
    const merged = [...existing, ...uploadedUrls];
    if (merged.length > 0) prop.images = merged;
  }

  prop.updatedAt = new Date().toISOString();
  saveStore();
  res.json({ success: true, data: attachFavorite(prop, req.user) });
});

// DELETE /api/properties/:id
router.delete('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const idx = db.properties.findIndex((p) => p._id === req.params.id);
  if (idx === -1) {
    return res.status(404).json({ success: false, message: 'Property not found' });
  }
  if (db.properties[idx].sellerId !== req.user._id && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Not authorized to delete this property' });
  }
  db.properties.splice(idx, 1);
  saveStore();
  res.json({ success: true, message: 'Property deleted' });
});

module.exports = router;
