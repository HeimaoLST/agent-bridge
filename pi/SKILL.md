---
name: agent-bridge
description: "当收到 Agent Bridge 浏览器任务（## 🌉 Agent Bridge 任务）时使用此 Skill。指导如何用 opencli 适配器或浏览器命令处理网页研究任务，完成后通过 agent-bridge CLI 提交结果。"
---

# Agent Bridge — 浏览器任务处理

当收到「Agent Bridge 任务」格式的用户消息时，按照本指导处理。

## 任务格式

Agent Bridge 任务由 Chrome 扩展发送，格式为：
```
## 🌉 Agent Bridge 任务
**页面**: <URL>
**标题**: <标题>
**指令**: <用户指令>
```

## 总体流程

```
收到任务 → 解析URL → 匹配opencli适配器 → 执行研究 → 提交结果
```

---

## 第一步：选择处理方式

### 有 opencli 适配器（优先）

如果消息中包含 `📌 opencli 适配器: <site>`，直接使用站点命令。

先用 `opencli <site> --help` 查看该站点的完整命令列表，然后选最合适的命令。

**关键适配器速查：**

| 站点 | 适配器 | 常用命令 | 特点 |
|------|--------|---------|------|
| B站 | `bilibili` | `video`, `hot`, `search`, `comments` | video 获取详细信息 |
| 知乎 | `zhihu` | `hot`, `search`, `question`, `answer` | hot 获取热榜 |
| 小红书 | `xiaohongshu` | `search`, `note`, `hot` | 需登录态 |
| 微博 | `weibo` | `hot`, `search`, `user` | hot 获取热搜 |
| 抖音 | `douyin` | `hot`, `search`, `video` | 需登录态 |
| Twitter/X | `twitter` | `trending`, `search`, `tweet`, `user` | trending 获取趋势 |
| Reddit | `reddit` | `hot`, `search`, `post`, `subreddit` | hot 获取热帖 |
| YouTube | `youtube` | `search`, `video`, `comments` | video 获取详情 |
| HackerNews | `hackernews` | `top`, `new`, `search`, `read` | read 获取全文 |
| GitHub | — | 无适配器，用浏览器模式 | |
| 36氪 | `36kr` | `hot`, `news`, `article`, `search` | article 获取正文 |
| 豆瓣 | `douban` | `movie-hot`, `search`, `book` | movie-hot 热门电影 |
| V2EX | `v2ex` | `hot`, `search`, `topic` | hot 热帖 |
| 淘宝 | `taobao` | `search`, `item` | item 商品详情 |
| 京东 | `jd` | `search`, `item` | |
| Amazon | `amazon` | `product`, `search`, `bestsellers` | product 商品详情 |
| 维基百科 | `wikipedia` | `search`, `article` | |
| arXiv | `arxiv` | `search`, `paper`, `recent` | paper 论文详情 |
| StackOverflow | `stackoverflow` | `search`, `question`, `read` | read 获取答案 |
| 百度学术 | `baidu-scholar` | `search` | |
| BOSS直聘 | `boss` | `search`, `job` | |
| 51job | `51job` | `search`, `detail`, `company` | |
| 豆瓣 | `douban` | `movie-hot`, `search`, `book` | |
| BBC | `bbc` | `news`, `topic` | |
| 虎扑 | `hupu` | `hot`, `search`, `thread` | |
| Steam | `steam` | `search`, `game` | |
| 贴吧 | `tieba` | `hot`, `thread`, `search` | |

> **原则：适配器能解决的，绝不开浏览器**。适配器命令直连 API，更快、更稳定、不消耗浏览器资源。

### 无适配器（通用浏览器模式）

```
1. opencli browser open "<URL>"           # 打开页面
2. opencli browser wait time 3            # 等待加载
3. opencli browser extract                # 提取正文 Markdown
```

**进阶技巧：**

- **SPA/动态页面** → 先用 `opencli browser network` 抓 XHR 请求，直接从 API 拿数据
- **需要交互** → `opencli browser state` 看 DOM 结构，`click N` 点击，`type N "text"` 输入
- **长页面** → `extract --chunk-size 20000` 分块提取，`--start <offset>` 翻页
- **登录墙** → 如果 opencli 浏览器扩展已连接登录态 Chrome，通常可自动穿越
- **反爬/验证码** → 告知用户需要手动介入

---

## 第二步：根据指令类型执行

### 总结类（"总结这篇文章"、"提取要点"）

1. 获取页面内容（适配器 或 extract）
2. 提取核心信息：主题、关键观点、数据、结论
3. 用 3-5 个要点结构化呈现

### 研究类（"研究一下这个"、"详细分析"）

1. 获取页面内容
2. 补充搜索：如有需要，用 opencli 搜索相关主题
3. 输出：背景、核心内容、观点分析、优缺点、总结

### 翻译类（"翻译成中文"）

1. 获取页面内容
2. 翻译核心内容，保留原文关键术语
3. 分段呈现，原文关键段落 + 翻译

### 数据提取类（"提取关键信息"、"整理数据"）

1. 优先用 `opencli browser network` 抓 API 返回的 JSON 数据
2. 表格化呈现结构化数据
3. 标注数据来源

### 对比类（"对比这两个"——会收到多个任务）

如果短时间内收到同一用户对同一主题的多个 URL，主动进行对比分析。

---

## 第三步：提交结果

**必须**在完成分析后执行：
```bash
agent-bridge result <task-id> "你的结论"
```

**结果格式建议**：
```
## 分析结果

**页面**: <标题>
**来源**: <URL>

### 核心内容
<3-5个要点>

### 详细分析（如适用）
<深入内容>

---
*通过 opencli [适配器名 | 浏览器] 获取*
```

> ⚠️ 结果会显示在 Chrome 扩展的「任务」标签中，用户在那里查看。支持 Markdown 格式。

---

## 错误处理

| 问题 | 处理 |
|------|------|
| opencli daemon 未启动 | 后自动启动，如失败告知用户运行 `opencli doctor` |
| Chrome 扩展未连接 | 告知用户在浏览器中确认 opencli 扩展已安装并连接 |
| 页面需要登录 | 如果 opencli 扩展已登录 Chrome，通常可自动穿越；否则告知用户 |
| 适配器命令返回空 | 降级到浏览器模式重试 |
| 站点有反爬 | 用 `opencli browser analyze <url>` 分析站点类型，根据建议处理 |
| 页面加载超时 | 增加 `wait time` 或检查网络 |
