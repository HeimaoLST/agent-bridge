// Agent Bridge — Popup Logic

// ── Helpers ──────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

function send(msg) {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage(msg, (resp) => {
      if (chrome.runtime.lastError) resolve({ error: chrome.runtime.lastError.message });
      else resolve(resp || {});
    });
  });
}

function fmtTime(iso) {
  if (!iso) return "-";
  const d = new Date(iso);
  const now = new Date();
  const diff = now - d;
  if (diff < 60000) return "刚刚";
  if (diff < 3600000) return `${Math.floor(diff / 60000)}分钟前`;
  if (diff < 86400000) return `${Math.floor(diff / 3600000)}小时前`;
  return d.toLocaleDateString("zh-CN", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

function truncate(s, n) {
  if (!s) return "-";
  return s.length > n ? s.slice(0, n) + "…" : s;
}

// ── Toast ────────────────────────────────────────
let toastTimer;
function showToast(msg, type = "") {
  const el = $("#toast");
  el.textContent = msg;
  el.className = `toast ${type} show`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = "toast"), 2500);
}

// ── Tabs ─────────────────────────────────────────
$$(".tab").forEach((tab) => {
  tab.addEventListener("click", () => {
    const name = tab.dataset.tab;
    $$(".tab").forEach((t) => t.classList.remove("active"));
    tab.classList.add("active");
    $$(".panel").forEach((p) => p.classList.remove("active"));
    $(`#panel-${name}`).classList.add("active");
    if (name === "tasks") loadTasks();
    if (name === "agent") loadAgent();
  });
});

// ── Current Page ─────────────────────────────────
async function loadCurrentPage() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      $("#pageTitle").textContent = tab.title || "(无标题)";
      $("#pageUrl").textContent = tab.url || "";
    }
  } catch (e) {
    $("#pageTitle").textContent = "无法获取页面信息";
  }
}

// ── Quick Actions ────────────────────────────────
$$(".quick-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    $("#instruction").value = btn.dataset.prompt;
    $("#instruction").focus();
  });
});

// ── Send Task ────────────────────────────────────
$("#sendBtn").addEventListener("click", async () => {
  const instruction = $("#instruction").value.trim();
  if (!instruction) {
    showToast("请输入指令", "error");
    return;
  }

  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab) {
    showToast("无法获取当前页面", "error");
    return;
  }

  const btn = $("#sendBtn");
  btn.disabled = true;
  btn.innerHTML = "⏳ 发送中...";

  const task = {
    url: tab.url,
    title: tab.title || "",
    instruction: instruction,
  };

  const result = await send({ type: "createTask", task });
  if (result.error) {
    showToast("发送失败: " + result.error, "error");
    btn.disabled = false;
    btn.innerHTML = "🚀 发送给 Agent";
    return;
  }

  // 成功
  btn.innerHTML = '<span class="success-check">✅</span> 已发送!';
  showToast("任务已发送给 Agent!", "success");
  $("#instruction").value = "";

  // 更新 badge
  updateBadgeCount();

  setTimeout(() => {
    btn.disabled = false;
    btn.innerHTML = "🚀 发送给 Agent";
  }, 2000);
});

// 回车发送 (Ctrl+Enter)
$("#instruction").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
    $("#sendBtn").click();
  }
});

// ── Load Tasks ───────────────────────────────────
async function loadTasks() {
  const { tasks } = await send({ type: "getTasks" });
  const list = $("#taskList");

  if (!tasks || tasks.length === 0) {
    list.innerHTML = `
      <div class="empty-state">
        <div class="icon">📭</div>
        <div class="text">暂无任务</div>
      </div>`;
    return;
  }

  // 最新的在前
  const sorted = [...tasks].reverse();

  list.innerHTML = sorted
    .map(
      (t) => `
    <div class="task-item" data-id="${t.id}">
      <div class="task-header">
        <div class="task-title">${escapeHtml(t.title || t.instruction)}</div>
        <span class="status-badge ${t.status}">${
        { pending: "⏳ 等待中", processing: "🔧 进行中", completed: "✅ 已完成" }[
          t.status
        ] || t.status
      }</span>
      </div>
      <div class="task-url">${escapeHtml(truncate(t.url, 60))}</div>
      ${t.result ? `<div class="task-result">${escapeHtml(t.result)}</div>` : ""}
      <div class="task-meta">
        <span>${fmtTime(t.created_at)}</span>
        <button class="delete-btn" data-delete="${t.id}" title="删除">✕</button>
      </div>
    </div>`
    )
    .join("");

  // 删除按钮
  list.querySelectorAll("[data-delete]").forEach((btn) => {
    btn.addEventListener("click", async (e) => {
      e.stopPropagation();
      const id = btn.dataset.delete;
      await send({ type: "deleteTask", taskId: id });
      loadTasks();
      updateBadgeCount();
    });
  });
}

