const firebaseConfig = {
  apiKey: "AIzaSyC9fHLtlyVq-LYiqgRAw-3SRtE7Zi8_nVo",
  authDomain: "farm-app-51f52.firebaseapp.com",
  projectId: "farm-app-51f52",
  storageBucket: "farm-app-51f52.firebasestorage.app",
  messagingSenderId: "235369376282",
  appId: "1:235369376282:web:55615884625a4beadd3fa3",
  measurementId: "G-9BJV5BQD92"
};

const CLOUDINARY_CLOUD = "dcfhuxxy";
const CLOUDINARY_PRESET = "farm_app";

firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
const auth = firebase.auth();

let transactions = [], customTypes = [], customFertTypes = [], customActiveTypes = [];
let stockItems = [], stockMoves = [], farmReports = [], farmTasks = [], farmUsers = [];
let currentPage = "add-tx";
let sortNewestFirst = true;
let stockDetailedView = false;
let editingTxId = null, editingMoveId = null, editingItemId = null, editingTaskId = null;
let unsubs = [];

let currentUserRole = null;
let currentUserPerms = [];
let currentUserCanDelete = false;
let currentUserName = "";
let currentUserEmail = "";

const ROLE_DEFAULT_PERMS = {
  admin: ["tx", "balance", "stock", "reports", "tasks"],
  accountant: ["tx", "balance", "reports"],
  storekeeper: ["stock", "tasks"],
  supervisor: ["reports", "tasks"]
};

const ROLE_LABELS = {
  admin: "مدير عام",
  accountant: "محاسب",
  storekeeper: "أمين مخزن",
  supervisor: "مشرف"
};

const PERM_OPTIONS = [
  { key: "tx", label: "المعاملات (إضافة وعرض)" },
  { key: "balance", label: "رصيد الخزينة" },
  { key: "stock", label: "المخازن (حركات وأصناف)" },
  { key: "reports", label: "التقارير العامة" },
  { key: "tasks", label: "المهامات" }
];

function hasUserPerm(perm) {
  return currentUserRole === "admin" || currentUserPerms.includes(perm);
}

function canUserModify() {
  return currentUserRole === "admin" || currentUserCanDelete === true;
}

function getAllowedPages() {
  const pages = [];
  if (hasUserPerm("tx")) pages.push("add-tx", "list-tx");
  if (hasUserPerm("balance")) pages.push("balance");
  if (hasUserPerm("stock")) pages.push("add-stock", "stock-list", "items");
  if (hasUserPerm("reports")) pages.push("reports");
  if (hasUserPerm("tasks")) pages.push("tasks");
  if (currentUserRole === "admin") pages.push("users");
  return pages;
}

auth.onAuthStateChanged(async (user) => {
  if (user) {
    currentUserEmail = (user.email || "").toLowerCase();
    try {
      const userDoc = await db.collection("users").doc(currentUserEmail).get();
      if (!userDoc.exists) {
        document.getElementById("loginErr").innerText = "حسابك غير مسجل في صلاحيات النظام. تواصل مع المدير.";
        await auth.signOut();
        return;
      }
      const data = userDoc.data();
      currentUserRole = data.role || "supervisor";
      currentUserPerms = Array.isArray(data.perms) ? data.perms : (ROLE_DEFAULT_PERMS[currentUserRole] || []);
      currentUserCanDelete = currentUserRole === "admin" ? true : !!data.canDelete;
      currentUserName = data.name || currentUserEmail;

      const allowed = getAllowedPages();
      if (allowed.length === 0) {
        document.getElementById("loginErr").innerText = "لا توجد صفحات مفعلة لحسابك حالياً. تواصل مع المدير.";
        await auth.signOut();
        return;
      }

      const infoBox = document.getElementById("userInfoBox");
      if (infoBox) {
        infoBox.innerHTML = `<strong style="color:#4ade80;">${currentUserName}</strong><br><span>${ROLE_LABELS[currentUserRole] || currentUserRole}</span>`;
      }

      applyRoleUI();
      document.getElementById("loginScreen").style.display = "none";
      document.getElementById("appLayout").style.display = "flex";
      startListeners();
      showPage(allowed[0]);
    } catch (err) {
      document.getElementById("loginErr").innerText = "حصل خطأ في تحميل الصلاحيات: " + err.message;
      await auth.signOut();
    }
  } else {
    unsubs.forEach((u) => u());
    unsubs = [];
    currentUserRole = null;
    currentUserPerms = [];
    currentUserCanDelete = false;
    currentUserName = "";
    currentUserEmail = "";
    farmUsers = [];
    document.getElementById("loginScreen").style.display = "flex";
    document.getElementById("appLayout").style.display = "none";
  }
});

