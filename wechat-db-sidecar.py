#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Read-only local HTTP sidecar for WeChat 4.x.

It uses wechatauto-replica's database reader (no OCR, no screen scraping).
Only binds to 127.0.0.1.  It never sends, never writes to WeChat's DB.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse
from xml.etree import ElementTree as ET

from wechatauto import WeChatDB

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DEFAULT_PORT = 8791
TOKEN = ""

_db = None
_db_lock = threading.Lock()
_nick_cache: dict[str, str] = {}


def _load_config_token() -> str:
    p = os.path.join(BASE_DIR, "config.json")
    try:
        with open(p, encoding="utf-8") as f:
            cfg = json.load(f)
        return str(cfg.get("bridgeToken") or "").strip()
    except (OSError, ValueError):
        return ""


def get_db() -> WeChatDB:
    global _db
    with _db_lock:
        if _db is None:
            _db = WeChatDB()
        return _db


def nickname(username: str) -> str:
    if not username:
        return ""
    if username in _nick_cache:
        return _nick_cache[username]
    try:
        name = get_db().get_nickname(username) or username
    except Exception:
        name = username
    _nick_cache[username] = name
    return name


def contact_type(username: str) -> str:
    if username == "brandsessionholder":
        return "official"
    if username.endswith("@qy_g"):
        return "wecom"
    if username.endswith("@chatroom"):
        return "group"
    return "private"


def display_name(username: str) -> str:
    """Readable fallback for rows that have no nickname in contact.db.

    WeChat's DB does not expose a real title for enterprise WeChat (@qy_g)
    sessions or the folded service-account entry.  A short suffix keeps
    chatKey(name) unique without showing a raw wxid to the user.
    """
    if not username:
        return ""
    if username == "brandsessionholder":
        return "服务号"
    if username.endswith("@qy_g"):
        digits = re.sub(r"\D", "", username.split("@", 1)[0].rsplit("_", 1)[-1])
        suffix = digits[-4:] or hashlib.sha1(username.encode("utf-8")).hexdigest()[:4]
        return "企业微信互通 · " + suffix
    name = nickname(username)
    if name and name != username:
        return name
    if username.endswith("@chatroom"):
        suffix = hashlib.sha1(username.encode("utf-8")).hexdigest()[:4]
        return "群聊 · " + suffix
    return name or username


def clean_content(msg: dict) -> str:
    typ = str(msg.get("type") or "")
    content = str(msg.get("content") or "")
    if typ in ("文本", "text"):
        # Group text rows look like "wxid_xxx:\nactual text".
        if "\n" in content:
            first, rest = content.split("\n", 1)
            if re.match(r"^[A-Za-z0-9_@.-]+:$", first.strip()):
                return rest
        return content
    if content.startswith("<msg>"):
        try:
            root = ET.fromstring(content)
            for tag in ("title", "content", "des"):
                node = root.find(".//" + tag)
                if node is not None and node.text and node.text.strip():
                    return node.text.strip()
        except ET.ParseError:
            pass
    labels = {
        "图片": "[图片]",
        "语音": "[语音]",
        "视频": "[视频]",
        "文件/链接/卡片": "[卡片/文件]",
        "动画表情": "[表情]",
        "系统": "[系统消息]",
        "位置": "[位置]",
        "转账": "[转账]",
        "红包": "[红包]",
    }
    return labels.get(typ, f"[{typ}]" if typ else "[非文本]")


SYSTEM_USERNAMES = {
    "notifymessage",
    "fmessage",
    "medianote",
    "floatbottle",
    "weixin",
    "brandsessionholder",
    "qqmail",
    "qqsync",
    "weibo",
    "newsapp",
    "filehelper",
    "weixinreminder",
    "officialaccounts",
    "notification_messages",
    "exmail_tool",
    "articlelookup",
}


def contact_rows(limit: int, offset: int, keyword: str) -> tuple[int, list[dict]]:
    """Read the contact book (friends only; groups/official/system are filtered out)."""
    db = get_db()
    rel = None
    for r, p, _ in db._db_files:
        if os.path.basename(p) == "contact.db":
            rel = r
            break
    if not rel:
        return 0, []
    conn = db._open(rel)
    try:
        where = ["delete_flag=0", "username NOT LIKE '%@chatroom'", "username NOT LIKE 'gh_%'"]
        params: list = []
        if keyword:
            where.append("(nick_name LIKE ? OR remark LIKE ? OR alias LIKE ? OR username LIKE ?)")
            params.extend(["%" + keyword + "%"] * 4)
        clause = " AND ".join(where)
        total = int(conn.execute("SELECT COUNT(*) FROM contact WHERE " + clause, params).fetchone()[0])
        rows = conn.execute(
            "SELECT username, nick_name, remark, alias, local_type FROM contact WHERE "
            + clause
            + " ORDER BY local_type, nick_name LIMIT ? OFFSET ?",
            params + [max(1, min(limit, 2000)), max(0, offset)],
        ).fetchall()
    finally:
        conn.close()
    out = []
    for r in rows:
        d = dict(r)
        username = str(d.get("username") or "")
        if not username or username in SYSTEM_USERNAMES or username.startswith("@"):
            continue
        remark = str(d.get("remark") or "")
        nick = str(d.get("nick_name") or "")
        name = (remark or nick or "").strip()
        out.append(
            {
                "username": username,
                "name": name or username,
                "remark": remark,
                "nick": nick,
                "alias": str(d.get("alias") or ""),
            }
        )
    return total, out


