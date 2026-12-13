// ===== إعدادات Firebase =====
const firebaseConfig = {
  apiKey: "AIzaSyC9fHLtlyVq-LYiqgRAw-3SRtE7Zi8_nVo",
  authDomain: "farm-app-51f52.firebaseapp.com",
  projectId: "farm-app-51f52",
  storageBucket: "farm-app-51f52.firebasestorage.app",
  messagingSenderId: "235369376282",
  appId: "1:235369376282:web:55615884625a4beadd3fa3",
  measurementId: "G-9BJV5BQD92"
};

if (!firebase.apps.length) {
  firebase.initializeApp(firebaseConfig);
}
const auth = firebase.auth();
const db = firebase.firestore();

// ===== إعدادات Cloudinary المجانية =====
const CLOUDINARY_CLOUD = "dcfhuxxy";
const CLOUDINARY_PRESET = "farm_app";

// ===== المتغيرات العامة =====
let currentUser = null;
let currentUserProfile = null;
let currentPage = "add-tx";

let transactions = [];
let txTypes = ["مبيعات", "مشتريات", "مصروفات", "رواتب", "صيانة"];
let fertTypes = [];
let activeTypes = [];
let stockItems = [];
let stockMoves = [];
let farmReports = [];
let farmTasks = [];
let allUsers = [];
let unsubscribers = [];

// ===== الوضع الداكن والفاتح =====
function applySavedTheme() {
  const saved = localStorage.getItem("farmTheme") || "dark";
  const btn = document.getElementById("themeToggleBtn");
  if (saved === "light") {
    document.body.classList.add("light-mode");
    if (btn) btn.innerText = "🌙 الوضع الداكن";
  } else {
    document.body.classList.remove("light-mode");
    if (btn) btn.innerText = "☀️ الوضع الفاتح";
  }
}

function toggleTheme() {
  const isLight = document.body.classList.toggle("light-mode");
  localStorage.setItem("farmTheme", isLight ? "light" : "dark");
  const btn = document.getElementById("themeToggleBtn");
  if (btn) btn.innerText = isLight ? "🌙 الوضع الداكن" : "☀️ الوضع الفاتح";
}

// ===== قائمة الموبايل =====
function toggleSidebar() {
  const sb = document.querySelector(".sidebar");
  if (sb) sb.classList.toggle("open");
}

// ===== تسجيل الدخول والخروج =====
function loginUser() {
  const email = (document.getElementById("loginEmail")?.value || "").trim().toLowerCase();
  const pass = document.getElementById("loginPassword")?.value || "";
  const errEl = document.getElementById("loginError");
  if (errEl) errEl.innerText = "";

  if (!email || !pass) {
    if (errEl) errEl.innerText = "من فضلك أدخل البريد الإلكتروني وكلمة المرور";
    return;
  }

  auth.signInWithEmailAndPassword(email, pass).catch((err) => {
    let msg = "تعذر تسجيل الدخول: " + err.message;
    if (err.code === "auth/wrong-password" || err.code === "auth/invalid-credential") {
      msg = "البريد الإلكتروني أو كلمة المرور غير صحيحة";
    } else if (err.code === "auth/user-not-found") {
      msg = "هذا الحساب غير مسجل";
    } else if (err.code === "auth/too-many-requests") {
      msg = "محاولات كثيرة خاطئة، حاول بعد قليل";
    }
    if (errEl) errEl.innerText = msg;
  });
}

function logoutUser() {
  unsubscribers.forEach((u) => typeof u === "function" && u());
  unsubscribers = [];
  auth.signOut();
}

auth.onAuthStateChanged(async (user) => {
  applySavedTheme();
  const loginScreen = document.getElementById("loginScreen");
  const appContainer = document.getElementById("appContainer");

  if (!user) {
    currentUser = null;
    currentUserProfile = null;
    if (loginScreen) loginScreen.style.display = "flex";
    if (appContainer) appContainer.style.display = "none";
    return;
  }

  currentUser = user;
  const email = (user.email || "").toLowerCase();
  try {
    const doc = await db.collection("users").doc(email).get();
    if (!doc.exists) {
      const errEl = document.getElementById("loginError");
      if (errEl) errEl.innerText = "حسابك غير مضاف في صلاحيات المزرعة. تواصل مع الإدارة.";
      await auth.signOut();
      return;
    }
    currentUserProfile = { email, ...doc.data() };
    if (loginScreen) loginScreen.style.display = "none";
    if (appContainer) appContainer.style.display = "flex";

    applyRoleUI();
    startListeners();

    const allowed = getAllowedPages();
    showPage(allowed[0] || "add-tx");
  } catch (err) {
    const errEl = document.getElementById("loginError");
    if (errEl) errEl.innerText = "خطأ في تحميل الصلاحيات: " + err.message;
  }
});

// ===== الصلاحيات والأدوار =====
function isAdmin() {
  return currentUserProfile && currentUserProfile.role === "admin";
}

function hasUserPerm(perm) {
  if (!currentUserProfile) return false;
  if (isAdmin()) return true;
  const perms = Array.isArray(currentUserProfile.perms) ? currentUserProfile.perms : [];
  return perms.includes(perm);
}

function canUserModify() {
  if (!currentUserProfile) return false;
  if (isAdmin()) return true;
  return currentUserProfile.canDelete === true;
}

function getAllowedPages() {
  const pages = [];
  if (hasUserPerm("tx")) pages.push("add-tx", "list-tx");
  if (hasUserPerm("balance")) pages.push("balance");
  if (hasUserPerm("stock")) pages.push("items", "stock-move", "stock-list");
  if (hasUserPerm("reports")) pages.push("reports");
  if (hasUserPerm("tasks")) pages.push("tasks");
  if (isAdmin()) pages.push("users");
  return pages;
}

