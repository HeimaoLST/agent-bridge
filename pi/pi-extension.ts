import type { ExtensionAPI } from "@mariozechner/pi-coding-agent";

// ── 配置 ─────────────────────────────────────────────────
const BRIDGE_URL = "http://127.0.0.1:9876";
const POLL_INTERVAL = 5000;
const HEARTBEAT_INTERVAL = 30000;

// ── 状态 ─────────────────────────────────────────────────
let active = false;
let pollTimer: ReturnType<typeof setInterval> | null = null;
let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
let currentTaskId: string | null = null;

// ── 域名→opencli适配器 映射 ────────────────────────────────
// 格式: "domain" → { adapter, hint }
// hint: 告诉 Pi 优先用哪个命令
const DOMAIN_MAP: Record<string, { adapter: string; hint: string }> = {
  // 中文内容平台
  "bilibili.com": { adapter: "bilibili", hint: "video/comments/search/hot" },
  "zhihu.com": { adapter: "zhihu", hint: "hot/search/question/answer" },
  "xiaohongshu.com": { adapter: "xiaohongshu", hint: "search/note/hot" },
  "weibo.com": { adapter: "weibo", hint: "hot/search/user" },
  "douyin.com": { adapter: "douyin", hint: "hot/search/video" },
  "tieba.baidu.com": { adapter: "tieba", hint: "hot/thread/search" },
  "toutiao.com": { adapter: "toutiao", hint: "hot/search/article" },
  "douban.com": { adapter: "douban", hint: "movie-hot/search/book" },
  "hupu.com": { adapter: "hupu", hint: "hot/search/thread" },
  "v2ex.com": { adapter: "v2ex", hint: "hot/search/topic" },
  "36kr.com": { adapter: "36kr", hint: "hot/news/article/search" },
  "weread.qq.com": { adapter: "weread", hint: "search/book/ai-outline" },
  "jike.com": { adapter: "jike", hint: "hot/search/topic" },
  "linux.do": { adapter: "linux-do", hint: "hot/search/topic" },
  "smzdm.com": { adapter: "smzdm", hint: "hot/search/article" },
  "zsxq.com": { adapter: "zsxq", hint: "search/topic" },
  // 电商
  "taobao.com": { adapter: "taobao", hint: "search/item" },
  "jd.com": { adapter: "jd", hint: "search/item" },
  "amazon.com": { adapter: "amazon", hint: "product/search/bestsellers" },
  "amazon.co.jp": { adapter: "amazon", hint: "product/search" },
  "amazon.co.uk": { adapter: "amazon", hint: "product/search" },
  "amazon.de": { adapter: "amazon", hint: "product/search" },
  "1688.com": { adapter: "1688", hint: "search/item" },
  "coupang.com": { adapter: "coupang", hint: "search/product" },
  "xianyu.com": { adapter: "xianyu", hint: "search/item" },
  // 社交媒体
  "twitter.com": { adapter: "twitter", hint: "trending/search/tweet/user" },
  "x.com": { adapter: "twitter", hint: "trending/search/tweet/user" },
  "reddit.com": { adapter: "reddit", hint: "hot/search/post/subreddit" },
  "instagram.com": { adapter: "instagram", hint: "search/post/user" },
  "facebook.com": { adapter: "facebook", hint: "search/post" },
  "linkedin.com": { adapter: "linkedin", hint: "search/job/post" },
  "tiktok.com": { adapter: "tiktok", hint: "hot/search/video" },
  "bluesky.com": { adapter: "bluesky", hint: "search/post" },
  "bsky.app": { adapter: "bluesky", hint: "search/post" },
  // 视频
  "youtube.com": { adapter: "youtube", hint: "search/video/comments" },
  "youtu.be": { adapter: "youtube", hint: "video" },
  "pixiv.net": { adapter: "pixiv", hint: "search/illust/user" },
  // 技术/开发者
  "news.ycombinator.com": { adapter: "hackernews", hint: "top/new/show/search/read" },

  "stackoverflow.com": { adapter: "stackoverflow", hint: "search/question/read" },
  "dev.to": { adapter: "devto", hint: "top/search/read" },
  "lobste.rs": { adapter: "lobsters", hint: "hot/search/read" },
  "producthunt.com": { adapter: "producthunt", hint: "top/search" },
  "medium.com": { adapter: "medium", hint: "search/article" },
  "steampowered.com": { adapter: "steam", hint: "search/game" },
  // 学术
  "arxiv.org": { adapter: "arxiv", hint: "search/paper/recent" },
  "scholar.google.com": { adapter: "google-scholar", hint: "search" },
  "baidu.com/scholar": { adapter: "baidu-scholar", hint: "search" },
  "openreview.net": { adapter: "openreview", hint: "search/paper/reviews" },
  "dblp.org": { adapter: "dblp", hint: "search/paper" },
  "cnki.net": { adapter: "cnki", hint: "search" },
  "wanfangdata.com.cn": { adapter: "wanfang", hint: "search" },
  "semanticscholar.org": { adapter: "hf", hint: "paper/search" },
  // 新闻/资讯
  "bbc.com": { adapter: "bbc", hint: "news/topic" },
  "bbc.co.uk": { adapter: "bbc", hint: "news/topic" },
  "reuters.com": { adapter: "reuters", hint: "news/topic" },
  "bloomberg.com": { adapter: "bloomberg", hint: "news/search" },
  "sinablog.com": { adapter: "sinablog", hint: "search/article" },
  "finance.sina.com.cn": { adapter: "sinafinance", hint: "news/stock" },
  "eastmoney.com": { adapter: "eastmoney", hint: "news/stock/search" },
  // 招聘
  "zhipin.com": { adapter: "boss", hint: "search/job" },
  "51job.com": { adapter: "51job", hint: "search/detail" },
  "indeed.com": { adapter: "indeed", hint: "search/job" },
  // 百科/知识
  "wikipedia.org": { adapter: "wikipedia", hint: "search/article" },
  "baike.baidu.com": { adapter: "baidu", hint: "search" },
  "wikiwand.com": { adapter: "wikipedia", hint: "article" },
  // 金融
  "finance.yahoo.com": { adapter: "yahoo-finance", hint: "quote/search" },
  "barchart.com": { adapter: "barchart", hint: "quote/options/flow" },
  "xueqiu.com": { adapter: "xueqiu", hint: "stock/hot/search" },
  // 播客/音乐
  "podcasts.apple.com": { adapter: "apple-podcasts", hint: "search/episodes/top" },
  "spotify.com": { adapter: "spotify", hint: "search/playlist" },
  "xiaoyuzhoufm.com": { adapter: "xiaoyuzhou", hint: "search/episodes" },
  // 工具/AI
  "chatgpt.com": { adapter: "chatgpt", hint: "read/send" },
  "claude.ai": { adapter: "claude", hint: "read/send" },
  "gemini.google.com": { adapter: "gemini", hint: "read/send" },
  "deepseek.com": { adapter: "deepseek", hint: "read/send" },
  "chat.deepseek.com": { adapter: "deepseek", hint: "read/send" },
  "notion.so": { adapter: "notion", hint: "read/page" },
  // 设计
  "uiverse.io": { adapter: "uiverse", hint: "search/element" },
  // 电影
  "imdb.com": { adapter: "imdb", hint: "search/title" },
  // 旅游
  "ctrip.com": { adapter: "ctrip", hint: "search/hotel/flight" },
  "trip.com": { adapter: "ctrip", hint: "search/hotel/flight" },
  // 其他
  "substack.com": { adapter: "substack", hint: "search/article" },
  "dianping.com": { adapter: "dianping", hint: "search/shop" },
};

