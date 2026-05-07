#!/usr/bin/env python3
"""
Agent Bridge Server — 连接浏览器与 AI Agent 的本地桥接服务

浏览器 → Server → Agent:  用户在浏览器中发送任务给 Agent
Agent → Server → 浏览器:   Agent 返回结果，浏览器展示状态
"""

import json
import os
import time
import uuid
import threading
import signal
import sys
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from pathlib import Path

# ── 配置 ──────────────────────────────────────────────
DATA_DIR = Path.home() / ".agent-bridge"
DATA_FILE = DATA_DIR / "tasks.json"
SESSION_FILE = DATA_DIR / "sessions.json"
HOST = "127.0.0.1"
PORT = 9876

# ── 数据管理 ──────────────────────────────────────────
def ensure_dir():
    DATA_DIR.mkdir(parents=True, exist_ok=True)

def load_json(path, default):
    if path.exists():
        try:
            return json.loads(path.read_text())
        except (json.JSONDecodeError, IOError):
            pass
    return default

def save_json(path, data):
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2))

def get_tasks():
    return load_json(DATA_FILE, {"tasks": [], "version": 1})

def save_tasks(data):
    save_json(DATA_FILE, data)

def get_sessions():
    return load_json(SESSION_FILE, {"sessions": [], "agent_status": "idle", "last_heartbeat": None})

def save_sessions(data):
    save_json(SESSION_FILE, data)

# ── 工具函数 ──────────────────────────────────────────
def now_iso():
    return time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime())

def task_id():
    return f"task-{uuid.uuid4().hex[:8]}"

def session_id():
    return f"session-{uuid.uuid4().hex[:6]}"


