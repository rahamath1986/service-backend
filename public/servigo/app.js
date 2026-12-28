const API_BASE = "/api/v1/admin";
let token = localStorage.getItem("servigo_admin_token") || "";
let adminUser = JSON.parse(localStorage.getItem("servigo_admin_user") || "null");
let currentTab = "dashboard";

const el = (id) => document.getElementById(id);

function showToast(msg) {
  const t = el("toast");
  t.textContent = msg;
  t.classList.remove("hidden");
  setTimeout(() => t.classList.add("hidden"), 3200);
}

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function api(path, options = {}) {
  const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
  if (token) headers["Authorization"] = `Bearer ${token}`;

  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const json = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    logout();
    throw new Error(json.message || "Session expired");
  }
  if (!res.ok) {
    throw new Error(json.message || "Request failed");
  }
  return json.data !== undefined ? json.data : json;
}

function openModal(title, html) {
  el("modal-title").textContent = title;
  el("modal-body").innerHTML = html;
  el("modal-backdrop").classList.remove("hidden");
}

function closeModal() {
  el("modal-backdrop").classList.add("hidden");
}

function statusBadge(status) {
  const s = String(status || "").toUpperCase();
  const map = {
    COMPLETED: "badge-green",
    VERIFIED: "badge-green",
    PROCESSED: "badge-green",
    RESOLVED: "badge-green",
    CLOSED: "badge-gray",
    PENDING: "badge-yellow",
    REQUESTED: "badge-yellow",
    OPEN: "badge-yellow",
    IN_PROGRESS: "badge-blue",
    ACCEPTED: "badge-blue",
    EN_ROUTE: "badge-blue",
    ARRIVED: "badge-blue",
    AWAITING_CONFIRMATION: "badge-blue",
    REJECTED: "badge-red",
    FAILED: "badge-red",
    CANCELLED: "badge-red",
    DECLINED: "badge-red",
    EMERGENCY: "badge-red",
    HIGH: "badge-red",
  };
  return `<span class="badge ${map[s] || "badge-gray"}">${escapeHtml(s)}</span>`;
}

// --- AUTH ---
el("login-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  el("login-error").classList.add("hidden");
  el("login-btn").disabled = true;
  el("login-btn").textContent = "Signing in...";
  try {
    const data = await api("/login", {
      method: "POST",
      body: JSON.stringify({
        email: el("login-email").value.trim(),
        password: el("login-password").value,
      }),
    });
    token = data.accessToken;
    adminUser = data.user;
    localStorage.setItem("servigo_admin_token", token);
    localStorage.setItem("servigo_admin_user", JSON.stringify(adminUser));
    showApp();
  } catch (err) {
    el("login-error").textContent = err.message;
    el("login-error").classList.remove("hidden");
  } finally {
    el("login-btn").disabled = false;
    el("login-btn").textContent = "Sign In";
  }
});

function logout() {
  token = "";
  adminUser = null;
  localStorage.removeItem("servigo_admin_token");
  localStorage.removeItem("servigo_admin_user");
  el("app-view").classList.add("hidden");
  el("login-view").classList.remove("hidden");
}

el("logout-btn").addEventListener("click", logout);
el("refresh-btn").addEventListener("click", () => loadTab(currentTab));

document.querySelectorAll(".nav-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".nav-item").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    loadTab(btn.dataset.tab);
  });
});

function showApp() {
  el("login-view").classList.add("hidden");
  el("app-view").classList.remove("hidden");
  el("admin-user-label").textContent = adminUser ? `${adminUser.name} (${adminUser.email})` : "";
  loadTab(currentTab);
}

async function loadTab(tab) {
  currentTab = tab;
  const titles = {
    dashboard: "Dashboard Overview",
    kyc: "KYC Document Verification",
    workers: "Workers Management",
    bookings: "Bookings & Jobs",
    payouts: "Payouts & Wallet Settlements",
    services: "Service Categories & Pricing",
    tickets: "Support Tickets & SOS Alerts",
    users: "User Management",
    broadcast: "Broadcast Notifications",
  };
  el("page-title").textContent = titles[tab] || "Admin";
  el("content-area").innerHTML = `<div class="card">Loading...</div>`;

  try {
    if (tab === "dashboard") await renderDashboard();
    else if (tab === "kyc") await renderKyc();
    else if (tab === "workers") await renderWorkers();
    else if (tab === "bookings") await renderBookings();
    else if (tab === "payouts") await renderPayouts();
    else if (tab === "services") await renderServices();
    else if (tab === "tickets") await renderTickets();
    else if (tab === "users") await renderUsers();
    else if (tab === "broadcast") renderBroadcast();
  } catch (err) {
    el("content-area").innerHTML = `<div class="card error-msg">${escapeHtml(err.message)}</div>`;
  }
}

