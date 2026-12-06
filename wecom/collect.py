"""月痕的采集员：把公文通 + 微信里的企业微信群/公众号，喂给月痕（8787 /api/bridge/inbox）。

只读、不改任何东西。每次运行：
  1) 从已登录的 Edge（9222）抓公文通新通知（按 id 去重）
  2) 从微信桥（8791）读 6 个企业微信群 + 77 个公众号的「最后一条完整正文」（按 时间+内容 去重）
  3) 把新东西 POST 给月痕，同时存一份 wecom/feed.jsonl 备查

用法：python collect.py [--dry]
"""
import io
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.request
import urllib.parse
import atexit
from datetime import datetime
from html import unescape

sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
sys.path.insert(0, HERE)

STATE = os.path.join(HERE, "state.json")
FEED = os.path.join(HERE, "feed.jsonl")
BOARD_STATUS = os.path.join(HERE, "board_status.json")
NORMA = "http://127.0.0.1:8787"
SIDECAR = "http://127.0.0.1:8791"

# 公文通档案：跟微信群一样的目录结构，永久保存 + 单独摘要
CHATS_DIR = os.path.join(ROOT, "data", "chats")
BOARD_BUCKET = "校园公文通-6b0a17"

DRY = "--dry" in sys.argv

# ---------- 配置 ----------
with open(os.path.join(ROOT, "config.json"), encoding="utf-8-sig") as f:
    CFG = json.load(f)
TOKEN = CFG.get("bridgeToken", "")

# ---------- 单实例锁 ----------
# 定时任务 + 手动“立即采集”可能撞在一起：两个进程会互相杀掉、重启采集用的 Edge，
# 结果谁都读不到列表页（日志里“正在拉起 Edge”连着出现两次就是这事）。
LOCK_PATH = os.path.join(HERE, ".collect.lock")


def _pid_alive(pid):
    # Windows 上不能用 os.kill(pid, 0)：CPython 会把它当成 TerminateProcess(pid, 0)，
    # 真的会把那个进程杀掉。这里用 OpenProcess 只问“还在不在”。
    if os.name == "nt":
        try:
            import ctypes
            PROCESS_QUERY_LIMITED_INFORMATION = 0x1000
            kernel32 = ctypes.windll.kernel32
            handle = kernel32.OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, False, int(pid))
            if not handle:
                return False
            kernel32.CloseHandle(handle)
            return True
        except Exception:
            return False
    try:
        os.kill(pid, 0)
        return True
    except PermissionError:
        return True
    except (OSError, SystemError, ValueError):
        return False


def release_lock():
    try:
        with open(LOCK_PATH, encoding="utf-8") as f:
            if int(f.read().strip() or 0) == os.getpid():
                os.remove(LOCK_PATH)
    except Exception:
        pass


def acquire_lock():
    try:
        with open(LOCK_PATH, encoding="utf-8") as f:
            other = int(f.read().strip() or 0)
        if other and other != os.getpid() and _pid_alive(other):
            print(f"[采集] 已经有采集进程在跑（PID {other}），这次跳过", flush=True)
            return False
    except Exception:
        pass
    try:
        with open(LOCK_PATH, "w", encoding="utf-8") as f:
            f.write(str(os.getpid()))
    except Exception:
        pass
    atexit.register(release_lock)
    return True

BOARD_LIMIT = 15          # 每次最多看 15 条新公文
WX_LIMIT = 200            # 会话列表条数

# 公文通里“跟学生有关”的信号词（命中就留下）
KEEP_WORDS = [
    "停机", "停服", "维护", "系统升级", "暂停服务",
    "选课", "退课", "补选", "考试", "成绩", "缓考", "重修",
    "奖学", "助学金", "助学贷款", "评奖", "评优", "资助", "困难生",
    "竞赛", "大赛", "比赛", "报名", "招募", "征集",
    "讲座", "报告会", "论坛", "沙龙", "工作坊", "培训",
    "招聘", "实习", "就业", "宣讲会", "双选会",
    "放假", "开学", "报到", "注册", "学籍", "毕业", "学位",
    "四六级", "英语", "计算机等级", "普通话",
    "校医院", "体检", "医保", "宿舍", "水电", "校园卡", "网络",
    "社团", "学生会", "志愿", "义工",
]
# 一眼就知道与本科生无关的（先砍掉，省得刷屏）
DROP_WORDS = [
    "学位论文答辩", "答辩公告", "开题", "预答辩",
    "国家重点研发计划", "国家自然科学基金", "申报指南", "项目结项", "招标",
    "师资", "教职工", "教师亲子", "工会", "职称", "教代会",
    "访企拓岗", "校企合作", "研招总结", "招生宣传",
]
# 事后报道类：事情已经办完了，看了也没用
DROP_PATTERNS = ["顺利举办", "圆满举办", "顺利开展", "圆满落幕", "顺利召开",
                 "圆满结束", "顺利举行", "圆满举行", "成功举办"]