function applyRoleUI() {
  const infoBox = document.getElementById("userInfoBox");
  if (infoBox && currentUserProfile) {
    const roleLabel = isAdmin() ? "مدير النظام" : (currentUserProfile.role || "مستخدم");
    infoBox.innerHTML = `
      <div style="font-weight:bold; margin-bottom:2px;">👤 ${currentUserProfile.name || currentUserProfile.email}</div>
      <div style="font-size:12px; color:#4ade80;">${roleLabel}</div>
    `;
  }

  const toggleGroup = (id, show) => {
    const el = document.getElementById(id);
    if (el) el.style.display = show ? "" : "none";
  };

  toggleGroup("group-tx", hasUserPerm("tx") || hasUserPerm("balance"));
  toggleGroup("group-stock", hasUserPerm("stock"));
  toggleGroup("group-reports", hasUserPerm("reports"));
  toggleGroup("group-tasks", hasUserPerm("tasks"));
  toggleGroup("group-users", isAdmin());
}

// ===== الاستماع لبيانات Firestore =====
function startListeners() {
  unsubscribers.forEach((u) => typeof u === "function" && u());
  unsubscribers = [];

  if (hasUserPerm("tx") || hasUserPerm("balance")) {
    unsubscribers.push(
      db.collection("transactions").orderBy("date", "desc").onSnapshot((snap) => {
        transactions = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "list-tx") renderTxList();
        if (currentPage === "balance") renderPage("balance");
      })
    );
    unsubscribers.push(
      db.collection("txTypes").onSnapshot((snap) => {
        const list = snap.docs.map((d) => d.data().name).filter(Boolean);
        if (list.length) txTypes = list;
        if (currentPage === "add-tx") renderTxTypeDropdown();
      })
    );
  }

  if (hasUserPerm("stock")) {
    unsubscribers.push(
      db.collection("fertTypes").onSnapshot((snap) => {
        fertTypes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "items") renderStockItemsDropdowns();
      })
    );
    unsubscribers.push(
      db.collection("activeTypes").onSnapshot((snap) => {
        activeTypes = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "items") renderStockItemsDropdowns();
      })
    );
    unsubscribers.push(
      db.collection("stockItems").onSnapshot((snap) => {
        stockItems = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "items") renderItemsTable();
        if (currentPage === "stock-move") renderStockDropdowns();
        if (currentPage === "stock-list") renderPage("stock-list");
      })
    );
    unsubscribers.push(
      db.collection("stockMoves").orderBy("date", "desc").onSnapshot((snap) => {
        stockMoves = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "stock-list") renderStockView();
      })
    );
  }

  if (hasUserPerm("reports")) {
    unsubscribers.push(
      db.collection("farmReports").orderBy("date", "desc").onSnapshot((snap) => {
        farmReports = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "reports") renderReportsList();
      })
    );
  }

  if (hasUserPerm("tasks")) {
    unsubscribers.push(
      db.collection("farmTasks").orderBy("createdAt", "desc").onSnapshot((snap) => {
        farmTasks = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "tasks") renderTasksList();
      })
    );
  }

  if (isAdmin()) {
    unsubscribers.push(
      db.collection("users").onSnapshot((snap) => {
        allUsers = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
        if (currentPage === "users") renderUsersList();
      })
    );
  }
}

// ===== ضغط الصور والرفع على Cloudinary =====
function resizeImageBlob(file, maxW = 1200, quality = 0.75) {
  return new Promise((resolve) => {
    if (!file.type.startsWith("image/")) {
      resolve(file);
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      let w = img.width;
      let h = img.height;
      if (w > maxW) {
        h = Math.round((h * maxW) / w);
        w = maxW;
      }
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(img, 0, 0, w, h);
      canvas.toBlob(
        (blob) => resolve(blob || file),
        "image/jpeg",
        quality
      );
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(file);
    };
    img.src = url;
  });
}

async function uploadToCloudinary(file) {
  const maxBytes = 10 * 1024 * 1024; // 10 MB
  let fileToUpload = file;
  if (file.type.startsWith("image/")) {
    fileToUpload = await resizeImageBlob(file, 1200, 0.75);
  }
  if (fileToUpload.size > maxBytes) {
    throw new Error(`الملف "${file.name}" أكبر من 10 ميجابايت`);
  }

  const formData = new FormData();
  formData.append("file", fileToUpload, file.name);
  formData.append("upload_preset", CLOUDINARY_PRESET);

  const res = await fetch(`https://api.cloudinary.com/v1_1/${CLOUDINARY_CLOUD}/auto/upload`, {
    method: "POST",
    body: formData
  });
  const data = await res.json();
  if (!res.ok || !data.secure_url) {
    throw new Error(data.error?.message || "فشل رفع الملف على Cloudinary");
  }
  return {
    name: file.name,
    url: data.secure_url,
    type: file.type || (file.name.toLowerCase().endsWith(".pdf") ? "application/pdf" : "image/jpeg")
  };
}

async function uploadFilesList(inputId) {
  const input = document.getElementById(inputId);
  const files = input && input.files ? Array.from(input.files) : [];
  const uploaded = [];
  for (const f of files) {
    const item = await uploadToCloudinary(f);
    uploaded.push(item);
  }
  return uploaded;
}

