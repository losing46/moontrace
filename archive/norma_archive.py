#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""月痕档案（norma-archive）

把微信聊天按“会话”归档成文件夹，并给每个会话维护一份摘要。
只读：不写微信数据库、不发消息。

用法：
    python norma_archive.py scan                  盘点有多少会话、多少条
    python norma_archive.py export                全部导出成 raw.jsonl
    python norma_archive.py digest                给还没摘要的会话生成摘要
    python norma_archive.py digest --chat 宿舍群   只处理某一个会话
    python norma_archive.py digest --limit 5      只处理前 5 个（试跑）
    python norma_archive.py status                看进度

目录结构：
    data/chats/
        <会话名>-<短哈希>/
            raw.jsonl    全部原文，一行一条，只追加
            digest.md    摘要
            meta.json    条数、跨度、摘要进度
        index.json       会话总表
"""
from __future__ import annotations

import argparse
import hashlib
import io
import json
import os
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CONFIG_PATH = os.path.join(ROOT, "config.json")
ARCHIVE_CONFIG_PATH = os.path.join(HERE, "config.json")

PAGE = 2000  # sidecar 单页上限

# 空会话的占位摘要里有这句话；一旦该会话真的来了消息，要把它清掉
PLACEHOLDER_MARK = "这个会话在本地微信库里没有任何消息记录"

DEFAULT_ARCHIVE_CONFIG = {
    "sidecar": "http://127.0.0.1:8791",
    "dataDir": "data/chats",
    "skipContactTypes": ["wecom"],
    "digestTrigger": 30,
    "digestMaxAgeHours": 6,
    "digestBatchChars": 6000,
    "digestMaxBatchesPerChat": 12,
    "model": "",
}


# 不同来源的刷新节奏不一样：群聊 30 条/6 小时，公文通 10 条/24 小时
DIGEST_RULES = [
    ("校园公文通", {"trigger": 10, "maxAgeHours": 24}),
]


def chat_rule(name):
    for prefix, rule in DIGEST_RULES:
        if str(name or "").startswith(prefix):
            return rule
    return {}


def log(msg):
    print(msg, flush=True)


def load_json(path, default=None):
    try:
        with io.open(path, encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        return default


def save_json(path, data):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + ".tmp"
    with io.open(tmp, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    os.replace(tmp, path)


class Config:
    def __init__(self):
        self.base = load_json(CONFIG_PATH, {}) or {}
        if not os.path.exists(ARCHIVE_CONFIG_PATH):
            save_json(ARCHIVE_CONFIG_PATH, DEFAULT_ARCHIVE_CONFIG)
        self.arc = {**DEFAULT_ARCHIVE_CONFIG, **(load_json(ARCHIVE_CONFIG_PATH, {}) or {})}
        self.token = str(self.base.get("bridgeToken") or "")
        self.api_key = str(self.base.get("deepseekApiKey") or "")
        self.model = self.arc.get("model") or str(self.base.get("model") or "deepseek-v4-flash")
        self.api_base = str(self.base.get("deepseekBaseUrl") or "https://api.deepseek.com").rstrip("/")
        self.sidecar = str(self.arc["sidecar"]).rstrip("/")
        d = str(self.arc["dataDir"])
        self.data_dir = d if os.path.isabs(d) else os.path.join(ROOT, d)


# ---------------- sidecar ----------------

def api_get(cfg: Config, path, **params):
    url = cfg.sidecar + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"x-sidecar-token": cfg.token})
    with urllib.request.urlopen(req, timeout=90) as r:
        return json.loads(r.read().decode("utf-8"))


def sessions(cfg: Config):
    data = api_get(cfg, "/sessions", limit=200)
    rows = data.get("sessions") or []
    skip = set(cfg.arc.get("skipContactTypes") or [])
    out = []
    for s in rows:
        u = str(s.get("username") or "")
        if not u:
            continue
        if "@qy_g" in u or s.get("contactType") in skip:
            continue
        out.append(s)
    return out


def all_messages(cfg: Config, username: str):
    """把某个会话的消息翻到底，按时间从旧到新返回。

    注意：sidecar 的 offset 分页是“由新到旧”翻的（offset 0 是最新的一页），
    所以不能按页顺序直接拼，最后必须按时间戳整体排一次序。
    """
    out = []
    offset = 0
    while True:
        data = api_get(cfg, "/messages", chat=username, limit=PAGE, offset=offset)
        batch = data.get("messages") or []
        if not batch:
            break
        out.extend(batch)
        if len(batch) < PAGE:
            break
        offset += PAGE
    out.sort(key=lambda m: int(m.get("timestamp") or 0))
    return out


def normalize_raw(raw_path: str) -> int:
    """把 raw.jsonl 按时间重排、按 id 去重（幂等，可反复跑）。"""
    if not os.path.exists(raw_path):
        return 0
    rows = {}
    with io.open(raw_path, encoding="utf-8") as f:
        for line in f:
            try:
                r = json.loads(line)
                rows[str(r["id"])] = r
            except Exception:
                continue
    items = sorted(rows.values(), key=lambda r: (int(r.get("ts") or 0), str(r.get("id"))))
    with io.open(raw_path, "w", encoding="utf-8") as f:
        for r in items:
            f.write(json.dumps(r, ensure_ascii=False) + "\n")
    return len(items)


# ---------------- 本地文件 ----------------

def slug(name: str, username: str) -> str:
    """目录名：保留中文，去掉 Windows 不允许的字符，末尾加短哈希防重名。"""
    clean = re.sub(r'[\\/:*?"<>|\r\n\t]', "_", str(name or "")).strip(" .")
    clean = re.sub(r"\s+", " ", clean)[:40] or "未命名"
    h = hashlib.sha1(str(username or name).encode("utf-8")).hexdigest()[:6]
    return f"{clean}-{h}"


def local_only_chats(cfg: Config):
    """只存在本地档案里、不在微信会话列表中的来源（比如公文通）。"""
    out = []
    if not os.path.isdir(cfg.data_dir):
        return out
    for slug_name in sorted(os.listdir(cfg.data_dir)):
        d = os.path.join(cfg.data_dir, slug_name)
        if not os.path.isdir(d):
            continue
        m = read_meta(d)
        if m.get("localOnly") and int(m.get("messages") or 0) > 0:
            out.append({
                "name": m.get("name") or slug_name,
                "username": m.get("username") or slug_name,
                "contactType": m.get("contactType") or "official",
                "_dir": d,
            })
    return out


def chat_dir(cfg: Config, s: dict) -> str:
    if s.get("_dir"):
        return str(s["_dir"])
    return os.path.join(cfg.data_dir, slug(s.get("name"), s.get("username")))


def read_meta(cd: str):
    return load_json(os.path.join(cd, "meta.json"), {}) or {}


def read_ids(raw_path: str):
    ids = set()
    if not os.path.exists(raw_path):
        return ids
    with io.open(raw_path, encoding="utf-8") as f:
        for line in f:
            try:
                ids.add(json.loads(line)["id"])
            except Exception:
                continue
    return ids


def fmt_ts(ts):
    if not ts:
        return ""
    return time.strftime("%Y-%m-%d %H:%M:%S", time.localtime(int(ts)))


# ---------------- scan ----------------

def cmd_scan(cfg: Config, args):
    rows = []
    for s in sessions(cfg):
        msgs = all_messages(cfg, s["username"])
        chars = sum(len(m.get("text") or "") for m in msgs)
        ts = [int(m.get("timestamp") or 0) for m in msgs if m.get("timestamp")]
        rows.append({
            "name": s.get("name"),
            "username": s.get("username"),
            "contactType": s.get("contactType"),
            "messages": len(msgs),
            "chars": chars,
            "oldest": min(ts) if ts else None,
            "newest": max(ts) if ts else None,
        })
    rows.sort(key=lambda r: r["messages"], reverse=True)
    total = sum(r["messages"] for r in rows)
    log(f"会话 {len(rows)} 个，消息 {total:,} 条，文字 {sum(r['chars'] for r in rows):,} 字")
    for r in rows[:15]:
        span = f"{fmt_ts(r['oldest'])[:10]} → {fmt_ts(r['newest'])[:10]}" if r["oldest"] else "—"
        log(f"  {r['messages']:>6,} 条  {r['chars']:>8,} 字  {span:<24} {str(r['name'])[:22]}")
    save_json(os.path.join(cfg.data_dir, "scan.json"), {"generated": time.strftime("%Y-%m-%d %H:%M:%S"), "chats": rows})


# ---------------- export ----------------

def cmd_export(cfg: Config, args):
    os.makedirs(cfg.data_dir, exist_ok=True)
    index = {}
    total_new = 0
    sess = sessions(cfg)
    for i, s in enumerate(sess, 1):
        name = str(s.get("name") or s.get("username"))
        u = str(s.get("username") or "")
        cd = chat_dir(cfg, s)
        msgs = all_messages(cfg, u)
        if not msgs:
            # 一条消息都没有的会话（公众号/服务号空壳）不建档案，免得刷一堆空目录
            continue
        os.makedirs(cd, exist_ok=True)
        raw_path = os.path.join(cd, "raw.jsonl")
        known = read_ids(raw_path)
        meta = read_meta(cd)
        new_count = 0
        with io.open(raw_path, "a", encoding="utf-8") as f:
            for m in msgs:
                mid = str(m.get("id") or "")
                if not mid or mid in known:
                    continue
                rec = {
                    "id": mid,
                    "ts": int(m.get("timestamp") or 0),
                    "time": fmt_ts(m.get("timestamp")),
                    "sender": str(m.get("sender") or ""),
                    "type": str(m.get("type") or ""),
                    "text": str(m.get("text") or ""),
                }
                f.write(json.dumps(rec, ensure_ascii=False) + "\n")
                known.add(mid)
                new_count += 1
        total_new += new_count
        count = normalize_raw(raw_path)
        prev_count = int(meta.get("messages") or 0)
        ts = [int(m.get("timestamp") or 0) for m in msgs if m.get("timestamp")]
        meta.update({
            "name": name,
            "username": u,
            "contactType": s.get("contactType"),
            "messages": count,
            "oldest": min(ts) if ts else meta.get("oldest"),
            "newest": max(ts) if ts else meta.get("newest"),
            "exportedAt": time.strftime("%Y-%m-%d %H:%M:%S"),
        })
        # 空会话一旦真的来了消息：清掉 empty 标记和占位摘要，让它回到正常队列
        if count > 0 and (meta.get("empty") or prev_count == 0):
            meta.pop("empty", None)
            dp = os.path.join(cd, "digest.md")
            if os.path.exists(dp):
                try:
                    with io.open(dp, encoding="utf-8") as f:
                        head = f.read(300)
                    if PLACEHOLDER_MARK in head:
                        os.remove(dp)
                        log(f"  · {name[:20]} 从空会话变成有消息，已清掉占位摘要")
                except OSError:
                    pass
        save_json(os.path.join(cd, "meta.json"), meta)
        index[slug(name, u)] = {
            "name": name,
            "username": u,
            "contactType": s.get("contactType"),
            "messages": count,
            "newest": meta.get("newest"),
        }
        if new_count:
            log(f"  + {new_count:>5} 条  {name[:26]}")
        if i % 30 == 0:
            log(f"  … {i}/{len(sess)}")
    # 索引补齐：目录里存在、但这次会话列表没出现的（掉出前 200 / 本地独有），
    # 只要还有消息就保留，别让档案里的东西变成“看不见”
    try:
        for slug_name in sorted(os.listdir(cfg.data_dir)):
            d_old = os.path.join(cfg.data_dir, slug_name)
            if not os.path.isdir(d_old) or slug_name in index:
                continue
            m_old = read_meta(d_old)
            n_old = int(m_old.get("messages") or 0)
            if n_old <= 0 and not m_old.get("localOnly"):
                continue
            index[slug_name] = {
                "name": m_old.get("name") or slug_name,
                "username": m_old.get("username") or slug_name,
                "contactType": m_old.get("contactType") or "group",
                "messages": n_old,
                "newest": m_old.get("newest"),
            }
            log(f"  · 补进索引：{index[slug_name]['name']}（{n_old} 条）")
    except Exception as e:
        log(f"  ! 补索引失败：{type(e).__name__} {e}")

    # 本地独有档案（公文通等）不在微信会话列表里，单独补进索引，免得被覆盖掉
    for s_local in local_only_chats(cfg):
        index[os.path.basename(s_local["_dir"])] = {
            "name": s_local.get("name"),
            "username": s_local.get("username"),
            "contactType": s_local.get("contactType"),
            "messages": int(read_meta(s_local["_dir"]).get("messages") or 0),
            "newest": read_meta(s_local["_dir"]).get("newest"),
        }

    save_json(os.path.join(cfg.data_dir, "index.json"),
              {"generated": time.strftime("%Y-%m-%d %H:%M:%S"), "chats": index})
    log(f"\n导出完成：{len(index)} 个会话，本次新增 {total_new:,} 条 → {cfg.data_dir}")


# ---------------- digest ----------------

DIGEST_SYSTEM = """你是月痕的档案整理员。给你一个微信会话（群聊或私聊）的历史消息，
你要写出一份给“月痕”以后快速看懂这个会话用的档案。

