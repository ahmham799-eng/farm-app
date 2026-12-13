const firebaseConfig = {
  apiKey: "AIzaSyC9fHLtlyVq-LYiqgRAw-3SRtE7Zi8_nVo",
  authDomain: "farm-app-51f52.firebaseapp.com",
  projectId: "farm-app-51f52",
  storageBucket: "farm-app-51f52.firebasestorage.app",
  messagingSenderId: "235369376282",
  appId: "1:235369376282:web:55615884625a4beadd3fa3",
  measurementId: "G-9BJV5BQD92"
};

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
        <label>مرفق (يُسمح بما يصل إلى 10)</label>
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
        <label>مرفق (يُسمح بما يصل إلى 10)</label>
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
        <button onclick="toggleStockMode()" id="stockModeBtn" style="background:#2563eb; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">عرض التفصيلي</button>
        <button onclick="exportStockCSV()" style="background:#16a34a; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">📥 إكسل</button>
        <button onclick="showPage('add-stock')" style="background:#22c55e; color:#052e16; font-weight:bold; border:none; padding:0 14px; border-radius:8px; font-size:18px; cursor:pointer;">+</button>
      </div>
      <div id="stockContainer"></div>
    `;
    renderStockView();
  } else if (page === "reports") {
    title.innerText = "تقارير عامة";
    let totalIn = 0, totalOut = 0;
    transactions.forEach((tx) => { totalIn += tx.income; totalOut += tx.expense; });
    let pendingTasks = farmTasks.filter((t) => !t.done).length;

    let canSeeFinance = hasUserPerm("tx") || hasUserPerm("balance");
    let canSeeStock = hasUserPerm("stock");
    let canSeeTasks = hasUserPerm("tasks");
    let canDel = canUserModify();

    let summaryCards = `
      ${canSeeFinance ? `<div style="background:#18181b; padding:14px; border-radius:8px; border:1px solid #3f3f46;">
        <div style="color:#a1a1aa; font-size:13px;">صافي الخزينة</div>
        <strong style="font-size:20px; color:#4ade80;">${(totalIn - totalOut).toLocaleString()}</strong>
      </div>` : ""}
      ${canSeeStock ? `<div style="background:#18181b; padding:14px; border-radius:8px; border:1px solid #3f3f46;">
        <div style="color:#a1a1aa; font-size:13px;">أصناف المخزن</div>
        <strong style="font-size:20px; color:#60a5fa;">${stockItems.length}</strong>
      </div>` : ""}
      ${canSeeTasks ? `<div style="background:#18181b; padding:14px; border-radius:8px; border:1px solid #3f3f46;">
        <div style="color:#a1a1aa; font-size:13px;">مهام قيد التنفيذ</div>
        <strong style="font-size:20px; color:#facc15;">${pendingTasks}</strong>
      </div>` : ""}
    `;

    let repHtml = farmReports.slice().reverse().map((r) => {
      let filesHtml = (r.attachments || []).map((f, idx) =>
        f.data ? `<button onclick="viewAttachment('${f.data}')" style="background:#3b82f6; color:white; border:none; padding:4px 10px; border-radius:5px; font-size:12px; cursor:pointer; margin-left:4px;">📎 عرض الملف ${idx + 1}</button>` : `<span style="font-size:12px; color:#a1a1aa;">📄 ${f.name}</span>`
      ).join("");

      return `
        <div style="background:#18181b; padding:14px; border-radius:8px; margin-top:10px; border:1px solid #3f3f46;">
          <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
            <strong>${r.title}</strong>
            <span style="color:#a1a1aa; font-size:13px;">${r.date}</span>
          </div>
          ${r.details ? `<p style="color:#d4d4d8; margin-bottom:8px;">${r.details}</p>` : ""}
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px;">
            <div>${filesHtml}</div>
            ${canDel ? `<button onclick="deleteReport('${r.docId}')" style="background:#ef4444; color:white; border:none; padding:4px 10px; border-radius:5px; cursor:pointer;">حذف</button>` : ""}
          </div>
        </div>
      `;
    }).join("");

    body.innerHTML = `
      <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(140px, 1fr)); gap:12px; margin-bottom:24px; text-align:center;">
        ${summaryCards}
      </div>

      <h3 style="margin-bottom:12px;">إضافة تقرير أو ملف</h3>
      <div class="form-group">
        <label>تاريخ</label>
        <input type="date" id="repDate" value="${today}">
      </div>
      <div class="form-group">
        <label>العنوان *</label>
        <input type="text" id="repTitle" placeholder="مثال: رسم تخطيطي للمزرعة">
      </div>
      <div class="form-group">
        <label>التفاصيل (اختياري)</label>
        <input type="text" id="repDetails" placeholder="اكتب ملخص أو ملاحظات...">
      </div>
      <div class="form-group">
        <label>الملف (يُسمح بما يصل إلى 10)</label>
        <input type="file" id="repFiles" multiple accept="image/*,.pdf">
      </div>
      <button class="btn-primary" onclick="addReport()">حفظ التقرير</button>
      <div style="margin-top:20px;">${repHtml}</div>
    `;
  } else if (page === "tasks") {
    title.innerText = "مهام تحت التنفيذ";
    body.innerHTML = `
      <div style="display:flex; gap:8px; margin-bottom:16px;">
        <input type="text" id="taskSearch" oninput="renderTaskCards()" placeholder="🔍 بحث في المهام أو المسؤول..." style="flex:1; padding:10px; background:#18181b; color:white; border:1px solid #3f3f46; border-radius:8px;">
        <button onclick="toggleSort('tasks')" style="background:#3f3f46; color:white; border:none; padding:0 14px; border-radius:8px; cursor:pointer;">⇅ ترتيب</button>
        <button onclick="toggleTaskForm()" style="background:#3b82f6; color:white; border:none; padding:0 16px; border-radius:8px; font-size:15px; cursor:pointer;">+ إضافة مهمة</button>
      </div>

      <div id="taskFormBox" style="display:none; background:#18181b; padding:18px; border-radius:10px; border:1px solid #3f3f46; margin-bottom:18px;">
        <div class="form-group">
          <label>اسم المهمة *</label>
          <input type="text" id="fTaskTitle" placeholder="مثال: صيانة شبكة الري">
        </div>
        <div class="form-group">
          <label>تفاصيل *</label>
          <input type="text" id="fTaskDetails" placeholder="اكتب تفاصيل المهمة...">
        </div>
        <div class="form-group">
          <label>مهام مكلفة من *</label>
          <input type="text" id="fTaskFrom" placeholder="اسم المكلف بالمهمة">
        </div>
        <div class="form-group">
          <label>مهام مكلفة إلى *</label>
          <input type="text" id="fTaskTo" placeholder="اسم المنفذ">
        </div>
        <div class="form-group">
          <label>تاريخ إنجاز المطلوب</label>
          <input type="date" id="fTaskDue" value="${today}">
        </div>
        <div class="form-group">
          <label>الأولوية</label>
          <select id="fTaskPriority">
            <option value="">- تحديد -</option>
            <option value="عادي">عادي</option>
            <option value="متوسط">متوسط</option>
            <option value="عاجل">عاجل</option>
          </select>
        </div>
        <div class="form-group" style="display:flex; align-items:center; gap:10px;">
          <input type="checkbox" id="fTaskDone" style="width:auto;">
          <label style="margin:0;">تم التنفيذ</label>
        </div>
        <div class="form-group">
          <label>ملاحظات</label>
          <input type="text" id="fTaskNotes" placeholder="ملاحظات إضافية...">
        </div>
        <div class="form-group">
          <label>File upload (يُسمح بما يصل إلى 10)</label>
          <input type="file" id="fTaskFiles" multiple accept="image/*,.pdf">
        </div>
        <button class="btn-primary" onclick="saveFarmTask()">Submit</button>
      </div>

      <div id="taskCards"></div>
    `;
    renderTaskCards();
  } else if (page === "users") {
    title.innerText = "إدارة المستخدمين والصلاحيات";
    const checksHtml = PERM_OPTIONS.map((p) => `
      <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:14px;">
        <input type="checkbox" class="new-user-perm" value="${p.key}" style="width:auto;">
        <span>${p.label}</span>
      </label>
    `).join("");

    body.innerHTML = `
      <h3 style="margin-bottom:12px;">إضافة مستخدم جديد</h3>
      <div class="form-group">
        <label>الاسم *</label>
        <input type="text" id="uName" placeholder="مثال: أحمد (محاسب)">
      </div>
      <div class="form-group">
        <label>البريد الإلكتروني *</label>
        <input type="email" id="uEmail" placeholder="example@gmail.com">
      </div>
      <div class="form-group">
        <label>كلمة المرور (6 أحرف على الأقل للمستخدم الجديد)</label>
        <input type="password" id="uPass" placeholder="••••••">
      </div>
      <div class="form-group">
        <label>الدور الأساسي (قالب سريع)</label>
        <select id="uRole" onchange="applyRolePresetToForm()">
          <option value="accountant">محاسب</option>
          <option value="storekeeper">أمين مخزن / مهندس</option>
          <option value="supervisor">مشرف</option>
          <option value="admin">مدير عام (صلاحية كاملة)</option>
        </select>
      </div>
      <div class="form-group">
        <label>الأقسام والصلاحيات المسموحة لهذا المستخدم:</label>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(180px, 1fr)); gap:10px; background:#18181b; padding:12px; border-radius:8px; border:1px solid #3f3f46;">
          ${checksHtml}
          <label style="display:flex; align-items:center; gap:8px; cursor:pointer; font-size:14px; color:#facc15;">
            <input type="checkbox" id="uCanDelete" style="width:auto;">
            <span>السماح بالتعديل والحذف</span>
          </label>
        </div>
      </div>
      <button class="btn-primary" onclick="saveFarmUser()">إضافة / حفظ المستخدم</button>
      <p id="uMsg" style="margin-top:12px; color:#4ade80;"></p>

      <h3 style="margin-top:24px; margin-bottom:12px;">المستخدمون الحاليون (عدل أي صلاحية بالضغط مباشرة)</h3>
      <div id="usersList"></div>
    `;
    applyRolePresetToForm();
    renderUsersList();
  }
}

function applyRolePresetToForm() {
  const role = document.getElementById("uRole")?.value || "accountant";
  const defaults = ROLE_DEFAULT_PERMS[role] || [];
  document.querySelectorAll(".new-user-perm").forEach((cb) => {
    cb.checked = defaults.includes(cb.value);
  });
  const delCb = document.getElementById("uCanDelete");
  if (delCb) delCb.checked = (role === "admin" || role === "accountant" || role === "storekeeper");
}

async function saveFarmUser() {
  const name = document.getElementById("uName").value.trim();
  const email = document.getElementById("uEmail").value.trim().toLowerCase();
  const pass = document.getElementById("uPass").value;
  const role = document.getElementById("uRole").value;
  const perms = Array.from(document.querySelectorAll(".new-user-perm:checked")).map((cb) => cb.value);
  const canDelete = role === "admin" ? true : !!document.getElementById("uCanDelete")?.checked;
  const msgEl = document.getElementById("uMsg");
  msgEl.style.color = "#4ade80";
  msgEl.innerText = "";

  if (!name || !email) {
    alert("من فضلك اكتب الاسم والبريد الإلكتروني.");
    return;
  }

  try {
    if (pass) {
      if (pass.length < 6) {
        alert("كلمة المرور لازم تكون 6 أحرف على الأقل.");
        return;
      }
      const secApp = firebase.initializeApp(firebaseConfig, "SecondaryUserCreate_" + Date.now());
      try {
        await secApp.auth().createUserWithEmailAndPassword(email, pass);
        await secApp.auth().signOut();
      } catch (authErr) {
        if (authErr.code !== "auth/email-already-in-use") {
          await secApp.delete();
          throw authErr;
        }
      }
      await secApp.delete();
    }

    await db.collection("users").doc(email).set({ name, role, perms, canDelete, updatedAt: Date.now() }, { merge: true });
    document.getElementById("uName").value = "";
    document.getElementById("uEmail").value = "";
    document.getElementById("uPass").value = "";
    msgEl.innerText = "تم حفظ المستخدم وصلاحياته بنجاح! ✅";
  } catch (err) {
    msgEl.style.color = "#f87171";
    msgEl.innerText = "خطأ: " + err.message;
  }
}

function renderUsersList() {
  const container = document.getElementById("usersList");
  if (!container) return;
  if (farmUsers.length === 0) {
    container.innerHTML = "<p style='color:#a1a1aa;'>لا يوجد مستخدمون مسجلون.</p>";
    return;
  }

  container.innerHTML = farmUsers.map((u) => {
    const isSelf = u.email === currentUserEmail;
    const isRowAdmin = u.role === "admin";
    const userPerms = Array.isArray(u.perms) ? u.perms : (ROLE_DEFAULT_PERMS[u.role] || []);
    const canDel = isRowAdmin ? true : !!u.canDelete;

    const permBoxes = isRowAdmin
      ? `<span style="color:#4ade80; font-size:13px;">صلاحية كاملة على جميع الأقسام</span>`
      : PERM_OPTIONS.map((p) => `
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-size:13px;">
            <input type="checkbox" ${userPerms.includes(p.key) ? "checked" : ""} onchange="toggleUserPerm('${u.email}', '${p.key}', this.checked)" style="width:auto;">
            <span>${p.label}</span>
          </label>
        `).join("") + `
          <label style="display:flex; align-items:center; gap:6px; cursor:pointer; font-size:13px; color:#facc15;">
            <input type="checkbox" ${canDel ? "checked" : ""} onchange="toggleUserDelete('${u.email}', this.checked)" style="width:auto;">
            <span>تعديل وحذف</span>
          </label>
        `;

    return `
      <div style="background:#18181b; padding:14px; border-radius:8px; margin-bottom:10px; border:1px solid #3f3f46;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px; margin-bottom:10px;">
          <div>
            <strong>${u.name || "-"}</strong> ${isSelf ? "<span style='color:#4ade80; font-size:12px;'>(أنت)</span>" : ""}
            <div style="color:#a1a1aa; font-size:13px;">${u.email}</div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <select onchange="updateUserRole('${u.email}', this.value)" style="padding:6px; background:#27272a; color:white; border:1px solid #3f3f46; border-radius:6px;">
              <option value="admin" ${u.role === "admin" ? "selected" : ""}>مدير عام</option>
              <option value="accountant" ${u.role === "accountant" ? "selected" : ""}>محاسب</option>
              <option value="storekeeper" ${u.role === "storekeeper" ? "selected" : ""}>أمين مخزن</option>
              <option value="supervisor" ${u.role === "supervisor" ? "selected" : ""}>مشرف</option>
            </select>
            ${!isSelf ? `<button onclick="deleteFarmUser('${u.email}')" style="background:#ef4444; color:white; border:none; padding:6px 10px; border-radius:6px; cursor:pointer;">حذف</button>` : ""}
          </div>
        </div>
        <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(170px, 1fr)); gap:8px; padding-top:10px; border-top:1px solid #27272a;">
          ${permBoxes}
        </div>
      </div>
    `;
  }).join("");
}

function toggleUserPerm(email, permKey, isChecked) {
  const u = farmUsers.find((x) => x.email === email);
  if (!u) return;
  let perms = Array.isArray(u.perms) ? [...u.perms] : [...(ROLE_DEFAULT_PERMS[u.role] || [])];
  if (isChecked && !perms.includes(permKey)) perms.push(permKey);
  if (!isChecked) perms = perms.filter((p) => p !== permKey);
  db.collection("users").doc(email).update({ perms, updatedAt: Date.now() });
}

function toggleUserDelete(email, isChecked) {
  db.collection("users").doc(email).update({ canDelete: !!isChecked, updatedAt: Date.now() });
}

function updateUserRole(email, newRole) {
  const defaultPerms = ROLE_DEFAULT_PERMS[newRole] || [];
  const canDelete = newRole === "admin" || newRole === "accountant" || newRole === "storekeeper";
  db.collection("users").doc(email).update({ role: newRole, perms: defaultPerms, canDelete, updatedAt: Date.now() });
}

function deleteFarmUser(email) {
  if (confirm("هل تريد إزالة صلاحية " + email + " من النظام؟")) {
    db.collection("users").doc(email).delete();
  }
}

function toggleStockMode() {
  stockDetailedView = !stockDetailedView;
  let btn = document.getElementById("stockModeBtn");
  if (btn) btn.innerText = stockDetailedView ? "عرض المجمع" : "عرض التفصيلي";
  renderStockView();
}

function clearStockFilters() {
  document.getElementById("sumItemFilter").value = "";
  document.getElementById("sumDateFilter").value = "";
  renderStockView();
}

function renderStockView() {
  let container = document.getElementById("stockContainer");
  if (!container) return;
  let itemF = document.getElementById("sumItemFilter")?.value || "";
  let dateF = document.getElementById("sumDateFilter")?.value || "";

  let filteredMoves = stockMoves.filter((m) =>
    (!itemF || m.item === itemF) && (!dateF || m.date === dateF)
  );

  if (!stockDetailedView) {
    let map = {};
    stockItems.forEach((i) => {
      if (!itemF || i.name === itemF) {
        map[i.name] = { label: [i.name, i.cat, i.unit].filter(Boolean).join(" - "), inQ: 0, outQ: 0 };
      }
    });
    filteredMoves.forEach((m) => {
      if (!map[m.item]) map[m.item] = { label: m.item, inQ: 0, outQ: 0 };
      let inQty = m.inQty !== undefined ? m.inQty : (m.type === "in" ? m.qty : 0);
      let outQty = m.outQty !== undefined ? m.outQty : (m.type === "out" ? m.qty : 0);
      map[m.item].inQ += inQty;
      map[m.item].outQ += outQty;
    });

    let rows = Object.values(map);
    if (rows.length === 0) {
      container.innerHTML = "<p style='color:#a1a1aa;'>مفيش بيانات مطابقة.</p>";
      return;
    }

    let trs = rows.map((r, idx) => {
      let net = r.inQ - r.outQ;
      return `
        <tr style="background:${idx % 2 === 0 ? '#1e293b' : '#18181b'};">
          <td>${idx + 1}</td>
          <td>${r.label}</td>
          <td style="color:#4ade80;">${r.inQ}</td>
          <td style="color:#f87171;">${r.outQ}</td>
          <td style="font-weight:bold; color:${net >= 0 ? '#60a5fa' : '#f87171'};">${net}</td>
        </tr>
      `;
    }).join("");

    container.innerHTML = `
      <table>
        <thead style="background:#2563eb;">
          <tr><th style="color:white;">#</th><th style="color:white;">الصنف</th><th style="color:white;">الوارد</th><th style="color:white;">المنصرف</th><th style="color:white;">الرصيد</th></tr>
        </thead>
        <tbody>${trs}</tbody>
      </table>
      <p style="margin-top:12px; color:#a1a1aa;">صفوف: <strong>${rows.length}</strong></p>
    `;
    return;
  }

  let list = filteredMoves.slice().reverse();
  if (list.length === 0) {
    container.innerHTML = "<p style='color:#a1a1aa;'>مفيش حركات مطابقة.</p>";
    return;
  }

  let canDel = canUserModify();

  let html = list.map((m) => {
    let inQty = m.inQty !== undefined ? m.inQty : (m.type === "in" ? m.qty : 0);
    let outQty = m.outQty !== undefined ? m.outQty : (m.type === "out" ? m.qty : 0);
    let isIn = inQty > 0;
    let qty = isIn ? inQty : outQty;
    let color = isIn ? "#4ade80" : "#f87171";
    let sign = isIn ? "+" : "-";
    let extra = [m.fertType, m.active].filter(Boolean).join(" • ");
    let filesHtml = (m.attachments || []).map((f, idx) =>
      f.data ? `<button onclick="viewAttachment('${f.data}')" style="background:#3b82f6; color:white; border:none; padding:3px 8px; border-radius:5px; font-size:12px; cursor:pointer; margin-left:4px;">📎 مرفق ${idx + 1}</button>` : ""
    ).join("");

    return `
      <div style="background:#18181b; padding:14px; border-radius:8px; margin-bottom:10px; border:1px solid #3f3f46;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span style="color:#a1a1aa;">${m.date}</span>
          <strong style="color:${color}; font-size:17px;">${qty} ${sign}</strong>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#27272a; padding:2px 8px; border-radius:5px; font-size:13px;">${m.item}</span>
            <button onclick="toggleBox('menu-st-${m.docId}')" style="background:transparent; color:#a1a1aa; border:none; font-size:18px; cursor:pointer;">•••</button>
          </div>
        </div>
        ${extra ? `<div style="color:#93c5fd; font-size:13px; margin-bottom:4px;">${extra}</div>` : ""}
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span style="color:#d4d4d8;">${m.note || "بدون وصف"}</span>
          <div>${filesHtml}</div>
        </div>
        <div id="menu-st-${m.docId}" style="display:none; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid #27272a;">
          ${canDel ? `<button onclick="editMove('${m.docId}')" style="background:#3b82f6; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تعديل</button>` : ""}
          <button onclick="duplicateMove('${m.docId}')" style="background:#eab308; color:#18181b; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تكرار</button>
          ${canDel ? `<button onclick="deleteMove('${m.docId}')" style="background:#ef4444; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">حذف</button>` : ""}
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = html + `<p style="margin-top:12px; color:#a1a1aa;">المجموع: <strong>${list.length}</strong></p>`;
}

