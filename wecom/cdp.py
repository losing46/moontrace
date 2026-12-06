"""极简 CDP 客户端：只用标准库，直接跟 Edge 的调试端口说话。

用法：
    from cdp import CDP
    cdp = CDP(9222)            # 自动挑第一个 page
    print(cdp.eval("document.title"))
"""
import base64
import json
import os
import socket
import struct
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
DEBUG_PORT = 9222


def http_json(port, path, timeout=5):
    with urllib.request.urlopen(f"http://127.0.0.1:{port}{path}", timeout=timeout) as r:
        return json.loads(r.read().decode("utf-8"))


class WS:
    def __init__(self, url, timeout=20):
        # ws://127.0.0.1:9222/devtools/page/XXXX
        assert url.startswith("ws://")
        rest = url[5:]
        hostport, path = rest.split("/", 1)
        host, port = hostport.split(":")
        self.sock = socket.create_connection((host, int(port)), timeout=timeout)
        key = base64.b64encode(os.urandom(16)).decode()
        req = (
            f"GET /{path} HTTP/1.1\r\n"
            f"Host: {hostport}\r\n"
            "Upgrade: websocket\r\n"
            "Connection: Upgrade\r\n"
            f"Sec-WebSocket-Key: {key}\r\n"
            "Sec-WebSocket-Version: 13\r\n\r\n"
        )
        self.sock.sendall(req.encode())
        buf = b""
        while b"\r\n\r\n" not in buf:
            chunk = self.sock.recv(4096)
            if not chunk:
                raise RuntimeError("WS handshake closed")
            buf += chunk
        head, self._rest = buf.split(b"\r\n\r\n", 1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            raise RuntimeError("WS handshake failed: " + head[:200].decode("latin1"))

    def _read(self, n):
        out = self._rest[:n]
        self._rest = self._rest[n:]
        while len(out) < n:
            chunk = self.sock.recv(min(65536, n - len(out)))
            if not chunk:
                raise RuntimeError("WS closed")
            out += chunk
        return out

    def send(self, text):
        payload = text.encode("utf-8")
        header = bytearray([0x81])
        n = len(payload)
        if n < 126:
            header.append(0x80 | n)
        elif n < 65536:
            header.append(0x80 | 126)
            header += struct.pack(">H", n)
        else:
            header.append(0x80 | 127)
            header += struct.pack(">Q", n)
        mask = os.urandom(4)
        header += mask
        masked = bytes(b ^ mask[i % 4] for i, b in enumerate(payload))
        self.sock.sendall(bytes(header) + masked)

    def recv(self):
        b1, b2 = self._read(2)
        opcode = b1 & 0x0F
        n = b2 & 0x7F
        if n == 126:
            n = struct.unpack(">H", self._read(2))[0]
        elif n == 127:
            n = struct.unpack(">Q", self._read(8))[0]
        data = self._read(n)
        if opcode == 8:
            raise RuntimeError("WS closed by peer")
        if opcode == 9:  # ping -> pong
            self.sock.sendall(bytes([0x8A, 0x80]) + os.urandom(4))
            return self.recv()
        return data.decode("utf-8", "replace")


class CDP:
    def __init__(self, port=DEBUG_PORT, target=None):
        pages = [t for t in http_json(port, "/json/list") if t.get("type") == "page"]
        if not pages:
            raise RuntimeError("没有可用的页面")
        if target:
            pages = [p for p in pages if target in (p.get("url") or "")] or pages
        self.page = pages[0]
        self.ws = WS(self.page["webSocketDebuggerUrl"])
        self._id = 0
        # 后台标签页会被 Edge 冻结：冻结后同步求值还能跑，但 await fetch 会一直挂住。
        # 这个调用能在“不把窗口切到前台”的前提下把页面解冻。
        try:
            self.call("Page.setWebLifecycleState", {"state": "active"}, timeout=5)
        except Exception:
            pass

    def call(self, method, params=None, timeout=30):
        self._id += 1
        mid = self._id
        self.ws.send(json.dumps({"id": mid, "method": method, "params": params or {}}))
        self.ws.sock.settimeout(timeout)
        while True:
            msg = json.loads(self.ws.recv())
            if msg.get("id") == mid:
                if "error" in msg:
                    raise RuntimeError(msg["error"])
                return msg.get("result", {})

    def eval(self, expr, await_promise=True):
        r = self.call("Runtime.evaluate", {
            "expression": expr,
            "returnByValue": True,
            "awaitPromise": await_promise,
            "userGesture": True,
        })
        if r.get("exceptionDetails"):
            raise RuntimeError(r["exceptionDetails"].get("text") or "JS error")
        return r.get("result", {}).get("value")