function updateNavBadges(kpis) {
  if (!kpis) return;
  const setB = (id, count) => {
    const b = el(id);
    if (count > 0) { b.textContent = count; b.classList.remove("hidden"); }
    else b.classList.add("hidden");
  };
  setB("badge-kyc", kpis.pendingKyc);
  setB("badge-payouts", kpis.pendingPayoutsCount);
  setB("badge-tickets", kpis.openTickets);
}

// --- DASHBOARD ---
async function renderDashboard() {
  const data = await api("/dashboard");
  const k = data.kpis;
  updateNavBadges(k);

  el("content-area").innerHTML = `
    <div class="kpi-grid">
      <div class="card"><div class="kpi-label">Total Workers</div><div class="kpi-value">${k.totalWorkers}</div><div class="kpi-sub">${k.onlineWorkers} online · ${k.verifiedWorkers} verified</div></div>
      <div class="card"><div class="kpi-label">Total Customers</div><div class="kpi-value">${k.totalCustomers}</div><div class="kpi-sub">Registered users</div></div>
      <div class="card"><div class="kpi-label">Bookings</div><div class="kpi-value">${k.totalBookings}</div><div class="kpi-sub">${k.activeBookings} active · ${k.completedBookings} completed</div></div>
      <div class="card"><div class="kpi-label">Gross Revenue</div><div class="kpi-value">₹${k.grossRevenue}</div><div class="kpi-sub">Platform Commission (15%): ₹${k.platformCommission}</div></div>
      <div class="card"><div class="kpi-label">Pending KYC</div><div class="kpi-value">${k.pendingKyc}</div><div class="kpi-sub">Documents awaiting review</div></div>
      <div class="card"><div class="kpi-label">Pending Payouts</div><div class="kpi-value">${k.pendingPayoutsCount}</div><div class="kpi-sub">Total ₹${k.pendingPayoutAmount}</div></div>
      <div class="card"><div class="kpi-label">Support & SOS</div><div class="kpi-value">${k.openTickets}</div><div class="kpi-sub">${k.emergencyTickets} emergency SOS</div></div>
    </div>
    <div class="grid-2">
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:16px;">Recent Bookings</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Service</th><th>Customer</th><th>Worker</th><th>Status</th><th>Amount</th></tr></thead>
            <tbody>
              ${(data.recentBookings || []).map(b => `
                <tr>
                  <td><strong>${escapeHtml(b.serviceName)}</strong><br><small style="color:var(--muted)">${escapeHtml(b.date)} ${escapeHtml(b.time)}</small></td>
                  <td>${escapeHtml(b.user?.name || "-")}</td>
                  <td>${escapeHtml(b.worker?.name || "-")}</td>
                  <td>${statusBadge(b.status)}</td>
                  <td>₹${b.amount + (b.additionalCost || 0)}</td>
                </tr>
              `).join("") || `<tr><td colspan="5">No bookings yet</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
      <div class="card">
        <h3 style="margin-bottom:12px;font-size:16px;">Recent Support & SOS</h3>
        <div class="table-wrap">
          <table>
            <thead><tr><th>Subject</th><th>Priority</th><th>Status</th></tr></thead>
            <tbody>
              ${(data.recentTickets || []).map(t => `
                <tr>
                  <td><strong>${escapeHtml(t.subject)}</strong><br><small style="color:var(--muted)">${escapeHtml(t.category || "GENERAL")}</small></td>
                  <td>${statusBadge(t.priority)}</td>
                  <td>${statusBadge(t.status)}</td>
                </tr>
              `).join("") || `<tr><td colspan="3">No tickets yet</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  `;
}

// --- KYC ---
let kycFilter = "PENDING";
async function renderKyc() {
  const docs = await api(`/kyc?status=${encodeURIComponent(kycFilter)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <select id="kyc-filter">
        <option value="PENDING" ${kycFilter === "PENDING" ? "selected" : ""}>Pending</option>
        <option value="VERIFIED" ${kycFilter === "VERIFIED" ? "selected" : ""}>Verified</option>
        <option value="REJECTED" ${kycFilter === "REJECTED" ? "selected" : ""}>Rejected</option>
        <option value="ALL" ${kycFilter === "ALL" ? "selected" : ""}>All</option>
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Worker</th><th>Document</th><th>Number</th><th>Preview</th><th>Status</th><th>Actions</th></tr></thead>
        <tbody>
          ${docs.map(d => {
            const docUrl = d.documentUrl?.startsWith("http") ? d.documentUrl : d.documentUrl;
            return `
            <tr>
              <td><strong>${escapeHtml(d.worker?.name)}</strong><br><small>${escapeHtml(d.worker?.phone)} · ${escapeHtml(d.worker?.profession)}</small></td>
              <td>${escapeHtml(d.documentType)}</td>
              <td>${escapeHtml(d.documentNumber || "-")}</td>
              <td><a href="${escapeHtml(docUrl)}" target="_blank" class="btn btn-outline btn-sm">View File</a></td>
              <td>${statusBadge(d.status)}${d.rejectionReason ? `<br><small style="color:var(--danger)">${escapeHtml(d.rejectionReason)}</small>` : ""}</td>
              <td>
                ${d.status !== "VERIFIED" ? `<button class="btn btn-primary btn-sm" onclick="approveKyc('${d.id}')">Approve</button>` : ""}
                ${d.status !== "REJECTED" ? `<button class="btn btn-danger btn-sm" onclick="rejectKycModal('${d.id}')">Reject</button>` : ""}
              </td>
            </tr>`;
          }).join("") || `<tr><td colspan="6">No KYC documents found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("kyc-filter").addEventListener("change", (e) => { kycFilter = e.target.value; renderKyc(); });
}

async function approveKyc(id) {
  await api(`/kyc/${id}`, { method: "PATCH", body: JSON.stringify({ status: "VERIFIED" }) });
  showToast("KYC approved and worker verified");
  renderKyc();
}

function rejectKycModal(id) {
  openModal("Reject KYC Document", `
    <div class="form-group">
      <label>Rejection Reason</label>
      <textarea id="kyc-reject-reason" rows="3" placeholder="e.g. Document image is blurry or expired"></textarea>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger" onclick="submitRejectKyc('${id}')">Reject KYC</button>
    </div>
  `);
}

async function submitRejectKyc(id) {
  const reason = el("kyc-reject-reason").value.trim();
  if (!reason) return alert("Please enter a rejection reason");
  await api(`/kyc/${id}`, { method: "PATCH", body: JSON.stringify({ status: "REJECTED", rejectionReason: reason }) });
  closeModal();
  showToast("KYC rejected");
  renderKyc();
}

// --- WORKERS ---
let workerSearch = "";
let workerFilter = "all";
async function renderWorkers() {
  const workers = await api(`/workers?search=${encodeURIComponent(workerSearch)}&filter=${encodeURIComponent(workerFilter)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <input type="text" id="worker-search" placeholder="Search name, phone, area..." value="${escapeHtml(workerSearch)}" />
      <select id="worker-filter">
        <option value="all" ${workerFilter === "all" ? "selected" : ""}>All Workers</option>
        <option value="online" ${workerFilter === "online" ? "selected" : ""}>Online</option>
        <option value="verified" ${workerFilter === "verified" ? "selected" : ""}>Verified</option>
        <option value="unverified" ${workerFilter === "unverified" ? "selected" : ""}>Unverified</option>
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Worker</th><th>Profession & Area</th><th>Online</th><th>Verified</th><th>Rating / Jobs</th><th>Bank / UPI</th><th>Action</th></tr></thead>
        <tbody>
          ${workers.map(w => `
            <tr>
              <td><strong>${escapeHtml(w.name)}</strong><br><small>${escapeHtml(w.phone)}</small></td>
              <td>${escapeHtml(w.profession)}<br><small style="color:var(--muted)">${escapeHtml(w.workingArea || "-")}</small></td>
              <td>${w.isOnline ? `<span class="badge badge-green">ONLINE</span>` : `<span class="badge badge-gray">OFFLINE</span>`}</td>
              <td>${w.isVerified ? `<span class="badge badge-green">VERIFIED</span>` : `<span class="badge badge-yellow">UNVERIFIED</span>`}</td>
              <td>★ ${w.rating} (${w._count?.bookings || 0} jobs)</td>
              <td><small>${escapeHtml(w.upiId || w.bankName || "Not set")}</small></td>
              <td>
                <button class="btn ${w.isVerified ? "btn-outline" : "btn-primary"} btn-sm" onclick="toggleVerify('${w.id}', ${!w.isVerified})">
                  ${w.isVerified ? "Pause" : "Verify"}
                </button>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="7">No workers found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("worker-search").addEventListener("change", (e) => { workerSearch = e.target.value; renderWorkers(); });
  el("worker-filter").addEventListener("change", (e) => { workerFilter = e.target.value; renderWorkers(); });
}

async function toggleVerify(id, isVerified) {
  await api(`/workers/${id}/verify`, { method: "PATCH", body: JSON.stringify({ isVerified }) });
  showToast(isVerified ? "Worker verified" : "Worker verification paused");
  renderWorkers();
}

// --- BOOKINGS ---
let bookingStatus = "ALL";
let bookingSearch = "";
let cachedBookings = [];
async function renderBookings() {
  cachedBookings = await api(`/bookings?status=${encodeURIComponent(bookingStatus)}&search=${encodeURIComponent(bookingSearch)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <input type="text" id="booking-search" placeholder="Search service, address, customer..." value="${escapeHtml(bookingSearch)}" />
      <select id="booking-status">
        ${["ALL","REQUESTED","ACCEPTED","EN_ROUTE","ARRIVED","IN_PROGRESS","AWAITING_CONFIRMATION","COMPLETED","CANCELLED","DECLINED"].map(s =>
          `<option value="${s}" ${bookingStatus === s ? "selected" : ""}>${s}</option>`
        ).join("")}
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Service & Slot</th><th>Customer</th><th>Worker</th><th>Address</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${cachedBookings.map((b, idx) => `
            <tr>
              <td><strong>${escapeHtml(b.serviceName)}</strong><br><small>${escapeHtml(b.date)} · ${escapeHtml(b.time)}</small></td>
              <td>${escapeHtml(b.user?.name)}<br><small>${escapeHtml(b.user?.phone)}</small></td>
              <td>${escapeHtml(b.worker?.name)}<br><small>${escapeHtml(b.worker?.phone)}</small></td>
              <td><small>${escapeHtml(b.address)}</small></td>
              <td>₹${b.amount}${b.additionalCost ? ` <small>(+₹${b.additionalCost})</small>` : ""}</td>
              <td>${statusBadge(b.status)}</td>
              <td><button class="btn btn-outline btn-sm" onclick="viewBooking(${idx})">Manage</button></td>
            </tr>
          `).join("") || `<tr><td colspan="7">No bookings found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("booking-search").addEventListener("change", (e) => { bookingSearch = e.target.value; renderBookings(); });
  el("booking-status").addEventListener("change", (e) => { bookingStatus = e.target.value; renderBookings(); });
}

function viewBooking(idx) {
  const b = cachedBookings[idx];
  openModal(`Booking: ${b.serviceName}`, `
    <p style="font-size:13px;margin-bottom:10px;"><strong>ID:</strong> ${escapeHtml(b.id)}</p>
    <p style="font-size:13px;margin-bottom:10px;"><strong>Customer:</strong> ${escapeHtml(b.user?.name)} (${escapeHtml(b.user?.phone)})</p>
    <p style="font-size:13px;margin-bottom:10px;"><strong>Worker:</strong> ${escapeHtml(b.worker?.name)} (${escapeHtml(b.worker?.phone)})</p>
    <p style="font-size:13px;margin-bottom:10px;"><strong>Address:</strong> ${escapeHtml(b.address)}</p>
    <p style="font-size:13px;margin-bottom:10px;"><strong>Start OTP:</strong> ${escapeHtml(b.startOtp || "-")}</p>
    <div class="form-group" style="margin-top:16px;">
      <label>Update Status</label>
      <select id="edit-booking-status">
        ${["REQUESTED","ACCEPTED","EN_ROUTE","ARRIVED","IN_PROGRESS","AWAITING_CONFIRMATION","COMPLETED","CANCELLED","DECLINED"].map(s =>
          `<option value="${s}" ${b.status === s ? "selected" : ""}>${s}</option>`
        ).join("")}
      </select>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Close</button>
      <button class="btn btn-primary" onclick="saveBookingStatus('${b.id}')">Save Status</button>
    </div>
  `);
}

async function saveBookingStatus(id) {
  const status = el("edit-booking-status").value;
  await api(`/bookings/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
  closeModal();
  showToast("Booking updated");
  renderBookings();
}

// --- PAYOUTS ---
let payoutStatus = "PENDING";
async function renderPayouts() {
  const payouts = await api(`/payouts?status=${encodeURIComponent(payoutStatus)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <select id="payout-filter">
        <option value="PENDING" ${payoutStatus === "PENDING" ? "selected" : ""}>Pending</option>
        <option value="PROCESSED" ${payoutStatus === "PROCESSED" ? "selected" : ""}>Processed</option>
        <option value="FAILED" ${payoutStatus === "FAILED" ? "selected" : ""}>Failed</option>
        <option value="ALL" ${payoutStatus === "ALL" ? "selected" : ""}>All</option>
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Worker</th><th>Amount</th><th>Method & Account</th><th>Ref ID</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${payouts.map(p => {
            const acc = p.accountDetails || {};
            const accText = p.payoutMethod === "UPI"
              ? (acc.upiId || p.worker?.upiId || "UPI")
              : `${acc.bankName || p.worker?.bankName || ""} ${acc.accountNumber || p.worker?.accountNumber || ""} (${acc.ifscCode || p.worker?.ifscCode || ""})`;
            return `
            <tr>
              <td><strong>${escapeHtml(p.worker?.name)}</strong><br><small>${escapeHtml(p.worker?.phone)}</small></td>
              <td><strong>₹${p.amount}</strong></td>
              <td><small>${escapeHtml(p.payoutMethod)}: ${escapeHtml(accText)}</small></td>
              <td><small>${escapeHtml(p.referenceId || "-")}</small></td>
              <td>${statusBadge(p.status)}</td>
              <td>
                ${p.status === "PENDING" ? `
                  <button class="btn btn-primary btn-sm" onclick="processPayoutModal('${p.id}', '${escapeHtml(p.referenceId || "")}')">Mark Paid</button>
                  <button class="btn btn-danger btn-sm" onclick="failPayoutModal('${p.id}')">Fail & Refund</button>
                ` : "-"}
              </td>
            </tr>`;
          }).join("") || `<tr><td colspan="6">No payouts found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("payout-filter").addEventListener("change", (e) => { payoutStatus = e.target.value; renderPayouts(); });
}

function processPayoutModal(id, ref) {
  openModal("Mark Payout Processed", `
    <div class="form-group">
      <label>UTR / Bank Reference ID</label>
      <input type="text" id="payout-ref" value="${escapeHtml(ref)}" placeholder="UTR123456789" />
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="submitPayout('${id}', 'PROCESSED')">Confirm Paid</button>
    </div>
  `);
}

function failPayoutModal(id) {
  openModal("Fail Payout & Refund Wallet", `
    <div class="form-group">
      <label>Failure Reason (amount will be refunded to worker wallet)</label>
      <input type="text" id="payout-fail-reason" placeholder="Invalid IFSC / UPI ID" />
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-danger" onclick="submitPayout('${id}', 'FAILED')">Fail & Refund</button>
    </div>
  `);
}

async function submitPayout(id, status) {
  const body = { status };
  if (status === "PROCESSED") body.referenceId = el("payout-ref").value.trim();
  if (status === "FAILED") body.failureReason = el("payout-fail-reason").value.trim() || "Bank transfer failed";
  await api(`/payouts/${id}`, { method: "PATCH", body: JSON.stringify(body) });
  closeModal();
  showToast(status === "PROCESSED" ? "Payout marked processed" : "Payout failed & refunded to wallet");
  renderPayouts();
}

// --- SERVICES ---
let cachedServices = [];
async function renderServices() {
  cachedServices = await api("/services");
  el("content-area").innerHTML = `
    <div class="toolbar">
      <button class="btn btn-primary" onclick="serviceModal()">+ Add Service Category</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Name</th><th>Description</th><th>Base Price</th><th>Workers</th><th>Featured</th><th>Actions</th></tr></thead>
        <tbody>
          ${cachedServices.map((s, idx) => `
            <tr>
              <td><strong>${escapeHtml(s.name)}</strong></td>
              <td><small>${escapeHtml(s.description)}</small></td>
              <td>₹${s.basePrice}</td>
              <td>${s._count?.workers || 0}</td>
              <td>${s.isFeatured ? `<span class="badge badge-green">Yes</span>` : "No"}</td>
              <td>
                <button class="btn btn-outline btn-sm" onclick="serviceModal(${idx})">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteService('${s.id}')">Delete</button>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="6">No services found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
}

function serviceModal(idx = null) {
  const s = idx !== null ? cachedServices[idx] : null;
  openModal(s ? "Edit Service" : "New Service Category", `
    <div class="form-group"><label>Name</label><input id="svc-name" value="${escapeHtml(s?.name || "")}" /></div>
    <div class="form-group"><label>Description</label><textarea id="svc-desc" rows="2">${escapeHtml(s?.description || "")}</textarea></div>
    <div class="form-group"><label>Base Price (₹)</label><input type="number" id="svc-price" value="${s?.basePrice ?? 499}" /></div>
    <div class="form-group"><label>Tint Color</label><input id="svc-color" value="${escapeHtml(s?.tintColor || "#00A86B")}" /></div>
    <div class="form-group"><label><input type="checkbox" id="svc-featured" ${s?.isFeatured ? "checked" : ""} style="width:auto;margin-right:6px;" /> Featured Service</label></div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveService('${s?.id || ""}')">Save</button>
    </div>
  `);
}

async function saveService(id) {
  const payload = {
    name: el("svc-name").value.trim(),
    description: el("svc-desc").value.trim(),
    basePrice: Number(el("svc-price").value),
    tintColor: el("svc-color").value.trim(),
    isFeatured: el("svc-featured").checked,
  };
  if (id) await api(`/services/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
  else await api("/services", { method: "POST", body: JSON.stringify(payload) });
  closeModal();
  showToast("Service saved");
  renderServices();
}

async function deleteService(id) {
  if (!confirm("Delete this service category?")) return;
  await api(`/services/${id}`, { method: "DELETE" });
  showToast("Service deleted");
  renderServices();
}

// --- TICKETS & SOS ---
let ticketStatus = "ALL";
let ticketPriority = "ALL";
let cachedTickets = [];
async function renderTickets() {
  cachedTickets = await api(`/tickets?status=${encodeURIComponent(ticketStatus)}&priority=${encodeURIComponent(ticketPriority)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <select id="tkt-status">
        ${["ALL","OPEN","IN_PROGRESS","RESOLVED","CLOSED"].map(s => `<option value="${s}" ${ticketStatus === s ? "selected" : ""}>Status: ${s}</option>`).join("")}
      </select>
      <select id="tkt-priority">
        ${["ALL","EMERGENCY","HIGH","MEDIUM","LOW"].map(p => `<option value="${p}" ${ticketPriority === p ? "selected" : ""}>Priority: ${p}</option>`).join("")}
      </select>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Subject & Category</th><th>Description / Location</th><th>Priority</th><th>Status</th><th>Action</th></tr></thead>
        <tbody>
          ${cachedTickets.map((t, idx) => {
            const meta = t.metadata || {};
            const mapLink = meta.latitude && meta.longitude
              ? `<br><a href="https://maps.google.com/?q=${meta.latitude},${meta.longitude}" target="_blank" style="color:var(--danger);font-weight:600;">View SOS Location</a>` : "";
            return `
            <tr>
              <td><strong>${escapeHtml(t.subject)}</strong><br><small>${escapeHtml(t.category || "GENERAL")}</small></td>
              <td><small>${escapeHtml(t.description)}</small>${mapLink}</td>
              <td>${statusBadge(t.priority)}</td>
              <td>${statusBadge(t.status)}</td>
              <td><button class="btn btn-outline btn-sm" onclick="ticketModal(${idx})">Update</button></td>
            </tr>`;
          }).join("") || `<tr><td colspan="5">No tickets found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("tkt-status").addEventListener("change", (e) => { ticketStatus = e.target.value; renderTickets(); });
  el("tkt-priority").addEventListener("change", (e) => { ticketPriority = e.target.value; renderTickets(); });
}

function ticketModal(idx) {
  const t = cachedTickets[idx];
  openModal("Update Support Ticket", `
    <p style="font-size:13px;margin-bottom:12px;"><strong>${escapeHtml(t.subject)}</strong><br>${escapeHtml(t.description)}</p>
    <div class="form-group">
      <label>Status</label>
      <select id="tkt-new-status">
        ${["OPEN","IN_PROGRESS","RESOLVED","CLOSED"].map(s => `<option value="${s}" ${t.status === s ? "selected" : ""}>${s}</option>`).join("")}
      </select>
    </div>
    <div class="form-group">
      <label>Reply Notification to User/Worker (optional)</label>
      <textarea id="tkt-reply" rows="3" placeholder="Message sent to their app notifications"></textarea>
    </div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveTicket('${t.id}')">Update Ticket</button>
    </div>
  `);
}

async function saveTicket(id) {
  await api(`/tickets/${id}`, {
    method: "PATCH",
    body: JSON.stringify({
      status: el("tkt-new-status").value,
      replyMessage: el("tkt-reply").value.trim() || undefined,
    }),
  });
  closeModal();
  showToast("Ticket updated");
  renderTickets();
}

// --- USER MANAGEMENT ---
let userSearch = "";
let userRoleFilter = "ALL";
let cachedUsers = [];
async function renderUsers() {
  cachedUsers = await api(`/users?role=${encodeURIComponent(userRoleFilter)}&search=${encodeURIComponent(userSearch)}`);
  el("content-area").innerHTML = `
    <div class="toolbar">
      <input type="text" id="user-search" placeholder="Search name, phone, email..." value="${escapeHtml(userSearch)}" />
      <select id="user-role-filter">
        <option value="ALL" ${userRoleFilter === "ALL" ? "selected" : ""}>All Roles</option>
        <option value="CUSTOMER" ${userRoleFilter === "CUSTOMER" ? "selected" : ""}>Customers</option>
        <option value="WORKER" ${userRoleFilter === "WORKER" ? "selected" : ""}>Workers</option>
        <option value="ADMIN" ${userRoleFilter === "ADMIN" ? "selected" : ""}>Admins</option>
      </select>
      <button class="btn btn-primary" onclick="userModal()">+ Add User</button>
    </div>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Name & Address</th><th>Role</th><th>Contact</th><th>Wallet</th><th>Bookings</th><th>Actions</th></tr></thead>
        <tbody>
          ${cachedUsers.map((u, idx) => `
            <tr>
              <td><strong>${escapeHtml(u.name)}</strong><br><small style="color:var(--muted)">${escapeHtml(u.address || "-")}</small></td>
              <td>${statusBadge(u.role)}</td>
              <td>${escapeHtml(u.phone)}<br><small style="color:var(--muted)">${escapeHtml(u.email)}</small></td>
              <td>₹${u.wallet?.balance ?? 0}</td>
              <td>${u._count?.bookings || 0}</td>
              <td>
                <button class="btn btn-outline btn-sm" onclick="userModal(${idx})">Edit</button>
                <button class="btn btn-danger btn-sm" onclick="deleteUser('${u.id}', '${escapeHtml(u.name)}')">Delete</button>
              </td>
            </tr>
          `).join("") || `<tr><td colspan="6">No users found</td></tr>`}
        </tbody>
      </table>
    </div>
  `;
  el("user-search").addEventListener("change", (e) => { userSearch = e.target.value; renderUsers(); });
  el("user-role-filter").addEventListener("change", (e) => { userRoleFilter = e.target.value; renderUsers(); });
}

function userModal(idx = null) {
  const u = idx !== null ? cachedUsers[idx] : null;
  openModal(u ? `Edit User: ${u.name}` : "Create New User", `
    <div class="form-group"><label>Full Name</label><input id="usr-name" value="${escapeHtml(u?.name || "")}" required /></div>
    <div class="form-group"><label>Phone</label><input id="usr-phone" value="${escapeHtml(u?.phone || "")}" required /></div>
    <div class="form-group"><label>Email</label><input id="usr-email" type="email" value="${escapeHtml(u?.email || "")}" required /></div>
    <div class="form-group"><label>Address</label><input id="usr-address" value="${escapeHtml(u?.address || "")}" /></div>
    <div class="form-group">
      <label>Role</label>
      <select id="usr-role">
        <option value="CUSTOMER" ${(u?.role || "CUSTOMER") === "CUSTOMER" ? "selected" : ""}>CUSTOMER</option>
        <option value="WORKER" ${u?.role === "WORKER" ? "selected" : ""}>WORKER</option>
        <option value="ADMIN" ${u?.role === "ADMIN" ? "selected" : ""}>ADMIN</option>
      </select>
    </div>
    ${u ? `<div class="form-group"><label>Wallet Balance (₹)</label><input id="usr-wallet" type="number" step="0.01" value="${u.wallet?.balance ?? 0}" /></div>` : ""}
    <div class="form-group"><label>${u ? "New Password (leave blank to keep current)" : "Password"}</label><input id="usr-password" type="password" placeholder="${u ? "Optional" : "Required"}" /></div>
    <div class="modal-footer">
      <button class="btn btn-outline" onclick="closeModal()">Cancel</button>
      <button class="btn btn-primary" onclick="saveUser('${u?.id || ""}')">${u ? "Save Changes" : "Create User"}</button>
    </div>
  `);
}

async function saveUser(id) {
  const payload = {
    name: el("usr-name").value.trim(),
    phone: el("usr-phone").value.trim(),
    email: el("usr-email").value.trim(),
    address: el("usr-address").value.trim(),
    role: el("usr-role").value,
  };
  const pwd = el("usr-password").value;
  if (pwd) payload.password = pwd;
  if (id) {
    const wb = el("usr-wallet")?.value;
    if (wb !== undefined && wb !== "") payload.walletBalance = Number(wb);
    await api(`/users/${id}`, { method: "PATCH", body: JSON.stringify(payload) });
    showToast("User updated");
  } else {
    if (!pwd) return alert("Password is required for new user");
    await api("/users", { method: "POST", body: JSON.stringify(payload) });
    showToast("User created");
  }
  closeModal();
  renderUsers();
}

async function deleteUser(id, name) {
  if (!confirm(`Delete user "${name}"? This cannot be undone.`)) return;
  try {
    await api(`/users/${id}`, { method: "DELETE" });
    showToast("User deleted");
    renderUsers();
  } catch (err) {
    alert(err.message);
  }
}

// --- BROADCAST ---
function renderBroadcast() {
  el("content-area").innerHTML = `
    <div class="card" style="max-width:560px;">
      <h3 style="margin-bottom:14px;">Send In-App Notification</h3>
      <div class="form-group">
        <label>Audience</label>
        <select id="bc-target">
          <option value="ALL_WORKERS">All Workers</option>
          <option value="ALL_CUSTOMERS">All Customers</option>
        </select>
      </div>
      <div class="form-group"><label>Title</label><input id="bc-title" placeholder="e.g. Weekend Bonus Offer" /></div>
      <div class="form-group"><label>Message</label><textarea id="bc-msg" rows="4" placeholder="Enter notification message..."></textarea></div>
      <button class="btn btn-primary" onclick="sendBroadcast()">Send Notification</button>
    </div>
  `;
}

async function sendBroadcast() {
  const title = el("bc-title").value.trim();
  const message = el("bc-msg").value.trim();
  if (!title || !message) return alert("Title and message are required");
  const res = await api("/notifications/broadcast", {
    method: "POST",
    body: JSON.stringify({ target: el("bc-target").value, title, message }),
  });
  showToast(`Sent to ${res.sent || 1} recipient(s)`);
  el("bc-title").value = "";
  el("bc-msg").value = "";
}

if (token) showApp();
