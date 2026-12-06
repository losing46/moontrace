"""只读抽取「文件传输助手」里的新消息，供云端月镜使用。

两种运行方式：
  一次性（默认）：python wechat-filehelper.py --state <文件> --limit 60 --json [--no-save] [--dry-run]
  常驻看门狗：    python wechat-filehelper.py --state <文件> --watch --interval 60
    常驻模式下，发现新消息就打印一行 JSON，然后**等调用方回一行 ok** 才推进进度；
    调用方回 retry（或没有回应）就下一轮重发，保证"上传成功才记进度"。

只读微信本地库：不解密图片、不发送、不写微信数据。
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import time
import xml.etree.ElementTree as ET

from wechatauto import WeChatDB

FILEHELPER = "filehelper"


def parse_appmsg(content: str) -> dict:
    """从 <msg><appmsg>...</appmsg></msg> 里取 title/des/url。"""
    out = {"title": "", "desc": "", "url": ""}
    text = (content or "").strip()
    if not text.startswith("<msg"):
        return out
    try:
        root = ET.fromstring(text)
        appmsg = root.find("appmsg")
        if appmsg is not None:
            for tag, key in (("title", "title"), ("des", "desc"), ("url", "url")):
                node = appmsg.find(tag)
                if node is not None and node.text:
                    out[key] = node.text.strip()
    except ET.ParseError:
        for tag, key in (("title", "title"), ("des", "desc"), ("url", "url")):
            m = re.search(rf"<{tag}>(.*?)</{tag}>", text, re.S)
            if m:
                out[key] = m.group(1).strip()
    return out


def load_state(path: str):
    try:
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        return int(data.get("lastTime") or 0), True
    except Exception:
        return 0, False


def save_state(path: str, last_time: int) -> None:
    os.makedirs(os.path.dirname(path) or ".", exist_ok=True)
    tmp = path + ".tmp"
    with open(tmp, "w", encoding="utf-8") as f:
        json.dump({"lastTime": last_time}, f)
    os.replace(tmp, path)


def collect(msgs, last: int):
    """从消息列表里挑出比 last 新的、能上板的条目。"""
    picked = []
    newest = last
    for m in msgs:
        ts = int(m.get("create_time") or 0)
        if not ts or ts <= last:
            continue
        newest = max(newest, ts)
        content = str(m.get("content") or "")
        mtype = str(m.get("type") or "")
        item = None
        if "文件/链接/卡片" in mtype or content.lstrip().startswith("<msg"):
            meta = parse_appmsg(content)
            if meta["url"].startswith("http"):
                item = {"kind": "link", "url": meta["url"], "title": meta["title"], "desc": meta["desc"]}
        elif "文本" in mtype:
            text = content.strip()
            if text:
                hit = re.search(r"https?://\S+", text)
                if hit and len(text) < 300:
                    item = {"kind": "link", "url": hit.group(0), "title": "", "desc": ""}
                else:
                    item = {"kind": "note", "text": text[:4000]}
        if item:
            item["at"] = ts
            picked.append(item)
    picked.sort(key=lambda x: x.get("at") or 0)
    return picked, newest


def db_paths(db) -> list:
    files = []
    for _rel, p, _shard in getattr(db, "_db_files", []) or []:
        try:
            files.append(os.path.abspath(p))
        except Exception:
            continue
    return files


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--state", required=True)
    ap.add_argument("--limit", type=int, default=60)
    ap.add_argument("--json", action="store_true")
    ap.add_argument("--dry-run", action="store_true")
    ap.add_argument("--no-save", action="store_true")
    ap.add_argument("--paths", action="store_true")
    ap.add_argument("--watch", action="store_true")
    ap.add_argument("--interval", type=int, default=60)
    args = ap.parse_args()

    db = WeChatDB()

    if args.paths:
        print(json.dumps({"files": db_paths(db)}, ensure_ascii=False))
        return 0

    if args.watch:
        return watch(db, args)

    msgs = db.get_messages(FILEHELPER, limit=max(1, min(args.limit, 200)))
    last, _exists = load_state(args.state)
    picked, newest = collect(msgs, last)
    result = {"lastTime": newest, "items": picked}

    if args.dry_run:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    elif args.json:
        print(json.dumps(result, ensure_ascii=False))
    else:
        print(f"新增 {len(picked)} 条，最后时间 {newest}")

    if not args.dry_run and not args.no_save:
        save_state(args.state, newest)
    return 0


def watch(db, args) -> int:
    last, exists = load_state(args.state)
    if not exists:
        # 第一次运行：把当前最新时间当基线，避免一上来把历史消息全推上去
        try:
            msgs = db.get_messages(FILEHELPER, limit=1)
            newest = max([int(m.get("create_time") or 0) for m in msgs] + [0])
        except Exception:
            newest = 0
        if newest:
            save_state(args.state, newest)
            last = newest
            print(json.dumps({"baseline": newest}, ensure_ascii=False), flush=True)

    while True:
        try:
            msgs = db.get_messages(FILEHELPER, limit=max(1, min(args.limit, 200)))
            picked, newest = collect(msgs, last)
            if picked:
                print(json.dumps({"lastTime": newest, "items": picked}, ensure_ascii=False), flush=True)
                reply = sys.stdin.readline()
                if reply == "":
                    # 父进程（云同步）已经退出，自己收摊，别留孤儿进程
                    return 0
                if reply.strip().lower() == "ok":
                    last = newest
                    save_state(args.state, last)
                # retry / 空回复：进度不动，下一轮重发
            elif newest > last:
                # 只有不支持的类型（图片等），也推进，避免反复读同一条
                last = newest
                save_state(args.state, last)
        except Exception as error:  # 读库失败不能让守护进程退出
            print(json.dumps({"error": str(error)}, ensure_ascii=False), flush=True)
        time.sleep(max(10, args.interval))


if __name__ == "__main__":
    sys.exit(main())