function escapeHtml(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Load Agent ───────────────────────────────────
async function loadAgent() {
  try {
    const status = await send({ type: "getStatus" });
    const sessionsData = await send({ type: "getSessions" });

    updateAgentUI(status, sessionsData);
  } catch (e) {
    $("#statusLabel").textContent = "连接失败";
  }
}

function updateAgentUI(status, sessionsData) {
  const agentStatus = status.agent_status || "offline";
  const indicator = $("#statusIndicator");
  const label = $("#statusLabel");
  const dot = $("#agentDot");

  indicator.className = "status-indicator " + agentStatus;
  dot.className = "agent-dot " + (agentStatus === "idle" ? "" : agentStatus);

  const labels = { idle: "💤 空闲中", working: "🔧 工作中", offline: "⚫ 离线" };
  label.textContent = labels[agentStatus] || agentStatus;

  $("#statPending").textContent = status.tasks?.pending ?? 0;
  $("#statCompleted").textContent = status.tasks?.completed ?? 0;
  $("#statHeartbeat").textContent = fmtTime(status.last_heartbeat);

  // 当前任务
  const card = $("#currentTaskCard");
  if (sessionsData?.current_task || status.agent_status === "working") {
    card.style.display = "block";
    const ct = sessionsData?.current_task;
    $("#currentTaskTitle").textContent = ct?.title || ct?.url || "处理中...";
  } else {
    card.style.display = "none";
  }

  // Sessions
  const sessions = sessionsData?.sessions || [];
  const slist = $("#sessionsList");
  if (sessions.length === 0) {
    slist.innerHTML =
      '<div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:500">📜 最近记录</div>' +
      '<div class="empty-state" style="padding:20px"><div class="text">暂无记录</div></div>';
  } else {
    const items = [...sessions]
      .reverse()
      .slice(0, 15)
      .map(
        (s) => `
      <div class="session-item">
        <div style="color:#475569;font-weight:500">${escapeHtml(truncate(s.title || s.instruction || s.url, 50))}</div>
        <div class="session-time">${fmtTime(s.completed_at)} · ${escapeHtml(truncate(s.result_summary || "", 40))}</div>
      </div>`
      )
      .join("");
    slist.innerHTML =
      '<div style="font-size:12px;color:#94a3b8;margin-bottom:8px;font-weight:500">📜 最近记录</div>' +
      items;
  }
}

// ── Badge Count ──────────────────────────────────
async function updateBadgeCount() {
  try {
    const data = await send({ type: "getTasks" });
    const pending = (data.tasks || []).filter((t) => t.status === "pending").length;
    const count = $("#taskCount");
    if (pending > 0) {
      count.style.display = "inline-block";
      count.textContent = pending;
    } else {
      count.style.display = "none";
    }
  } catch (e) {}
}

// ── Init ─────────────────────────────────────────
async function init() {
  await loadCurrentPage();

  // 轮询状态更新
  const status = await send({ type: "getStatus" });
  const sessionsData = await send({ type: "getSessions" });
  updateAgentUI(status, sessionsData);
  updateBadgeCount();

  // 自动刷新（每5秒仅更新状态dot）
  setInterval(async () => {
    try {
      const s = await send({ type: "getStatus" });
      const agentStatus = s.agent_status || "offline";
      const dot = $("#agentDot");
      dot.className = "agent-dot " + (agentStatus === "idle" ? "" : agentStatus);
    } catch (e) {}
  }, 5000);
}

document.addEventListener("DOMContentLoaded", init);
