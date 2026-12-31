const express = require('express');
const { getDb, saveStore, generateId, sanitizeUser, addNotification } = require('../db/store');
const { requireAdmin } = require('../middleware/auth');

const router = express.Router();
router.use(requireAdmin);

// GET /api/admin/dashboard
router.get('/dashboard', (_req, res) => {
  const db = getDb();
  const props = db.properties;
  const users = db.users;
  const enquiries = db.enquiries;

  res.json({
    success: true,
    data: {
      stats: {
        totalProperties: props.length,
        pendingApprovals: props.filter((p) => p.approvalStatus === 'pending').length,
        approvedProperties: props.filter((p) => p.approvalStatus === 'approved').length,
        rejectedProperties: props.filter((p) => p.approvalStatus === 'rejected').length,
        featuredProperties: props.filter((p) => p.isFeatured).length,
        totalUsers: users.length,
        sellers: users.filter((u) => u.role === 'seller').length,
        buyers: users.filter((u) => u.role === 'buyer').length,
        totalEnquiries: enquiries.length,
        newEnquiries: enquiries.filter((e) => e.status === 'new').length,
        openReports: (db.reports || []).filter((r) => r.status === 'open').length,
        totalViews: props.reduce((sum, p) => sum + (p.viewsCount || 0), 0),
      },
      pendingListings: props.filter((p) => p.approvalStatus === 'pending').slice(0, 10),
      recentEnquiries: enquiries.slice(0, 10),
    },
  });
});

// GET /api/admin/properties
router.get('/properties', (req, res) => {
  const db = getDb();
  const { status = 'all', q = '' } = req.query;
  let items = [...db.properties];

  if (status && status !== 'all') {
    items = items.filter((p) => p.approvalStatus === status);
  }
  if (q) {
    const kw = String(q).trim().toLowerCase();
    items = items.filter((p) =>
      [p.title, p.area, p.locality, p.sellerName, p.surveyNumber]
        .join(' ')
        .toLowerCase()
        .includes(kw)
    );
  }

  items.sort((a, b) => new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0));
  res.json({ success: true, total: items.length, data: items });
});

// PATCH /api/admin/properties/:id/approve
router.patch('/properties/:id/approve', (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p._id === req.params.id);
  if (!prop) return res.status(404).json({ success: false, message: 'Property not found' });

  const { surveyNumber, isVerified, isFeatured } = req.body || {};
  prop.approvalStatus = 'approved';
  prop.rejectionReason = '';
  prop.isActive = true;
  if (surveyNumber !== undefined) prop.surveyNumber = String(surveyNumber).trim();
  if (isVerified !== undefined) prop.isVerified = Boolean(isVerified);
  if (isFeatured !== undefined) prop.isFeatured = Boolean(isFeatured);
  prop.updatedAt = new Date().toISOString();
  saveStore();

  addNotification(prop.sellerId, {
    title: 'Property Approved',
    message: `Your listing "${prop.title}" has been approved and is now live${prop.surveyNumber ? ` (Survey # ${prop.surveyNumber})` : ''}.`,
    type: 'approval',
  });

  res.json({ success: true, data: prop });
});

// PATCH /api/admin/properties/:id/reject
router.patch('/properties/:id/reject', (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p._id === req.params.id);
  if (!prop) return res.status(404).json({ success: false, message: 'Property not found' });

  const reason = String(req.body?.rejectionReason || 'Listing did not meet verification guidelines').trim();
  prop.approvalStatus = 'rejected';
  prop.rejectionReason = reason;
  prop.updatedAt = new Date().toISOString();
  saveStore();

  addNotification(prop.sellerId, {
    title: 'Property Needs Changes',
    message: `Your listing "${prop.title}" was rejected: ${reason}`,
    type: 'rejection',
  });

  res.json({ success: true, data: prop });
});

// PATCH /api/admin/properties/:id
router.patch('/properties/:id', (req, res) => {
  const db = getDb();
  const prop = db.properties.find((p) => p._id === req.params.id);
  if (!prop) return res.status(404).json({ success: false, message: 'Property not found' });

  const allowed = ['surveyNumber', 'isFeatured', 'isVerified', 'isActive', 'price', 'title', 'area', 'locality'];
  for (const key of allowed) {
    if (req.body[key] !== undefined) {
      prop[key] = key === 'price' ? Number(req.body[key]) || 0 : req.body[key];
    }
  }
  prop.updatedAt = new Date().toISOString();
  saveStore();
  res.json({ success: true, data: prop });
});

// DELETE /api/admin/properties/:id
router.delete('/properties/:id', (req, res) => {
  const db = getDb();
  const idx = db.properties.findIndex((p) => p._id === req.params.id);
  if (idx === -1) return res.status(404).json({ success: false, message: 'Property not found' });
  db.properties.splice(idx, 1);
  saveStore();
  res.json({ success: true });
});

// GET /api/admin/users
router.get('/users', (_req, res) => {
  const db = getDb();
  res.json({ success: true, data: db.users.map(sanitizeUser) });
});