# ── HTTP 处理器 ───────────────────────────────────────
class BridgeHandler(BaseHTTPRequestHandler):

    def log_message(self, format, *args):
        # 静默日志（可注释掉来看请求日志）
        pass

    def _send_json(self, data, status=200):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _read_body(self):
        length = int(self.headers.get("Content-Length", 0))
        if length == 0:
            return {}
        try:
            return json.loads(self.rfile.read(length))
        except json.JSONDecodeError:
            return {}

    def _parse_path(self):
        parsed = urlparse(self.path)
        path = parsed.path.rstrip("/")
        return path, parse_qs(parsed.query)

    def do_OPTIONS(self):
        self._send_json({"ok": True})

    # ── API 路由 ──────────────────────────────────────
    def do_GET(self):
        path, qs = self._parse_path()

        # GET /api/tasks — 任务列表
        if path == "/api/tasks":
            data = get_tasks()
            status_filter = qs.get("status", [None])[0]
            tasks = data["tasks"]
            if status_filter:
                tasks = [t for t in tasks if t.get("status") == status_filter]
            self._send_json({"tasks": tasks, "total": len(tasks)})
            return

        # GET /api/status — Agent 状态
        if path == "/api/status":
            tasks_data = get_tasks()
            sessions_data = get_sessions()
            pending = sum(1 for t in tasks_data["tasks"] if t["status"] == "pending")
            processing = sum(1 for t in tasks_data["tasks"] if t["status"] == "processing")
            completed = sum(1 for t in tasks_data["tasks"] if t["status"] == "completed")
            self._send_json({
                "agent_status": sessions_data.get("agent_status", "idle"),
                "last_heartbeat": sessions_data.get("last_heartbeat"),
                "tasks": {
                    "pending": pending,
                    "processing": processing,
                    "completed": completed,
                    "total": len(tasks_data["tasks"])
                }
            })
            return

        # GET /api/sessions — Agent session 历史
        if path == "/api/sessions":
            sessions_data = get_sessions()
            limit = int(qs.get("limit", [20])[0])
            sessions = sessions_data.get("sessions", [])
            self._send_json({
                "agent_status": sessions_data.get("agent_status", "idle"),
                "last_heartbeat": sessions_data.get("last_heartbeat"),
                "sessions": sessions[-limit:]
            })
            return

        # GET /api/tasks/{id} — 单个任务
        if path.startswith("/api/tasks/"):
            tid = path.split("/")[-1]
            data = get_tasks()
            for t in data["tasks"]:
                if t["id"] == tid:
                    self._send_json(t)
                    return
            self._send_json({"error": "task not found"}, 404)
            return

        self._send_json({"error": "not found"}, 404)

    def do_POST(self):
        path, qs = self._parse_path()

        # POST /api/tasks — 创建任务
        if path == "/api/tasks":
            body = self._read_body()
            url = body.get("url", "").strip()
            title = body.get("title", "").strip()
            instruction = body.get("instruction", "").strip()

            if not url or not instruction:
                self._send_json({"error": "url and instruction are required"}, 400)
                return

            task = {
                "id": task_id(),
                "url": url,
                "title": title,
                "instruction": instruction,
                "status": "pending",
                "result": None,
                "session_id": None,
                "created_at": now_iso(),
                "updated_at": now_iso(),
                "completed_at": None
            }

            data = get_tasks()
            data["tasks"].append(task)
            save_tasks(data)
            print(f"📨 新任务: [{task['id']}] {title[:50] if title else url[:50]}")
            self._send_json(task, 201)
            return

        # POST /api/agent/heartbeat — Agent 心跳
        if path == "/api/agent/heartbeat":
            body = self._read_body()
            sessions_data = get_sessions()
            sessions_data["agent_status"] = body.get("status", "idle")
            sessions_data["last_heartbeat"] = now_iso()
            if "current_task" in body:
                sessions_data["current_task"] = body["current_task"]
            save_sessions(sessions_data)
            self._send_json({"ok": True, "agent_status": sessions_data["agent_status"]})
            return

        self._send_json({"error": "not found"}, 404)

    def do_PUT(self):
        path, qs = self._parse_path()
        body = self._read_body()

        # PUT /api/tasks/{id}/claim — 认领任务
        if path.endswith("/claim"):
            tid = path.replace("/api/tasks/", "").replace("/claim", "")
            data = get_tasks()
            for t in data["tasks"]:
                if t["id"] == tid:
                    if t["status"] != "pending":
                        self._send_json({"error": f"task is already {t['status']}"}, 409)
                        return
                    t["status"] = "processing"
                    t["session_id"] = body.get("session_id", session_id())
                    t["updated_at"] = now_iso()
                    save_tasks(data)

                    # 更新 agent 状态
                    sessions_data = get_sessions()
                    sessions_data["agent_status"] = "working"
                    sessions_data["current_task"] = {"id": tid, "title": t["title"], "url": t["url"]}
                    sessions_data["last_heartbeat"] = now_iso()
                    save_sessions(sessions_data)

                    print(f"🔧 Agent 认领任务: [{tid}]")
                    self._send_json(t)
                    return
            self._send_json({"error": "task not found"}, 404)
            return

        # PUT /api/tasks/{id}/result — 提交结果
        if path.endswith("/result"):
            tid = path.replace("/api/tasks/", "").replace("/result", "")
            data = get_tasks()
            for t in data["tasks"]:
                if t["id"] == tid:
                    t["status"] = "completed"
                    t["result"] = body.get("result", "")
                    t["updated_at"] = now_iso()
                    t["completed_at"] = now_iso()
                    save_tasks(data)

                    # 记录 session
                    sessions_data = get_sessions()
                    sessions_data["agent_status"] = "idle"
                    sessions_data["current_task"] = None
                    sessions_data["last_heartbeat"] = now_iso()
                    sessions_data.setdefault("sessions", []).append({
                        "id": t["session_id"] or session_id(),
                        "task_id": tid,
                        "url": t["url"],
                        "title": t["title"],
                        "instruction": t["instruction"],
                        "result_summary": body.get("result", "")[:200],
                        "completed_at": now_iso()
                    })
                    save_sessions(sessions_data)

                    print(f"✅ 任务完成: [{tid}]")
                    self._send_json(t)
                    return
            self._send_json({"error": "task not found"}, 404)
            return

        self._send_json({"error": "not found"}, 404)

    def do_DELETE(self):
        path, qs = self._parse_path()

        # DELETE /api/tasks/{id} — 删除任务
        if path.startswith("/api/tasks/"):
            tid = path.split("/")[-1]
            data = get_tasks()
            before = len(data["tasks"])
            data["tasks"] = [t for t in data["tasks"] if t["id"] != tid]
            if len(data["tasks"]) < before:
                save_tasks(data)
                self._send_json({"ok": True, "deleted": tid})
            else:
                self._send_json({"error": "task not found"}, 404)
            return

        self._send_json({"error": "not found"}, 404)


# ── 服务管理 ──────────────────────────────────────────
def run_server():
    ensure_dir()
    server = HTTPServer((HOST, PORT), BridgeHandler)
    print(f"🌉 Agent Bridge 已启动 → http://{HOST}:{PORT}")
    print(f"   数据目录: {DATA_DIR}")
    print(f"   Ctrl+C 停止\n")

    def shutdown(sig, frame):
        print("\n🛑 正在关闭 Agent Bridge...")
        server.shutdown()
        sys.exit(0)

    signal.signal(signal.SIGINT, shutdown)
    signal.signal(signal.SIGTERM, shutdown)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    run_server()