def session_rows(limit: int) -> list[dict]:
    db = get_db()
    rows = []
    for s in db.get_sessions(limit=max(1, min(limit, 200))):
        username = str(s.get("username") or "")
        name = display_name(username) or username
        rows.append(
            {
                "username": username,
                "name": name,
                "contactType": contact_type(username),
                "unread": int(s.get("unread") or 0),
                "summary": str(s.get("summary") or ""),
                "lastTime": int(s.get("last_time") or 0),
                "lastSender": str(s.get("last_sender") or ""),
            }
        )
    return rows


def find_session(chat: str) -> dict:
    db = get_db()
    sessions = db.get_sessions(limit=200)
    chat = (chat or "").strip()
    for s in sessions:
        if str(s.get("username") or "") == chat:
            return s
    for s in sessions:
        username = str(s.get("username") or "")
        if display_name(username) == chat or nickname(username) == chat:
            return s
    for s in sessions:
        username = str(s.get("username") or "")
        if chat and chat in display_name(username):
            return s
    raise ValueError("没有找到这个聊天：%s" % chat)


def message_rows(chat: str, limit: int, offset: int) -> tuple[dict, list[dict]]:
    db = get_db()
    s = find_session(chat)
    username = str(s.get("username") or "")
    raw = db.get_messages(username, limit=max(1, min(limit, 2000)), offset=max(0, offset))
    out = []
    for m in reversed(raw):  # DB returns newest first; UI wants oldest -> newest
        sender = str(m.get("sender_username") or "")
        out.append(
            {
                "id": "%s:%s" % (m.get("shard") or "", m.get("local_id") or ""),
                "localId": m.get("local_id"),
                "shard": m.get("shard"),
                "type": str(m.get("type") or ""),
                "senderUsername": sender,
                "sender": nickname(sender) if sender else "",
                "timestamp": int(m.get("create_time") or 0),
                "text": clean_content(m),
            }
        )
    return (
        {
            "username": username,
            "name": display_name(username) or username,
            "contactType": contact_type(username),
            "unread": int(s.get("unread") or 0),
        },
        out,
    )


class Handler(BaseHTTPRequestHandler):
    server_version = "NormaWeChatDB/1.0"

    def log_message(self, fmt, *args):
        # Keep message bodies out of logs.
        sys.stderr.write("[sidecar] %s %s\n" % (self.command, self.path.split("?")[0]))

    def _send(self, code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _authorized(self) -> bool:
        if not TOKEN:
            return True
        return self.headers.get("x-sidecar-token", "") == TOKEN

    def do_GET(self):
        try:
            u = urlparse(self.path)
            q = parse_qs(u.query)
            if u.path == "/health":
                db = get_db()
                info = db.get_self_info()
                self._send(
                    200,
                    {
                        "ok": True,
                        "service": "norma-wechat-db",
                        "account": info.get("username") or info.get("wxid") or info.get("account") or "",
                        "nickname": info.get("nick_name") or info.get("nickname") or "",
                        "contactCount": len(db.get_sessions(limit=200)),
                    },
                )
                return
            if not self._authorized():
                self._send(401, {"ok": False, "error": "unauthorized"})
                return
            if u.path == "/contacts":
                limit = int(q.get("limit", ["2000"])[0])
                offset = int(q.get("offset", ["0"])[0])
                keyword = q.get("q", [""])[0]
                total, rows = contact_rows(limit, offset, keyword)
                self._send(200, {"ok": True, "total": total, "contacts": rows})
                return
            if u.path == "/sessions":
                limit = int(q.get("limit", ["50"])[0])
                self._send(200, {"ok": True, "sessions": session_rows(limit)})
                return
            if u.path == "/messages":
                chat = q.get("chat", [""])[0]
                limit = int(q.get("limit", ["200"])[0])
                offset = int(q.get("offset", ["0"])[0])
                meta, rows = message_rows(chat, limit, offset)
                self._send(200, {"ok": True, "chat": meta, "messages": rows})
                return
            self._send(404, {"ok": False, "error": "not found"})
        except Exception as e:
            self._send(500, {"ok": False, "error": str(e)})


def main():
    global TOKEN
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=DEFAULT_PORT)
    ap.add_argument("--token", default="")
    args = ap.parse_args()
    TOKEN = (args.token or os.environ.get("NORMA_SIDECAR_TOKEN") or _load_config_token()).strip()
    if not TOKEN:
        TOKEN = "local-" + hashlib.sha1(BASE_DIR.encode("utf-8")).hexdigest()[:12]
    print(json.dumps({"ok": True, "port": args.port, "auth": bool(TOKEN)}, ensure_ascii=False), flush=True)
    ThreadingHTTPServer(("127.0.0.1", args.port), Handler).serve_forever()


if __name__ == "__main__":
    main()