// PATCH /api/admin/users/:id
router.patch('/users/:id', (req, res) => {
  const db = getDb();
  const user = db.users.find((u) => u._id === req.params.id);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });

  if (req.body.isVerified !== undefined) user.isVerified = Boolean(req.body.isVerified);
  if (['buyer', 'seller', 'admin'].includes(req.body.role)) user.role = req.body.role;
  saveStore();
  res.json({ success: true, data: sanitizeUser(user) });
});

// GET /api/admin/enquiries
router.get('/enquiries', (_req, res) => {
  const db = getDb();
  res.json({ success: true, data: db.enquiries });
});

// PATCH /api/admin/enquiries/:id
router.patch('/enquiries/:id', (req, res) => {
  const db = getDb();
  const enq = db.enquiries.find((e) => e._id === req.params.id);
  if (!enq) return res.status(404).json({ success: false, message: 'Enquiry not found' });

  if (['new', 'contacted', 'resolved'].includes(req.body.status)) {
    enq.status = req.body.status;
  }
  saveStore();
  res.json({ success: true, data: enq });
});

// Categories CRUD
router.get('/categories', (_req, res) => res.json({ success: true, data: getDb().categories }));
router.post('/categories', (req, res) => {
  const { name = '', icon = 'home', group = 'residential' } = req.body || {};
  if (!String(name).trim()) return res.status(400).json({ success: false, message: 'Name is required' });
  const db = getDb();
  const cat = {
    _id: generateId('cat'),
    name: String(name).trim(),
    slug: String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    icon: String(icon || 'home').trim(),
    group: group === 'commercial' ? 'commercial' : 'residential',
  };
  db.categories.push(cat);
  saveStore();
  res.status(201).json({ success: true, data: cat });
});
router.delete('/categories/:id', (req, res) => {
  const db = getDb();
  db.categories = db.categories.filter((c) => c._id !== req.params.id);
  saveStore();
  res.json({ success: true });
});

// Locations CRUD
router.get('/locations', (_req, res) => res.json({ success: true, data: getDb().locations }));
router.post('/locations', (req, res) => {
  const { area = '', locality = '', pincode = '', isPopular = false, latitude = 21.1702, longitude = 72.8311 } = req.body || {};
  if (!String(area).trim()) return res.status(400).json({ success: false, message: 'Area is required' });
  const db = getDb();
  const loc = {
    _id: generateId('loc'),
    city: 'Surat',
    state: 'Gujarat',
    area: String(area).trim(),
    locality: String(locality || area).trim(),
    pincode: String(pincode || '').trim(),
    isPopular: Boolean(isPopular),
    latitude: parseFloat(latitude) || 21.1702,
    longitude: parseFloat(longitude) || 72.8311,
  };
  db.locations.push(loc);
  saveStore();
  res.status(201).json({ success: true, data: loc });
});
router.delete('/locations/:id', (req, res) => {
  const db = getDb();
  db.locations = db.locations.filter((l) => l._id !== req.params.id);
  saveStore();
  res.json({ success: true });
});

// Banners CRUD
router.get('/banners', (_req, res) => res.json({ success: true, data: getDb().banners }));
router.post('/banners', (req, res) => {
  const { title = '', subtitle = '', imageUrl = '/uploads/samples/banner-surat.svg', linkType = 'none', linkValue = '' } = req.body || {};
  if (!String(title).trim()) return res.status(400).json({ success: false, message: 'Title is required' });
  const db = getDb();
  const banner = {
    _id: generateId('ban'),
    title: String(title).trim(),
    subtitle: String(subtitle || '').trim(),
    imageUrl: String(imageUrl || '/uploads/samples/banner-surat.svg').trim(),
    linkType: String(linkType || 'none').trim(),
    linkValue: String(linkValue || '').trim(),
  };
  db.banners.push(banner);
  saveStore();
  res.status(201).json({ success: true, data: banner });
});
router.delete('/banners/:id', (req, res) => {
  const db = getDb();
  db.banners = db.banners.filter((b) => b._id !== req.params.id);
  saveStore();
  res.json({ success: true });
});

// Reports moderation
router.get('/reports', (_req, res) => {
  res.json({ success: true, data: getDb().reports || [] });
});
router.patch('/reports/:id', (req, res) => {
  const db = getDb();
  const rep = (db.reports || []).find((r) => r._id === req.params.id);
  if (!rep) return res.status(404).json({ success: false, message: 'Report not found' });
  if (['open', 'dismissed', 'actioned'].includes(req.body.status)) {
    rep.status = req.body.status;
  }
  if (req.body.deactivateProperty) {
    const prop = db.properties.find((p) => p._id === rep.propertyId);
    if (prop) {
      prop.isActive = false;
      prop.updatedAt = new Date().toISOString();
    }
    rep.status = 'actioned';
  }
  saveStore();
  res.json({ success: true, data: rep });
});

// PUT /api/admin/settings
router.put('/settings', (req, res) => {
  const db = getDb();
  const fields = ['appName', 'defaultCity', 'supportPhone', 'supportEmail', 'supportWhatsapp', 'aboutUs', 'privacyPolicy', 'termsConditions'];
  for (const f of fields) {
    if (req.body[f] !== undefined) db.settings[f] = String(req.body[f]);
  }
  saveStore();
  res.json({ success: true, data: db.settings });
});

module.exports = router;