function applyRoleUI() {
  const showTx = hasUserPerm("tx");
  const showBal = hasUserPerm("balance");
  document.getElementById("group-tx").style.display = (showTx || showBal) ? "block" : "none";
  document.querySelectorAll("#group-tx .menu-item").forEach((btn) => {
    const oc = btn.getAttribute("onclick") || "";
    if (oc.includes("'balance'")) btn.style.display = showBal ? "block" : "none";
    else btn.style.display = showTx ? "block" : "none";
  });

  document.getElementById("group-stock").style.display = hasUserPerm("stock") ? "block" : "none";
  document.getElementById("group-reports").style.display = hasUserPerm("reports") ? "block" : "none";
  document.getElementById("group-tasks").style.display = hasUserPerm("tasks") ? "block" : "none";
  document.getElementById("group-users").style.display = currentUserRole === "admin" ? "block" : "none";
}

function startListeners() {
  if (unsubs.length > 0 || !currentUserRole) return;

  if (hasUserPerm("tx") || hasUserPerm("balance")) {
    unsubs.push(
      db.collection("transactions").orderBy("createdAt").onSnapshot((snap) => {
        transactions = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
        if (currentPage === "list-tx") renderTxCards();
        if (["balance", "reports"].includes(currentPage)) showPage(currentPage);
      })
    );
  }

  if (hasUserPerm("tx")) {
    unsubs.push(
      db.collection("txTypes").orderBy("createdAt").onSnapshot((snap) => {
        customTypes = snap.docs.map((d) => d.data().name);
        if (currentPage === "add-tx") renderTxTypeOptions();
      })
    );
  }

  if (hasUserPerm("stock")) {
    unsubs.push(
      db.collection("fertTypes").orderBy("createdAt").onSnapshot((snap) => {
        customFertTypes = snap.docs.map((d) => d.data().name);
        if (currentPage === "add-stock") renderStockDropdowns();
      }),
      db.collection("activeTypes").orderBy("createdAt").onSnapshot((snap) => {
        customActiveTypes = snap.docs.map((d) => d.data().name);
        if (currentPage === "add-stock") renderStockDropdowns();
      }),
      db.collection("stockItems").orderBy("createdAt").onSnapshot((snap) => {
        stockItems = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
        if (currentPage === "items") renderItemCards();
        if (currentPage === "reports") showPage(currentPage);
        if (currentPage === "add-stock") renderStockDropdowns();
        if (currentPage === "stock-list") renderStockView();
      }),
      db.collection("stockMoves").orderBy("createdAt").onSnapshot((snap) => {
        stockMoves = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
        if (currentPage === "stock-list") renderStockView();
        if (currentPage === "items") renderItemCards();
      })
    );
  }

  if (hasUserPerm("reports")) {
    unsubs.push(
      db.collection("farmReports").orderBy("createdAt").onSnapshot((snap) => {
        farmReports = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
        if (currentPage === "reports") showPage(currentPage);
      })
    );
  }

  if (hasUserPerm("tasks")) {
    unsubs.push(
      db.collection("farmTasks").orderBy("createdAt").onSnapshot((snap) => {
        farmTasks = snap.docs.map((d) => ({ docId: d.id, ...d.data() }));
        if (currentPage === "tasks") renderTaskCards();
        if (currentPage === "reports") showPage(currentPage);
      })
    );
  }

  if (currentUserRole === "admin") {
    unsubs.push(
      db.collection("users").onSnapshot((snap) => {
        farmUsers = snap.docs.map((d) => ({ email: d.id, ...d.data() }));
        if (currentPage === "users") renderUsersList();
      })
    );
  }
}

function loginUser() {
  let email = document.getElementById("loginEmail").value.trim();
  let pass = document.getElementById("loginPass").value;
  let errEl = document.getElementById("loginErr");
  errEl.innerText = "";
  auth.signInWithEmailAndPassword(email, pass).catch((err) => {
    errEl.innerText = err.message;
  });
}

function logoutUser() {
  auth.signOut();
}

function renderAttachmentButtons(attachments) {
  return (attachments || []).map((f, idx) => {
    const link = f.url || f.data;
    if (!link) return `<span style="font-size:12px; color:#a1a1aa;">📄 ${f.name}</span>`;
    const label = f.type === "pdf" || (f.name && f.name.toLowerCase().endsWith(".pdf")) ? `📄 PDF ${idx + 1}` : `📎 مرفق ${idx + 1}`;
    return `<button onclick="viewAttachment('${link}')" style="background:#3b82f6; color:white; border:none; padding:3px 8px; border-radius:5px; font-size:12px; cursor:pointer; margin-left:4px;">${label}</button>`;
  }).join("");
}

