#!/usr/bin/env bash
# 依赖 db（PostgreSQL）的探测脚本：由平台在隔离环境中执行（只有 bash、python3 等探测工具，没有 psql）。
# 读取 AIDH_DEP_DB_ADDRESS / _DATABASE / _USER / _PASSWORD / _SSL_MODE，
# 用 PostgreSQL 线协议（SCRAM-SHA-256 / MD5 / 明文）登录并执行 SELECT，
# 把结果写入 $AIDH_PROBE_RESULT。不输出任何机密。
set -euo pipefail
: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT is not set}"

exec python3 -I - <<'PY'
import base64, hashlib, hmac, json, os, socket, ssl, struct, sys

out_path = os.environ["AIDH_PROBE_RESULT"]
result = {"reachable": False, "authenticated": False, "results": []}

def finish(note):
    sys.stderr.write("db probe: %s\n" % note)
    with open(out_path, "w", encoding="utf-8") as f:
        json.dump(result, f, ensure_ascii=False)
    raise SystemExit(0)

addr = os.environ.get("AIDH_DEP_DB_ADDRESS", "")
db = os.environ.get("AIDH_DEP_DB_DATABASE", "")
user = os.environ.get("AIDH_DEP_DB_USER", "")
password = os.environ.get("AIDH_DEP_DB_PASSWORD", "")
ssl_mode = (os.environ.get("AIDH_DEP_DB_SSL_MODE") or "disable").strip().lower()
if ":" not in addr or not db or not user:
    finish("missing ADDRESS (host:port), DATABASE or USER")
host, _, port = addr.rpartition(":")
host = host.strip("[]")

try:
    sock = socket.create_connection((host, int(port)), timeout=10)
    sock.settimeout(10)
except Exception as e:
    finish("tcp connect failed: %s" % type(e).__name__)

def recv_exact(n):
    buf = b""
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            raise ConnectionError("connection closed")
        buf += chunk
    return buf

try:
    if ssl_mode in ("require", "verify-full"):
        sock.sendall(struct.pack("!ii", 8, 80877103))
        if recv_exact(1) != b"S":
            result["reachable"] = True
            finish("server refused TLS while SSL_MODE=%s" % ssl_mode)
        ctx = ssl.create_default_context()
        if ssl_mode == "require":
            ctx.check_hostname = False
            ctx.verify_mode = ssl.CERT_NONE
        sock = ctx.wrap_socket(sock, server_hostname=host)

    params = b"user\0" + user.encode() + b"\0database\0" + db.encode() + b"\0\0"
    body = struct.pack("!i", 196608) + params
    sock.sendall(struct.pack("!i", len(body) + 4) + body)

    def read_msg():
        t = recv_exact(1)
        (length,) = struct.unpack("!i", recv_exact(4))
        return t, recv_exact(length - 4)

    def send(t, payload):
        sock.sendall(t + struct.pack("!i", len(payload) + 4) + payload)

    def err_code(payload):
        for field in payload.split(b"\0"):
            if field[:1] == b"C":
                return field[1:].decode(errors="replace")
        return "?"

    result["reachable"] = True
    nonce = base64.b64encode(os.urandom(18)).decode()
    client_first_bare = "n=,r=" + nonce
    server_sig = None
    while True:
        t, payload = read_msg()
        if t == b"E":
            code = err_code(payload)
            finish("login rejected, SQLSTATE %s" % code)
        if t != b"R":
            continue
        (kind,) = struct.unpack("!i", payload[:4])
        if kind == 0:
            break
        if kind == 3:
            send(b"p", password.encode() + b"\0")
        elif kind == 5:
            salt = payload[4:8]
            inner = hashlib.md5(password.encode() + user.encode()).hexdigest().encode()
            send(b"p", b"md5" + hashlib.md5(inner + salt).hexdigest().encode() + b"\0")
        elif kind == 10:
            mechs = payload[4:].split(b"\0")
            if b"SCRAM-SHA-256" not in mechs:
                finish("server offers no SCRAM-SHA-256")
            first = ("n,," + client_first_bare).encode()
            send(b"p", b"SCRAM-SHA-256\0" + struct.pack("!i", len(first)) + first)
        elif kind == 11:
            server_first = payload[4:].decode()
            attrs = dict(kv.split("=", 1) for kv in server_first.split(","))
            salt = base64.b64decode(attrs["s"])
            salted = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, int(attrs["i"]))
            client_key = hmac.new(salted, b"Client Key", hashlib.sha256).digest()
            stored_key = hashlib.sha256(client_key).digest()
            without_proof = "c=biws,r=" + attrs["r"]
            auth_msg = ",".join([client_first_bare, server_first, without_proof]).encode()
            client_sig = hmac.new(stored_key, auth_msg, hashlib.sha256).digest()
            proof = bytes(a ^ b for a, b in zip(client_key, client_sig))
            server_key = hmac.new(salted, b"Server Key", hashlib.sha256).digest()
            server_sig = base64.b64encode(hmac.new(server_key, auth_msg, hashlib.sha256).digest()).decode()
            send(b"p", (without_proof + ",p=" + base64.b64encode(proof).decode()).encode())
        elif kind == 12:
            if payload[4:].decode() != "v=" + (server_sig or ""):
                finish("SCRAM server signature mismatch")
        else:
            finish("unsupported auth method %d" % kind)

    while True:
        t, payload = read_msg()
        if t == b"E":
            finish("session rejected, SQLSTATE %s" % err_code(payload))
        if t == b"Z":
            break

    send(b"Q", b"SELECT current_setting('server_version_num'), has_database_privilege(current_database(), 'CREATE')\0")
    row = None
    while True:
        t, payload = read_msg()
        if t == b"D":
            (n,) = struct.unpack("!h", payload[:2])
            pos, vals = 2, []
            for _ in range(n):
                (ln,) = struct.unpack("!i", payload[pos:pos + 4]); pos += 4
                vals.append(payload[pos:pos + ln].decode()); pos += ln
            row = vals
        elif t == b"E":
            finish("query failed, SQLSTATE %s" % err_code(payload))
        elif t == b"Z":
            break
    send(b"X", b"")
    result["authenticated"] = True
    finish("SELECT ok; server_version_num=%s; can_create_schema=%s" % (row[0], row[1]) if row else "SELECT ok")
except SystemExit:
    raise
except Exception as e:
    finish("protocol error: %s" % type(e).__name__)
PY
