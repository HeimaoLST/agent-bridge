// Agent Bridge - Background Service Worker
const BRIDGE_URL = "http://127.0.0.1:9876";

// 定期同步 agent 状态
chrome.alarms.create("sync-status", { periodInMinutes: 0.1 }); // 每6秒

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === "sync-status") {
    try {
      const resp = await fetch(`${BRIDGE_URL}/api/status`);
      const data = await resp.json();
      await chrome.storage.local.set({ agentStatus: data });

      // 更新 badge
      if (data.tasks.pending > 0) {
        chrome.action.setBadgeText({ text: String(data.tasks.pending) });
        chrome.action.setBadgeBackgroundColor({ color: "#f59e0b" });
      } else if (data.tasks.processing > 0) {
        chrome.action.setBadgeText({ text: "●" });
        chrome.action.setBadgeBackgroundColor({ color: "#3b82f6" });
      } else {
        chrome.action.setBadgeText({ text: "" });
      }
    } catch (e) {
      chrome.action.setBadgeText({ text: "!" });
      chrome.action.setBadgeBackgroundColor({ color: "#ef4444" });
    }
  }
});

// 监听消息
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "createTask") {
    fetch(`${BRIDGE_URL}/api/tasks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(msg.task),
    })
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch((e) => sendResponse({ error: e.message }));
    return true; // 异步响应
  }
  if (msg.type === "getTasks") {
    fetch(`${BRIDGE_URL}/api/tasks`)
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === "getStatus") {
    fetch(`${BRIDGE_URL}/api/status`)
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .then(() =>
        chrome.storage.local.get("agentStatus").then((s) => sendResponse(s))
      )
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === "getSessions") {
    fetch(`${BRIDGE_URL}/api/sessions?limit=20`)
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
  if (msg.type === "deleteTask") {
    fetch(`${BRIDGE_URL}/api/tasks/${msg.taskId}`, { method: "DELETE" })
      .then((r) => r.json())
      .then((data) => sendResponse(data))
      .catch((e) => sendResponse({ error: e.message }));
    return true;
  }
});