# 校医院健康科普（标题里出现这些就不推）
HEALTH_DROP = ["脚气", "体癣", "智齿", "疫苗", "感冒", "流感", "腹泻", "皮肤病"]
URGENT_WORDS = ["停机", "停服", "今天", "今晚", "明天", "截止", "紧急", "务必", "最后一天"]

# 公众号只留这些“跟学校/学生有关”的，其余（税务、银行、地方号）一律不看
GH_KEEP = [
    "深大", "深圳大学", "荔园", "校园", "教务", "学工", "招生", "就业", "图书馆",
    "共青团", "团委", "学院", "资助", "四六级", "选课",
]
GH_DROP = ["考试院", "教育厅", "招生考试", "脱单", "单身", "光棍", "壁纸", "优惠", "团购", "抽奖",
           "县", "市教育局", "区图书馆"]


def load_conv_names():
    p = os.path.join(HERE, "conv_names.json")
    try:
        with open(p, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def real_name(uname, fallback):
    """企业微信群在微信里只有“企业微信群 · 3182”这种代号，用内存里读到的真名替换。"""
    m = re.search(r"_(\d{10,})@qy_g$", uname or "")
    if m:
        hit = CONV_NAMES.get(m.group(1))
        if hit:
            return hit
    return fallback


CONV_NAMES = load_conv_names()


def load_state():
    if os.path.exists(STATE):
        try:
            with open(STATE, encoding="utf-8") as f:
                return json.load(f)
        except Exception:
            pass
    return {"board_seen": [], "wx": {}}


def save_state(st):
    with open(STATE, "w", encoding="utf-8") as f:
        json.dump(st, f, ensure_ascii=False, indent=1)


def post_inbox(item):
    """把一条东西交给月痕。失败不阻塞后面的。"""
    body = json.dumps(item, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(
        NORMA + "/api/bridge/inbox",
        data=body,
        headers={"Content-Type": "application/json", "x-bridge-token": TOKEN},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=8) as r:
            return r.status == 200
    except Exception as e:
        print(f"  ! 交给月痕失败：{type(e).__name__} {e}", flush=True)
        return False


def append_feed(item):
    with open(FEED, "a", encoding="utf-8") as f:
        f.write(json.dumps(item, ensure_ascii=False) + "\n")


def parse_detail(list_title, raw):
    """把详情页 innerText 洗成 标题 / 单位+时间 / 正文。

    两种页面模板都兼容：先找到“单位 + 年/月/日 时:分:秒”那一行，
    它的上一行就是标题，它的下一行开始是正文。
    """
    lines = [ln.strip() for ln in raw.split("\n") if ln.strip()]
    meta_re = re.compile(r"^(.*?)[\s\u3000]+(\d{4}/\d{1,2}/\d{1,2} \d{1,2}:\d{2}:\d{2})")

    meta_i = -1
    m = None
    for i, ln in enumerate(lines[:25]):
        hit = meta_re.match(ln)
        if hit and i > 0:
            meta_i, m = i, hit
            break

    if meta_i > 0:
        cand = lines[meta_i - 1]
        cjk = sum(1 for ch in cand if "\u4e00" <= ch <= "\u9fff")
        title = cand if (len(cand) >= 4 and cjk >= 3) else list_title
        meta = f"{m.group(1).strip()}\u3000{m.group(2)}"
        body_start = meta_i + 1
    else:
        title = list_title
        meta = ""
        body_start = 0

    end = len(lines)
    for i in range(body_start, len(lines)):
        ln = lines[i]
        if ln.startswith("撰稿") or ln.startswith("审核") or "深大新闻网" in ln:
            end = i
            break
    keep = [ln for ln in lines[body_start:end] if not (ln.startswith("\uff08") and "\u6d4f\u89c8" in ln)]
    content = "\n".join(keep).strip()
    return title, meta, content


def classify(title, content):
    for w in DROP_WORDS:
        if w in title:
            return None
    for pat in DROP_PATTERNS:
        if pat in title:
            return None
    for w in HEALTH_DROP:
        if w in title:
            return None
    if "学位论文答辩" in content[:200]:
        return None
    blob = title + "\n" + content[:800]
    hits = [w for w in KEEP_WORDS if w in blob]
    if not hits:
        return None
    urgent = any(w in blob for w in URGENT_WORDS)
    return "urgent" if urgent else "normal", hits[:4]


# ---------- 公文通 ----------
EDGE_EXE = next((p for p in [r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"] if os.path.exists(p)), "msedge.exe")
EDGE_PROFILE = os.path.join(HERE, "edge-profile")
EDGE_URL = "https://www1.szu.edu.cn/board/"


def port_open(port, host="127.0.0.1", timeout=0.6):
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def cdp_alive(port=9222):
    """调试口真的能用（/json/version 有响应），不只是端口开着。"""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=3) as r:
            return r.status == 200
    except Exception:
        return False


def kill_stuck_edge():
    """只收掉「专用配置」的 Edge（按命令行里的 edge-profile 认），不碰用户自己的 Edge。"""
    try:
        ps = ("Get-CimInstance Win32_Process -Filter \"name='msedge.exe'\" | "
              "Where-Object { $_.CommandLine -like '*edge-profile*' } | "
              "ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }")
        subprocess.run(["powershell", "-NoProfile", "-NonInteractive", "-Command", ps],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=25)
        time.sleep(2.0)
    except Exception:
        pass


def ensure_edge():
    """公文通抓取依赖 9222 调试口。没开/半死就自己拉起 Edge（专用配置）。"""
    if cdp_alive():
        return True
    if port_open(9222):
        print("[公文通] 调试口在响应但 CDP 挂了，先收掉旧实例", flush=True)
        kill_stuck_edge()
    if not os.path.exists(EDGE_EXE):
        print("[公文通] 找不到 Edge，跳过", flush=True)
        return False
    print("[公文通] 调试口没开，正在拉起 Edge（专用配置）…", flush=True)
    try:
        subprocess.Popen(
            [EDGE_EXE, f"--user-data-dir={EDGE_PROFILE}", "--remote-debugging-port=9222",
             "--no-first-run", "--no-default-browser-check", "--restore-last-session", EDGE_URL],
            creationflags=0x00000008 | 0x00000200,  # DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
    except OSError as e:
        print(f"[公文通] 启动 Edge 失败：{e}", flush=True)
        return False
    for _ in range(50):
        time.sleep(0.5)
        if cdp_alive():
            time.sleep(6.0)  # 等列表页渲染完（Edge 首次启动较慢）
            print("[公文通] Edge 已就绪", flush=True)
            return True
    print("[公文通] Edge 起来了但调试口没通，跳过", flush=True)
    return False


def board_cookie_header(cdp):
    """从已登录的 Edge 取 www1 的会话 Cookie。

    公文通详情页对浏览器内 fetch 会返回 opaqueredirect，但用同一个
    ASPSESSIONID 走普通 HTTP 请求是 200。这里只取 www1 的 Cookie，
    不把 authserver 的登录 Cookie 发到公文通。
    """
    data = cdp.call("Network.getAllCookies", timeout=10)
    parts = []
    for c in data.get("cookies", []):
        domain = (c.get("domain") or "").lstrip(".")
        if domain == "www1.szu.edu.cn":
            parts.append(f"{c.get('name')}={c.get('value')}")
    return "; ".join(parts)


def open_board_list(cdp):
    """把当前标签页导航到公文通列表，并等到页面真的加载完。

    9222 上可能有 Edge 的空白页；对空白页执行 Runtime.evaluate 会挂住。
    这里 Page.navigate 后轮询 readyState，避免"刚导航就取值"的超时。
    """
    cdp.call("Page.navigate", {"url": EDGE_URL}, timeout=40)
    # 冷启动时 Edge 要先走一遍 SSO 跳转链，60 秒经常不够，这里放宽到约 90 秒
    for _ in range(48):
        time.sleep(1.0)
        try:
            info = cdp.eval(
                "location.href + '|' + document.readyState + '|' + "
                "(document.body ? document.body.innerText.slice(0, 30) : '')"
            ) or ""
        except Exception:
            continue
        if "www1.szu.edu.cn/board" in info and "complete" in info:
            time.sleep(1.0)
            return True
    # 再试一次：有些时候第一次导航落在空白页或登录跳转中
    try:
        cdp.call("Page.navigate", {"url": EDGE_URL}, timeout=40)
    except Exception:
        pass
    for _ in range(30):
        time.sleep(1.0)
        try:
            info = cdp.eval(
                "location.href + '|' + document.readyState + '|' + "
                "(document.body ? document.body.innerText.slice(0, 30) : '')"
            ) or ""
        except Exception:
            continue
        if "www1.szu.edu.cn/board" in info and "complete" in info:
            time.sleep(1.0)
            return True
    return False


def fetch_board_detail(cookie, board_id):
    """用 Cookie 直接抓详情 HTML，转成换行分隔的正文。"""
    req = urllib.request.Request(
        f"https://www1.szu.edu.cn/board/view.asp?id={board_id}",
        headers={
            "Cookie": cookie,
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                          "(KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36 Edg/156.0.0.0",
            "Referer": "https://www1.szu.edu.cn/board/",
        },
    )
    with urllib.request.urlopen(req, timeout=20) as r:
        raw = r.read().decode("gbk", errors="replace")
        status = r.status
    raw = re.sub(r"(?is)<(script|style)[^>]*>.*?</\1>", "", raw)
    raw = re.sub(r"(?i)<(br|/p|/div|/tr|/td|/table|/li|/h\d)[^>]*>", "\n", raw)
    raw = re.sub(r"<[^>]+>", "", raw)
    raw = unescape(raw).replace("\r", "")
    raw = re.sub(r"[ \t\u3000]+", " ", raw)
    raw = re.sub(r"\n\s*\n+", "\n", raw)
    return status, raw.strip()


def ensure_board_tab():
    """调试口里如果只有空白页，新建一个公文通标签页再连。

    Edge 的 edge://newtab 页面在 CDP 下 Runtime.evaluate 会超时；直接
    Page.navigate 也不一定恢复。新建目标最稳。
    """
    try:
        with urllib.request.urlopen("http://127.0.0.1:9222/json/list", timeout=8) as r:
            targets = json.loads(r.read().decode("utf-8", "replace"))
    except Exception:
        targets = []
    if any("/board/" in (item.get("url") or "") for item in targets if item.get("type") == "page"):
        return True
    try:
        url = "http://127.0.0.1:9222/json/new?" + urllib.parse.quote(EDGE_URL, safe="")
        req = urllib.request.Request(url, method="PUT")
        with urllib.request.urlopen(req, timeout=12) as r:
            r.read()
        time.sleep(4.0)
        return True
    except Exception as e:
        print(f"[公文通] 新建标签页失败：{type(e).__name__} {str(e)[:80]}", flush=True)
        return False


def board_bucket_dir():
    d = os.path.join(CHATS_DIR, BOARD_BUCKET)
    os.makedirs(d, exist_ok=True)
    return d


def archive_notice(item):
    """把一条公文写进档案（永久、含完整正文）。同一个 id 只写一次。

    档案是"事实层"：不管跟本科生有没有关系、是不是很旧，只要抓到了就存。
    会不会推给月痕，是后面 classify() 的事。
    """
    d = board_bucket_dir()
    raw = os.path.join(d, "raw.jsonl")
    rec_id = f"board-{item['id']}"
    if os.path.exists(raw):
        with io.open(raw, encoding="utf-8") as f:
            for line in f:
                if f'"{rec_id}"' in line:
                    return False
    rec = {
        "id": rec_id,
        "ts": int(item.get("ts") or 0),
        "time": item.get("time") or "",
        "sender": item.get("org") or "",
        "type": "公文",
        "text": ((item.get("title") or "") + "\n" + (item.get("body") or "")).strip(),
        "title": item.get("title") or "",
        "url": item.get("url") or "",
    }
    with io.open(raw, "a", encoding="utf-8") as f:
        f.write(json.dumps(rec, ensure_ascii=False) + "\n")
    return True


def refresh_board_meta():
    """重算公文档案的 meta.json（条数、时间跨度），保留已有的摘要进度。"""
    d = board_bucket_dir()
    raw = os.path.join(d, "raw.jsonl")
    n = 0
    ts_list = []
    if os.path.exists(raw):
        with io.open(raw, encoding="utf-8") as f:
            for line in f:
                try:
                    r = json.loads(line)
                except ValueError:
                    continue
                n += 1
                if r.get("ts"):
                    ts_list.append(int(r["ts"]))
    meta = {
        "name": "校园公文通",
        "username": "board.szu.edu.cn",
        "contactType": "official",
        "localOnly": True,
        "messages": n,
        "oldest": min(ts_list) if ts_list else None,
        "newest": max(ts_list) if ts_list else None,
        "exportedAt": datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
    }
    mp = os.path.join(d, "meta.json")
    if os.path.exists(mp):
        try:
            with io.open(mp, encoding="utf-8") as f:
                old = json.load(f)
            for k in ("digestCoveredTs", "digestAt", "digestMessages"):
                if k in old:
                    meta[k] = old[k]
        except ValueError:
            pass
    with io.open(mp, "w", encoding="utf-8") as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)
    return n


def collect_board(st):
    if not ensure_edge():
        raise RuntimeError("Edge 调试口不可用（9222）")
    ensure_board_tab()
    try:
        from cdp import CDP
        cdp = CDP(target="szu.edu.cn")
    except Exception as e:
        raise RuntimeError(f"连不上 Edge 调试口：{type(e).__name__}") from e

    if not open_board_list(cdp):
        raise RuntimeError("公文通列表页没加载出来")
    try:
        cookie = board_cookie_header(cdp)
    except Exception as e:
        raise RuntimeError(f"读取 Cookie 失败：{type(e).__name__}") from e
    if "ASPSESSIONID" not in cookie:
        raise RuntimeError("公文通登录会话失效，请在那台 Edge 里重新登录")

    list_js = r"""(() => {
      const seen = new Map();
      document.querySelectorAll('a[href*="view.asp?id="]').forEach(a => {
        const id = (a.href.match(/id=(\d+)/) || [])[1];
        if (!id) return;
        const title = (a.innerText || '').replace(/\s+/g, ' ').trim();
        if (!title) return;
        let rowText = '';
        try {
          const tr = a.closest('tr');
          const box = tr || a.closest('li') || a.parentElement;
          if (box) rowText += ' ' + (box.innerText || '');
          if (tr && tr.parentElement) rowText += ' ' + (tr.parentElement.innerText || '');
        } catch (e) {}
        const dm = rowText.match(/(\d{1,2})\/(\d{1,2})/);
        const date = dm ? (dm[1] + '/' + dm[2]) : '';
        const prev = seen.get(id);
        if (!prev) { seen.set(id, {id: id, title: title, date: date}); return; }
        const bestTitle = title.length > prev.title.length ? title : prev.title;
        seen.set(id, {id: id, title: bestTitle, date: prev.date || date});
      });
      return [...seen.values()];
    })()"""

    try:
        items = cdp.eval(list_js) or []
    except Exception as e:
        raise RuntimeError(f"读列表失败：{type(e).__name__}") from e

    items = [x for x in items if str(x.get("id", "")).isdigit() and int(x["id"]) >= 1000]
    items.sort(key=lambda x: int(x["id"]), reverse=True)

    def norm_date(d):
        parts = str(d or "").split("/")
        if len(parts) != 2:
            return ""
        try:
            return f"{int(parts[0])}/{int(parts[1])}"
        except ValueError:
            return ""

    today = norm_date(time.strftime("%m/%d"))
    day_key = time.strftime("%Y-%m-%d")
    seen = set(st.get("board_seen", []))
    done_today = st.get("board_today") or {}
    if done_today.get("date") != day_key:
        done_today = {"date": day_key, "ids": []}
    done_ids = set(done_today.get("ids", []))

    must = []
    for it in items:
        if it["id"] not in seen:
            must.append(it)
        elif norm_date(it.get("date")) == today and it["id"] not in done_ids:
            # 老 id 但今天被重新推上列表（置顶/更新/补发）：也要重读
            must.append(it)
    # 优先处理：① 老 id 但今天又被推上列表的（置顶/更新，数量少、最容易漏）
    # ② 其余新 id。这样不会被 BOARD_LIMIT 的顺序截掉。
    old_today_ids = {x["id"] for x in must if x["id"] in seen and norm_date(x.get("date")) == today}
    old_today = [x for x in must if x["id"] in old_today_ids]
    rest = [x for x in must if x["id"] not in old_today_ids]
    # 老 id 被重新置顶的，id 往往比当前新帖小得多，按 id 从小到大排，先读它们
    old_today.sort(key=lambda x: int(x["id"]))
    rest.sort(key=lambda x: -int(x["id"]))
    fresh = (old_today + rest)[:BOARD_LIMIT]
    print(f"[公文通] 列表 {len(items)} 条，要读 {len(fresh)} 条（新 id + 今日更新）", flush=True)

    out = []
    for it in fresh:
        try:
            status, raw = fetch_board_detail(cookie, it["id"])
        except Exception as e:
            print(f"  x {it['id']} 取正文失败 {type(e).__name__} {str(e)[:80]}", flush=True)
            continue
        if status != 200 or not raw:
            print(f"  x {it['id']} 取正文失败 HTTP {status}", flush=True)
            continue
        title, meta, content = parse_detail(it["title"], raw)
        full_content = content          # 归档存全文
        content = content[:2500]        # 推送只带前 2500 字
        seen.add(it["id"])
        done_ids.add(it["id"])

        # 发布时间：详情页的 meta 日期可能很旧（老帖被重新置顶/补发），
        # 列表上的日期才是"这条今天又被推出来了"的信号。
        md = re.search(r"(\d{4})/(\d{1,2})/(\d{1,2})", meta)
        meta_dt = None
        if md:
            try:
                meta_dt = datetime(int(md.group(1)), int(md.group(2)), int(md.group(3)))
            except ValueError:
                meta_dt = None
        list_dt = None
        ld = norm_date(it.get("date"))
        if ld:
            try:
                mm, dd = [int(x) for x in ld.split("/")]
                list_dt = datetime(datetime.now().year, mm, dd)
            except ValueError:
                list_dt = None
        eff_dt = meta_dt
        if list_dt and (not meta_dt or abs((datetime.now() - list_dt).days) <= 3) and (meta_dt is None or list_dt > meta_dt):
            eff_dt = list_dt
            if md:
                meta = meta.replace(md.group(0), f"{list_dt.year}/{list_dt.month}/{list_dt.day}")
        # 先归档：不管新不新、跟不跟本科生有关，全部进档案（事实层）
        archive_notice({
            "id": it["id"],
            "ts": int(eff_dt.timestamp()) if eff_dt else 0,
            "time": eff_dt.strftime("%Y-%m-%d %H:%M:%S") if eff_dt else "",
            "title": title,
            "org": (meta.split("\u3000")[0].strip() if "\u3000" in meta else meta.strip()),
            "body": full_content,
            "url": f"https://www1.szu.edu.cn/board/view.asp?id={it['id']}",
        })

        if eff_dt and (datetime.now() - eff_dt).days > 3:
            print(f"  ~ {it['id']} 太旧（{eff_dt.year}/{eff_dt.month}/{eff_dt.day}），已归档不推送", flush=True)
            continue
        d_part = eff_dt.strftime("%Y%m%d") if eff_dt else ""

        verdict = classify(title, content)
        if not verdict:
            print(f"  - {it['id']} 跳过（与本科生无关）{title[:30]}", flush=True)
            continue
        level, hits = verdict
        out.append({
            "contact": "校园公文通",
            "contactType": "official",
            "content": f"[{level}] {title}\n{meta}\n\n{content}",
            "msgId": f"board-{it['id']}" + (f"-{d_part}" if d_part else ""),
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "source": "board",
            "url": f"https://www1.szu.edu.cn/board/view.asp?id={it['id']}",
            "_title": title,
            "_level": level,
            "_hits": hits,
        })
        print(f"  + {it['id']} [{level}] {title[:34]}", flush=True)

    st["board_seen"] = sorted(seen, key=lambda x: int(x))[-400:]
    st["board_today"] = {"date": day_key, "ids": sorted(done_ids, key=lambda x: int(x))[-200:]}
    total = refresh_board_meta()
    print(f"[公文通] 档案现有 {total} 条 → {board_bucket_dir()}", flush=True)
    return out


# ---------- 微信侧（企业微信群 + 公众号） ----------
def http_json(url, **kw):
    req = urllib.request.Request(url, headers={"x-sidecar-token": TOKEN}, method="GET")
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def collect_wx(st):
    try:
        data = http_json(f"{SIDECAR}/sessions?limit={WX_LIMIT}")
    except Exception as e:
        print(f"[微信] 读不到（{type(e).__name__}），跳过", flush=True)
        return []
    sessions = data.get("sessions") or []
    seeding = not st.get("wx")
    prev = st.get("wx", {})
    out = []
    skipped = 0
    for s in sessions:
        uname = str(s.get("username") or "")
        name = real_name(uname, str(s.get("name") or uname))
        ctype = s.get("contactType") or ""
        summary = str(s.get("summary") or "").strip()
        ts = s.get("lastTime") or 0
        if not summary:
            continue
        is_group = ctype == "wecom" or uname.startswith("ww")
        is_gh = uname.startswith("gh_")
        # @qy_u 是企业微信外部联系人（个人），不是群；私聊默认不转给月痕
        if "@qy_u" in uname:
            skipped += 1
            continue
        if not (is_group or is_gh):
            continue
        if is_gh and not any(w in name for w in GH_KEEP):
            skipped += 1
            continue
        if is_gh and any(w in name for w in GH_DROP):
            skipped += 1
            continue
        key = uname or name
        sig = f"{ts}|{len(summary)}|{summary[:40]}"
        if prev.get(key, {}).get("sig") == sig:
            continue
        prev[key] = {"sig": sig, "name": name, "ts": ts}
        if seeding:
            continue
        out.append({
            "contact": name,
            "contactType": "wecom" if is_group else "official",
            "content": summary[:3800],
            "msgId": f"wx-{key}-{ts}",
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%S"),
            "source": "wechat",
        })
    st["wx"] = prev
    if seeding:
        print(f"[微信] 首次运行：记下 {len(prev)} 个会话做基线，不推送（跳过无关公众号 {skipped} 个）", flush=True)
    else:
        print(f"[微信] 会话 {len(sessions)} 个，有变化 {len(out)} 个（跳过无关公众号 {skipped} 个）", flush=True)
    return out


def write_board_status(ok, count, error):
    payload = {
        "at": datetime.now().astimezone().isoformat(timespec="seconds"),
        "ok": bool(ok),
        "count": int(count),
        "error": str(error or "")[:300],
    }
    with open(BOARD_STATUS, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False)


def main():
    if not acquire_lock():
        return
    st = load_state()
    board = []
    last_err = ""
    for attempt in (1, 2):
        try:
            board = collect_board(st)
            write_board_status(True, len(board), "")
            last_err = ""
            break
        except Exception as e:
            last_err = f"{type(e).__name__}: {e}"
            print(f"[公文通] 第 {attempt} 次失败：{last_err}", flush=True)
            if attempt == 1:
                time.sleep(5)
    if last_err:
        write_board_status(False, 0, last_err)
    wx = collect_wx(st)
    items = board + wx
    print(f"\n合计新东西 {len(items)} 条", flush=True)
    ok = 0
    for it in items:
        if DRY:
            print("  [dry] " + json.dumps({k: it[k] for k in ("contact", "contactType", "msgId")}, ensure_ascii=False))
            ok += 1
            continue
        if post_inbox(it):
            ok += 1
            append_feed(it)
    save_state(st)
    print(f"交给月痕 {ok} 条" + ("（dry run，未真的发送）" if DRY else ""), flush=True)


if __name__ == "__main__":
    main()