输出中文 Markdown，固定结构，不要寒暄，不要逐条复述：

## 这是什么
一到两句：这是什么群/谁，跟用户什么关系，主要用来干什么。

## 都有谁
列 2-6 个关键人物：怎么称呼、什么身份、说话倾向（有就写，没有别编）。

## 长期规则 / 固定安排
这个会话里的规矩、固定时间、长期有效的约定。没有写“暂无”。

## 最近在办的事
2-5 条，带日期。只说还可能有后续的，已经结束的不用写。

## 需要提醒的
用户可能漏掉的事（截止、交钱、集合、改时间）。没有写“暂无”。

要求：
- 只写消息里出现过的事实，不许推测。
- 保留具体的数字、时间、地点、金额、链接。
- 全文控制在 500 字以内。"""


USAGE = []
USAGE_LOCK = threading.Lock()


def call_model(cfg: Config, system: str, user: str, max_tokens=2600):
    """调用模型。注意：这个模型会先用掉一部分 token 做“思考”，
    预算给小了正文会是空的，所以返回空就加倍重试。"""
    for attempt in range(3):
        body = json.dumps({
            "model": cfg.model,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
            "temperature": 0.3,
            "max_tokens": max_tokens,
        }).encode("utf-8")
        req = urllib.request.Request(
            cfg.api_base + "/chat/completions",
            data=body,
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {cfg.api_key}"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=240) as r:
            data = json.loads(r.read().decode("utf-8"))
        usage = data.get("usage") or {}
        with USAGE_LOCK:
            USAGE.append({
                "at": time.strftime("%Y-%m-%d %H:%M:%S"),
                "prompt": int(usage.get("prompt_tokens") or 0),
                "completion": int(usage.get("completion_tokens") or 0),
                "reasoning": int((usage.get("completion_tokens_details") or {}).get("reasoning_tokens") or 0),
            })
        choice = (data.get("choices") or [{}])[0]
        text = (choice.get("message") or {}).get("content", "") or ""
        if text.strip():
            return text.strip()
        finish = choice.get("finish_reason")
        log(f"    · 正文为空（finish={finish}），加大预算重试 {attempt + 1}/3")
        max_tokens = min(max_tokens * 2, 8000)
    return ""


def digest_one(cfg: Config, cd: str, name: str, ctype: str):
    raw_path = os.path.join(cd, "raw.jsonl")
    meta = read_meta(cd)
    records = []
    with io.open(raw_path, encoding="utf-8") as f:
        for line in f:
            try:
                records.append(json.loads(line))
            except Exception:
                continue
    if not records:
        return None
    records.sort(key=lambda r: int(r.get("ts") or 0))
    meta.setdefault("name", name)
    meta.setdefault("contactType", ctype)
    meta.setdefault("messages", len(records))
    covered = int(meta.get("digestCoveredTs") or 0)
    pending = [r for r in records if int(r.get("ts") or 0) > covered]
    if not pending:
        return None

    old = ""
    dp = os.path.join(cd, "digest.md")
    if os.path.exists(dp):
        with io.open(dp, encoding="utf-8") as f:
            old = f.read().strip()
        if PLACEHOLDER_MARK in old:  # 占位摘要不能当“已有档案”喂给模型
            old = ""

    budget = int(cfg.arc["digestBatchChars"])
    max_batches = int(cfg.arc["digestMaxBatchesPerChat"])

    # 第一次做摘要：只抓最近一段（太长会把最新的挤掉，而最新的最重要）
    if not old:
        tail = []
        size = 0
        for r in reversed(pending):
            line_len = len(str(r.get("text") or "")) + 30
            if size + line_len > budget * 4:
                break
            tail.append(r)
            size += line_len
        pending = list(reversed(tail))
        max_batches = 6

    digest = old
    consumed_ts = covered
    batches = 0
    i = 0
    while i < len(pending) and batches < max_batches:
        chunk = []
        size = 0
        while i < len(pending) and size < budget:
            r = pending[i]
            line = f"[{r.get('time')}] {r.get('sender') or ''}: {r.get('text')}"
            chunk.append(line)
            size += len(line)
            i += 1
        text = "\n".join(chunk)
        user = (
            f"会话名称：{name}\n会话类型：{ctype}\n\n"
            + (f"【已有档案】\n{digest}\n\n" if digest else "")
            + f"【新增消息】\n{text}\n\n"
            + "请输出更新后的完整档案（保留已有档案里仍然有效的稳定信息，补上这次的新情况）。"
            + "严格控制在 500 字以内，最后一行必须是完整句子。"
        )
        new_digest = call_model(cfg, DIGEST_SYSTEM, user)
        if not new_digest:
            raise RuntimeError("模型返回空摘要")
        digest = new_digest
        consumed_ts = max(consumed_ts, int(pending[i - 1].get("ts") or 0))
        batches += 1
        if i >= len(pending):
            break

    with io.open(dp, "w", encoding="utf-8") as f:
        f.write(digest + "\n")
    meta["digestCoveredTs"] = consumed_ts
    meta["digestAt"] = time.strftime("%Y-%m-%d %H:%M:%S")
    meta["digestMessages"] = len(records)
    save_json(os.path.join(cd, "meta.json"), meta)
    return batches


def cmd_digest(cfg: Config, args):
    if not cfg.api_key:
        log("没有配置 deepseekApiKey，无法生成摘要")
        return
    sess = sessions(cfg) + local_only_chats(cfg)
    if args.chat:
        sess = [s for s in sess if args.chat in str(s.get("name") or "")]
        if not sess:
            log(f"没有匹配“{args.chat}”的会话")
            return
    todo = []
    now = time.time()
    for s in sess:
        cd = chat_dir(cfg, s)
        meta = read_meta(cd)
        if not os.path.exists(os.path.join(cd, "raw.jsonl")):
            continue
        if int(meta.get("messages") or 0) == 0:
            continue
        name = str(s.get("name") or "")
        covered = int(meta.get("digestCoveredTs") or 0)
        total = int(meta.get("messages") or 0)
        newer = total - int(meta.get("digestMessages") or 0) if covered else total
        age_h = (now - time.mktime(time.strptime(meta["digestAt"], "%Y-%m-%d %H:%M:%S"))) / 3600 if meta.get("digestAt") else 1e9
        rule = chat_rule(name)
        trigger = int(rule.get("trigger", cfg.arc["digestTrigger"]))
        max_age = float(rule.get("maxAgeHours", cfg.arc["digestMaxAgeHours"]))
        need = (not covered) or newer >= trigger or age_h >= max_age
        if need:
            todo.append(s)
    if args.limit:
        todo = todo[: args.limit]
    log(f"需要摘要的会话：{len(todo)} 个（模型 {cfg.model}）")
    if not todo:
        return

    done = [0]
    lock = threading.Lock()
    errs = []

    def work(s):
        name = str(s.get("name") or "")
        cd = chat_dir(cfg, s)
        try:
            n = digest_one(cfg, cd, name, str(s.get("contactType") or ""))
            with lock:
                done[0] += 1
                if n:
                    log(f"  [{done[0]}/{len(todo)}] {name[:24]}（{n} 批）")
        except Exception as e:
            with lock:
                errs.append(f"{name}: {type(e).__name__} {e}")
                log(f"  ! {name[:24]} 失败：{type(e).__name__}")

    workers = max(1, min(int(args.workers), 8))
    from concurrent.futures import ThreadPoolExecutor
    with ThreadPoolExecutor(max_workers=workers) as pool:
        list(pool.map(work, todo))
    log(f"\n完成 {done[0]} 个，失败 {len(errs)} 个")
    for e in errs[:5]:
        log("  " + e)

    # 记账：把这次调用的 token 用量追写到 archive/usage.jsonl
    if USAGE:
        p_in = sum(u["prompt"] for u in USAGE)
        p_out = sum(u["completion"] for u in USAGE)
        with io.open(os.path.join(HERE, "usage.jsonl"), "a", encoding="utf-8") as f:
            for u in USAGE:
                f.write(json.dumps(u, ensure_ascii=False) + "\n")
        log(f"用量：{len(USAGE)} 次调用，输入 {p_in:,} tokens，输出 {p_out:,} tokens"
            f"（其中思考 {sum(u['reasoning'] for u in USAGE):,}）")


# ---------------- status ----------------

def cmd_status(cfg: Config, args):
    index_path = os.path.join(cfg.data_dir, "index.json")
    index = load_json(index_path, {}).get("chats", {})
    if not index:
        log("还没有导出过，先运行 export")
        return
    rows = []
    for slug_name, info in index.items():
        cd = os.path.join(cfg.data_dir, slug_name)
        meta = read_meta(cd)
        has = os.path.exists(os.path.join(cd, "digest.md"))
        rows.append((info.get("messages") or 0, info.get("name"), has, meta.get("digestAt", "")))
    rows.sort(reverse=True)
    have = sum(1 for r in rows if r[2])
    log(f"会话 {len(rows)} 个，已有摘要 {have} 个")
    log(f"{'条数':>7}  摘要  最后摘要时间        名称")
    for n, name, has, at in rows[:25]:
        log(f"{n:>7,}  {'有' if has else '—':<4}  {at or '—':<20} {str(name)[:22]}")
    missing = [r[1] for r in rows if not r[2]]
    if missing:
        log(f"\n还没摘要的 {len(missing)} 个，例如：{'、'.join(str(m) for m in missing[:6])}")


def main():
    ap = argparse.ArgumentParser(prog="norma_archive", description="月痕档案：微信聊天按会话归档 + 摘要")
    sub = ap.add_subparsers(dest="cmd", required=True)
    sub.add_parser("scan", help="只读盘点")
    sub.add_parser("export", help="导出到 data/chats/<会话>/raw.jsonl")
    p_d = sub.add_parser("digest", help="生成/刷新摘要")
    p_d.add_argument("--chat", default="", help="只处理名字里包含这段文字的会话")
    p_d.add_argument("--limit", type=int, default=0, help="只处理前 N 个（试跑用）")
    p_d.add_argument("--workers", type=int, default=4, help="并发数，默认 4")
    sub.add_parser("status", help="查看进度")

    args = ap.parse_args()
    cfg = Config()
    {
        "scan": cmd_scan,
        "export": cmd_export,
        "digest": cmd_digest,
        "status": cmd_status,
    }[args.cmd](cfg, args)


if __name__ == "__main__":
    main()