function renderAttachmentButtons(attachments) {
  if (!Array.isArray(attachments) || !attachments.length) {
    return '<span style="color:#9ca3af; font-size:12px;">بدون مرفق</span>';
  }
  return attachments
    .map((att, idx) => {
      const src = att.url || att.data || "";
      const isPdf = (att.type || "").includes("pdf") || (att.name || "").toLowerCase().endsWith(".pdf");
      const icon = isPdf ? "📄" : "🖼️";
      const safeSrc = src.replace(/'/g, "\\'");
      const safeName = (att.name || `مرفق ${idx + 1}`).replace(/'/g, "\\'");
      return `<button type="button" onclick="viewAttachment('${safeSrc}', '${safeName}')" style="background:#1e293b; color:#4ade80; border:1px solid #334155; padding:4px 8px; border-radius:6px; cursor:pointer; font-size:12px; margin:2px;">${icon} عرض</button>`;
    })
    .join(" ");
}

function viewAttachment(src, name) {
  if (!src) return;
  if (src.startsWith("http")) {
    window.open(src, "_blank", "noopener");
    return;
  }
  const w = window.open("", "_blank");
  if (!w) return;
  if (src.startsWith("data:application/pdf")) {
    w.document.write(`<title>${name}</title><iframe src="${src}" style="width:100%;height:100vh;border:none;"></iframe>`);
  } else {
    w.document.write(`<title>${name}</title><body style="margin:0;background:#111;display:flex;justify-content:center;align-items:center;min-height:100vh;"><img src="${src}" style="max-width:100%;max-height:100vh;"></body>`);
  }
}

// ===== التنقل بين الصفحات =====
function showPage(page) {
  const allowed = getAllowedPages();
  if (!allowed.includes(page)) {
    page = allowed[0] || "add-tx";
  }
  currentPage = page;
  document.querySelectorAll(".menu-item").forEach((el) => el.classList.remove("active"));
  const activeBtn = document.querySelector(`.menu-item[onclick*="'${page}'"]`);
  if (activeBtn) activeBtn.classList.add("active");

  const sb = document.querySelector(".sidebar");
  if (sb && sb.classList.contains("open")) sb.classList.remove("open");

  renderPage(page);
}

function renderPage(page) {
  const title = document.getElementById("pageTitle");
  const body = document.getElementById("pageBody");
  if (!title || !body) return;

  const today = new Date().toISOString().split("T")[0];

  if (page === "add-tx") {
    title.innerText = "تسجيل معاملة جديدة";
    body.innerHTML = `
      <div class="card">
        <div class="form-group">
          <label>التاريخ</label>
          <input type="date" id="txDate" value="${today}">
        </div>
        <div class="form-group">
          <label>نوع المعاملة</label>
          <select id="txKind">
            <option value="وارد">وارد (إيراد)</option>
            <option value="منصرف">منصرف (مصروف)</option>
          </select>
        </div>
        <div class="form-group">
          <label>التصنيف</label>
          <select id="txType"></select>
        </div>
        <div class="form-group">
          <label>المبلغ (جنيه)</label>
          <input type="number" id="txAmount" placeholder="0.00" step="0.01">
        </div>
        <div class="form-group">
          <label>البيان / التفاصيل</label>
          <input type="text" id="txDesc" placeholder="اكتب تفاصيل المعاملة...">
        </div>
        <div class="form-group">
          <label>صورة الفاتورة / ملف PDF (مطلوب - حد أقصى 10 ميجا) *</label>
          <input type="file" id="txFiles" multiple accept="image/*,.pdf">
        </div>
        <button class="btn-primary" onclick="saveTransaction()">حفظ المعاملة</button>
        <p id="txMsg" style="margin-top:12px; color:#4ade80;"></p>
      </div>
    `;
    renderTxTypeDropdown();
  } else if (page === "list-tx") {
    title.innerText = "سجل المعاملات المالية";
    body.innerHTML = `
      <div class="card">
        <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap; align-items:center;">
          <input type="text" id="txSearch" oninput="renderTxList()" placeholder="بحث بالبيان أو التصنيف..." style="flex:2; min-width:160px;">
          <select id="txKindFilter" onchange="renderTxList()" style="flex:1; min-width:110px;">
            <option value="">الكل</option>
            <option value="وارد">الوارد فقط</option>
            <option value="منصرف">المنصرف فقط</option>
          </select>
          <input type="date" id="txFromDate" onchange="renderTxList()" title="من تاريخ" style="flex:1; min-width:130px;">
          <input type="date" id="txToDate" onchange="renderTxList()" title="إلى تاريخ" style="flex:1; min-width:130px;">
          <button onclick="clearTxDates()" style="background:#3f3f46; color:white; border:none; padding:10px 12px; border-radius:8px; cursor:pointer;">مسح التاريخ</button>
          <button onclick="exportTxCSV()" style="background:#16a34a; color:white; border:none; padding:10px 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
        </div>
        <div id="txPeriodSummary" style="display:flex; gap:12px; flex-wrap:wrap; margin-bottom:14px;"></div>
        <div id="txTableContainer"></div>
      </div>
    `;
    renderTxList();
  } else if (page === "balance") {
    title.innerText = "الرصيد والملخص المالي";
    const totalIn = transactions.filter((t) => t.kind === "وارد").reduce((s, t) => s + Number(t.amount || 0), 0);
    const totalOut = transactions.filter((t) => t.kind === "منصرف").reduce((s, t) => s + Number(t.amount || 0), 0);
    const net = totalIn - totalOut;
    body.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(220px, 1fr)); gap:16px;">
        <div class="card">
          <div style="color:#9ca3af; font-size:14px;">إجمالي الوارد</div>
          <div style="font-size:26px; font-weight:bold; color:#4ade80; margin-top:8px;">${totalIn.toLocaleString()} ج.م</div>
        </div>
        <div class="card">
          <div style="color:#9ca3af; font-size:14px;">إجمالي المنصرف</div>
          <div style="font-size:26px; font-weight:bold; color:#f87171; margin-top:8px;">${totalOut.toLocaleString()} ج.م</div>
        </div>
        <div class="card">
          <div style="color:#9ca3af; font-size:14px;">صافي الرصيد</div>
          <div style="font-size:26px; font-weight:bold; color:${net >= 0 ? "#4ade80" : "#f87171"}; margin-top:8px;">${net.toLocaleString()} ج.م</div>
        </div>
      </div>
    `;
  } else if (page === "items") {
    title.innerText = "الأصناف والمخزون";
    body.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-top:0;">إضافة صنف جديد</h3>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
          <input type="text" id="itemName" placeholder="اسم الصنف">
          <select id="itemFert"></select>
          <select id="itemActive"></select>
          <input type="text" id="itemUnit" placeholder="الوحدة (كيلو / لتر / شيكارة)">
        </div>
        <div style="margin-top:12px; display:flex; gap:10px; flex-wrap:wrap;">
          <button class="btn-primary" onclick="saveStockItem()">إضافة الصنف</button>
          <button onclick="exportItemsCSV()" style="background:#16a34a; color:white; border:none; padding:10px 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
        </div>
        <p id="itemMsg" style="margin-top:10px; color:#4ade80;"></p>
      </div>
      <div class="card">
        <div id="itemsTableContainer"></div>
      </div>
    `;
    renderStockItemsDropdowns();
    renderItemsTable();
  } else if (page === "stock-move") {
    title.innerText = "حركة مخزن (وارد / منصرف)";
    body.innerHTML = `
      <div class="card">
        <div class="form-group">
          <label>التاريخ</label>
          <input type="date" id="stDate" value="${today}">
        </div>
        <div class="form-group">
          <label>نوع الحركة</label>
          <select id="stType">
            <option value="وارد">وارد للمخزن</option>
            <option value="منصرف">منصرف من المخزن</option>
          </select>
        </div>
        <div class="form-group">
          <label>الصنف</label>
          <select id="stItem"></select>
        </div>
        <div class="form-group">
          <label>الكمية</label>
          <input type="number" id="stQty" placeholder="0" step="0.01">
        </div>
        <div class="form-group">
          <label>ملاحظات</label>
          <input type="text" id="stNote" placeholder="ملاحظات إضافية...">
        </div>
        <div class="form-group">
          <label>صورة / ملف PDF (مطلوب - حد أقصى 10 ميجا) *</label>
          <input type="file" id="stFiles" multiple accept="image/*,.pdf">
        </div>
        <button class="btn-primary" onclick="saveStockMove()">حفظ الحركة</button>
        <p id="stMsg" style="margin-top:12px; color:#4ade80;"></p>
      </div>
    `;
    renderStockDropdowns();
  } else if (page === "stock-list") {
    title.innerText = "سجل حركات المخزن";
    let itemOpts = stockItems.map((i) => `<option value="${i.name}">${i.name}</option>`).join("");
    body.innerHTML = `
      <div class="card">
        <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
          <select id="sumItemFilter" onchange="renderStockView()" style="flex:1; min-width:140px;">
            <option value="">كل الأصناف</option>
            ${itemOpts}
          </select>
          <input type="date" id="sumDateFilter" onchange="renderStockView()" style="flex:1; min-width:140px;">
          <button onclick="clearStockFilters()" style="background:#3f3f46; color:white; border:none; padding:10px 14px; border-radius:8px; cursor:pointer;">مسح الفلتر</button>
          <button onclick="exportStockCSV()" style="background:#16a34a; color:white; border:none; padding:10px 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
        </div>
        <div id="stockTableContainer"></div>
      </div>
    `;
    renderStockView();
  } else if (page === "reports") {
    title.innerText = "التقارير اليومية للمزرعة";
    body.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div class="form-group">
          <label>التاريخ</label>
          <input type="date" id="repDate" value="${today}">
        </div>
        <div class="form-group">
          <label>عنوان التقرير</label>
          <input type="text" id="repTitle" placeholder="مثال: تقرير الري والتسميد">
        </div>
        <div class="form-group">
          <label>التفاصيل</label>
          <textarea id="repBody" rows="4" placeholder="اكتب تفاصيل التقرير..."></textarea>
        </div>
        <button class="btn-primary" onclick="saveReport()">حفظ التقرير</button>
        <p id="repMsg" style="margin-top:10px; color:#4ade80;"></p>
      </div>
      <div id="reportsListContainer"></div>
    `;
    renderReportsList();
  } else if (page === "tasks") {
    title.innerText = "مهام المزرعة";
    body.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <input type="text" id="taskTitle" placeholder="اكتب المهمة المطلوبة..." style="flex:2; min-width:180px;">
          <input type="date" id="taskDue" value="${today}" style="flex:1; min-width:130px;">
          <button class="btn-primary" onclick="saveTask()">إضافة مهمة</button>
        </div>
      </div>
      <div id="tasksListContainer"></div>
    `;
    renderTasksList();
  } else if (page === "users") {
    title.innerText = "إدارة المستخدمين والصلاحيات";
    body.innerHTML = `
      <div class="card" style="margin-bottom:16px;">
        <h3 style="margin-top:0;">إضافة مستخدم جديد</h3>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px;">
          <input type="text" id="newUserName" placeholder="الاسم">
          <input type="email" id="newUserEmail" placeholder="البريد الإلكتروني">
          <input type="password" id="newUserPass" placeholder="كلمة المرور (6 أحرف+)">
          <input type="text" id="newUserRole" placeholder="المسمى (محاسب / مهندس)">
        </div>
        <button class="btn-primary" style="margin-top:12px;" onclick="createNewUser()">إنشاء الحساب</button>
        <p id="userMsg" style="margin-top:10px; color:#4ade80;"></p>
      </div>
      <div class="card">
        <div id="usersListContainer"></div>
      </div>
    `;
    renderUsersList();
  }
}

// ===== دوال المعاملات المالية =====
function renderTxTypeDropdown() {
  const el = document.getElementById("txType");
  if (!el) return;
  el.innerHTML = txTypes.map((t) => `<option value="${t}">${t}</option>`).join("");
}

async function saveTransaction() {
  const date = document.getElementById("txDate")?.value;
  const kind = document.getElementById("txKind")?.value;
  const type = document.getElementById("txType")?.value;
  const amount = Number(document.getElementById("txAmount")?.value || 0);
  const desc = (document.getElementById("txDesc")?.value || "").trim();
  const filesInput = document.getElementById("txFiles");
  const msgEl = document.getElementById("txMsg");

  if (!date || amount <= 0) {
    alert("من فضلك أدخل التاريخ والمبلغ بشكل صحيح");
    return;
  }
  if (!filesInput || !filesInput.files || filesInput.files.length === 0) {
    alert("لازم ترفق صورة الفاتورة أو ملف PDF قبل الحفظ");
    return;
  }

  try {
    if (msgEl) {
      msgEl.style.color = "#facc15";
      msgEl.innerText = "جاري رفع المرفقات وحفظ المعاملة...";
    }
    const attachments = await uploadFilesList("txFiles");
    await db.collection("transactions").add({
      date,
      kind,
      type,
      amount,
      desc,
      attachments,
      createdBy: currentUserProfile?.name || currentUserProfile?.email || "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (msgEl) {
      msgEl.style.color = "#4ade80";
      msgEl.innerText = "✅ تم حفظ المعاملة والمرفقات بنجاح";
    }
    document.getElementById("txAmount").value = "";
    document.getElementById("txDesc").value = "";
    filesInput.value = "";
  } catch (err) {
    if (msgEl) {
      msgEl.style.color = "#f87171";
      msgEl.innerText = "❌ خطأ: " + err.message;
    }
  }
}

function getFilteredTransactions() {
  const q = (document.getElementById("txSearch")?.value || "").trim().toLowerCase();
  const kind = document.getElementById("txKindFilter")?.value || "";
  const from = document.getElementById("txFromDate")?.value || "";
  const to = document.getElementById("txToDate")?.value || "";

  return transactions.filter((t) => {
    if (kind && t.kind !== kind) return false;
    if (from && (t.date || "") < from) return false;
    if (to && (t.date || "") > to) return false;
    if (q) {
      const hay = `${t.desc || ""} ${t.type || ""} ${t.createdBy || ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function clearTxDates() {
  const f = document.getElementById("txFromDate");
  const t = document.getElementById("txToDate");
  if (f) f.value = "";
  if (t) t.value = "";
  renderTxList();
}

function renderTxList() {
  const container = document.getElementById("txTableContainer");
  const summaryEl = document.getElementById("txPeriodSummary");
  if (!container) return;

  const list = getFilteredTransactions();
  const totalIn = list.filter((t) => t.kind === "وارد").reduce((s, t) => s + Number(t.amount || 0), 0);
  const totalOut = list.filter((t) => t.kind === "منصرف").reduce((s, t) => s + Number(t.amount || 0), 0);
  const net = totalIn - totalOut;

  if (summaryEl) {
    summaryEl.innerHTML = `
      <div style="background:#052e16; border:1px solid #166534; padding:8px 14px; border-radius:8px; color:#4ade80;">الوارد: <b>${totalIn.toLocaleString()} ج.م</b></div>
      <div style="background:#450a0a; border:1px solid #991b1b; padding:8px 14px; border-radius:8px; color:#f87171;">المنصرف: <b>${totalOut.toLocaleString()} ج.م</b></div>
      <div style="background:#1e293b; border:1px solid #334155; padding:8px 14px; border-radius:8px; color:#e2e8f0;">الصافي: <b>${net.toLocaleString()} ج.م</b></div>
    `;
  }

  if (!list.length) {
    container.innerHTML = '<p style="color:#9ca3af;">لا توجد معاملات مطابقة للبحث.</p>';
    return;
  }

  const canDel = canUserModify();
  container.innerHTML = `
    <div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>النوع</th>
            <th>التصنيف</th>
            <th>المبلغ</th>
            <th>البيان</th>
            <th>المرفقات</th>
            ${canDel ? "<th>حذف</th>" : ""}
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (t) => `
            <tr>
              <td>${t.date || ""}</td>
              <td style="color:${t.kind === "وارد" ? "#4ade80" : "#f87171"}; font-weight:bold;">${t.kind || ""}</td>
              <td>${t.type || ""}</td>
              <td>${Number(t.amount || 0).toLocaleString()}</td>
              <td>${t.desc || ""}</td>
              <td>${renderAttachmentButtons(t.attachments)}</td>
              ${canDel ? `<td><button onclick="deleteDocById('transactions','${t.id}')" style="background:#dc2626;color:white;border:none;padding:4px 8px;border-radius:6px;cursor:pointer;">🗑️</button></td>` : ""}
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ===== دوال المخازن والأصناف =====
function renderStockItemsDropdowns() {
  const fEl = document.getElementById("itemFert");
  const aEl = document.getElementById("itemActive");
  if (fEl) {
    fEl.innerHTML = `<option value="">-- نوع السماد/المبيد --</option>` + fertTypes.map((x) => `<option value="${x.name}">${x.name}</option>`).join("");
  }
  if (aEl) {
    aEl.innerHTML = `<option value="">-- المادة الفعالة --</option>` + activeTypes.map((x) => `<option value="${x.name}">${x.name}</option>`).join("");
  }
}

async function saveStockItem() {
  const name = (document.getElementById("itemName")?.value || "").trim();
  const fert = document.getElementById("itemFert")?.value || "";
  const active = document.getElementById("itemActive")?.value || "";
  const unit = (document.getElementById("itemUnit")?.value || "").trim() || "وحدة";
  const msgEl = document.getElementById("itemMsg");

  if (!name) {
    alert("أدخل اسم الصنف");
    return;
  }
  await db.collection("stockItems").add({ name, fert, active, unit });
  if (msgEl) msgEl.innerText = "✅ تم إضافة الصنف بنجاح";
  document.getElementById("itemName").value = "";
  document.getElementById("itemUnit").value = "";
}

function getItemBalance(itemName) {
  return stockMoves.reduce((sum, m) => {
    if (m.item !== itemName) return sum;
    const q = Number(m.qty || 0);
    return m.type === "وارد" ? sum + q : sum - q;
  }, 0);
}

function renderItemsTable() {
  const container = document.getElementById("itemsTableContainer");
  if (!container) return;
  if (!stockItems.length) {
    container.innerHTML = '<p style="color:#9ca3af;">لا توجد أصناف مسجلة بعد.</p>';
    return;
  }
  const canDel = canUserModify();
  container.innerHTML = `
    <div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>الصنف</th>
            <th>النوع</th>
            <th>المادة الفعالة</th>
            <th>الوحدة</th>
            <th>الرصيد الحالي</th>
            ${canDel ? "<th>حذف</th>" : ""}
          </tr>
        </thead>
        <tbody>
          ${stockItems
            .map((i) => {
              const bal = getItemBalance(i.name);
              return `
                <tr>
                  <td>${i.name}</td>
                  <td>${i.fert || "-"}</td>
                  <td>${i.active || "-"}</td>
                  <td>${i.unit || "-"}</td>
                  <td style="font-weight:bold; color:${bal > 0 ? "#4ade80" : "#f87171"};">${bal}</td>
                  ${canDel ? `<td><button onclick="deleteDocById('stockItems','${i.id}')" style="background:#dc2626;color:white;border:none;padding:4px 8px;border-radius:6px;cursor:pointer;">🗑️</button></td>` : ""}
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

function renderStockDropdowns() {
  const el = document.getElementById("stItem");
  if (!el) return;
  el.innerHTML = stockItems.map((i) => `<option value="${i.name}">${i.name} (${i.unit || ""})</option>`).join("");
}

async function saveStockMove() {
  const date = document.getElementById("stDate")?.value;
  const type = document.getElementById("stType")?.value;
  const item = document.getElementById("stItem")?.value;
  const qty = Number(document.getElementById("stQty")?.value || 0);
  const note = (document.getElementById("stNote")?.value || "").trim();
  const filesInput = document.getElementById("stFiles");
  const msgEl = document.getElementById("stMsg");

  if (!date || !item || qty <= 0) {
    alert("أدخل التاريخ والصنف والكمية بشكل صحيح");
    return;
  }
  if (!filesInput || !filesInput.files || filesInput.files.length === 0) {
    alert("لازم ترفق صورة الإذن أو ملف PDF قبل الحفظ");
    return;
  }

  try {
    if (msgEl) {
      msgEl.style.color = "#facc15";
      msgEl.innerText = "جاري رفع المرفقات وحفظ حركة المخزن...";
    }
    const attachments = await uploadFilesList("stFiles");
    await db.collection("stockMoves").add({
      date,
      type,
      item,
      qty,
      note,
      attachments,
      createdBy: currentUserProfile?.name || currentUserProfile?.email || "",
      createdAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (msgEl) {
      msgEl.style.color = "#4ade80";
      msgEl.innerText = "✅ تم حفظ حركة المخزن والمرفقات بنجاح";
    }
    document.getElementById("stQty").value = "";
    document.getElementById("stNote").value = "";
    filesInput.value = "";
  } catch (err) {
    if (msgEl) {
      msgEl.style.color = "#f87171";
      msgEl.innerText = "❌ خطأ: " + err.message;
    }
  }
}

function clearStockFilters() {
  const iEl = document.getElementById("sumItemFilter");
  const dEl = document.getElementById("sumDateFilter");
  if (iEl) iEl.value = "";
  if (dEl) dEl.value = "";
  renderStockView();
}

function getFilteredStockMoves() {
  const itemF = document.getElementById("sumItemFilter")?.value || "";
  const dateF = document.getElementById("sumDateFilter")?.value || "";
  return stockMoves.filter((m) => {
    if (itemF && m.item !== itemF) return false;
    if (dateF && m.date !== dateF) return false;
    return true;
  });
}

function renderStockView() {
  const container = document.getElementById("stockTableContainer");
  if (!container) return;
  const list = getFilteredStockMoves();
  if (!list.length) {
    container.innerHTML = '<p style="color:#9ca3af;">لا توجد حركات مخزن مطابقة.</p>';
    return;
  }
  const canDel = canUserModify();
  container.innerHTML = `
    <div style="overflow-x:auto;">
      <table class="data-table">
        <thead>
          <tr>
            <th>التاريخ</th>
            <th>الحركة</th>
            <th>الصنف</th>
            <th>الكمية</th>
            <th>ملاحظات</th>
            <th>المرفقات</th>
            ${canDel ? "<th>حذف</th>" : ""}
          </tr>
        </thead>
        <tbody>
          ${list
            .map(
              (m) => `
            <tr>
              <td>${m.date || ""}</td>
              <td style="color:${m.type === "وارد" ? "#4ade80" : "#f87171"}; font-weight:bold;">${m.type || ""}</td>
              <td>${m.item || ""}</td>
              <td>${m.qty || 0}</td>
              <td>${m.note || ""}</td>
              <td>${renderAttachmentButtons(m.attachments)}</td>
              ${canDel ? `<td><button onclick="deleteDocById('stockMoves','${m.id}')" style="background:#dc2626;color:white;border:none;padding:4px 8px;border-radius:6px;cursor:pointer;">🗑️</button></td>` : ""}
            </tr>
          `
            )
            .join("")}
        </tbody>
      </table>
    </div>
  `;
}

// ===== التقارير والمهام =====
async function saveReport() {
  const date = document.getElementById("repDate")?.value;
  const repTitle = (document.getElementById("repTitle")?.value || "").trim();
  const repBody = (document.getElementById("repBody")?.value || "").trim();
  const msgEl = document.getElementById("repMsg");
  if (!repTitle || !repBody) {
    alert("أدخل عنوان التقرير وتفاصيله");
    return;
  }
  await db.collection("farmReports").add({
    date,
    title: repTitle,
    body: repBody,
    author: currentUserProfile?.name || currentUserProfile?.email || "",
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  if (msgEl) msgEl.innerText = "✅ تم حفظ التقرير";
  document.getElementById("repTitle").value = "";
  document.getElementById("repBody").value = "";
}

function renderReportsList() {
  const container = document.getElementById("reportsListContainer");
  if (!container) return;
  if (!farmReports.length) {
    container.innerHTML = '<div class="card"><p style="color:#9ca3af;">لا توجد تقارير بعد.</p></div>';
    return;
  }
  const canDel = canUserModify();
  container.innerHTML = farmReports
    .map(
      (r) => `
    <div class="card" style="margin-bottom:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <h4 style="margin:0;">${r.title}</h4>
        <span style="color:#9ca3af; font-size:12px;">${r.date || ""}</span>
      </div>
      <p style="margin:8px 0; white-space:pre-line;">${r.body}</p>
      <div style="display:flex; justify-content:space-between; align-items:center; font-size:12px; color:#9ca3af;">
        <span>بواسطة: ${r.author || "-"}</span>
        ${canDel ? `<button onclick="deleteDocById('farmReports','${r.id}')" style="background:#dc2626;color:white;border:none;padding:4px 8px;border-radius:6px;cursor:pointer;">حذف</button>` : ""}
      </div>
    </div>
  `
    )
    .join("");
}

async function saveTask() {
  const taskTitle = (document.getElementById("taskTitle")?.value || "").trim();
  const due = document.getElementById("taskDue")?.value || "";
  if (!taskTitle) return;
  await db.collection("farmTasks").add({
    title: taskTitle,
    due,
    done: false,
    createdAt: firebase.firestore.FieldValue.serverTimestamp()
  });
  document.getElementById("taskTitle").value = "";
}

async function toggleTaskDone(id, currentState) {
  await db.collection("farmTasks").doc(id).update({ done: !currentState });
}

function renderTasksList() {
  const container = document.getElementById("tasksListContainer");
  if (!container) return;
  if (!farmTasks.length) {
    container.innerHTML = '<div class="card"><p style="color:#9ca3af;">لا توجد مهام مسجلة.</p></div>';
    return;
  }
  const canDel = canUserModify();
  container.innerHTML = farmTasks
    .map(
      (t) => `
    <div class="card" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; gap:10px;">
      <label style="display:flex; align-items:center; gap:10px; cursor:pointer; text-decoration:${t.done ? "line-through" : "none"}; opacity:${t.done ? "0.6" : "1"};">
        <input type="checkbox" ${t.done ? "checked" : ""} onchange="toggleTaskDone('${t.id}', ${!!t.done})">
        <span>${t.title} <small style="color:#9ca3af;">(${t.due || ""})</small></span>
      </label>
      ${canDel ? `<button onclick="deleteDocById('farmTasks','${t.id}')" style="background:#dc2626;color:white;border:none;padding:4px 8px;border-radius:6px;cursor:pointer;">🗑️</button>` : ""}
    </div>
  `
    )
    .join("");
}

// ===== إدارة المستخدمين (أدمن فقط) =====
async function createNewUser() {
  const name = (document.getElementById("newUserName")?.value || "").trim();
  const email = (document.getElementById("newUserEmail")?.value || "").trim().toLowerCase();
  const pass = document.getElementById("newUserPass")?.value || "";
  const role = (document.getElementById("newUserRole")?.value || "").trim() || "مستخدم";
  const msgEl = document.getElementById("userMsg");

  if (!name || !email || pass.length < 6) {
    alert("أدخل الاسم والإيميل وكلمة مرور لا تقل عن 6 أحرف");
    return;
  }

  let secondaryApp = null;
  try {
    secondaryApp = firebase.initializeApp(firebaseConfig, "SecondaryUserCreate_" + Date.now());
    await secondaryApp.auth().createUserWithEmailAndPassword(email, pass);
    await db.collection("users").doc(email).set({
      name,
      role,
      perms: ["tx"],
      canDelete: false,
      updatedAt: firebase.firestore.FieldValue.serverTimestamp()
    });
    if (msgEl) msgEl.innerText = "✅ تم إنشاء حساب المستخدم بنجاح";
    document.getElementById("newUserName").value = "";
    document.getElementById("newUserEmail").value = "";
    document.getElementById("newUserPass").value = "";
    document.getElementById("newUserRole").value = "";
  } catch (err) {
    alert("خطأ في إنشاء الحساب: " + err.message);
  } finally {
    if (secondaryApp) await secondaryApp.delete();
  }
}

async function toggleUserPerm(email, perm, checked) {
  const user = allUsers.find((u) => u.id === email);
  if (!user) return;
  let perms = Array.isArray(user.perms) ? [...user.perms] : [];
  if (checked && !perms.includes(perm)) perms.push(perm);
  if (!checked) perms = perms.filter((p) => p !== perm);
  await db.collection("users").doc(email).update({
    perms,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}

async function toggleUserCanDelete(email, checked) {
  await db.collection("users").doc(email).update({
    canDelete: checked,
    updatedAt: firebase.firestore.FieldValue.serverTimestamp()
  });
}

function renderUsersList() {
  const container = document.getElementById("usersListContainer");
  if (!container) return;
  const permList = [
    { key: "tx", label: "معاملات" },
    { key: "balance", label: "الرصيد" },
    { key: "stock", label: "مخازن" },
    { key: "reports", label: "تقارير" },
    { key: "tasks", label: "مهام" }
  ];

  container.innerHTML = allUsers
    .map((u) => {
      const perms = Array.isArray(u.perms) ? u.perms : [];
      const isAdm = u.role === "admin";
      return `
        <div style="border-bottom:1px solid #27272a; padding:12px 0;">
          <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
            <div><b>${u.name || u.id}</b> <small style="color:#9ca3af;">(${u.id})</small></div>
            <span style="color:#4ade80; font-size:13px;">${isAdm ? "مدير النظام" : (u.role || "مستخدم")}</span>
          </div>
          ${
            isAdm
              ? '<div style="font-size:12px; color:#9ca3af;">يمتلك كل الصلاحيات تلقائياً</div>'
              : `<div style="display:flex; gap:12px; flex-wrap:wrap; font-size:13px;">
                  ${permList
                    .map(
                      (p) => `
                    <label style="display:flex; align-items:center; gap:4px; cursor:pointer;">
                      <input type="checkbox" ${perms.includes(p.key) ? "checked" : ""} onchange="toggleUserPerm('${u.id}','${p.key}',this.checked)">
                      <span>${p.label}</span>
                    </label>
                  `
                    )
                    .join("")}
                  <label style="display:flex; align-items:center; gap:4px; cursor:pointer; color:#f87171;">
                    <input type="checkbox" ${u.canDelete ? "checked" : ""} onchange="toggleUserCanDelete('${u.id}',this.checked)">
                    <span>صلاحية الحذف</span>
                  </label>
                </div>`
          }
        </div>
      `;
    })
    .join("");
}

// ===== الحذف العام =====
async function deleteDocById(col, id) {
  if (!canUserModify()) {
    alert("ليس لديك صلاحية الحذف");
    return;
  }
  if (!confirm("هل أنت متأكد من الحذف؟")) return;
  await db.collection(col).doc(id).delete();
}

// ===== التصدير إلى Excel (.xlsx) =====
function downloadCSV(filename, headers, rows) {
  if (typeof XLSX !== "undefined") {
    const aoa = [headers, ...rows];
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = headers.map((h, i) => {
      const maxLen = Math.max(
        String(h).length,
        ...rows.map((r) => String(r[i] ?? "").length)
      );
      return { wch: Math.min(Math.max(maxLen + 4, 12), 45) };
    });
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, "البيانات");
    XLSX.writeFile(wb, filename.replace(/\.csv$/i, "") + ".xlsx");
    return;
  }

  const csvContent =
    "\uFEFF" +
    [headers, ...rows]
      .map((r) => r.map((v) => `"${String(v ?? "").replace(/"/g, '""')}"`).join(";"))
      .join("\n");
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = filename.replace(/\.xlsx$/i, "") + ".csv";
  link.click();
}

function exportTxCSV() {
  const list = getFilteredTransactions();
  const headers = ["التاريخ", "النوع", "التصنيف", "المبلغ", "البيان", "بواسطة"];
  const rows = list.map((t) => [t.date || "", t.kind || "", t.type || "", t.amount || 0, t.desc || "", t.createdBy || ""]);
  downloadCSV("معاملات_المزرعة", headers, rows);
}

function exportItemsCSV() {
  const headers = ["الصنف", "النوع", "المادة الفعالة", "الوحدة", "الرصيد الحالي"];
  const rows = stockItems.map((i) => [i.name || "", i.fert || "", i.active || "", i.unit || "", getItemBalance(i.name)]);
  downloadCSV("أصناف_المخزن", headers, rows);
}

function exportStockCSV() {
  const list = getFilteredStockMoves();
  const headers = ["التاريخ", "الحركة", "الصنف", "الكمية", "ملاحظات", "بواسطة"];
  const rows = list.map((m) => [m.date || "", m.type || "", m.item || "", m.qty || 0, m.note || "", m.createdBy || ""]);
  downloadCSV("حركات_المخزن", headers, rows);
}
