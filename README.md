# 🌉 Agent Bridge

**人 ↔ 浏览器 ↔ AI Agent 双向互联**

在 Chrome 中一键将网页发送给 AI Agent（Pi）进行研究分析，
Agent 通过 opencli 访问网页，结果实时回传浏览器。

## 架构

```
你在浏览器看到有意思的网页
        │
        ▼
  ┌─────────────────────┐
  │  Chrome 扩展弹窗      │  一键发送 URL + 指令
  │  - 新建任务           │
  │  - 任务列表+结果      │
  │  - Agent 状态/Session│
  └────────┬────────────┘
           │ HTTP localhost:9876
           ▼
  ┌─────────────────────┐
  │  Bridge Server       │  任务队列 + Agent 调度
  │  本地 Python HTTP    │
  └────────┬────────────┘
           │ Pi Extension 轮询
           ▼
  ┌─────────────────────┐
  │  Pi Extension        │  /agent-bridge on
  │  ~/.pi/.../          │  → 自动拉取任务
  │  agent-bridge/       │  → 注入 user message
  │                      │  → Pi 用 opencli 研究
  │                      │  → 自动提交结果
  └─────────────────────┘
```

## 安装

### 1. 启动 Bridge Server

```bash
# 后台启动
python3 ~/Workplace/agent-bridge/server/bridge-server.py &

# 或使用 CLI 管理
export PATH="$PATH:$HOME/Workplace/agent-bridge/cli"
agent-bridge server start
```

### 2. 安装 Chrome 扩展

1. 打开 Chrome → `chrome://extensions`
2. 开启「开发者模式」
3. 点击「加载已解压的扩展程序」
4. 选择目录 `~/Workplace/agent-bridge/extension`

### 3. Pi 扩展（已自动安装）

Pi 扩展位于 `~/.pi/agent/extensions/agent-bridge/index.ts`，Pi 启动时自动加载。

### 4. CLI 工具

```bash
echo 'export PATH="$PATH:$HOME/Workplace/agent-bridge/cli"' >> ~/.zshrc
source ~/.zshrc
```

---

## 使用

### 浏览器端（你）

1. 浏览任意网页 → 点击右上角 Agent Bridge 图标
2. 选择快捷指令或输入自定义指令
3. 点击「🚀 发送给 Agent」
4. 切到「📋 任务」看结果，「🤖 Agent」看状态和历史

### Pi 端（Agent）

```bash
# 开启任务接收
/agent-bridge on

# 查看状态
/agent-bridge status

# 关闭任务接收
/agent-bridge off
```

开启后 Pi 自动：
- 每 5 秒轮询 Bridge Server
- 发现新任务 → 自动认领 → 注入处理
- 用 opencli 访问网页、执行研究
- 完成后自动提交结果到 Bridge
- 结果实时显示在浏览器扩展中

### 手动模式（不用 Pi 扩展）

```bash
agent-bridge tasks               # 查看待处理
agent-bridge take task-xxx       # 认领
agent-bridge result task-xxx "结论"  # 提交
```

---

## 流程示意

```
浏览器                       Bridge Server                  Pi Extension
  │                              │                              │
  │  POST /api/tasks             │                              │
  │  {url, instruction}  ───────→│                              │
  │                              │  GET /api/tasks?status=pending
  │                              │←─────────────────────────────│ (每5秒)
  │                              │  {tasks: [...]}              │
  │                              │──────────────────────────────→│
  │                              │  PUT /tasks/:id/claim        │
  │                              │←─────────────────────────────│
  │                              │                              │
  │                              │        pi.sendUserMessage()  │
  │                              │        → "请研究这个页面..." │
  │                              │                              │
  │                              │        opencli browser ...   │
  │                              │        (Agent 执行研究)      │
  │                              │                              │
  │                              │  PUT /tasks/:id/result       │
  │                              │←─────────────────────────────│
  │                              │                              │
  │  GET /api/tasks (轮询)       │                              │
  │←─────────────────────────────│                              │
  │  {status:"completed",result} │                              │
  │                              │                              │
  ▼ 结果出现在扩展中              │                              │
```

## API

| 方法 | 路径 | 说明 |
|------|------|------|
| POST | `/api/tasks` | 创建任务 |
| GET | `/api/tasks` | 任务列表 |
| PUT | `/api/tasks/:id/claim` | 认领任务 |
| PUT | `/api/tasks/:id/result` | 提交结果 |
| DELETE | `/api/tasks/:id` | 删除任务 |
| GET | `/api/status` | Agent 状态 |
| GET | `/api/sessions` | Session 历史 |
| POST | `/api/agent/heartbeat` | 心跳 |