function showPage(page, keepEdit) {
  const allowed = getAllowedPages();
  if (currentUserRole && !allowed.includes(page)) {
    page = allowed[0];
  }
  currentPage = page;
  document.querySelector(".sidebar").classList.remove("open");
  if (!keepEdit) {
    editingTxId = null;
    editingMoveId = null;
    editingItemId = null;
    editingTaskId = null;
  }
  document.querySelectorAll(".menu-item").forEach(function (btn) {
    const onclickAttr = btn.getAttribute("onclick") || "";
    btn.classList.toggle("active", onclickAttr.includes("'" + page + "'"));
  });

  let title = document.getElementById("pageTitle");
  let body = document.getElementById("pageBody");
  let today = new Date().toISOString().split("T")[0];

  if (page === "add-tx") {
    title.innerText = editingTxId ? "تعديل معاملة" : "إضافة معاملة";
    body.innerHTML = `
      <div class="form-group">
        <label>تاريخ *</label>
        <input type="date" id="txDate" value="${today}">
      </div>
      <div class="form-group">
        <label>وارد</label>
        <input type="number" id="txIncome" placeholder="0">
      </div>
      <div class="form-group">
        <label>منصرف</label>
        <input type="number" id="txExpense" placeholder="0">
      </div>
      <div class="form-group">
        <label>وصف *</label>
        <input type="text" id="txDesc" placeholder="مثال: ملو انبوبة لاستراحة">
      </div>
      <div class="form-group">
        <label>نوع *</label>
        <input type="text" id="txTypeSearch" oninput="renderTxTypeOptions()" placeholder="🔍 بحث في الأنواع..." style="margin-bottom:8px;">
        <div style="display:flex; gap:8px;">
          <select id="txType" style="flex:1;"></select>
          <button type="button" onclick="toggleBox('newTypeBox')" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:20px; cursor:pointer;">+</button>
        </div>
        <div id="newTypeBox" style="display:none; margin-top:8px; gap:8px;">
          <input type="text" id="newTypeInput" placeholder="اكتب اسم النوع الجديد..." style="flex:1;">
          <button type="button" onclick="saveNewTxType()" class="btn-primary">حفظ النوع</button>
        </div>
      </div>
      <div class="form-group">
        <label>مرفق إجباري — صورة أو PDF (حتى 10 ملفات) *</label>
        <input type="file" id="txFiles" multiple accept="image/*,.pdf">
      </div>
      <button class="btn-primary" onclick="saveTransaction()">تم</button>
      <p id="txMsg" style="margin-top:12px; color:#4ade80;"></p>
    `;
    renderTxTypeOptions();
  } else if (page === "list-tx") {
    title.innerText = "بيان معاملات - للمحاسب";
    body.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
        <input type="text" id="txSearch" oninput="renderTxCards()" placeholder="🔍 بحث بالوصف أو النوع..." style="flex:2; min-width:160px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button onclick="toggleSort('list-tx')" style="background:#3f3f46; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">⇅ ترتيب</button>
        <button onclick="exportTxCSV()" style="background:#16a34a; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
        <button onclick="showPage('add-tx')" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:20px; cursor:pointer;">+</button>
      </div>
      <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap; align-items:center;">
        <span style="color:#a1a1aa; font-size:13px;">من:</span>
        <input type="date" id="txFromDate" onchange="renderTxCards()" style="flex:1; min-width:130px; padding:8px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <span style="color:#a1a1aa; font-size:13px;">إلى:</span>
        <input type="date" id="txToDate" onchange="renderTxCards()" style="flex:1; min-width:130px; padding:8px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button onclick="clearTxDates()" style="background:#3f3f46; color:white; border:none; padding:8px 12px; border-radius:8px; cursor:pointer;">الكل</button>
      </div>
      <div id="txPeriodSummary" style="margin-bottom:14px;"></div>
      <div id="txCards"></div>
    `;
    renderTxCards();
  } else if (page === "balance") {
    title.innerText = "رصيد";
    let totalIn = 0, totalOut = 0;
    transactions.forEach(function (tx) {
      totalIn += tx.income;
      totalOut += tx.expense;
    });
    let net = totalIn - totalOut;
    let color = net >= 0 ? "#16a34a" : "#ef4444";
    body.innerHTML = `
      <div style="background:white; color:#18181b; padding:30px; border-radius:12px; text-align:center;">
        <div style="font-size:38px; font-weight:bold; color:${color};" dir="ltr">
          ${net.toLocaleString("en-US", { minimumFractionDigits: 2 })}
        </div>
        <div style="color:#52525b; margin-top:8px; font-size:16px;">رصيد متبقي في الخزينة</div>
      </div>
      <div style="display:flex; justify-content:space-around; margin-top:18px; color:#d4d4d8;">
        <div>إجمالي الوارد: <strong style="color:#4ade80;">${totalIn.toLocaleString()}</strong></div>
        <div>إجمالي المنصرف: <strong style="color:#f87171;">${totalOut.toLocaleString()}</strong></div>
      </div>
    `;
  } else if (page === "items") {
    title.innerText = "بيان جميع الأصناف";
    body.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
        <input type="text" id="newItemName" placeholder="اسم الصنف" style="flex:2; min-width:150px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <input type="text" id="newItemUnit" placeholder="الوحدة (كيلو / لتر)" style="flex:1; min-width:100px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <input type="text" id="newItemCat" placeholder="التصنيف (سماد / مبيد)" style="flex:1; min-width:120px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button id="saveItemBtn" class="btn-primary" onclick="addItem()">إضافة صنف</button>
      </div>
      <div style="display:flex; gap:8px; margin-bottom:16px;">
        <input type="text" id="itemSearch" oninput="renderItemCards()" placeholder="🔍 بحث في الأصناف أو التصنيف..." style="flex:1; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button onclick="toggleSort('items')" style="background:#3f3f46; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">⇅ ترتيب</button>
        <button onclick="exportItemsCSV()" style="background:#16a34a; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
      </div>
      <div id="itemCards"></div>
    `;
    renderItemCards();
  } else if (page === "add-stock") {
    title.innerText = editingMoveId ? "تعديل حركة مخزن" : "إضافة حركة مخزن";
    body.innerHTML = `
      <div class="form-group">
        <label>تاريخ *</label>
        <input type="date" id="stDate" value="${today}">
      </div>
      <div class="form-group">
        <label>وارد كمية</label>
        <input type="number" id="stIn" placeholder="0">
      </div>
      <div class="form-group">
        <label>منصرف كمية</label>
        <input type="number" id="stOut" placeholder="0">
      </div>
      <div class="form-group">
        <label>الصنف *</label>
        <div style="display:flex; gap:8px;">
          <select id="stItem" style="flex:1;"></select>
          <button type="button" onclick="toggleBox('quickItemBox')" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:20px; cursor:pointer;">+</button>
        </div>
        <div id="quickItemBox" style="display:none; margin-top:8px; gap:8px;">
          <input type="text" id="qItemName" placeholder="اسم الصنف الجديد..." style="flex:2;">
          <input type="text" id="qItemUnit" placeholder="الوحدة" style="flex:1;">
          <button type="button" onclick="saveQuickItem()" class="btn-primary">حفظ</button>
        </div>
      </div>
      <div class="form-group">
        <label>نوع التسميد</label>
        <div style="display:flex; gap:8px;">
          <select id="stFertType" style="flex:1;"></select>
          <button type="button" onclick="toggleBox('quickFertBox')" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:20px; cursor:pointer;">+</button>
        </div>
        <div id="quickFertBox" style="display:none; margin-top:8px; gap:8px;">
          <input type="text" id="qFertName" placeholder="نوع تسميد جديد..." style="flex:1;">
          <button type="button" onclick="saveQuickOption('fertTypes', 'qFertName', 'quickFertBox')" class="btn-primary">حفظ</button>
        </div>
      </div>
      <div class="form-group">
        <label>المادة الفعالة</label>
        <div style="display:flex; gap:8px;">
          <select id="stActive" style="flex:1;"></select>
          <button type="button" onclick="toggleBox('quickActiveBox')" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:20px; cursor:pointer;">+</button>
        </div>
        <div id="quickActiveBox" style="display:none; margin-top:8px; gap:8px;">
          <input type="text" id="qActiveName" placeholder="مادة فعالة جديدة..." style="flex:1;">
          <button type="button" onclick="saveQuickOption('activeTypes', 'qActiveName', 'quickActiveBox')" class="btn-primary">حفظ</button>
        </div>
      </div>
      <div class="form-group">
        <label>الوصف</label>
        <input type="text" id="stNote" placeholder="الوصف...">
      </div>
      <div class="form-group">
        <label>مرفق إجباري — صورة أو PDF (حتى 10 ملفات) *</label>
        <input type="file" id="stFiles" multiple accept="image/*,.pdf">
      </div>
      <button class="btn-primary" onclick="saveStockMove()">Submit</button>
      <p id="stMsg" style="margin-top:12px; color:#4ade80;"></p>
    `;
    renderStockDropdowns();
  } else if (page === "stock-list") {
    title.innerText = "بيان حركات مجمع";
    let itemOpts = stockItems.map((i) => `<option value="${i.name}">${i.name}</option>`).join("");
    body.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:14px; flex-wrap:wrap;">
        <select id="sumItemFilter" onchange="renderStockView()" style="flex:1; min-width:140px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
          <option value="">كل الأصناف</option>
          ${itemOpts}
        </select>
        <input type="date" id="sumDateFilter" onchange="renderStockView()" style="flex:1; min-width:140px; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button onclick="clearStockFilters()" style="background:#3f3f46; color:white; border:none; padding:0 12px; border-radius:8px; cursor:pointer;">الكل</button>
      