function toggleSort(page) {
  sortNewestFirst = !sortNewestFirst;
  if (page === "list-tx") renderTxCards();
  if (page === "items") renderItemCards();
  if (page === "tasks") renderTaskCards();
}

function toggleTaskForm() {
  let box = document.getElementById("taskFormBox");
  box.style.display = box.style.display === "none" ? "block" : "none";
}

function renderTaskCards() {
  let container = document.getElementById("taskCards");
  if (!container) return;
  let q = (document.getElementById("taskSearch")?.value || "").trim().toLowerCase();
  let list = farmTasks.filter((t) =>
    (t.title || "").toLowerCase().includes(q) || (t.to || "").toLowerCase().includes(q) || (t.from || "").toLowerCase().includes(q)
  );
  if (sortNewestFirst) list = list.slice().reverse();

  if (list.length === 0) {
    container.innerHTML = "<p style='color:#a1a1aa;'>مفيش مهام مسجلة لسه.</p>";
    return;
  }

  let canDel = canUserModify();

  let html = list.map((t) => {
    let pColor = t.priority === "عاجل" ? "#ef4444" : (t.priority === "متوسط" ? "#eab308" : "#22c55e");
    let filesHtml = (t.attachments || []).map((f, idx) =>
      f.data ? `<button onclick="viewAttachment('${f.data}')" style="background:#3b82f6; color:white; border:none; padding:3px 8px; border-radius:5px; font-size:12px; cursor:pointer; margin-left:4px;">📎 مرفق ${idx + 1}</button>` : ""
    ).join("");

    return `
      <div style="background:#18181b; padding:14px; border-radius:8px; margin-bottom:10px; border:1px solid #3f3f46;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <strong style="text-decoration:${t.done ? 'line-through' : 'none'}; color:${t.done ? '#71717a' : '#ffffff'}; font-size:16px;">${t.title}</strong>
          <div style="display:flex; align-items:center; gap:8px;">
            ${t.priority ? `<span style="background:${pColor}; color:#18181b; padding:2px 8px; border-radius:5px; font-size:12px; font-weight:bold;">${t.priority}</span>` : ""}
            <button onclick="toggleBox('menu-task-${t.docId}')" style="background:transparent; color:#a1a1aa; border:none; font-size:18px; cursor:pointer;">•••</button>
          </div>
        </div>
        <div style="color:#d4d4d8; font-size:14px; margin-bottom:6px;">${t.details || ""}</div>
        <div style="color:#a1a1aa; font-size:13px; margin-bottom:6px;">
          من: <strong>${t.from || "-"}</strong> ← إلى: <strong>${t.to || t.owner || "-"}</strong>
          ${t.dueDate ? ` | المطلوب: ${t.dueDate}` : ""}
        </div>
        ${t.notes ? `<div style="color:#93c5fd; font-size:13px; margin-bottom:6px;">ملاحظات: ${t.notes}</div>` : ""}
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span onclick="toggleFarmTask('${t.docId}', ${t.done})" style="cursor:pointer; font-size:13px; color:${t.done ? '#4ade80' : '#facc15'};">
            ${t.done ? 'تم التنفيذ ✅' : 'قيد التنفيذ ⏳ (اضغط للتغيير)'}
          </span>
          <div>${filesHtml}</div>
        </div>
        <div id="menu-task-${t.docId}" style="display:none; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid #27272a;">
          <button onclick="editFarmTask('${t.docId}')" style="background:#3b82f6; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تعديل</button>
          <button onclick="duplicateFarmTask('${t.docId}')" style="background:#eab308; color:#18181b; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تكرار</button>
          ${canDel ? `<button onclick="deleteFarmTask('${t.docId}')" style="background:#ef4444; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">حذف</button>` : ""}
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = html + `<p style="margin-top:12px; color:#a1a1aa;">المجموع: <strong>${list.length}</strong></p>`;
}

function editFarmTask(docId) {
  let t = farmTasks.find((x) => x.docId === docId);
  if (!t) return;
  editingTaskId = docId;
  document.getElementById("taskFormBox").style.display = "block";
  document.getElementById("fTaskTitle").value = t.title || "";
  document.getElementById("fTaskDetails").value = t.details || "";
  document.getElementById("fTaskFrom").value = t.from || "";
  document.getElementById("fTaskTo").value = t.to || "";
  document.getElementById("fTaskDue").value = t.dueDate || "";
  document.getElementById("fTaskPriority").value = t.priority || "";
  document.getElementById("fTaskDone").checked = !!t.done;
  document.getElementById("fTaskNotes").value = t.notes || "";
}

function duplicateFarmTask(docId) {
  let t = farmTasks.find((x) => x.docId === docId);
  if (!t) return;
  let { docId: _, ...copy } = t;
  copy.createdAt = Date.now();
  db.collection("farmTasks").add(copy);
}

function renderItemCards() {
  let container = document.getElementById("itemCards");
  if (!container) return;
  let q = (document.getElementById("itemSearch")?.value || "").trim().toLowerCase();
  let list = stockItems.filter((i) =>
    (i.name || "").toLowerCase().includes(q) || (i.cat || "").toLowerCase().includes(q)
  );
  if (sortNewestFirst) list = list.slice().reverse();

  if (list.length === 0) {
    container.innerHTML = "<p style='color:#a1a1aa;'>مفيش أصناف مسجلة لسه.</p>";
    return;
  }

  let canDel = canUserModify();

  let html = list.map((item) => {
    let bal = getItemBalance(item.name);
    let sub = [item.unit, item.cat].filter(Boolean).join("، ");
    return `
      <div style="background:#18181b; padding:14px; border-radius:8px; margin-bottom:10px; border:1px solid #3f3f46;">
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <div>
            <strong style="font-size:16px;">${item.name}</strong>
            <div style="color:#a1a1aa; font-size:13px; margin-top:4px;">${sub}</div>
          </div>
          <div style="display:flex; align-items:center; gap:12px;">
            <strong style="color:${bal > 0 ? '#4ade80' : '#f87171'}; font-size:16px;">الرصيد: ${bal}</strong>
            ${canDel ? `<button onclick="toggleBox('menu-item-${item.docId}')" style="background:transparent; color:#a1a1aa; border:none; font-size:18px; cursor:pointer;">•••</button>` : ""}
          </div>
        </div>
        ${canDel ? `
        <div id="menu-item-${item.docId}" style="display:none; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid #27272a;">
          <button onclick="editItem('${item.docId}')" style="background:#3b82f6; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تعديل</button>
          <button onclick="deleteItem('${item.docId}')" style="background:#ef4444; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">حذف</button>
        </div>` : ""}
      </div>
    `;
  }).join("");

  container.innerHTML = html + `<p style="margin-top:12px; color:#a1a1aa;">المجموع: <strong>${list.length}</strong></p>`;
}

function editItem(docId) {
  let item = stockItems.find((i) => i.docId === docId);
  if (!item) return;
  editingItemId = docId;
  document.getElementById("newItemName").value = item.name;
  document.getElementById("newItemUnit").value = item.unit || "";
  document.getElementById("newItemCat").value = item.cat || "";
  document.getElementById("saveItemBtn").innerText = "حفظ التعديل";
}

function clearTxDates() {
  document.getElementById("txFromDate").value = "";
  document.getElementById("txToDate").value = "";
  renderTxCards();
}

function renderTxCards() {
  let container = document.getElementById("txCards");
  if (!container) return;
  let q = (document.getElementById("txSearch")?.value || "").trim().toLowerCase();
  let fromD = document.getElementById("txFromDate")?.value || "";
  let toD = document.getElementById("txToDate")?.value || "";
  let list = transactions.filter((tx) =>
    (tx.desc.toLowerCase().includes(q) || tx.type.toLowerCase().includes(q) || tx.date.includes(q)) &&
    (!fromD || tx.date >= fromD) &&
    (!toD || tx.date <= toD)
  );
  if (sortNewestFirst) list = list.slice().reverse();

  let sumIn = 0, sumOut = 0;
  list.forEach((tx) => { sumIn += tx.income || 0; sumOut += tx.expense || 0; });
  let sumEl = document.getElementById("txPeriodSummary");
  if (sumEl) {
    sumEl.innerHTML = `
      <div style="display:flex; justify-content:space-around; flex-wrap:wrap; gap:8px; background:#18181b; padding:10px; border-radius:8px; border:1px solid #3f3f46; font-size:14px;">
        <span>الوارد: <strong style="color:#4ade80;">${sumIn.toLocaleString()}</strong></span>
        <span>المنصرف: <strong style="color:#f87171;">${sumOut.toLocaleString()}</strong></span>
        <span>الصافي: <strong style="color:${sumIn - sumOut >= 0 ? '#60a5fa' : '#f87171'};">${(sumIn - sumOut).toLocaleString()}</strong></span>
      </div>
    `;
  }

  if (list.length === 0) {
    container.innerHTML = "<p style='color:#a1a1aa;'>مفيش معاملات مطابقة للبحث.</p>";
    return;
  }

  let canDel = canUserModify();

  let html = list.map((tx) => {
    let isIncome = tx.income > 0;
    let amount = isIncome ? tx.income : tx.expense;
    let color = isIncome ? "#4ade80" : "#f87171";
    let sign = isIncome ? "+" : "-";
    let filesHtml = (tx.attachments || []).map((f, idx) =>
      f.data ? `<button onclick="viewAttachment('${f.data}')" style="background:#3b82f6; color:white; border:none; padding:3px 8px; border-radius:5px; font-size:12px; cursor:pointer; margin-left:4px;">📎 مرفق ${idx + 1}</button>` : ""
    ).join("");

    return `
      <div style="background:#18181b; padding:14px; border-radius:8px; margin-bottom:10px; border:1px solid #3f3f46;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
          <span style="color:#a1a1aa;">${tx.date}</span>
          <strong style="color:${color}; font-size:17px;">${amount.toLocaleString()} ${sign}</strong>
          <div style="display:flex; align-items:center; gap:8px;">
            <span style="background:#27272a; padding:2px 8px; border-radius:5px; font-size:13px;">${tx.type}</span>
            <button onclick="toggleBox('menu-tx-${tx.docId}')" style="background:transparent; color:#a1a1aa; border:none; font-size:18px; cursor:pointer;">•••</button>
          </div>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center;">
          <span>${tx.desc}</span>
          <div>${filesHtml}</div>
        </div>
        <div id="menu-tx-${tx.docId}" style="display:none; gap:8px; margin-top:10px; padding-top:8px; border-top:1px solid #27272a;">
          ${canDel ? `<button onclick="editTx('${tx.docId}')" style="background:#3b82f6; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تعديل</button>` : ""}
          <button onclick="duplicateTx('${tx.docId}')" style="background:#eab308; color:#18181b; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">تكرار</button>
          ${canDel ? `<button onclick="deleteTx('${tx.docId}')" style="background:#ef4444; color:white; border:none; padding:5px 12px; border-radius:6px; cursor:pointer;">حذف</button>` : ""}
        </div>
      </div>
    `;
  }).join("");

  container.innerHTML = html + `<p style="margin-top:12px; color:#a1a1aa;">المجموع: <strong>${list.length}</strong></p>`;
}

function editTx(docId) {
  let tx = transactions.find((t) => t.docId === docId);
  if (!tx) return;
  editingTxId = docId;
  showPage("add-tx", true);
  document.getElementById("txDate").value = tx.date;
  document.getElementById("txIncome").value = tx.income || "";
  document.getElementById("txExpense").value = tx.expense || "";
  document.getElementById("txDesc").value = tx.desc;
  renderTxTypeOptions(tx.type);
}

function duplicateTx(docId) {
  let tx = transactions.find((t) => t.docId === docId);
  if (!tx) return;
  let { docId: _, ...copy } = tx;
  copy.createdAt = Date.now();
  db.collection("transactions").add(copy);
}

function editMove(docId) {
  let m = stockMoves.find((x) => x.docId === docId);
  if (!m) return;
  editingMoveId = docId;
  showPage("add-stock", true);
  document.getElementById("stDate").value = m.date;
  document.getElementById("stIn").value = m.inQty || "";
  document.getElementById("stOut").value = m.outQty || "";
  document.getElementById("stItem").value = m.item;
  document.getElementById("stFertType").value = m.fertType || "";
  document.getElementById("stActive").value = m.active || "";
  document.getElementById("stNote").value = m.note || "";
}

function duplicateMove(docId) {
  let m = stockMoves.find((x) => x.docId === docId);
  if (!m) return;
  let { docId: _, ...copy } = m;
  copy.createdAt = Date.now();
  db.collection("stockMoves").add(copy);
}

function toggleBox(boxId) {
  let box = document.getElementById(boxId);
  box.style.display = box.style.display === "none" ? "flex" : "none";
}

function renderTxTypeOptions(selectedValue) {
  let select = document.getElementById("txType");
  let searchEl = document.getElementById("txTypeSearch");
  if (!select) return;
  let q = searchEl ? searchEl.value.trim().toLowerCase() : "";
  let filtered = Array.from(new Set(customTypes)).filter((t) => t.toLowerCase().includes(q));
  select.innerHTML = `<option value="">- تحديد -</option>` +
    filtered.map((t) => `<option value="${t}">${t}</option>`).join("");
  if (selectedValue) select.value = selectedValue;
}

async function saveNewTxType() {
  let input = document.getElementById("newTypeInput");
  let name = input.value.trim();
  if (!name) return;
  await db.collection("txTypes").add({ name, createdAt: Date.now() });
  input.value = "";
  document.getElementById("newTypeBox").style.display = "none";
  setTimeout(() => renderTxTypeOptions(name), 300);
}

function renderStockDropdowns() {
  let stItem = document.getElementById("stItem");
  let stFert = document.getElementById("stFertType");
  let stActive = document.getElementById("stActive");
  if (stItem) {
    let cur = stItem.value;
    stItem.innerHTML = `<option value="">- تحديد -</option>` +
      stockItems.map((i) => `<option value="${i.name}">${i.name} (${i.unit})</option>`).join("");
    if (cur) stItem.value = cur;
  }
  if (stFert) {
    let cur = stFert.value;
    stFert.innerHTML = `<option value="">- تحديد -</option>` +
      Array.from(new Set(customFertTypes)).map((f) => `<option value="${f}">${f}</option>`).join("");
    if (cur) stFert.value = cur;
  }
  if (stActive) {
    let cur = stActive.value;
    stActive.innerHTML = `<option value="">- تحديد -</option>` +
      Array.from(new Set(customActiveTypes)).map((a) => `<option value="${a}">${a}</option>`).join("");
    if (cur) stActive.value = cur;
  }
}

async function saveQuickItem() {
  let name = document.getElementById("qItemName").value.trim();
  let unit = document.getElementById("qItemUnit").value.trim() || "وحدة";
  if (!name) return;
  await db.collection("stockItems").add({ name, unit, cat: "", createdAt: Date.now() });
  document.getElementById("qItemName").value = "";
  document.getElementById("qItemUnit").value = "";
  document.getElementById("quickItemBox").style.display = "none";
  setTimeout(() => { document.getElementById("stItem").value = name; }, 300);
}

async function saveQuickOption(col, inputId, boxId) {
  let input = document.getElementById(inputId);
  let name = input.value.trim();
  if (!name) return;
  await db.collection(col).add({ name, createdAt: Date.now() });
  input.value = "";
  document.getElementById(boxId).style.display = "none";
}

function compressImages(inputEl) {
  let files = Array.from(inputEl.files).slice(0, 10);
  return Promise.all(files.map((file) => new Promise((resolve) => {
    if (!file.type.startsWith("image/")) {
      resolve({ name: file.name, data: null });
      return;
    }
    let reader = new FileReader();
    reader.onload = (e) => {
      let img = new Image();
      img.onload = () => {
        let canvas = document.createElement("canvas");
        let maxW = 800;
        let scale = img.width > maxW ? maxW / img.width : 1;
        canvas.width = img.width * scale;
        canvas.height = img.height * scale;
        canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve({ name: file.name, data: canvas.toDataURL("image/jpeg", 0.6) });
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  })));
}

function viewAttachment(dataUrl) {
  let win = window.open();
  win.document.write(`<img src="${dataUrl}" style="max-width:100%;">`);
}

async function saveTransaction() {
  let date = document.getElementById("txDate").value;
  let income = Number(document.getElementById("txIncome").value) || 0;
  let expense = Number(document.getElementById("txExpense").value) || 0;
  let desc = document.getElementById("txDesc").value.trim();
  let type = document.getElementById("txType").value;
  if (!date || !desc || !type || (income === 0 && expense === 0)) {
    alert("من فضلك املأ التاريخ والوصف والنوع واكتب مبلغ في الوارد أو المنصرف.");
    return;
  }
  let attachments = await compressImages(document.getElementById("txFiles"));
  if (editingTxId) {
    let updateData = { date, income, expense, desc, type };
    if (attachments.length > 0) updateData.attachments = attachments;
    await db.collection("transactions").doc(editingTxId).update(updateData);
    editingTxId = null;
    showPage("list-tx");
    return;
  }
  await db.collection("transactions").add({ date, income, expense, desc, type, attachments, createdAt: Date.now() });
  document.getElementById("txIncome").value = "";
  document.getElementById("txExpense").value = "";
  document.getElementById("txDesc").value = "";
  document.getElementById("txType").value = "";
  document.getElementById("txFiles").value = "";
  document.getElementById("txMsg").innerText = "تم حفظ المعاملة في السحابة! ☁️✅";
}

function deleteTx(docId) {
  db.collection("transactions").doc(docId).delete();
}

async function addItem() {
  let name = document.getElementById("newItemName").value.trim();
  let unit = document.getElementById("newItemUnit").value.trim() || "وحدة";
  let cat = document.getElementById("newItemCat").value.trim();
  if (!name) return;
  if (editingItemId) {
    await db.collection("stockItems").doc(editingItemId).update({ name, unit, cat });
    editingItemId = null;
    document.getElementById("saveItemBtn").innerText = "إضافة صنف";
  } else {
    await db.collection("stockItems").add({ name, unit, cat, createdAt: Date.now() });
  }
  document.getElementById("newItemName").value = "";
  document.getElementById("newItemUnit").value = "";
  document.getElementById("newItemCat").value = "";
}

function deleteItem(docId) {
  db.collection("stockItems").doc(docId).delete();
}

function getItemBalance(itemName) {
  let total = 0;
  stockMoves.forEach((m) => {
    if (m.item === itemName) {
      if (m.inQty !== undefined || m.outQty !== undefined) {
        total += (m.inQty || 0) - (m.outQty || 0);
      } else {
        total += m.type === "in" ? m.qty : -m.qty;
      }
    }
  });
  return total;
}

async function saveStockMove() {
  let date = document.getElementById("stDate").value;
  let inQty = Number(document.getElementById("stIn").value) || 0;
  let outQty = Number(document.getElementById("stOut").value) || 0;
  let item = document.getElementById("stItem").value;
  let fertType = document.getElementById("stFertType").value;
  let active = document.getElementById("stActive").value;
  let note = document.getElementById("stNote").value.trim();

  if (!date || !item || (inQty === 0 && outQty === 0)) {
    alert("من فضلك اختر التاريخ والصنف واكتب كمية في الوارد أو المنصرف.");
    return;
  }

  let attachments = await compressImages(document.getElementById("stFiles"));
  if (editingMoveId) {
    let updateData = { date, inQty, outQty, item, fertType, active, note };
    if (attachments.length > 0) updateData.attachments = attachments;
    await db.collection("stockMoves").doc(editingMoveId).update(updateData);
    editingMoveId = null;
    showPage("stock-list");
    return;
  }
  await db.collection("stockMoves").add({
    date, inQty, outQty, item, fertType, active, note, attachments, createdAt: Date.now()
  });

  document.getElementById("stIn").value = "";
  document.getElementById("stOut").value = "";
  document.getElementById("stItem").value = "";
  document.getElementById("stFertType").value = "";
  document.getElementById("stActive").value = "";
  document.getElementById("stNote").value = "";
  document.getElementById("stFiles").value = "";
  document.getElementById("stMsg").innerText = "تم حفظ الحركة في السحابة! ☁️✅";
}

function deleteMove(docId) {
  db.collection("stockMoves").doc(docId).delete();
}

async function addReport() {
  let date = document.getElementById("repDate").value || new Date().toISOString().split("T")[0];
  let title = document.getElementById("repTitle").value.trim();
  let details = document.getElementById("repDetails").value.trim();
  if (!title) return;
  let attachments = await compressImages(document.getElementById("repFiles"));
  await db.collection("farmReports").add({ date, title, details, attachments, createdAt: Date.now() });
}

function deleteReport(docId) {
  db.collection("farmReports").doc(docId).delete();
}

async function saveFarmTask() {
  let title = document.getElementById("fTaskTitle").value.trim();
  let details = document.getElementById("fTaskDetails").value.trim();
  let from = document.getElementById("fTaskFrom").value.trim();
  let to = document.getElementById("fTaskTo").value.trim();
  let dueDate = document.getElementById("fTaskDue").value;
  let priority = document.getElementById("fTaskPriority").value;
  let done = document.getElementById("fTaskDone").checked;
  let notes = document.getElementById("fTaskNotes").value.trim();

  if (!title || !details || !from || !to) {
    alert("من فضلك املأ اسم المهمة والتفاصيل ومكلفة من وإلى.");
    return;
  }

  let attachments = await compressImages(document.getElementById("fTaskFiles"));
  if (editingTaskId) {
    let updateData = { title, details, from, to, dueDate, priority, done, notes };
    if (attachments.length > 0) updateData.attachments = attachments;
    await db.collection("farmTasks").doc(editingTaskId).update(updateData);
    editingTaskId = null;
  } else {
    await db.collection("farmTasks").add({
      title, details, from, to, dueDate, priority, done, notes, attachments, createdAt: Date.now()
    });
  }
  showPage("tasks");
}

function toggleFarmTask(docId, currentDone) {
  db.collection("farmTasks").doc(docId).update({ done: !currentDone });
}

function deleteFarmTask(docId) {
  db.collection("farmTasks").doc(docId).delete();
}

function toggleSidebar() {
  document.querySelector(".sidebar").classList.toggle("open");
}

function downloadCSV(filename, headers, rows) {
  if (typeof XLSX !== "undefined") {
    const ws = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    ws["!cols"] = headers.map((h, i) => ({
      wch: Math.max(String(h).length, ...rows.map((r) => String(r[i] ?? "").length), 12) + 4
    }));
    const wb = XLSX.utils.book_new();
    wb.Workbook = { Views: [{ RTL: true }] };
    XLSX.utils.book_append_sheet(wb, ws, "البيانات");
    XLSX.writeFile(wb, filename.replace(/\.csv$/i, ".xlsx"));
    return;
  }
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [headers.map(esc).join(";"), ...rows.map((r) => r.map(esc).join(";"))].join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportTxCSV() {
  let q = (document.getElementById("txSearch")?.value || "").trim().toLowerCase();
  let fromD = document.getElementById("txFromDate")?.value || "";
  let toD = document.getElementById("txToDate")?.value || "";
  let list = transactions.filter((tx) =>
    (tx.desc.toLowerCase().includes(q) || tx.type.toLowerCase().includes(q) || tx.date.includes(q)) &&
    (!fromD || tx.date >= fromD) &&
    (!toD || tx.date <= toD)
  );
  if (sortNewestFirst) list = list.slice().reverse();
  const headers = ["التاريخ", "الوارد", "المنصرف", "النوع", "الوصف"];
  const rows = list.map((tx) => [tx.date, tx.income || 0, tx.expense || 0, tx.type, tx.desc]);
  downloadCSV(`المعاملات_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
}

function exportItemsCSV() {
  let q = (document.getElementById("itemSearch")?.value || "").trim().toLowerCase();
  let list = stockItems.filter((i) =>
    (i.name || "").toLowerCase().includes(q) || (i.cat || "").toLowerCase().includes(q)
  );
  if (sortNewestFirst) list = list.slice().reverse();
  const headers = ["اسم الصنف", "الوحدة", "التصنيف", "الرصيد الحالي"];
  const rows = list.map((i) => [i.name, i.unit || "", i.cat || "", getItemBalance(i.name)]);
  downloadCSV(`الأصناف_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
}

function exportStockCSV() {
  let itemF = document.getElementById("sumItemFilter")?.value || "";
  let dateF = document.getElementById("sumDateFilter")?.value || "";
  let filteredMoves = stockMoves.filter((m) =>
    (!itemF || m.item === itemF) && (!dateF || m.date === dateF)
  );

  if (!stockDetailedView) {
    let map = {};
    stockItems.forEach((i) => {
      if (!itemF || i.name === itemF) {
        map[i.name] = { label: [i.name, i.cat, i.unit].filter(Boolean).join(" - "), inQ: 0, outQ: 0 };
      }
    });
    filteredMoves.forEach((m) => {
      if (!map[m.item]) map[m.item] = { label: m.item, inQ: 0, outQ: 0 };
      let inQty = m.inQty !== undefined ? m.inQty : (m.type === "in" ? m.qty : 0);
      let outQty = m.outQty !== undefined ? m.outQty : (m.type === "out" ? m.qty : 0);
      map[m.item].inQ += inQty;
      map[m.item].outQ += outQty;
    });
    const headers = ["الصنف", "الوارد", "المنصرف", "الرصيد"];
    const rows = Object.values(map).map((r) => [r.label, r.inQ, r.outQ, r.inQ - r.outQ]);
    downloadCSV(`ملخص_المخازن_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  } else {
    const headers = ["التاريخ", "الصنف", "الوارد", "المنصرف", "نوع التسميد", "المادة الفعالة", "الوصف"];
    const rows = filteredMoves.slice().reverse().map((m) => {
      let inQty = m.inQty !== undefined ? m.inQty : (m.type === "in" ? m.qty : 0);
      let outQty = m.outQty !== undefined ? m.outQty : (m.type === "out" ? m.qty : 0);
      return [m.date, m.item, inQty, outQty, m.fertType || "", m.active || "", m.note || ""];
    });
    downloadCSV(`حركات_المخازن_${new Date().toISOString().split("T")[0]}.csv`, headers, rows);
  }
}
function applySavedTheme() {
  const isLight = localStorage.getItem("farmTheme") === "light";
  document.body.classList.toggle("light-mode", isLight);
  const btn = document.getElementById("themeToggleBtn");
  if (btn) btn.innerText = isLight ? "🌙 الوضع الليلي" : "☀️ الوضع النهاري";
}

function toggleTheme() {
  const isLight = !document.body.classList.contains("light-mode");
  localStorage.setItem("farmTheme", isLight ? "light" : "dark");
  applySavedTheme();
}

applySavedTheme();