// ── URL 解析 → 适配器匹配 ───────────────────────────────
function matchAdapter(url: string): { adapter: string; hint: string } | null {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "").toLowerCase();
    // 精确匹配
    if (DOMAIN_MAP[host]) return DOMAIN_MAP[host];
    // 前缀匹配 (如 sub.domain.com → domain.com)
    for (const [domain, info] of Object.entries(DOMAIN_MAP)) {
      if (host.endsWith("." + domain)) return info;
    }
  } catch (_e) { /* ignore */ }
  return null;
}

// ── 辅助函数 ─────────────────────────────────────────────
async function api(method: string, path: string, body?: unknown) {
  const resp = await fetch(`${BRIDGE_URL}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(5000),
  });
  return resp.json();
}

// ── 构建任务提示 ─────────────────────────────────────────
function buildTaskPrompt(task: { id: string; url: string; title: string; instruction: string }): string {
  const adapter = matchAdapter(task.url);
  const skillHint = `> 📖 处理前请先查阅: /skill:agent-bridge`;

  if (adapter) {
    // ── 有适配器：优先用站点命令 ──
    return `## 🌉 Agent Bridge 任务

${skillHint}

**页面**: ${task.url}
**标题**: ${task.title || "(无标题)"}
**指令**: ${task.instruction}

> 📌 **opencli 适配器**: \`${adapter.adapter}\`
> 可用命令: ${adapter.hint}
> 先查看详细用法: \`opencli ${adapter.adapter} --help\`

**处理策略**:
1. 先用 \`opencli ${adapter.adapter} <cmd>\` 直接获取数据（不走浏览器，更快更稳定）
2. 只有适配器不满足需求时，才用 \`opencli browser open "<url>"\` 打开页面交互

完成后，用自然语言呈现分析结论即可（系统会自动提交到浏览器）。\``;
  } else {
    // ── 无适配器：通用浏览器模式 ──
    return `## 🌉 Agent Bridge 任务

${skillHint}

**页面**: ${task.url}
**标题**: ${task.title || "(无标题)"}
**指令**: ${task.instruction}

> 📌 无 opencli 站点适配器，使用通用浏览器模式

**处理策略**:
1. \`opencli browser open "${task.url}"\` — 打开页面
2. \`opencli browser wait time 3\` — 等页面加载
3. \`opencli browser extract\` — 提取正文（Markdown，自动分块长页面）
4. 如需更多信息: \`opencli browser state\` 看DOM结构, \`opencli browser network\` 抓API数据
5. 如需交互: \`opencli browser click/type/scroll\` 操作页面

完成后，用自然语言呈现分析结论即可（系统会自动提交到浏览器）。\``;
  }
}

// ── 核心逻辑 ─────────────────────────────────────────────
function startPolling(pi: ExtensionAPI) {
  if (pollTimer) return;

  pollTimer = setInterval(async () => {
    if (!active || currentTaskId) return;

    try {
      const data = await api("GET", "/api/tasks?status=pending");
      const tasks = data?.tasks || [];
      if (tasks.length === 0) return;

      const task = tasks[0];
      const claimed = await api("PUT", `/api/tasks/${task.id}/claim`, {
        session_id: `pi-${Date.now()}`,
      });
      if (claimed.error) return;

      currentTaskId = task.id;

      // 根据 URL 智能生成 Prompt
      const prompt = buildTaskPrompt(task);
      pi.sendUserMessage([{ type: "text", text: prompt }], { deliverAs: "steer" });
    } catch (_e) {
      // Bridge 未启动时静默
    }
  }, POLL_INTERVAL);

  heartbeatTimer = setInterval(async () => {
    try {
      await api("POST", "/api/agent/heartbeat", {
        status: currentTaskId ? "working" : "idle",
        current_task: currentTaskId ? { id: currentTaskId } : null,
      });
    } catch (_e) { /* 静默 */ }
  }, HEARTBEAT_INTERVAL);
}

function stopPolling() {
  if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
  if (heartbeatTimer) { clearInterval(heartbeatTimer); heartbeatTimer = null; }
  currentTaskId = null;
}

// ── 扩展入口 ─────────────────────────────────────────────
export default function (pi: ExtensionAPI) {
  pi.registerCommand("agent-bridge", {
    description: "Agent Bridge 开关：接收浏览器发送的研究任务",
    handler: async (args, ctx) => {
      const sub = args?.trim().toLowerCase();

      if (sub === "on") {
        if (active) { ctx.ui.notify("Agent Bridge 已在运行中", "info"); return; }
        active = true;
        startPolling(pi);
        ctx.ui.notify("🌉 Agent Bridge: ON — 等待浏览器任务...", "success");
        ctx.ui.setStatus("bridge", "[Bridge]");
        try {
          await api("POST", "/api/agent/heartbeat", { status: "idle", current_task: null });
        } catch (_e) {
          ctx.ui.notify("⚠️ Bridge Server 未启动，请先运行 agent-bridge server start", "warning");
        }
      } else if (sub === "off") {
        active = false;
        stopPolling();
        ctx.ui.notify("Agent Bridge: OFF", "info");
        ctx.ui.setStatus("bridge", "");
      } else if (sub === "status") {
        const s = active ? "ON ✅" : "OFF ⚫";
        const b = currentTaskId ? ` (处理中: ${currentTaskId})` : "";
        ctx.ui.notify(`Agent Bridge: ${s}${b}`, "info");
      } else {
        ctx.ui.notify("用法: /agent-bridge on | off | status", "info");
      }
    },
  });

  pi.on("agent_end", async () => {
    if (!currentTaskId) return;
    const taskId = currentTaskId;
    currentTaskId = null;
    try {
      await api("PUT", `/api/tasks/${taskId}/result`, { result: "(已完成，结果见 Pi Session)" });
    } catch (_e) { /* 静默 */ }
  });

  pi.on("session_shutdown", async () => {
    if (active) {
      try { await api("POST", "/api/agent/heartbeat", { status: "offline", current_task: null }); } catch (_e) {}
      stopPolling();
      active = false;
    }
  });
}
