import array
import ast
import base64
import binascii
import hashlib
import http.client
import importlib.util
import ipaddress
import json
import math
import mimetypes
import os
import re
import secrets
import shutil
import socket
import sqlite3
import ssl
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
import webbrowser
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = (
    os.environ.get("LECMORPH_DB_PATH")
    or os.environ.get("DB_PATH")
    or os.path.join(ROOT_DIR, "lecmorph.db")
)
API_KEYS_PATH = os.path.join(ROOT_DIR, "api_keys.txt")

YANDEX_STT_URL = "https://stt.api.cloud.yandex.net/speech/v1/stt:recognize"
MAX_AUDIO_BYTES = 1 * 1024 * 1024
MAX_OCR_IMAGE_BYTES = 8 * 1024 * 1024
MAX_VIDEO_UPLOAD_BYTES = 512 * 1024 * 1024
MAX_VIDEO_DURATION_SEC = 3 * 3600
VIDEO_SAMPLE_RATE = 16000
VIDEO_CHUNK_SEC = 25
MAX_VIDEO_JOBS = 48
VIDEO_JOB_TTL_SEC = 1800.0

GIGACHAT_OAUTH_URL = "https://ngw.devices.sberbank.ru:9443/api/v2/oauth"
GIGACHAT_BASE_URL = "https://gigachat.devices.sberbank.ru/api/v1"
DEFAULT_GIGACHAT_SCOPE_FALLBACK = "GIGACHAT_API_PERS"
DEFAULT_GIGACHAT_MODEL_FALLBACK = "GigaChat-2-Max"
MAX_JSON_BYTES = 12 * 1024 * 1024
SESSION_TTL_DAYS = 30
MAX_TOKEN_CACHE_ENTRIES = 64
VERIFY_CACHE_TTL_SEC = 300.0
MAX_VERIFY_CACHE_ENTRIES = 64
DEFAULT_ALLOWED_ORIGINS = (
    "https://otecbaikal1350-pixel.github.io",
)

_TOKEN_LOCK = threading.Lock()
_VERIFY_CACHE_LOCK = threading.Lock()
_DB_LOCK = threading.Lock()
_GIGACHAT_API_LOCK = threading.Lock()
_LOGIN_LIMIT_LOCK = threading.Lock()
_LAST_GIGACHAT_CALL_BY_KEY = {}
_MIN_GIGACHAT_GAP_SEC = 0.5
_GIGACHAT_TOKEN_CACHE = {}
_VERIFY_KEYS_CACHE = {}
_LOGIN_FAILURES = {}
_VIDEO_JOBS_LOCK = threading.Lock()
_VIDEO_JOBS = {}


def _hash_secret(val: str) -> str:
    return hashlib.sha256((val or "").encode("utf-8")).hexdigest()


def _mask_secret(val: str) -> str:
    s = _clean_str(val)
    if not s:
        return ""
    if len(s) <= 10:
        return "••••"
    return f"{s[:4]}••••{s[-4:]}"

_PLACEHOLDER_PREFIXES = (
    "YOUR_",
    "INSERT_",
    "REPLACE_",
    "CHANGE_ME",
    "EXAMPLE_",
    "ВАШ_",
    "ВСТАВЬТЕ_",
)

STATIC_FILES = {
    "/": ("index.html", "text/html; charset=utf-8"),
    "/index.html": ("index.html", "text/html; charset=utf-8"),
    "/config.js": ("config.js", "application/javascript; charset=utf-8"),
    "/app.js": ("app.js", "application/javascript; charset=utf-8"),
    "/eval.js": ("eval.js", "application/javascript; charset=utf-8"),
    "/formula_lab.js": ("formula_lab.js", "application/javascript; charset=utf-8"),
    "/style.css": ("style.css", "text/css; charset=utf-8"),
    "/logo.jpg": ("logo.jpg", "image/jpeg"),
}

_API_RATE_LIMIT_LOCK = threading.Lock()
_API_RATE_LIMIT_BUCKETS = {}
_API_RATE_LIMIT_WINDOW_SEC = 60.0
_API_RATE_LIMIT_MAX_REQ = 300
_ALLOWED_UPLOAD_EXTS = {
    ".mp4", ".mkv", ".webm", ".mov", ".avi", ".m4v",
    ".mp3", ".wav", ".ogg", ".m4a", ".aac", ".flac", ".opus",
}
MAX_ACTIVE_VIDEO_JOBS = 2


def _utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _clean_str(val) -> str:
    return val.strip() if isinstance(val, str) else ""


def _is_placeholder(val: str) -> bool:
    s = _clean_str(val)
    if not s:
        return True
    upper = s.upper()
    if any(upper.startswith(prefix) for prefix in _PLACEHOLDER_PREFIXES):
        return True
    if (s.startswith("<") and s.endswith(">")) or s in ("...", "placeholder", "example"):
        return True
    return False


def _strip_auth_prefix(val: str, prefix: str) -> str:
    s = _clean_str(val)
    if prefix and s.lower().startswith(prefix.lower()):
        s = s[len(prefix) :].strip()
    return s


def _validate_header_token(val: str, field_label: str) -> str:
    if any(ch in val for ch in ("\r", "\n", "\x00")) or any(ord(ch) > 127 for ch in val):
        raise ValueError(
            f"Некорректный формат поля «{field_label}»: допустимы только ASCII-символы без переносов строк."
        )
    if any(ch.isspace() for ch in val):
        raise ValueError(
            f"Некорректный формат поля «{field_label}»: ключ не должен содержать пробелы."
        )
    return val


def _read_api_keys_file() -> dict:
    data = {}
    try:
        with open(API_KEYS_PATH, "r", encoding="utf-8-sig") as fh:
            for raw_line in fh:
                line = raw_line.strip()
                if not line or line.startswith("#") or "=" not in line:
                    continue
                if line.startswith("export "):
                    line = line[7:].strip()
                if "=" not in line:
                    continue
                key, val = line.split("=", 1)
                key = key.strip()
                val = val.strip()
                if not key:
                    continue
                if val.startswith('"'):
                    m = re.match(r'^"([^"]*)"(?:\s+#.*)?$', val)
                    val = m.group(1) if m else val
                elif val.startswith("'"):
                    m = re.match(r"^'([^']*)'(?:\s+#.*)?$", val)
                    val = m.group(1) if m else val
                else:
                    val = re.split(r"\s+#", val, maxsplit=1)[0].strip()
                data[key] = val
    except (FileNotFoundError, OSError):
        return {}
    return data


def _resolve_config_value_with_source(
    key: str, file_cfg: dict, default: str = "", treat_placeholder_empty: bool = True
):
    for src, candidate in (("env", os.environ.get(key, "")), ("file", file_cfg.get(key, ""))):
        cleaned = _clean_str(candidate)
        if not cleaned:
            continue
        if treat_placeholder_empty and _is_placeholder(cleaned):
            continue
        return cleaned, src
    return default, "none"


def _resolve_config_value(key: str, file_cfg: dict, default: str = "", treat_placeholder_empty: bool = True) -> str:
    val, _ = _resolve_config_value_with_source(key, file_cfg, default, treat_placeholder_empty)
    return val


def _get_server_config() -> dict:
    file_cfg = _read_api_keys_file()
    raw_yandex_key, yandex_source = _resolve_config_value_with_source("YANDEX_API_KEY", file_cfg, "")
    yandex_api_key = _strip_auth_prefix(raw_yandex_key, "Api-Key ")
    if not yandex_api_key:
        yandex_source = "none"
    yandex_folder_id = _resolve_config_value("YANDEX_FOLDER_ID", file_cfg, "")
    raw_giga_key, gigachat_source = _resolve_config_value_with_source("GIGACHAT_AUTH_KEY", file_cfg, "")
    gigachat_auth_key = _strip_auth_prefix(raw_giga_key, "Basic ")
    if not gigachat_auth_key:
        gigachat_source = "none"
    gigachat_scope = _resolve_config_value(
        "GIGACHAT_SCOPE", file_cfg, DEFAULT_GIGACHAT_SCOPE_FALLBACK
    )
    gigachat_model = _resolve_config_value(
        "GIGACHAT_MODEL", file_cfg, DEFAULT_GIGACHAT_MODEL_FALLBACK
    )
    host = _resolve_config_value("HOST", file_cfg, "127.0.0.1", treat_placeholder_empty=False)
    port_raw = _resolve_config_value("PORT", file_cfg, "8080", treat_placeholder_empty=False)
    try:
        port = int(port_raw)
    except ValueError:
        port = 8080
    verify_ssl_raw = _resolve_config_value(
        "GIGACHAT_VERIFY_SSL", file_cfg, "false", treat_placeholder_empty=False
    ).lower()
    verify_ssl = verify_ssl_raw in ("1", "true", "yes", "on")
    ca_bundle = _resolve_config_value(
        "GIGACHAT_CA_BUNDLE", file_cfg, "", treat_placeholder_empty=False
    )
    allow_shared_raw = _resolve_config_value(
        "ALLOW_SHARED_SERVER_KEYS", file_cfg, "false", treat_placeholder_empty=False
    ).lower()
    allow_shared = allow_shared_raw in ("1", "true", "yes", "on")
    allowed_origins_raw = _resolve_config_value(
        "ALLOWED_ORIGINS", file_cfg, "", treat_placeholder_empty=False
    )
    allowed_origins = set(DEFAULT_ALLOWED_ORIGINS)
    allowed_origins.update(
        o.strip().rstrip("/").lower()
        for o in allowed_origins_raw.split(",")
        if o.strip()
    )
    return {
        "YANDEX_API_KEY": yandex_api_key,
        "YANDEX_SOURCE": yandex_source,
        "YANDEX_FOLDER_ID": yandex_folder_id,
        "GIGACHAT_AUTH_KEY": gigachat_auth_key,
        "GIGACHAT_SOURCE": gigachat_source,
        "GIGACHAT_SCOPE": gigachat_scope,
        "GIGACHAT_MODEL": gigachat_model,
        "HOST": host,
        "PORT": port,
        "GIGACHAT_VERIFY_SSL": verify_ssl,
        "GIGACHAT_CA_BUNDLE": ca_bundle,
        "ALLOW_SHARED_SERVER_KEYS": allow_shared,
        "ALLOWED_ORIGINS": allowed_origins,
        "KEYS_FILE_EXISTS": os.path.isfile(API_KEYS_PATH),
    }


def _resolve_yandex_creds_from_values(
    raw_custom_key: str,
    raw_custom_folder: str,
    cfg: dict,
    db_keys: dict = None,
    folder_explicit: bool = False,
):
    db_keys = db_keys or {}
    cleaned_key = _strip_auth_prefix(_clean_str(raw_custom_key), "Api-Key ")
    has_custom_key = bool(cleaned_key) and not _is_placeholder(cleaned_key)
    cleaned_folder = _clean_str(raw_custom_folder)
    if _is_placeholder(cleaned_folder):
        cleaned_folder = ""

    if has_custom_key:
        return cleaned_key, cleaned_folder, "custom"

    db_key = _strip_auth_prefix(_clean_str(db_keys.get("yandex_api_key")), "Api-Key ")
    if db_key and not _is_placeholder(db_key):
        folder = cleaned_folder if folder_explicit else (cleaned_folder or _clean_str(db_keys.get("yandex_folder_id")))
        return db_key, folder, "db"

    if cfg.get("ALLOW_SHARED_SERVER_KEYS") and cfg.get("YANDEX_API_KEY"):
        folder = cleaned_folder if folder_explicit else (cleaned_folder or cfg.get("YANDEX_FOLDER_ID", ""))
        return cfg["YANDEX_API_KEY"], folder, cfg.get("YANDEX_SOURCE", "file")

    return "", "", "none"


def _resolve_gigachat_creds_from_values(
    raw_custom_key: str,
    raw_custom_scope: str,
    cfg: dict,
    db_keys: dict = None,
    scope_explicit: bool = False,
):
    db_keys = db_keys or {}
    cleaned_key = _strip_auth_prefix(_clean_str(raw_custom_key), "Basic ")
    has_custom_key = bool(cleaned_key) and not _is_placeholder(cleaned_key)
    cleaned_scope = _clean_str(raw_custom_scope)
    if _is_placeholder(cleaned_scope):
        cleaned_scope = ""

    model = cfg["GIGACHAT_MODEL"]
    ssl_ctx = _build_sber_ssl_context(cfg)

    if has_custom_key:
        scope = cleaned_scope or DEFAULT_GIGACHAT_SCOPE_FALLBACK
        return cleaned_key, scope, model, ssl_ctx, "custom"

    db_key = _strip_auth_prefix(_clean_str(db_keys.get("gigachat_auth_key")), "Basic ")
    if db_key and not _is_placeholder(db_key):
        db_scope = _clean_str(db_keys.get("gigachat_scope")) or DEFAULT_GIGACHAT_SCOPE_FALLBACK
        if scope_explicit:
            scope = cleaned_scope or DEFAULT_GIGACHAT_SCOPE_FALLBACK
        else:
            scope = cleaned_scope or db_scope
        return db_key, scope, model, ssl_ctx, "db"

    if cfg.get("ALLOW_SHARED_SERVER_KEYS") and cfg.get("GIGACHAT_AUTH_KEY"):
        scope = cleaned_scope or cfg.get("GIGACHAT_SCOPE") or DEFAULT_GIGACHAT_SCOPE_FALLBACK
        return cfg["GIGACHAT_AUTH_KEY"], scope, model, ssl_ctx, cfg.get("GIGACHAT_SOURCE", "file")

    return "", DEFAULT_GIGACHAT_SCOPE_FALLBACK, model, ssl_ctx, "none"


def _build_sber_ssl_context(cfg: dict) -> ssl.SSLContext:
    if cfg.get("GIGACHAT_VERIFY_SSL"):
        ca_bundle = cfg.get("GIGACHAT_CA_BUNDLE") or ""
        if ca_bundle:
            ca_path = ca_bundle if os.path.isabs(ca_bundle) else os.path.join(ROOT_DIR, ca_bundle)
            return ssl.create_default_context(cafile=ca_path)
        return ssl.create_default_context()
    return ssl._create_unverified_context()

def _db_connect():
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn

def _init_db():
    with _DB_LOCK:
        conn = _db_connect()
        try:
            conn.execute("PRAGMA journal_mode = WAL")
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    name TEXT NOT NULL,
                    user_group TEXT NOT NULL DEFAULT '',
                    email TEXT NOT NULL UNIQUE,
                    password_salt TEXT NOT NULL,
                    password_hash TEXT NOT NULL,
                    accepted_privacy_at TEXT NOT NULL,
                    accepted_terms_at TEXT NOT NULL,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS sessions (
                    token TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                    created_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS lessons (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    owner_key TEXT NOT NULL,
                    title TEXT NOT NULL,
                    topic_hint TEXT NOT NULL DEFAULT '',
                    duration_sec INTEGER NOT NULL DEFAULT 0,
                    total_words INTEGER NOT NULL DEFAULT 0,
                    total_photos INTEGER NOT NULL DEFAULT 0,
                    total_radar_hits INTEGER NOT NULL DEFAULT 0,
                    segments_json TEXT NOT NULL DEFAULT '[]',
                    cheatsheet_json TEXT NOT NULL DEFAULT '[]',
                    summary_json TEXT NOT NULL DEFAULT '{}',
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE IF NOT EXISTS user_api_keys (
                    owner_key TEXT PRIMARY KEY,
                    yandex_api_key TEXT NOT NULL DEFAULT '',
                    yandex_folder_id TEXT NOT NULL DEFAULT '',
                    gigachat_auth_key TEXT NOT NULL DEFAULT '',
                    gigachat_scope TEXT NOT NULL DEFAULT 'GIGACHAT_API_PERS',
                    updated_at TEXT NOT NULL
                );
                CREATE INDEX IF NOT EXISTS idx_lessons_owner_updated ON lessons(owner_key, updated_at DESC);
                """
            )
            conn.commit()
        finally:
            conn.close()
        if os.name != "nt" and os.path.exists(DB_PATH):
            try:
                os.chmod(DB_PATH, 0o600)
            except OSError:
                pass


def _get_db_api_keys(owner_key: str) -> dict:
    if not owner_key:
        return {}
    with _DB_LOCK:
        conn = _db_connect()
        try:
            row = conn.execute(
                """
                SELECT yandex_api_key, yandex_folder_id, gigachat_auth_key, gigachat_scope, updated_at
                FROM user_api_keys
                WHERE owner_key = ?
                """,
                (owner_key,),
            ).fetchone()
            if not row:
                return {}
            return {
                "yandex_api_key": row["yandex_api_key"] or "",
                "yandex_folder_id": row["yandex_folder_id"] or "",
                "gigachat_auth_key": row["gigachat_auth_key"] or "",
                "gigachat_scope": row["gigachat_scope"] or DEFAULT_GIGACHAT_SCOPE_FALLBACK,
                "updated_at": row["updated_at"] or "",
            }
        finally:
            conn.close()


def _upsert_db_api_keys(
    owner_key: str,
    yandex_api_key: str,
    yandex_folder_id: str,
    gigachat_auth_key: str,
    gigachat_scope: str,
):
    now = _utc_now_iso()
    with _DB_LOCK:
        conn = _db_connect()
        try:
            if not yandex_api_key and not gigachat_auth_key:
                conn.execute("DELETE FROM user_api_keys WHERE owner_key = ?", (owner_key,))
            else:
                conn.execute(
                    """
                    INSERT INTO user_api_keys (
                        owner_key, yandex_api_key, yandex_folder_id, gigachat_auth_key, gigachat_scope, updated_at
                    )
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(owner_key) DO UPDATE SET
                        yandex_api_key = excluded.yandex_api_key,
                        yandex_folder_id = excluded.yandex_folder_id,
                        gigachat_auth_key = excluded.gigachat_auth_key,
                        gigachat_scope = excluded.gigachat_scope,
                        updated_at = excluded.updated_at
                    """,
                    (
                        owner_key,
                        yandex_api_key,
                        yandex_folder_id,
                        gigachat_auth_key,
                        gigachat_scope or DEFAULT_GIGACHAT_SCOPE_FALLBACK,
                        now,
                    ),
                )
            conn.commit()
        finally:
            conn.close()


def _migrate_guest_keys_in_tx(conn, guest_key: str, user_key: str):
    g_row = conn.execute(
        "SELECT yandex_api_key, yandex_folder_id, gigachat_auth_key, gigachat_scope FROM user_api_keys WHERE owner_key = ?",
        (guest_key,),
    ).fetchone()
    if not g_row:
        return
    u_row = conn.execute(
        "SELECT yandex_api_key, yandex_folder_id, gigachat_auth_key, gigachat_scope FROM user_api_keys WHERE owner_key = ?",
        (user_key,),
    ).fetchone()

    now = _utc_now_iso()
    if not u_row:
        conn.execute(
            """
            INSERT INTO user_api_keys (
                owner_key, yandex_api_key, yandex_folder_id, gigachat_auth_key, gigachat_scope, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (
                user_key,
                g_row["yandex_api_key"] or "",
                g_row["yandex_folder_id"] or "",
                g_row["gigachat_auth_key"] or "",
                g_row["gigachat_scope"] or DEFAULT_GIGACHAT_SCOPE_FALLBACK,
                now,
            ),
        )
    else:
        y_key = u_row["yandex_api_key"] or ""
        y_folder = u_row["yandex_folder_id"] or ""
        if not y_key and (g_row["yandex_api_key"] or ""):
            y_key = g_row["yandex_api_key"] or ""
            y_folder = g_row["yandex_folder_id"] or ""

        g_key = u_row["gigachat_auth_key"] or ""
        g_scope = u_row["gigachat_scope"] or DEFAULT_GIGACHAT_SCOPE_FALLBACK
        if not g_key and (g_row["gigachat_auth_key"] or ""):
            g_key = g_row["gigachat_auth_key"] or ""
            g_scope = g_row["gigachat_scope"] or DEFAULT_GIGACHAT_SCOPE_FALLBACK

        conn.execute(
            """
            UPDATE user_api_keys
            SET yandex_api_key = ?, yandex_folder_id = ?, gigachat_auth_key = ?, gigachat_scope = ?, updated_at = ?
            WHERE owner_key = ?
            """,
            (y_key, y_folder, g_key, g_scope, now, user_key),
        )
    conn.execute("DELETE FROM user_api_keys WHERE owner_key = ?", (guest_key,))


def _format_masked_keys_response(db_keys: dict, cfg: dict) -> dict:
    db_y_key = _clean_str(db_keys.get("yandex_api_key"))
    db_y_folder = _clean_str(db_keys.get("yandex_folder_id"))
    db_g_key = _clean_str(db_keys.get("gigachat_auth_key"))
    db_g_scope = _clean_str(db_keys.get("gigachat_scope")) or DEFAULT_GIGACHAT_SCOPE_FALLBACK

    allow_shared = bool(cfg.get("ALLOW_SHARED_SERVER_KEYS"))
    if db_y_key:
        y_info = {
            "configured": True,
            "maskedKey": _mask_secret(db_y_key),
            "folderId": db_y_folder,
            "source": "db",
        }
    elif allow_shared and cfg.get("YANDEX_API_KEY"):
        y_info = {
            "configured": True,
            "maskedKey": _mask_secret(cfg["YANDEX_API_KEY"]),
            "folderId": cfg.get("YANDEX_FOLDER_ID", ""),
            "source": cfg.get("YANDEX_SOURCE", "file"),
        }
    else:
        y_info = {"configured": False, "maskedKey": "", "folderId": db_y_folder, "source": "none"}

    if db_g_key:
        g_info = {
            "configured": True,
            "maskedKey": _mask_secret(db_g_key),
            "scope": db_g_scope,
            "source": "db",
        }
    elif allow_shared and cfg.get("GIGACHAT_AUTH_KEY"):
        g_info = {
            "configured": True,
            "maskedKey": _mask_secret(cfg["GIGACHAT_AUTH_KEY"]),
            "scope": cfg.get("GIGACHAT_SCOPE", DEFAULT_GIGACHAT_SCOPE_FALLBACK),
            "source": cfg.get("GIGACHAT_SOURCE", "file"),
        }
    else:
        g_info = {
            "configured": False,
            "maskedKey": "",
            "scope": db_g_scope,
            "source": "none",
        }

    return {
        "storage": "sqlite",
        "gigachat_model": cfg["GIGACHAT_MODEL"],
        "yandex": y_info,
        "gigachat": g_info,
    }

def _hash_password(password: str, salt_hex: str) -> str:
    return hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), bytes.fromhex(salt_hex), 100_000
    ).hex()

_LATEX_CONTROL_FIXES = (
    ("\x0c", "\\f"),
    ("\x08", "\\b"),
    ("\x09", "\\t"),
    ("\x0d", "\\r"),
    ("\x0a", "\\n"),
)

def _strip_json_fences(raw: str) -> str:
    text = raw.strip()
    m = re.match(r"^```(?:json)?\s*([\s\S]*?)\s*```$", text, re.IGNORECASE)
    if m:
        return m.group(1).strip()
    return text

def _repair_json_escapes(text: str) -> str:

    return re.sub(r'(?<!\\)\\(?!["\\/bfnrtu])', r"\\\\", text)

def _parse_json_loose(raw: str) -> dict:
    cleaned = _strip_json_fences(raw)
    candidates = [cleaned]
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end > start:
        candidates.append(cleaned[start : end + 1])

    for cand in candidates:
        for attempt in (cand, _repair_json_escapes(cand)):
            try:
                parsed = json.loads(attempt, strict=False)
                if isinstance(parsed, dict):
                    return parsed
            except Exception:
                continue
    return {}

def _normalize_latex(expr: str) -> str:
    s = str(expr or "").strip()

    if s.startswith("$$") and s.endswith("$$") and len(s) >= 4:
        s = s[2:-2].strip()
    elif s.startswith("$") and s.endswith("$") and len(s) >= 2:
        s = s[1:-1].strip()
    elif s.startswith("\\(") and s.endswith("\\)") and len(s) >= 4:
        s = s[2:-2].strip()
    elif s.startswith("\\[") and s.endswith("\\]") and len(s) >= 4:
        s = s[2:-2].strip()

    for ctrl, esc in _LATEX_CONTROL_FIXES:
        if ctrl in s:
            s = s.replace(ctrl, esc)

    s = re.sub(r"\\\\([A-Za-z]+)", r"\\\1", s)

    s = re.sub(r"\\ce\{", r"\\mathrm{", s)

    s = re.sub(r"(?<!\\)%", r"\\%", s)
    return s.strip()

def _normalize_math_text(text: str) -> str:
    s = str(text or "")

    s = re.sub(r"\\\[([\s\S]+?)\\\]", lambda m: f"$${_normalize_latex(m.group(1))}$$", s)
    s = re.sub(r"\\\(([\s\S]+?)\\\)", lambda m: f"${_normalize_latex(m.group(1))}$", s)
    s = re.sub(r"\$\$([\s\S]+?)\$\$", lambda m: f"$${_normalize_latex(m.group(1))}$$", s)
    s = re.sub(r"\$([^$\n]+?)\$", lambda m: f"${_normalize_latex(m.group(1))}$", s)
    return s

_CALC_ALLOWED_FUNCS = {
    "sqrt": math.sqrt,
    "abs": abs,
    "sin": math.sin,
    "cos": math.cos,
    "tan": math.tan,
    "sind": lambda x: math.sin(math.radians(x)),
    "cosd": lambda x: math.cos(math.radians(x)),
    "tand": lambda x: math.tan(math.radians(x)),
    "asin": math.asin,
    "acos": math.acos,
    "atan": math.atan,
    "ln": math.log,
    "log": math.log,
    "log10": math.log10,
    "exp": math.exp,
    "pow": math.pow,
    "min": min,
    "max": max,
}
_CALC_CONSTS = {"pi": math.pi, "e": math.e}
_CALC_ID_RE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*$")


def _safe_eval_calc_expr(expr: str, env: dict):
    if not isinstance(expr, str):
        return None
    py_expr = expr.strip().replace("^", "**")
    if not py_expr or len(py_expr) > 220:
        return None
    try:
        tree = ast.parse(py_expr, mode="eval")
    except SyntaxError:
        return None

    def _eval(node, depth=0):
        if depth > 40:
            raise ValueError("too deep")
        if isinstance(node, ast.Expression):
            return _eval(node.body, depth + 1)
        if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)) and not isinstance(node.value, bool):
            return float(node.value)
        if isinstance(node, ast.Name):
            if node.id in env:
                return float(env[node.id])
            if node.id in _CALC_CONSTS:
                return float(_CALC_CONSTS[node.id])
            raise ValueError(f"unknown var {node.id}")
        if isinstance(node, ast.UnaryOp):
            v = _eval(node.operand, depth + 1)
            if isinstance(node.op, ast.UAdd):
                return +v
            if isinstance(node.op, ast.USub):
                return -v
            raise ValueError("bad unary")
        if isinstance(node, ast.BinOp):
            l = _eval(node.left, depth + 1)
            r = _eval(node.right, depth + 1)
            if isinstance(node.op, ast.Add):
                return l + r
            if isinstance(node.op, ast.Sub):
                return l - r
            if isinstance(node.op, ast.Mult):
                return l * r
            if isinstance(node.op, ast.Div):
                return l / r
            if isinstance(node.op, ast.Pow):
                if abs(r) > 200:
                    raise ValueError("exp too large")
                return l ** r
            raise ValueError("bad binop")
        if isinstance(node, ast.Call) and isinstance(node.func, ast.Name):
            fn = _CALC_ALLOWED_FUNCS.get(node.func.id)
            if fn is None or node.keywords:
                raise ValueError("bad func")
            args = [_eval(a, depth + 1) for a in node.args]
            return float(fn(*args))
        raise ValueError("disallowed node")

    try:
        val = _eval(tree)
        if isinstance(val, (int, float)) and math.isfinite(val):
            return float(val)
    except Exception:
        return None
    return None


def _normalize_calc_spec(raw_calc):
    if not isinstance(raw_calc, dict):
        return None
    expr = str(raw_calc.get("expr") or "").strip()
    if not expr:
        return None
    if "=" in expr:
        expr = expr.split("=", 1)[1].strip()
    expr = (
        expr.replace("×", "*")
        .replace("·", "*")
        .replace("−", "-")
        .replace("–", "-")
        .replace("**", "^")
    )
    expr = re.sub(r"\s+", " ", expr).strip()
    if not expr or len(expr) > 200:
        return None

    raw_vars = raw_calc.get("vars")
    if not isinstance(raw_vars, list) or not raw_vars:
        return None

    clean_vars = []
    seen_ids = set()
    env = {}
    for v in raw_vars[:8]:
        if not isinstance(v, dict):
            continue
        vid = str(v.get("id") or "").strip()
        if not _CALC_ID_RE.match(vid) or vid in seen_ids or vid in _CALC_ALLOWED_FUNCS or vid in _CALC_CONSTS:
            continue
        try:
            dval = float(v.get("default", 1))
        except (TypeError, ValueError):
            dval = 1.0
        if not math.isfinite(dval):
            dval = 1.0
        try:
            vmin = float(v.get("min", 0 if dval >= 0 else dval * 2))
        except (TypeError, ValueError):
            vmin = 0.0 if dval >= 0 else dval * 2
        try:
            vmax = float(v.get("max", max(dval * 4, 10.0) if dval >= 0 else max(abs(dval) * 2, 10.0)))
        except (TypeError, ValueError):
            vmax = max(abs(dval) * 4, 10.0)
        if not math.isfinite(vmin) or not math.isfinite(vmax) or vmin > vmax:
            span = max(abs(dval) * 2, 10.0)
            vmin = 0.0 if dval >= 0 else dval - span
            vmax = dval + span
        if dval < vmin:
            vmin = dval
        if dval > vmax:
            vmax = dval
        try:
            step = float(v.get("step", 0))
        except (TypeError, ValueError):
            step = 0.0
        span = vmax - vmin
        if span <= 0:
            step = 1.0
        elif not math.isfinite(step) or step <= 0 or step > span:
            step = span / 100.0

        seen_ids.add(vid)
        env[vid] = dval
        clean_vars.append(
            {
                "id": vid,
                "symbol": _normalize_latex(str(v.get("symbol") or vid)) or vid,
                "name": str(v.get("name") or vid).strip()[:64],
                "unit": str(v.get("unit") or "").strip()[:24],
                "default": dval,
                "min": vmin,
                "max": vmax,
                "step": step,
            }
        )

    if not clean_vars:
        return None
    if _safe_eval_calc_expr(expr, env) is None:
        return None

    plot_var = str(raw_calc.get("plot_var") or "").strip()
    if plot_var not in seen_ids:
        plot_var = clean_vars[-1]["id"]

    target = _normalize_latex(str(raw_calc.get("target") or "y")) or "y"
    target_name = str(raw_calc.get("target_name") or "").strip()[:80]
    target_unit = str(raw_calc.get("target_unit") or "").strip()[:24]

    return {
        "target": target,
        "target_name": target_name,
        "target_unit": target_unit,
        "expr": expr,
        "vars": clean_vars,
        "plot_var": plot_var,
    }


def _normalize_formulas_list(formulas) -> list:
    if not isinstance(formulas, list):
        return []
    out = []
    for item in formulas:
        if not isinstance(item, dict):
            continue
        title = str(item.get("title") or "").strip()
        latex = _normalize_latex(item.get("latex") or "")
        note = _normalize_math_text(item.get("note") or "").strip()
        calc = _normalize_calc_spec(item.get("calc"))
        if title or latex:
            entry = {"title": title, "latex": latex, "note": note}
            if calc is not None:
                entry["calc"] = calc
            out.append(entry)
    return out


CALC_SPEC_PROMPT_RULES = (
    "ДЛЯ КАЖДОЙ ВЫЧИСЛИМОЙ ФОРМУЛЫ в массиве formulas / cheatsheet ОБЯЗАТЕЛЬНО добавляй объект `calc`, "
    "чтобы пользователь мог кликнуть на формулу и посчитать её с ползунками и графиком прямо в конспекте!\n"
    "Строгий формат `calc`:\n"
    '  "calc": {\n'
    '    "target": "p",\n'
    '    "target_name": "Гидростатическое давление",\n'
    '    "target_unit": "Па",\n'
    '    "expr": "rho * g * h",\n'
    '    "vars": [\n'
    '      {"id": "rho", "symbol": "\\\\rho", "name": "Плотность жидкости", "unit": "кг/м³", "default": 1000, "min": 100, "max": 14000, "step": 50},\n'
    '      {"id": "g", "symbol": "g", "name": "Ускорение свободного падения", "unit": "м/с²", "default": 9.81, "min": 1, "max": 25, "step": 0.01},\n'
    '      {"id": "h", "symbol": "h", "name": "Глубина", "unit": "м", "default": 5, "min": 0.1, "max": 50, "step": 0.1}\n'
    "    ],\n"
    '    "plot_var": "h"\n'
    "  }\n"
    "ЖЁСТКИЕ ПРАВИЛА ДЛЯ `calc` (нарушение сломает калькулятор):\n"
    "a) `expr` — ТОЛЬКО правая часть выражения (БЕЗ знака `=`!). Пример: для `I = U / R` пиши `\"expr\": \"U / R\"`, для `pV = \\nu R T` вырази одну величину: `\"target\": \"p\"`, `\"expr\": \"nu * R * T / V\"`.\n"
    "b) В `expr` и `vars[*].id` используй ТОЛЬКО латиницу/цифры/подчёркивание (`rho`, `mu`, `alpha`, `v0`, `dT`, `q1`, `A_pol`). НИКАКОЙ кириллицы и бэкслэшей в `expr` и `id`! Красивый символ для экрана пиши в `symbol` (LaTeX без `$`, например `\"\\\\rho\"`, `\"\\\\Delta T\"`, `\"v_0\"`).\n"
    "c) Разрешённые операции в `expr`: `+`, `-`, `*`, `/`, `^` (степень), скобки `(...)`, константы `pi`, `e`, функции `sqrt(...)`, `abs(...)`, `sin(...)`, `cos(...)`, `tan(...)`, `sind(...)`, `cosd(...)`, `tand(...)` (для углов в ГРАДУСАХ!), `ln(...)`, `log10(...)`, `exp(...)`.\n"
    "d) Умножение ВСЕГДА пиши явно со звёздочкой `*`: `m * v^2 / 2`, `2 * pi * sqrt(l / g)`, НИКОГДА `mv^2` или `2pi`.\n"
    "e) Углы (например `alpha`) задавай в градусах (`\"unit\": \"°\"`, `\"min\": 0`, `\"max\": 180`, `\"default\": 30`) и используй `cosd(alpha)` / `sind(alpha)`.\n"
    "f) КАЖДАЯ переменная, встречающаяся в `expr` (кроме `pi` и `e`), ОБЯЗАНА быть описана в `vars` с реалистичными школьными значениями СИ (`default`, `min`, `max`, `step` — все числа, `min < max`, `step > 0`, без деления на 0 при `default`!).\n"
    "g) `plot_var` — `id` самой интересной входной переменной из `vars` для оси X графика (не константы вроде `g` или `R`).\n"
    "h) Если запись — чисто химическая формула вещества (`H_2O`) или нечисловое определение без вычисления, поле `calc` не добавляй (`null`)."
)

def _get_gigachat_token(
    auth_key: str,
    scope: str,
    ssl_ctx: ssl.SSLContext,
    timeout: int = 20,
    force_refresh: bool = False,
) -> str:
    cache_key = (_hash_secret(auth_key), scope)
    now_ms = int(time.time() * 1000)

    with _TOKEN_LOCK:
        expired = [k for k, v in _GIGACHAT_TOKEN_CACHE.items() if v["expires_at_ms"] - 60_000 <= now_ms]
        for k in expired:
            _GIGACHAT_TOKEN_CACHE.pop(k, None)
        if force_refresh:
            _GIGACHAT_TOKEN_CACHE.pop(cache_key, None)
        else:
            cached = _GIGACHAT_TOKEN_CACHE.get(cache_key)
            if cached:
                return cached["token"]

    body = urllib.parse.urlencode({"scope": scope}).encode("utf-8")
    req = urllib.request.Request(
        GIGACHAT_OAUTH_URL,
        data=body,
        method="POST",
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "Accept": "application/json",
            "RqUID": str(uuid.uuid4()),
            "Authorization": f"Basic {auth_key}",
        },
    )
    with urllib.request.urlopen(req, context=ssl_ctx, timeout=timeout) as resp:
        data = json.loads(resp.read().decode("utf-8"))

    token = data["access_token"]
    expires_at_ms = int(data.get("expires_at") or (now_ms + 25 * 60 * 1000))
    with _TOKEN_LOCK:
        if len(_GIGACHAT_TOKEN_CACHE) >= MAX_TOKEN_CACHE_ENTRIES:
            oldest_key = min(
                _GIGACHAT_TOKEN_CACHE.items(), key=lambda kv: kv[1]["expires_at_ms"]
            )[0]
            _GIGACHAT_TOKEN_CACHE.pop(oldest_key, None)
        _GIGACHAT_TOKEN_CACHE[cache_key] = {
            "token": token,
            "expires_at_ms": expires_at_ms,
        }
    return token


def _verify_cache_get(cache_key):
    now = time.monotonic()
    with _VERIFY_CACHE_LOCK:
        expired = [k for k, v in _VERIFY_KEYS_CACHE.items() if v["expires_at"] <= now]
        for k in expired:
            _VERIFY_KEYS_CACHE.pop(k, None)
        entry = _VERIFY_KEYS_CACHE.get(cache_key)
        return dict(entry["result"]) if entry else None


def _verify_cache_set(cache_key, result: dict):
    if result.get("status") not in ("ok", "invalid"):
        return
    now = time.monotonic()
    with _VERIFY_CACHE_LOCK:
        if len(_VERIFY_KEYS_CACHE) >= MAX_VERIFY_CACHE_ENTRIES:
            oldest_key = min(
                _VERIFY_KEYS_CACHE.items(), key=lambda kv: kv[1]["expires_at"]
            )[0]
            _VERIFY_KEYS_CACHE.pop(oldest_key, None)
        _VERIFY_KEYS_CACHE[cache_key] = {
            "result": dict(result),
            "expires_at": now + VERIFY_CACHE_TTL_SEC,
        }


def _extract_provider_error(raw_bytes: bytes, fallback: str) -> str:
    try:
        parsed = json.loads(raw_bytes.decode("utf-8", "replace"))
        if isinstance(parsed, dict):
            msg = parsed.get("error_message") or parsed.get("message") or parsed.get("error_description")
            if isinstance(msg, str) and msg.strip():
                return msg.strip()[:180]
    except Exception:
        pass
    return fallback


def _probe_yandex_key(api_key: str, folder_id: str, source: str, force: bool = False) -> dict:
    if not api_key or _is_placeholder(api_key):
        return {
            "ok": False,
            "status": "missing",
            "source": "none",
            "error": "API-ключ Yandex SpeechKit не задан.",
        }
    try:
        _validate_header_token(api_key, "Yandex API Key")
        if folder_id:
            _validate_header_token(folder_id, "Yandex Folder ID")
    except ValueError as err:
        return {"ok": False, "status": "invalid", "source": source, "error": str(err)}

    cache_key = ("yandex", _hash_secret(api_key), folder_id)
    if not force:
        cached = _verify_cache_get(cache_key)
        if cached:
            cached["source"] = source
            return cached

    params = {
        "topic": "general",
        "lang": "ru-RU",
        "format": "lpcm",
        "sampleRateHertz": "16000",
    }
    if folder_id:
        params["folderId"] = folder_id

    req = urllib.request.Request(
        f"{YANDEX_STT_URL}?{urllib.parse.urlencode(params)}",
        data=b"\x00" * 8000,
        method="POST",
        headers={
            "Authorization": f"Api-Key {api_key}",
            "Content-Type": "application/octet-stream",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            resp.read()
            result = {"ok": True, "status": "ok", "source": source}
    except urllib.error.HTTPError as err:
        body = err.read()
        detail = _extract_provider_error(body, f"HTTP {err.code}")
        if err.code in (400, 401, 403):
            result = {
                "ok": False,
                "status": "invalid",
                "source": source,
                "error": f"Yandex SpeechKit ({err.code}): {detail}",
            }
        else:
            result = {
                "ok": False,
                "status": "network_error",
                "source": source,
                "error": f"Временная ошибка Yandex SpeechKit (HTTP {err.code}).",
            }
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        result = {
            "ok": False,
            "status": "network_error",
            "source": source,
            "error": f"Нет связи с Yandex SpeechKit: {err}",
        }

    _verify_cache_set(cache_key, result)
    return result


def _probe_gigachat_key(
    auth_key: str, scope: str, model: str, ssl_ctx: ssl.SSLContext, source: str, force: bool = False
) -> dict:
    if not auth_key or _is_placeholder(auth_key):
        return {
            "ok": False,
            "status": "missing",
            "source": "none",
            "model": model,
            "error": "Ключ авторизации Сбер GigaChat не задан.",
        }
    try:
        _validate_header_token(auth_key, "GigaChat Auth Key")
        _validate_header_token(scope, "GigaChat Scope")
    except ValueError as err:
        return {"ok": False, "status": "invalid", "source": source, "model": model, "error": str(err)}

    cache_key = ("gigachat", _hash_secret(auth_key), scope)
    if not force:
        cached = _verify_cache_get(cache_key)
        if cached:
            cached["source"] = source
            cached["model"] = model
            return cached

    try:
        _get_gigachat_token(auth_key, scope, ssl_ctx, timeout=10, force_refresh=force)
        result = {"ok": True, "status": "ok", "source": source, "model": model}
    except urllib.error.HTTPError as err:
        body = err.read()
        detail = _extract_provider_error(body, f"HTTP {err.code}")
        if err.code in (400, 401, 403):
            result = {
                "ok": False,
                "status": "invalid",
                "source": source,
                "model": model,
                "error": f"Сбер GigaChat ({err.code}): {detail}",
            }
        else:
            result = {
                "ok": False,
                "status": "network_error",
                "source": source,
                "model": model,
                "error": f"Временная ошибка Сбер GigaChat (HTTP {err.code}).",
            }
    except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError) as err:
        result = {
            "ok": False,
            "status": "network_error",
            "source": source,
            "model": model,
            "error": f"Нет связи со Сбер GigaChat: {err}",
        }

    _verify_cache_set(cache_key, result)
    return result


def _wait_gigachat_rate_slot(auth_key: str):
    key_hash = _hash_secret(auth_key)
    with _GIGACHAT_API_LOCK:
        now = time.monotonic()
        if len(_LAST_GIGACHAT_CALL_BY_KEY) >= 128:
            cutoff = now - 60.0
            stale = [k for k, ts in _LAST_GIGACHAT_CALL_BY_KEY.items() if ts < cutoff]
            for k in stale:
                _LAST_GIGACHAT_CALL_BY_KEY.pop(k, None)
        last_ts = _LAST_GIGACHAT_CALL_BY_KEY.get(key_hash, 0.0)
        next_slot = max(now, last_ts + _MIN_GIGACHAT_GAP_SEC)
        _LAST_GIGACHAT_CALL_BY_KEY[key_hash] = next_slot
    wait_sec = next_slot - now
    if wait_sec > 0:
        time.sleep(wait_sec)


def _gigachat_request(
    auth_key: str,
    scope: str,
    make_req_fn,
    ssl_ctx: ssl.SSLContext,
    timeout: int = 45,
) -> dict:
    backoffs = (1.5, 3.0, 6.0)
    auth_retried = False

    for attempt in range(len(backoffs) + 1):
        _wait_gigachat_rate_slot(auth_key)

        token = _get_gigachat_token(auth_key, scope, ssl_ctx)
        req = make_req_fn(token)
        try:
            with urllib.request.urlopen(req, context=ssl_ctx, timeout=timeout) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except urllib.error.HTTPError as err:
            if err.code == 401 and not auth_retried:
                auth_retried = True
                with _TOKEN_LOCK:
                    _GIGACHAT_TOKEN_CACHE.pop((_hash_secret(auth_key), scope), None)
                continue
            if err.code in (429, 500, 502, 503, 504) and attempt < len(backoffs):
                retry_after = err.headers.get("Retry-After")
                try:
                    delay = (
                        max(float(retry_after), backoffs[attempt])
                        if retry_after
                        else backoffs[attempt]
                    )
                except ValueError:
                    delay = backoffs[attempt]
                time.sleep(min(delay, 10.0))
                continue
            raise
        except (urllib.error.URLError, http.client.HTTPException, TimeoutError, OSError):
            if attempt < len(backoffs):
                time.sleep(backoffs[attempt])
                continue
            raise


def _gigachat_chat(
    auth_key: str,
    scope: str,
    messages: list,
    model: str,
    ssl_ctx: ssl.SSLContext,
    attachments: list = None,
    temperature: float = 0.2,
    max_tokens: int = 1200,
) -> str:
    msgs = [dict(m) for m in messages]
    if attachments and msgs:
        msgs[-1]["attachments"] = attachments

    payload = {
        "model": model or DEFAULT_GIGACHAT_MODEL_FALLBACK,
        "messages": msgs,
        "temperature": temperature,
        "max_tokens": max_tokens,
    }
    body_bytes = json.dumps(payload, ensure_ascii=False).encode("utf-8")

    def make_req(token: str):
        return urllib.request.Request(
            f"{GIGACHAT_BASE_URL}/chat/completions",
            data=body_bytes,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "Accept": "application/json",
                "Authorization": f"Bearer {token}",
            },
        )

    res = _gigachat_request(auth_key, scope, make_req, ssl_ctx=ssl_ctx, timeout=45)
    choices = res.get("choices") or []
    if not choices or not isinstance(choices[0], dict):
        return ""
    msg = choices[0].get("message") or {}
    return str(msg.get("content") or "")


def _gigachat_upload_file(
    auth_key: str,
    scope: str,
    raw_bytes: bytes,
    filename: str,
    mime_type: str,
    ssl_ctx: ssl.SSLContext,
) -> str:
    boundary = f"----LecMorph{uuid.uuid4().hex}"
    safe_name = os.path.basename(filename or "board.jpg")
    safe_name = re.sub(r'[\r\n"\\]', "", safe_name) or "board.jpg"
    body = (
        f"--{boundary}\r\n"
        f'Content-Disposition: form-data; name="file"; filename="{safe_name}"\r\n'
        f"Content-Type: {mime_type}\r\n\r\n"
    ).encode("utf-8") + raw_bytes + (
        f"\r\n--{boundary}\r\n"
        'Content-Disposition: form-data; name="purpose"\r\n\r\n'
        "general\r\n"
        f"--{boundary}--\r\n"
    ).encode("utf-8")

    def make_req(token: str):
        return urllib.request.Request(
            f"{GIGACHAT_BASE_URL}/files",
            data=body,
            method="POST",
            headers={
                "Content-Type": f"multipart/form-data; boundary={boundary}",
                "Accept": "application/json",
                "Authorization": f"Bearer {token}",
            },
        )

    res = _gigachat_request(auth_key, scope, make_req, ssl_ctx=ssl_ctx, timeout=30)
    return res["id"]


class LecMorphHTTPServer(ThreadingHTTPServer):
    allow_reuse_address = os.name != "nt"
    daemon_threads = True

    def process_request(self, request, client_address):
        try:
            request.settimeout(30)
        except OSError:
            pass
        super().process_request(request, client_address)


class LecMorphHandler(BaseHTTPRequestHandler):

    def log_message(self, format, *args):
        try:
            super().log_message(format, *args)
        except OSError:
            pass

    def _get_allowed_cors_origin(self) -> str:
        origin = _clean_str(self.headers.get("Origin"))
        if not origin:
            return ""
        try:
            parsed = urllib.parse.urlparse(origin)
        except ValueError:
            return ""
        if parsed.scheme not in ("http", "https"):
            return ""
        cfg = _get_server_config()
        if origin.rstrip("/").lower() in cfg.get("ALLOWED_ORIGINS", ()):
            return origin
        origin_host = (parsed.hostname or "").lower()
        raw_host = _clean_str(self.headers.get("Host"))
        try:
            req_host = (urllib.parse.urlparse(f"//{raw_host}").hostname or "").lower()
        except ValueError:
            req_host = ""
        if origin_host in ("localhost", "127.0.0.1", "::1") or (
            req_host and origin_host == req_host
        ):
            return origin
        return ""

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0")
        self.send_header("Pragma", "no-cache")
        self.send_header("Expires", "0")
        self.send_header("X-Content-Type-Options", "nosniff")
        allowed_origin = self._get_allowed_cors_origin()
        if allowed_origin:
            self.send_header("Access-Control-Allow-Origin", allowed_origin)
            self.send_header("Vary", "Origin, Access-Control-Request-Private-Network")
            self.send_header(
                "Access-Control-Allow-Headers",
                "Content-Type, Authorization, X-Yandex-Api-Key, X-Yandex-Folder-Id, X-LecMorph-Guest, X-File-Name",
            )
            self.send_header("Access-Control-Allow-Methods", "GET, HEAD, POST, DELETE, OPTIONS")
            if _clean_str(self.headers.get("Access-Control-Request-Private-Network")).lower() == "true":
                self.send_header("Access-Control-Allow-Private-Network", "true")
        super().end_headers()

    def _send_json(self, status_code: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def _serve_static(self, parsed_path: str, head_only: bool = False):
        if parsed_path == "/favicon.ico":
            self.send_response(204)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        entry = STATIC_FILES.get(parsed_path)
        if not entry:
            if head_only:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                self._send_json(404, {"error_message": "Not found"})
            return
        filename, content_type = entry
        full_path = os.path.join(ROOT_DIR, filename)
        try:
            with open(full_path, "rb") as fh:
                data = fh.read()
        except OSError:
            if head_only:
                self.send_response(404)
                self.send_header("Content-Length", "0")
                self.end_headers()
            else:
                self._send_json(404, {"error_message": "Static asset missing"})
            return
        self.send_response(200)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if not head_only:
            self.wfile.write(data)

    def _read_json_body(self, allow_empty: bool = False) -> dict:
        try:
            length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            raise ValueError("Invalid Content-Length header")
        if length == 0 and allow_empty:
            return {}
        if length <= 0 or length > MAX_JSON_BYTES:
            raise ValueError("Payload is empty or exceeds size limit")
        raw = self.rfile.read(length)
        if allow_empty and not raw.strip():
            return {}
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON object expected")
        return data

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/"):
            self.send_response(405)
            self.send_header("Content-Length", "0")
            self.end_headers()
            return
        self._serve_static(parsed.path, head_only=True)

    def _get_client_ip(self) -> str:
        raw_ip = (self.client_address[0] if self.client_address else "") or "unknown"
        if str(os.environ.get("TRUST_PROXY") or "").strip().lower() in ("1", "true", "yes"):
            xff = (self.headers.get("X-Forwarded-For") or "").split(",")[0].strip()
            if xff:
                return xff[:64]
        return raw_ip[:64]

    def _check_api_rate_limit(self) -> bool:
        ip = self._get_client_ip()
        now = time.monotonic()
        cutoff = now - _API_RATE_LIMIT_WINDOW_SEC
        with _API_RATE_LIMIT_LOCK:
            bucket = _API_RATE_LIMIT_BUCKETS.get(ip)
            if bucket is None:
                bucket = []
                _API_RATE_LIMIT_BUCKETS[ip] = bucket
            bucket[:] = [ts for ts in bucket if ts > cutoff]
            if len(bucket) >= _API_RATE_LIMIT_MAX_REQ:
                return False
            bucket.append(now)
            if len(_API_RATE_LIMIT_BUCKETS) > 1024:
                for k in list(_API_RATE_LIMIT_BUCKETS.keys()):
                    if not _API_RATE_LIMIT_BUCKETS[k] or _API_RATE_LIMIT_BUCKETS[k][-1] <= cutoff:
                        _API_RATE_LIMIT_BUCKETS.pop(k, None)
        return True

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/") and not parsed.path.startswith("/api/video/jobs/") and not self._check_api_rate_limit():
            self._send_json(429, {"error_message": "Слишком много запросов. Повторите через минуту."})
            return
        if parsed.path == "/api/health":
            cfg = _get_server_config()
            allow_shared = bool(cfg.get("ALLOW_SHARED_SERVER_KEYS"))
            shared_yandex = bool(allow_shared and cfg["YANDEX_API_KEY"])
            shared_folder = bool(allow_shared and cfg["YANDEX_FOLDER_ID"])
            shared_giga = bool(allow_shared and cfg["GIGACHAT_AUTH_KEY"])
            media_caps = _get_media_capabilities()
            self._send_json(
                200,
                {
                    "status": "ok",
                    "service": "lecmorph-server",
                    "db": "sqlite",
                    "keys_storage": "sqlite",
                    "allow_shared_keys": allow_shared,
                    "yandex_proxy": "/api/yandex/stt",
                    "gigachat_proxy": "/api/gigachat/*",
                    "gigachat_model": cfg["GIGACHAT_MODEL"],
                    "keys_file_loaded": cfg["KEYS_FILE_EXISTS"],
                    "yandex_api_key_configured": shared_yandex,
                    "yandex_folder_configured": shared_folder,
                    "yandex_configured": shared_yandex,
                    "yandex_source": cfg["YANDEX_SOURCE"] if shared_yandex else "none",
                    "gigachat_configured": shared_giga,
                    "gigachat_source": cfg["GIGACHAT_SOURCE"] if shared_giga else "none",
                    "default_folder_configured": shared_folder,
                    "default_gigachat_configured": shared_giga,
                    "ffmpeg_available": media_caps["ffmpeg_available"],
                    "yt_dlp_available": media_caps["yt_dlp_available"],
                    "video_url_supported": media_caps["video_url_supported"],
                    "video_file_server_supported": media_caps["video_file_server_supported"],
                },
            )
            return
        if parsed.path.startswith("/api/video/jobs/"):
            job_id = parsed.path.split("/api/video/jobs/", 1)[1].strip("/")
            self._handle_video_job_get(job_id, parsed.query)
            return
        if parsed.path == "/api/keys":
            self._handle_keys_get()
            return
        if parsed.path == "/api/auth/me":
            self._handle_auth_me()
            return
        if parsed.path == "/api/lessons":
            self._handle_lessons_list()
            return
        if parsed.path.startswith("/api/lessons/"):
            lesson_id = parsed.path.split("/api/lessons/", 1)[1].strip("/")
            self._handle_lesson_get(lesson_id)
            return
        self._serve_static(parsed.path, head_only=False)

    def do_POST(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/") and not self._check_api_rate_limit():
            self._send_json(429, {"error_message": "Слишком много запросов. Повторите через минуту."})
            return
        if parsed.path == "/api/yandex/stt":
            self._handle_yandex_stt(parsed.query)
        elif parsed.path == "/api/keys":
            self._handle_keys_save()
        elif parsed.path == "/api/verify-keys":
            self._handle_verify_keys()
        elif parsed.path == "/api/gigachat/process-segment":
            self._handle_gigachat_process_segment()
        elif parsed.path == "/api/gigachat/analyze-lesson":
            self._handle_gigachat_analyze_lesson()
        elif parsed.path == "/api/gigachat/generate-title":
            self._handle_gigachat_generate_title()
        elif parsed.path == "/api/gigachat/board-ocr":
            self._handle_gigachat_board_ocr()
        elif parsed.path == "/api/auth/register":
            self._handle_auth_register()
        elif parsed.path == "/api/auth/login":
            self._handle_auth_login()
        elif parsed.path == "/api/auth/logout":
            self._handle_auth_logout()
        elif parsed.path == "/api/lessons":
            self._handle_lesson_save()
        elif parsed.path == "/api/video/jobs":
            self._handle_video_job_create()
        elif parsed.path == "/api/video/upload":
            self._handle_video_upload()
        else:
            self._send_json(404, {"error_message": f"Unknown endpoint: {parsed.path}"})

    def do_DELETE(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path.startswith("/api/") and not parsed.path.startswith("/api/video/jobs/") and not self._check_api_rate_limit():
            self._send_json(429, {"error_message": "Слишком много запросов. Повторите через минуту."})
            return
        if parsed.path == "/api/keys":
            self._handle_keys_delete(parsed.query)
            return
        if parsed.path.startswith("/api/lessons/"):
            lesson_id = parsed.path.split("/api/lessons/", 1)[1].strip("/")
            self._handle_lesson_delete(lesson_id)
            return
        if parsed.path.startswith("/api/video/jobs/"):
            job_id = parsed.path.split("/api/video/jobs/", 1)[1].strip("/")
            self._handle_video_job_cancel(job_id)
            return
        self._send_json(404, {"error_message": f"Unknown endpoint: {parsed.path}"})

    def _get_auth_token(self) -> str:
        auth = (self.headers.get("Authorization") or "").strip()
        if auth.lower().startswith("bearer "):
            return auth[7:].strip()
        return ""

    def _get_guest_id(self) -> str:
        raw = _clean_str(self.headers.get("X-LecMorph-Guest"))
        cleaned = re.sub(r"[^a-zA-Z0-9_-]", "", raw)[:64]
        return cleaned or "default"

    def _is_claimable_guest_id(self, guest_id: str) -> bool:
        return bool(guest_id) and guest_id != "default" and len(guest_id) >= 16

    def _resolve_key_owner(self):
        token = self._get_auth_token()
        if token:
            user = self._resolve_session_user()
            if not user:
                raise PermissionError("Сессия истекла. Войдите в аккаунт снова.")
            return f"user:{user['id']}"
        guest_id = self._get_guest_id()
        if self._is_claimable_guest_id(guest_id):
            return f"guest:{guest_id}"
        return None

    def _resolve_session_user(self):
        token = self._get_auth_token()
        if not token:
            return None
        with _DB_LOCK:
            conn = _db_connect()
            try:
                row = conn.execute(
                    """
                    SELECT s.created_at AS session_created_at, u.id, u.name, u.user_group, u.email, u.accepted_privacy_at, u.accepted_terms_at
                    FROM sessions s
                    JOIN users u ON u.id = s.user_id
                    WHERE s.token = ?
                    """,
                    (token,),
                ).fetchone()
                if not row:
                    return None
                try:
                    created_dt = datetime.fromisoformat(row["session_created_at"])
                    if created_dt.tzinfo is None:
                        created_dt = created_dt.replace(tzinfo=timezone.utc)
                    if datetime.now(timezone.utc) - created_dt > timedelta(days=SESSION_TTL_DAYS):
                        conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                        conn.commit()
                        return None
                except (ValueError, TypeError):
                    pass
                return {
                    "id": row["id"],
                    "name": row["name"],
                    "group": row["user_group"],
                    "email": row["email"],
                    "acceptedPolicyAt": row["accepted_privacy_at"],
                    "acceptedTermsAt": row["accepted_terms_at"],
                }
            finally:
                conn.close()

    def _check_login_rate_limit(self, email: str = "") -> bool:
        client_ip = self._get_client_ip()
        bucket = (client_ip, email.lower())
        now = time.monotonic()
        with _LOGIN_LIMIT_LOCK:
            if len(_LOGIN_FAILURES) > 1024:
                for k in list(_LOGIN_FAILURES.keys()):
                    if not _LOGIN_FAILURES[k] or now - _LOGIN_FAILURES[k][-1] >= 300.0:
                        _LOGIN_FAILURES.pop(k, None)
            attempts = [ts for ts in _LOGIN_FAILURES.get(bucket, []) if now - ts < 300.0]
            if attempts:
                _LOGIN_FAILURES[bucket] = attempts
            else:
                _LOGIN_FAILURES.pop(bucket, None)
            return len(attempts) < 10

    def _record_login_failure(self, email: str = ""):
        client_ip = self._get_client_ip()
        bucket = (client_ip, email.lower())
        now = time.monotonic()
        with _LOGIN_LIMIT_LOCK:
            attempts = [ts for ts in _LOGIN_FAILURES.get(bucket, []) if now - ts < 300.0]
            attempts.append(now)
            _LOGIN_FAILURES[bucket] = attempts

    def _clear_login_failures(self, email: str = ""):
        client_ip = self._get_client_ip()
        bucket = (client_ip, email.lower())
        with _LOGIN_LIMIT_LOCK:
            _LOGIN_FAILURES.pop(bucket, None)

    def _resolve_owner_key(self) -> str:
        user = self._resolve_session_user()
        if user:
            return f"user:{user['id']}"
        return f"guest:{self._get_guest_id()}"

    def _handle_auth_me(self):
        user = self._resolve_session_user()
        if not user:
            self._send_json(401, {"error_message": "Not authenticated"})
            return
        self._send_json(200, {"user": user})

    def _handle_auth_register(self):
        try:
            payload = self._read_json_body()
            name = _clean_str(payload.get("name"))[:80]
            group = _clean_str(payload.get("group"))[:40]
            email = _clean_str(payload.get("email")).lower()[:120]
            password = payload.get("password") if isinstance(payload.get("password"), str) else ""
            accepted_privacy = bool(payload.get("acceptedPrivacy"))
            accepted_terms = bool(payload.get("acceptedTerms"))

            if not name or not email or len(password) < 4:
                self._send_json(400, {"error_message": "Заполните имя, логин/почту и пароль (от 4 символов)."})
                return
            if not accepted_privacy or not accepted_terms:
                self._send_json(400, {"error_message": "Необходимо принять Политику конфиденциальности и Пользовательское соглашение."})
                return

            now = _utc_now_iso()
            salt = secrets.token_hex(16)
            pwd_hash = _hash_password(password, salt)
            token = secrets.token_hex(24)
            guest_id = self._get_guest_id()
            guest_key = f"guest:{guest_id}"

            with _DB_LOCK:
                conn = _db_connect()
                try:
                    existing = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
                    if existing:
                        self._send_json(409, {"error_message": "Такой логин уже зарегистрирован."})
                        return
                    cur = conn.execute(
                        """
                        INSERT INTO users (name, user_group, email, password_salt, password_hash, accepted_privacy_at, accepted_terms_at, created_at)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (name, group, email, salt, pwd_hash, now, now, now),
                    )
                    user_id = cur.lastrowid
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
                        (token, user_id, now),
                    )
                    if self._is_claimable_guest_id(guest_id):
                        conn.execute(
                            "UPDATE lessons SET owner_key = ? WHERE owner_key = ?",
                            (f"user:{user_id}", guest_key),
                        )
                        _migrate_guest_keys_in_tx(conn, guest_key, f"user:{user_id}")
                    conn.commit()
                finally:
                    conn.close()

            self._send_json(
                200,
                {
                    "token": token,
                    "user": {
                        "id": user_id,
                        "name": name,
                        "group": group,
                        "email": email,
                        "acceptedPolicyAt": now,
                        "acceptedTermsAt": now,
                    },
                },
            )
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})

    def _handle_auth_login(self):
        try:
            payload = self._read_json_body()
            email = _clean_str(payload.get("email")).lower()
            password = payload.get("password") if isinstance(payload.get("password"), str) else ""
            if not email or not password:
                self._send_json(400, {"error_message": "Введите логин и пароль."})
                return
            if not self._check_login_rate_limit(email):
                self._send_json(429, {"error_message": "Слишком много попыток входа. Повторите через 5 минут."})
                return

            now = _utc_now_iso()
            token = secrets.token_hex(24)
            guest_id = self._get_guest_id()
            guest_key = f"guest:{guest_id}"

            with _DB_LOCK:
                conn = _db_connect()
                try:
                    row = conn.execute(
                        """
                        SELECT id, name, user_group, email, password_salt, password_hash, accepted_privacy_at, accepted_terms_at
                        FROM users WHERE email = ?
                        """,
                        (email,),
                    ).fetchone()
                    if not row or not secrets.compare_digest(
                        _hash_password(password, row["password_salt"]), row["password_hash"]
                    ):
                        self._record_login_failure(email)
                        self._send_json(401, {"error_message": "Неверный логин или пароль."})
                        return
                    conn.execute(
                        "INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)",
                        (token, row["id"], now),
                    )
                    if self._is_claimable_guest_id(guest_id):
                        conn.execute(
                            "UPDATE lessons SET owner_key = ? WHERE owner_key = ?",
                            (f"user:{row['id']}", guest_key),
                        )
                        _migrate_guest_keys_in_tx(conn, guest_key, f"user:{row['id']}")
                    conn.commit()
                    user = {
                        "id": row["id"],
                        "name": row["name"],
                        "group": row["user_group"],
                        "email": row["email"],
                        "acceptedPolicyAt": row["accepted_privacy_at"],
                        "acceptedTermsAt": row["accepted_terms_at"],
                    }
                finally:
                    conn.close()

            self._clear_login_failures(email)
            self._send_json(200, {"token": token, "user": user})
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})

    def _handle_auth_logout(self):
        token = self._get_auth_token()
        if token:
            with _DB_LOCK:
                conn = _db_connect()
                try:
                    conn.execute("DELETE FROM sessions WHERE token = ?", (token,))
                    conn.commit()
                finally:
                    conn.close()
        self._send_json(200, {"status": "ok"})

    def _handle_lessons_list(self):
        owner_key = self._resolve_owner_key()
        with _DB_LOCK:
            conn = _db_connect()
            try:
                rows = conn.execute(
                    """
                    SELECT id, title, topic_hint, duration_sec, total_words, total_photos, total_radar_hits, created_at, updated_at
                    FROM lessons
                    WHERE owner_key = ?
                    ORDER BY updated_at DESC, id DESC
                    LIMIT 100
                    """,
                    (owner_key,),
                ).fetchall()
                items = [
                    {
                        "id": r["id"],
                        "title": r["title"],
                        "topicHint": r["topic_hint"],
                        "durationSec": r["duration_sec"],
                        "totalWords": r["total_words"],
                        "totalPhotos": r["total_photos"],
                        "totalRadarHits": r["total_radar_hits"],
                        "createdAt": r["created_at"],
                        "updatedAt": r["updated_at"],
                    }
                    for r in rows
                ]
            finally:
                conn.close()
        self._send_json(200, {"lessons": items})

    def _handle_lesson_get(self, lesson_id_str: str):
        try:
            lesson_id = int(lesson_id_str)
        except ValueError:
            self._send_json(400, {"error_message": "Invalid lesson id"})
            return
        owner_key = self._resolve_owner_key()
        with _DB_LOCK:
            conn = _db_connect()
            try:
                r = conn.execute(
                    "SELECT * FROM lessons WHERE id = ? AND owner_key = ?",
                    (lesson_id, owner_key),
                ).fetchone()
                if not r:
                    self._send_json(404, {"error_message": "Lesson not found"})
                    return
                try:
                    segments = json.loads(r["segments_json"] or "[]")
                    if not isinstance(segments, list):
                        segments = []
                except (ValueError, TypeError):
                    segments = []
                try:
                    cheatsheet = json.loads(r["cheatsheet_json"] or "[]")
                    if not isinstance(cheatsheet, list):
                        cheatsheet = []
                except (ValueError, TypeError):
                    cheatsheet = []
                try:
                    summary = json.loads(r["summary_json"] or "{}")
                    if not isinstance(summary, dict):
                        summary = {}
                except (ValueError, TypeError):
                    summary = {}

                lesson = {
                    "id": r["id"],
                    "title": r["title"],
                    "topicHint": r["topic_hint"],
                    "durationSec": r["duration_sec"],
                    "totalWords": r["total_words"],
                    "totalPhotos": r["total_photos"],
                    "totalRadarHits": r["total_radar_hits"],
                    "segments": segments,
                    "cheatsheet": cheatsheet,
                    "summary": summary,
                    "createdAt": r["created_at"],
                    "updatedAt": r["updated_at"],
                }
            finally:
                conn.close()
        self._send_json(200, {"lesson": lesson})

    def _handle_lesson_save(self):
        try:
            payload = self._read_json_body()
            owner_key = self._resolve_owner_key()
            now = _utc_now_iso()
            lesson_id = payload.get("id")
            if lesson_id is not None and lesson_id != "":
                lesson_id = int(lesson_id)
            else:
                lesson_id = None
            title = (_clean_str(payload.get("title")) or "Новый урок")[:120]
            topic_hint = _clean_str(payload.get("topicHint"))[:200]
            duration_sec = max(0, int(payload.get("durationSec") or 0))
            total_words = max(0, int(payload.get("totalWords") or 0))
            total_photos = max(0, int(payload.get("totalPhotos") or 0))
            total_radar_hits = max(0, int(payload.get("totalRadarHits") or 0))
            segments_val = payload.get("segments")
            cheatsheet_val = payload.get("cheatsheet")
            summary_val = payload.get("summary")
            if segments_val is not None and not isinstance(segments_val, list):
                raise ValueError("segments must be a list")
            if cheatsheet_val is not None and not isinstance(cheatsheet_val, list):
                raise ValueError("cheatsheet must be a list")
            if summary_val is not None and not isinstance(summary_val, dict):
                raise ValueError("summary must be an object")
            segments_json = json.dumps(segments_val or [], ensure_ascii=False)
            cheatsheet_json = json.dumps(cheatsheet_val or [], ensure_ascii=False)
            summary_json = json.dumps(summary_val or {}, ensure_ascii=False)

            with _DB_LOCK:
                conn = _db_connect()
                try:
                    if lesson_id:
                        cur = conn.execute(
                            """
                            UPDATE lessons
                            SET title = ?, topic_hint = ?, duration_sec = ?, total_words = ?, total_photos = ?, total_radar_hits = ?,
                                segments_json = ?, cheatsheet_json = ?, summary_json = ?, updated_at = ?
                            WHERE id = ? AND owner_key = ?
                            """,
                            (
                                title,
                                topic_hint,
                                duration_sec,
                                total_words,
                                total_photos,
                                total_radar_hits,
                                segments_json,
                                cheatsheet_json,
                                summary_json,
                                now,
                                lesson_id,
                                owner_key,
                            ),
                        )
                        if cur.rowcount == 0:
                            lesson_id = None
                    if not lesson_id:
                        cur = conn.execute(
                            """
                            INSERT INTO lessons (
                                owner_key, title, topic_hint, duration_sec, total_words, total_photos, total_radar_hits,
                                segments_json, cheatsheet_json, summary_json, created_at, updated_at
                            )
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                owner_key,
                                title,
                                topic_hint,
                                duration_sec,
                                total_words,
                                total_photos,
                                total_radar_hits,
                                segments_json,
                                cheatsheet_json,
                                summary_json,
                                now,
                                now,
                            ),
                        )
                        lesson_id = cur.lastrowid
                    conn.commit()
                finally:
                    conn.close()

            self._send_json(200, {"id": int(lesson_id), "title": title, "updatedAt": now})
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})

    def _handle_lesson_delete(self, lesson_id_str: str):
        try:
            lesson_id = int(lesson_id_str)
        except ValueError:
            self._send_json(400, {"error_message": "Invalid lesson id"})
            return
        owner_key = self._resolve_owner_key()
        with _DB_LOCK:
            conn = _db_connect()
            try:
                conn.execute(
                    "DELETE FROM lessons WHERE id = ? AND owner_key = ?",
                    (lesson_id, owner_key),
                )
                conn.commit()
            finally:
                conn.close()
        self._send_json(200, {"status": "ok"})

    def _handle_keys_get(self):
        try:
            owner_key = self._resolve_key_owner()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        cfg = _get_server_config()
        db_keys = _get_db_api_keys(owner_key) if owner_key else {}
        self._send_json(200, _format_masked_keys_response(db_keys, cfg))

    def _handle_keys_save(self):
        try:
            owner_key = self._resolve_key_owner()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        if not owner_key:
            self._send_json(
                400,
                {"error_message": "Не удалось определить пользователя (отсутствует X-LecMorph-Guest или сессия)."},
            )
            return

        try:
            payload = self._read_json_body()
        except ValueError as err:
            self._send_json(400, {"error_message": str(err)})
            return

        cfg = _get_server_config()
        existing = _get_db_api_keys(owner_key)

        new_y_key = existing.get("yandex_api_key", "")
        new_y_folder = existing.get("yandex_folder_id", "")
        new_g_key = existing.get("gigachat_auth_key", "")
        new_g_scope = existing.get("gigachat_scope", DEFAULT_GIGACHAT_SCOPE_FALLBACK) or DEFAULT_GIGACHAT_SCOPE_FALLBACK

        yandex_changed = False
        gigachat_changed = False

        if payload.get("clearYandex"):
            new_y_key = ""
            new_y_folder = ""
        else:
            if "yandexApiKey" in payload:
                raw_y = _strip_auth_prefix(_clean_str(payload.get("yandexApiKey")), "Api-Key ")
                if raw_y:
                    if _is_placeholder(raw_y):
                        self._send_json(400, {"error_message": "Yandex API Key: вставьте настоящий ключ, а не пример."})
                        return
                    try:
                        _validate_header_token(raw_y, "Yandex API Key")
                    except ValueError as err:
                        self._send_json(400, {"error_message": str(err)})
                        return
                    new_y_key = raw_y
                    yandex_changed = True
            if "yandexFolderId" in payload:
                raw_f = _clean_str(payload.get("yandexFolderId"))
                if raw_f and _is_placeholder(raw_f):
                    self._send_json(400, {"error_message": "Yandex Folder ID: вставьте настоящий ID или оставьте поле пустым."})
                    return
                if raw_f:
                    try:
                        _validate_header_token(raw_f, "Yandex Folder ID")
                    except ValueError as err:
                        self._send_json(400, {"error_message": str(err)})
                        return
                if raw_f != new_y_folder:
                    new_y_folder = raw_f
                    yandex_changed = True

        if payload.get("clearGigaChat"):
            new_g_key = ""
            new_g_scope = DEFAULT_GIGACHAT_SCOPE_FALLBACK
        else:
            if "gigachatAuthKey" in payload:
                raw_g = _strip_auth_prefix(_clean_str(payload.get("gigachatAuthKey")), "Basic ")
                if raw_g:
                    if _is_placeholder(raw_g):
                        self._send_json(400, {"error_message": "GigaChat Authorization Key: вставьте настоящий ключ, а не пример."})
                        return
                    try:
                        _validate_header_token(raw_g, "GigaChat Auth Key")
                    except ValueError as err:
                        self._send_json(400, {"error_message": str(err)})
                        return
                    new_g_key = raw_g
                    gigachat_changed = True
            if "gigachatScope" in payload:
                raw_s = _clean_str(payload.get("gigachatScope")) or DEFAULT_GIGACHAT_SCOPE_FALLBACK
                try:
                    _validate_header_token(raw_s, "GigaChat Scope")
                except ValueError as err:
                    self._send_json(400, {"error_message": str(err)})
                    return
                if raw_s != new_g_scope:
                    new_g_scope = raw_s
                    gigachat_changed = True

        should_verify = bool(payload.get("verify", True))
        verification = {}
        if should_verify:
            ssl_ctx = _build_sber_ssl_context(cfg)
            model = cfg["GIGACHAT_MODEL"]
            probe_y = yandex_changed and bool(new_y_key)
            probe_g = gigachat_changed and bool(new_g_key)
            if probe_y or probe_g:
                with ThreadPoolExecutor(max_workers=2) as pool:
                    f_y = pool.submit(_probe_yandex_key, new_y_key, new_y_folder, "db", True) if probe_y else None
                    f_g = (
                        pool.submit(_probe_gigachat_key, new_g_key, new_g_scope, model, ssl_ctx, "db", True)
                        if probe_g
                        else None
                    )
                    if f_y:
                        verification["yandex"] = f_y.result()
                    if f_g:
                        verification["gigachat"] = f_g.result()

            if verification.get("yandex", {}).get("status") == "invalid":
                self._send_json(
                    400,
                    {
                        "error_message": verification["yandex"].get("error") or "Неверный API-ключ Yandex SpeechKit.",
                        "verification": verification,
                    },
                )
                return
            if verification.get("gigachat", {}).get("status") == "invalid":
                self._send_json(
                    400,
                    {
                        "error_message": verification["gigachat"].get("error") or "Неверный ключ Сбер GigaChat.",
                        "verification": verification,
                    },
                )
                return

        _upsert_db_api_keys(owner_key, new_y_key, new_y_folder, new_g_key, new_g_scope)
        updated_db = _get_db_api_keys(owner_key)
        resp = _format_masked_keys_response(updated_db, cfg)
        resp["verification"] = verification
        self._send_json(200, resp)

    def _handle_keys_delete(self, raw_query: str):
        try:
            owner_key = self._resolve_key_owner()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        if not owner_key:
            self._send_json(400, {"error_message": "Не удалось определить пользователя."})
            return

        query_params = urllib.parse.parse_qs(raw_query, keep_blank_values=False)
        provider = _clean_str(query_params.get("provider", [""])[0]).lower()
        existing = _get_db_api_keys(owner_key)
        if provider == "yandex":
            _upsert_db_api_keys(
                owner_key,
                "",
                "",
                existing.get("gigachat_auth_key", ""),
                existing.get("gigachat_scope", DEFAULT_GIGACHAT_SCOPE_FALLBACK),
            )
        elif provider == "gigachat":
            _upsert_db_api_keys(
                owner_key,
                existing.get("yandex_api_key", ""),
                existing.get("yandex_folder_id", ""),
                "",
                DEFAULT_GIGACHAT_SCOPE_FALLBACK,
            )
        else:
            _upsert_db_api_keys(owner_key, "", "", "", DEFAULT_GIGACHAT_SCOPE_FALLBACK)

        cfg = _get_server_config()
        updated_db = _get_db_api_keys(owner_key)
        self._send_json(200, _format_masked_keys_response(updated_db, cfg))

    def _handle_verify_keys(self):
        try:
            owner_key = self._resolve_key_owner()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        try:
            payload = self._read_json_body(allow_empty=True)
        except ValueError as err:
            self._send_json(400, {"error_message": str(err)})
            return

        cfg = _get_server_config()
        db_keys = _get_db_api_keys(owner_key) if owner_key else {}
        force = bool(payload.get("force", False))
        providers_req = payload.get("providers")
        if isinstance(providers_req, list):
            wanted = {str(p).lower() for p in providers_req}
        else:
            wanted = {"yandex", "gigachat"}

        y_key, y_folder, y_src = _resolve_yandex_creds_from_values(
            payload.get("yandexApiKey") or "",
            payload.get("yandexFolderId") or "",
            cfg,
            db_keys=db_keys,
            folder_explicit=("yandexFolderId" in payload),
        )
        g_key, g_scope, g_model, g_ssl, g_src = _resolve_gigachat_creds_from_values(
            payload.get("gigachatAuthKey") or "",
            payload.get("gigachatScope") or "",
            cfg,
            db_keys=db_keys,
            scope_explicit=("gigachatScope" in payload),
        )

        resp = {
            "keys_storage": "sqlite",
            "keys_file_loaded": cfg["KEYS_FILE_EXISTS"],
            "gigachat_model": g_model,
        }
        with ThreadPoolExecutor(max_workers=2) as pool:
            f_y = pool.submit(_probe_yandex_key, y_key, y_folder, y_src, force) if "yandex" in wanted else None
            f_g = (
                pool.submit(_probe_gigachat_key, g_key, g_scope, g_model, g_ssl, g_src, force)
                if "gigachat" in wanted
                else None
            )
            if f_y:
                resp["yandex"] = f_y.result()
            if f_g:
                resp["gigachat"] = f_g.result()

        self._send_json(200, resp)

    def _resolve_gigachat_creds(self, payload: dict):
        owner_key = self._resolve_key_owner()
        cfg = _get_server_config()
        db_keys = _get_db_api_keys(owner_key) if owner_key else {}
        auth_key, scope, model, ssl_ctx, _ = _resolve_gigachat_creds_from_values(
            payload.get("authKey") or "", payload.get("scope") or "", cfg, db_keys=db_keys
        )
        if not auth_key or _is_placeholder(auth_key):
            raise ValueError(
                "Не задан ключ авторизации Сбер GigaChat. Вставьте свой ключ в блоке GigaChat AI справа."
            )
        _validate_header_token(auth_key, "GigaChat Auth Key")
        _validate_header_token(scope, "GigaChat Scope")
        return auth_key, scope, model, ssl_ctx

    def _handle_gigachat_error(self, err: Exception):
        if isinstance(err, PermissionError):
            self._send_json(401, {"error_message": str(err)})
        elif isinstance(err, urllib.error.HTTPError):
            detail = err.read().decode("utf-8", "replace")
            self._send_json(
                err.code, {"error_message": f"GigaChat API {err.code}: {detail}"}
            )
        else:
            self._send_json(502, {"error_message": f"GigaChat error: {err}"})

    def _handle_gigachat_process_segment(self):
        try:
            payload = self._read_json_body()
            text = _clean_str(payload.get("text"))
            context = _clean_str(payload.get("context"))[:500]
            if not text:
                self._send_json(400, {"error_message": "Empty text"})
                return
            auth_key, scope, model, ssl_ctx = self._resolve_gigachat_creds(payload)

            system_prompt = (
                "Ты экспертный расшифровщик и редактор учебных конспектов (физика, математика, химия, информатика). "
                "На вход приходит сырая фраза после распознавания русской речи (Yandex SpeechKit STT).\n"
                "ГЛАВНАЯ ПРОБЛЕМА STT: распознаватель речи НЕ знает формул и часто превращает продиктованные буквы и греческие символы "
                "в слипшиеся, разорванные или похожие по звучанию русские слова (омофоны).\n\n"
                "ТВОИ ЗАДАЧИ:\n"
                "1) Прочитай фразу ВСЛУХ по-русски и проверь, не спрятана ли в ней формула, выражение или обозначение, искажённое STT.\n"
                "Типичные искажения STT (ориентируйся на звучание, а не только на точные примеры):\n"
                "- слипшиеся/разорванные формулы: 'Рожеаш' / 'Ро же аш' / 'ро жэ аш' / 'ро г аш' -> $\\rho g h$ (или $p = \\rho g h$); "
                "'эмжеаш' / 'эм же аш' -> $m g h$; 'эмвэквадрат пополам' / 'мв квадрат на два' -> $\\frac{m v^2}{2}$; "
                "'эмцэквадрат' -> $m c^2$; 'пэвэ равно нюэртэ' / 'пэ вэ равно ню эр тэ' -> $pV = \\nu R T$; "
                "'мюэн' / 'мю эн' / 'мю на эн' -> $\\mu N$; 'ашню' / 'аш ню' -> $h\\nu$; "
                "'пир квадрат' / 'пи эр квадрат' -> $\\pi r^2$; 'два пи эр' -> $2\\pi r$; 'цээмдельтатэ' -> $c m \\Delta T$.\n"
                "- буквы латиницы и греческого алфавита по-русски: "
                "а/бэ/цэ/дэ/е/эф/жэ/аш/и(ай)/ка/эль/эм/эн/о/пэ/ку/эр/эс/тэ/у/вэ/икс/игрек/зет; "
                "альфа ($\\alpha$), бета ($\\beta$), гамма ($\\gamma$), дельта ($\\Delta$), эпсилон ($\\varepsilon$), "
                "эта ($\\eta$), тета ($\\theta$), лямбда ($\\lambda$), мю ($\\mu$), ню ($\\nu$), пи ($\\pi$), ро ($\\rho$), "
                "сигма ($\\sigma$), тау ($\\tau$), фи ($\\varphi$), омега ($\\omega$).\n"
                "- классические формулы: 'эф равно эм а' / 'ф равно ма' -> $F = m a$; 'и равно у на эр' / 'ай равно у делить на эр' -> $I = \\frac{U}{R}$; "
                "'эф трения равно мю эн' -> $F_{\\text{тр}} = \\mu N$; 'тэ равно два пи корень из эль на жэ' -> $T = 2\\pi\\sqrt{\\frac{l}{g}}$; "
                "'а равно эф эс косинус альфа' -> $A = F s \\cos\\alpha$; 'дискриминант бэ квадрат минус четыре а цэ' -> $D = b^2 - 4ac$; "
                "'аш два о' -> $\\mathrm{H_2O}$; 'аш два эс о четыре' -> $\\mathrm{H_2SO_4}$.\n"
                "- короткие фразы (даже 1–3 слова вроде 'Рожеаш' или 'Ро же аш' без слова 'равно'): если по звучанию это формула, "
                "ОБЯЗАТЕЛЬНО переведи её в LaTeX в formatted_text и добавь в массив formulas (можно указать полное известное уравнение в note/latex).\n"
                "2) В formatted_text: исправь пунктуацию и явные ошибки STT, все формулы/переменные/единицы оберни в KaTeX-совместимый LaTeX `$...$`. "
                "НЕ используй `\\ce{...}` (для химии пиши `\\mathrm{...}`). Знак процента внутри LaTeX пиши как `\\%`. "
                "Если в фразе обычная речь без формул ('откройте тетради', 'всем привет') — оставь смысл как есть и верни `formulas: []`, ничего не выдумывай.\n"
                "3) В массиве formulas перечисли найденные формулы: объекты `{title, latex, note, calc}`, где `latex` — чистый LaTeX БЕЗ внешних знаков `$`.\n"
                + CALC_SPEC_PROMPT_RULES
                + "\n4) `is_exam_accent: true` — если учитель акцентирует важность, говорит про контрольную, проверочную, экзамен, зачёт или просит запомнить/записать.\n\n"
                "ПРИМЕРЫ:\n"
                "Вход: \"Рожеаш\"\n"
                'Выход: {"formatted_text": "$\\\\rho g h$", "formulas": [{"title": "Гидростатическое давление", "latex": "p = \\\\rho g h", "note": "$\\\\rho$ — плотность, $g$ — ускорение свободного падения, $h$ — глубина", "calc": {"target": "p", "target_name": "Гидростатическое давление", "target_unit": "Па", "expr": "rho * g * h", "vars": [{"id": "rho", "symbol": "\\\\rho", "name": "Плотность", "unit": "кг/м³", "default": 1000, "min": 100, "max": 14000, "step": 50}, {"id": "g", "symbol": "g", "name": "Ускорение св. падения", "unit": "м/с²", "default": 9.81, "min": 1, "max": 25, "step": 0.01}, {"id": "h", "symbol": "h", "name": "Глубина", "unit": "м", "default": 5, "min": 0.1, "max": 50, "step": 0.1}], "plot_var": "h"}}], "is_exam_accent": false}\n'
                "Вход: \"Запишите, это будет на контрольной: работа равна эф эс косинус альфа\"\n"
                'Выход: {"formatted_text": "Запишите, это будет на контрольной: $A = F s \\\\cos\\\\alpha$.", "formulas": [{"title": "Механическая работа", "latex": "A = F s \\\\cos\\\\alpha", "note": "Работа постоянной силы под углом $\\\\alpha$ к перемещению", "calc": {"target": "A", "target_name": "Механическая работа", "target_unit": "Дж", "expr": "F * s * cosd(alpha)", "vars": [{"id": "F", "symbol": "F", "name": "Сила", "unit": "Н", "default": 20, "min": 0, "max": 200, "step": 1}, {"id": "s", "symbol": "s", "name": "Перемещение", "unit": "м", "default": 5, "min": 0, "max": 50, "step": 0.5}, {"id": "alpha", "symbol": "\\\\alpha", "name": "Угол", "unit": "°", "default": 30, "min": 0, "max": 180, "step": 1}], "plot_var": "alpha"}}], "is_exam_accent": true}\n'
                "Вход: \"Откройте учебник на странице сорок два\"\n"
                'Выход: {"formatted_text": "Откройте учебник на странице 42.", "formulas": [], "is_exam_accent": false}\n\n'
                "Верни ТОЛЬКО валидный JSON без markdown-обёрток (в JSON-строках все бэкслэши LaTeX удваивай: \\\\frac, \\\\rho, \\\\cdot)."
            )

            user_msg = f"Контекст предыдущих фраз урока: {context}\n\nТекущая фраза STT:\n{text}" if context else text

            raw = _gigachat_chat(
                auth_key,
                scope,
                [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_msg},
                ],
                model=model,
                ssl_ctx=ssl_ctx,
                temperature=0.1,
                max_tokens=1300,
            )
            parsed = _parse_json_loose(raw)
            formatted_text = _normalize_math_text(parsed.get("formatted_text") or "").strip() or text
            formulas = _normalize_formulas_list(parsed.get("formulas"))
            is_exam_accent = bool(parsed.get("is_exam_accent", False))

            self._send_json(
                200,
                {
                    "formatted_text": formatted_text,
                    "formulas": formulas,
                    "is_exam_accent": is_exam_accent,
                },
            )
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})
        except Exception as err:
            self._handle_gigachat_error(err)

    def _handle_gigachat_analyze_lesson(self):
        try:
            payload = self._read_json_body()
            transcript = _clean_str(payload.get("transcript"))
            topic_hint = _clean_str(payload.get("topicHint"))
            if not transcript and not topic_hint:
                self._send_json(400, {"error_message": "Empty transcript and topicHint"})
                return
            auth_key, scope, model, ssl_ctx = self._resolve_gigachat_creds(payload)

            system_prompt = (
                "Ты интеллектуальный конспектолог и преподаватель физики/математики LecMorph на базе GigaChat. "
                "Твоя задача — составить качественную шпаргалку из 5–6 ключевых формул по теме урока и структурированный мини-конспект.\n"
                "ПРАВИЛА:\n"
                "1) Учитывай, что в тексте урока могут быть искажения распознавания речи (STT): слипшиеся или фонетические формулы ('Рожеаш' -> $p = \\rho g h$, 'эмжеаш' -> $E_{\\text{п}} = mgh$, 'пэвэ нюэртэ' -> $pV = \\nu R T$ и т.п.) — обязательно расшифруй их в нормальный LaTeX и включи в cheatsheet.\n"
                "2) Определи тему урока (или используй заданную тему) и ОБЯЗАТЕЛЬНО дополни cheatsheet до 5–6 самых важных формул и законов именно по этой теме "
                "(даже если преподаватель назвал тему вскользь или ещё не успел продиктовать все формулы).\n"
                "3) В полях latex указывай чистый KaTeX-совместимый LaTeX БЕЗ внешних $ (например 'F = m \\\\cdot a', 'p = \\\\rho g h', '\\\\eta = \\\\frac{A_{\\\\text{пол}}}{A_{\\\\text{затр}}} \\\\times 100\\\\%'). "
                "НЕ используй \\\\ce{...} — для химии пиши \\\\mathrm{...}.\n"
                "4) В поле note кратко поясни физический смысл и обозначения величин (формулы внутри текста оборачивай в $...$).\n"
                "5) В summary заполни topic, key_points (3–5 кратких тезисов по теме с формулами в $...$), exam_accent и homework.\n"
                "6) В поле lesson_title придумай короткое, ёмкое и понятное название для истории уроков (2–5 слов на русском, без кавычек и точек в конце, например: 'Динамика и законы сохранения').\n"
                "7) " + CALC_SPEC_PROMPT_RULES + "\n"
                "Верни ТОЛЬКО валидный JSON без markdown-обёрток (бэкслэши в JSON-строках удваивай):\n"
                "{\n"
                '  "lesson_title": "...",\n'
                '  "cheatsheet": [{"title": "...", "latex": "...", "note": "...", "calc": {"target": "...", "target_name": "...", "target_unit": "...", "expr": "...", "vars": [{"id": "...", "symbol": "...", "name": "...", "unit": "...", "default": 1, "min": 0, "max": 10, "step": 0.1}], "plot_var": "..."}}],\n'
                '  "summary": {\n'
                '    "topic": "...",\n'
                '    "key_points": ["..."],\n'
                '    "exam_accent": "...",\n'
                '    "homework": "..."\n'
                "  }\n"
                "}"
            )

            user_parts = []
            if topic_hint:
                user_parts.append(f"Заданная тема урока: {topic_hint}")
            if transcript:
                user_parts.append(f"Текст урока:\n{transcript[:40000]}")
            else:
                user_parts.append("Текст урока пока пуст — сформируй полную шпаргалку из 5–6 ключевых формул и краткий конспект по заданной теме.")
            user_content = "\n\n".join(user_parts)

            raw = _gigachat_chat(
                auth_key,
                scope,
                [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_content},
                ],
                model=model,
                ssl_ctx=ssl_ctx,
                temperature=0.2,
                max_tokens=2600,
            )
            parsed = _parse_json_loose(raw)
            cheatsheet = _normalize_formulas_list(parsed.get("cheatsheet"))
            summary = parsed.get("summary")
            if not isinstance(summary, dict):
                summary = {}
            else:
                raw_kp = summary.get("key_points")
                if isinstance(raw_kp, str):
                    kp_list = [raw_kp] if raw_kp.strip() else []
                elif isinstance(raw_kp, list):
                    kp_list = raw_kp
                else:
                    kp_list = []
                summary = {
                    "topic": _normalize_math_text(summary.get("topic") or "").strip(),
                    "key_points": [
                        _normalize_math_text(p).strip()
                        for p in kp_list
                        if str(p).strip()
                    ],
                    "exam_accent": _normalize_math_text(summary.get("exam_accent") or "").strip(),
                    "homework": _normalize_math_text(summary.get("homework") or "").strip(),
                }

            raw_title = _clean_str(parsed.get("lesson_title")).strip('«»"\'.')
            if not raw_title:
                raw_title = (summary.get("topic") or topic_hint or "Новый урок").strip()
            lesson_title = raw_title[:64]

            self._send_json(200, {"lesson_title": lesson_title, "cheatsheet": cheatsheet, "summary": summary})
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})
        except Exception as err:
            self._handle_gigachat_error(err)

    def _handle_gigachat_generate_title(self):
        try:
            payload = self._read_json_body()
            transcript = _clean_str(payload.get("transcript"))
            if not transcript:
                self._send_json(400, {"error_message": "Empty transcript"})
                return
            auth_key, scope, model, ssl_ctx = self._resolve_gigachat_creds(payload)
            raw = _gigachat_chat(
                auth_key,
                scope,
                [
                    {
                        "role": "system",
                        "content": "Придумай короткое название для лекции (2–5 слов на русском языке, без кавычек, без точки в конце, без форматирования).",
                    },
                    {"role": "user", "content": transcript[:6000]},
                ],
                model=model,
                ssl_ctx=ssl_ctx,
                temperature=0.2,
                max_tokens=40,
            )
            lines = (raw or "").strip().splitlines()
            first_line = lines[0] if lines else ""
            title = first_line.strip('«»"\'. ')[:64] or "Записанный урок"
            self._send_json(200, {"title": title})
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})
        except Exception as err:
            self._handle_gigachat_error(err)

    def _handle_gigachat_board_ocr(self):
        try:
            payload = self._read_json_body()
            data_url = _clean_str(payload.get("imageDataUrl"))
            filename = _clean_str(payload.get("filename")) or "board.jpg"
            if not data_url:
                self._send_json(400, {"error_message": "Missing imageDataUrl"})
                return
            auth_key, scope, model, ssl_ctx = self._resolve_gigachat_creds(payload)

            match = re.match(r"^data:([^;]+);base64,(.+)$", data_url, re.DOTALL)
            if not match:
                self._send_json(400, {"error_message": "Expected base64 image data URL"})
                return

            mime_type = match.group(1).strip().lower()
            if mime_type == "image/jpg":
                mime_type = "image/jpeg"
            if mime_type == "image/svg+xml":
                self._send_json(400, {"error_message": "SVG presets do not require OCR"})
                return
            if not re.match(r"^image/[a-z0-9.+-]+$", mime_type):
                self._send_json(400, {"error_message": "Unsupported image MIME type"})
                return

            try:
                raw_bytes = base64.b64decode(match.group(2), validate=False)
            except (binascii.Error, ValueError):
                self._send_json(400, {"error_message": "Invalid base64 image data"})
                return

            if not raw_bytes:
                self._send_json(400, {"error_message": "Empty image payload"})
                return
            if len(raw_bytes) > MAX_OCR_IMAGE_BYTES:
                self._send_json(413, {"error_message": "Фото доски слишком большое (макс. 8 МБ)."})
                return

            file_id = _gigachat_upload_file(
                auth_key, scope, raw_bytes, filename, mime_type, ssl_ctx=ssl_ctx
            )

            system_prompt = (
                "Ты распознаёшь записи и формулы с фотографии школьной/вузовской доски или тетради. "
                "Перепиши все формулы, уравнения и ключевые надписи. В description формулы оформляй в $...$. "
                "В поле formulas верни массив {title, latex, note, calc} (в latex — чистый LaTeX без $).\n"
                + CALC_SPEC_PROMPT_RULES
                + "\nВерни ТОЛЬКО валидный JSON без markdown-обёрток (бэкслэши LaTeX удваивай): "
                '{"description": "...", "formulas": [{"title": "...", "latex": "...", "note": "...", "calc": {...}}]}'
            )

            raw = _gigachat_chat(
                auth_key,
                scope,
                [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": "Распознай формулы и текст на этом снимке доски."},
                ],
                model=model,
                ssl_ctx=ssl_ctx,
                attachments=[file_id],
                temperature=0.1,
                max_tokens=1500,
            )
            parsed = _parse_json_loose(raw)
            description = _normalize_math_text(parsed.get("description") or "").strip() or _normalize_math_text(raw).strip()
            formulas = _normalize_formulas_list(parsed.get("formulas"))

            self._send_json(
                200, {"description": description, "formulas": formulas, "file_id": file_id}
            )
        except (ValueError, TypeError) as err:
            self._send_json(400, {"error_message": str(err)})
        except Exception as err:
            self._handle_gigachat_error(err)

    def _handle_yandex_stt(self, raw_query: str):
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error_message": "Invalid Content-Length header"})
            return

        if content_length <= 0:
            self._send_json(400, {"error_message": "Empty audio payload"})
            return
        if content_length > MAX_AUDIO_BYTES:
            self._send_json(
                413,
                {"error_message": "Audio chunk too large for SpeechKit v1 (max 1 MB)"},
            )
            return

        audio_bytes = self.rfile.read(content_length)

        try:
            owner_key = self._resolve_key_owner()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return

        cfg = _get_server_config()
        db_keys = _get_db_api_keys(owner_key) if owner_key else {}
        query_params = urllib.parse.parse_qs(raw_query, keep_blank_values=False)

        raw_custom_folder = _clean_str(self.headers.get("X-Yandex-Folder-Id")) or _clean_str(
            query_params.get("folderId", [""])[0]
        )
        api_key, folder_id, _ = _resolve_yandex_creds_from_values(
            self.headers.get("X-Yandex-Api-Key") or "",
            raw_custom_folder,
            cfg,
            db_keys=db_keys,
        )

        if not api_key or _is_placeholder(api_key):
            self._send_json(
                400,
                {
                    "error_message": "Не задан API-ключ Yandex SpeechKit. Вставьте свой ключ в блоке «Распознавание речи» слева."
                },
            )
            return

        try:
            _validate_header_token(api_key, "Yandex API Key")
            if folder_id:
                _validate_header_token(folder_id, "Yandex Folder ID")
        except ValueError as err:
            self._send_json(400, {"error_message": str(err)})
            return

        lang = query_params.get("lang", ["ru-RU"])[0]
        topic = query_params.get("topic", ["general"])[0]
        audio_format = query_params.get("format", ["lpcm"])[0]
        sample_rate = query_params.get("sampleRateHertz", ["16000"])[0]

        forward_params = {
            "topic": topic,
            "lang": lang,
            "format": audio_format,
            "literature_text": query_params.get("literature_text", ["true"])[0],
        }
        if folder_id:
            forward_params["folderId"] = folder_id
        if audio_format == "lpcm":
            forward_params["sampleRateHertz"] = sample_rate

        target_url = f"{YANDEX_STT_URL}?{urllib.parse.urlencode(forward_params)}"
        status_code, content_type, resp_body = _call_yandex_stt_audio(target_url, api_key, audio_bytes)
        if status_code is None:
            self._send_json(502, {"error_message": f"Yandex proxy error: {resp_body}"})
            return
        self.send_response(status_code)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(resp_body)))
        self.end_headers()
        self.wfile.write(resp_body)

    def _resolve_yandex_stt_creds_for_request(self, raw_query: str = ""):
        owner_key = self._resolve_key_owner()
        cfg = _get_server_config()
        db_keys = _get_db_api_keys(owner_key) if owner_key else {}
        query_params = urllib.parse.parse_qs(raw_query, keep_blank_values=False)
        raw_custom_folder = _clean_str(self.headers.get("X-Yandex-Folder-Id")) or _clean_str(
            query_params.get("folderId", [""])[0]
        )
        api_key, folder_id, _ = _resolve_yandex_creds_from_values(
            self.headers.get("X-Yandex-Api-Key") or "",
            raw_custom_folder,
            cfg,
            db_keys=db_keys,
        )
        if not api_key or _is_placeholder(api_key):
            raise ValueError(
                "Не задан API-ключ Yandex SpeechKit. Вставьте свой ключ в блоке «Распознавание речи» слева."
            )
        _validate_header_token(api_key, "Yandex API Key")
        if folder_id:
            _validate_header_token(folder_id, "Yandex Folder ID")
        return owner_key or f"guest:{self._get_guest_id()}", api_key, folder_id

    def _handle_video_job_create(self):
        try:
            owner_key, api_key, folder_id = self._resolve_yandex_stt_creds_for_request()
            payload = self._read_json_body()
            raw_url = _clean_str(payload.get("url"))
            lang = _clean_str(payload.get("lang")) or "ru-RU"
            topic = _clean_str(payload.get("topic")) or "general"
            safe_url = _validate_public_video_url(raw_url)
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        except ValueError as err:
            self._send_json(400, {"error_message": str(err)})
            return

        caps = _get_media_capabilities()
        if not caps["ffmpeg_available"]:
            self._send_json(
                503,
                {
                    "error_message": "На сервере не найден FFmpeg. Установите зависимости: pip install yt-dlp imageio-ffmpeg"
                },
            )
            return
        if not caps["yt_dlp_available"]:
            self._send_json(
                503,
                {
                    "error_message": "На сервере не установлен yt-dlp для загрузки видео по ссылкам (Rutube, YouTube и др.). Выполните: pip install yt-dlp imageio-ffmpeg"
                },
            )
            return

        try:
            job = _create_video_job(owner_key, "url", safe_url)
        except RuntimeError as err:
            self._send_json(429, {"error_message": str(err)})
            return
        worker = threading.Thread(
            target=_run_video_url_job,
            args=(job, safe_url, api_key, folder_id, lang, topic),
            daemon=True,
        )
        worker.start()
        self._send_json(202, {"jobId": job["id"], "status": job["status"]})

    def _handle_video_upload(self):
        try:
            owner_key, api_key, folder_id = self._resolve_yandex_stt_creds_for_request()
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        except ValueError as err:
            self._send_json(400, {"error_message": str(err)})
            return

        caps = _get_media_capabilities()
        if not caps["ffmpeg_available"]:
            self._send_json(
                503,
                {
                    "error_message": "На сервере не найден FFmpeg для декодирования этого видеоформата. Установите: pip install imageio-ffmpeg"
                },
            )
            return

        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_json(400, {"error_message": "Invalid Content-Length header"})
            return

        if content_length <= 0:
            self._send_json(400, {"error_message": "Пустой медиафайл."})
            return
        if content_length > MAX_VIDEO_UPLOAD_BYTES:
            self._send_json(413, {"error_message": "Файл слишком большой (максимум 512 МБ)."})
            return

        raw_name = _clean_str(self.headers.get("X-File-Name"))
        try:
            decoded_name = urllib.parse.unquote(raw_name) if raw_name else "video_lesson.mp4"
        except Exception:
            decoded_name = "video_lesson.mp4"
        safe_name = os.path.basename(decoded_name) or "video_lesson.mp4"
        safe_name = re.sub(r'[\\/:*?"<>|\x00-\x1f]+', "_", safe_name)[:120] or "video_lesson.mp4"
        ext = os.path.splitext(safe_name)[1].lower()
        if ext not in _ALLOWED_UPLOAD_EXTS:
            self._send_json(400, {"error_message": "Неподдерживаемый формат файла. Используйте mp4, mkv, webm, mov, avi, mp3, wav, ogg, m4a, aac или flac."})
            return

        tmp_dir = tempfile.mkdtemp(prefix="lecmorph_up_")
        upload_path = os.path.join(tmp_dir, f"upload{ext}")
        try:
            try:
                self.connection.settimeout(180)
            except OSError:
                pass
            remaining = content_length
            with open(upload_path, "wb") as out_fh:
                while remaining > 0:
                    chunk = self.rfile.read(min(1024 * 1024, remaining))
                    if not chunk:
                        raise ValueError("Передача файла прервалась до завершения.")
                    out_fh.write(chunk)
                    remaining -= len(chunk)
        except Exception as err:
            shutil.rmtree(tmp_dir, ignore_errors=True)
            self._send_json(400, {"error_message": f"Ошибка загрузки файла: {err}"})
            return

        try:
            job = _create_video_job(owner_key, "file", safe_name)
        except RuntimeError as err:
            shutil.rmtree(tmp_dir, ignore_errors=True)
            self._send_json(429, {"error_message": str(err)})
            return
        worker = threading.Thread(
            target=_run_video_file_job,
            args=(job, tmp_dir, upload_path, safe_name, api_key, folder_id),
            daemon=True,
        )
        worker.start()
        self._send_json(202, {"jobId": job["id"], "status": job["status"]})

    def _handle_video_job_get(self, job_id: str, raw_query: str):
        try:
            owner_key = self._resolve_key_owner() or f"guest:{self._get_guest_id()}"
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        query_params = urllib.parse.parse_qs(raw_query, keep_blank_values=False)
        try:
            after = max(0, int(query_params.get("after", ["0"])[0]))
        except ValueError:
            after = 0

        snapshot = _get_video_job_snapshot(job_id, owner_key, after)
        if not snapshot:
            self._send_json(404, {"error_message": "Задача распознавания не найдена."})
            return
        self._send_json(200, snapshot)

    def _handle_video_job_cancel(self, job_id: str):
        try:
            owner_key = self._resolve_key_owner() or f"guest:{self._get_guest_id()}"
        except PermissionError as err:
            self._send_json(401, {"error_message": str(err)})
            return
        ok = _cancel_video_job(job_id, owner_key)
        if not ok:
            self._send_json(404, {"error_message": "Задача не найдена."})
            return
        self._send_json(200, {"status": "cancelled"})


class _VideoJobCancelled(Exception):
    pass


def _find_ffmpeg_exe():
    sys_ffmpeg = shutil.which("ffmpeg")
    if sys_ffmpeg:
        return sys_ffmpeg
    try:
        import imageio_ffmpeg

        exe = imageio_ffmpeg.get_ffmpeg_exe()
        if exe and os.path.isfile(exe):
            return exe
    except Exception:
        pass
    return None


def _has_yt_dlp() -> bool:
    return importlib.util.find_spec("yt_dlp") is not None


def _get_media_capabilities() -> dict:
    ffmpeg_ok = bool(_find_ffmpeg_exe())
    ytdlp_ok = _has_yt_dlp()
    return {
        "ffmpeg_available": ffmpeg_ok,
        "yt_dlp_available": ytdlp_ok,
        "video_file_server_supported": ffmpeg_ok,
        "video_url_supported": ffmpeg_ok and ytdlp_ok,
    }


def _validate_public_video_url(raw_url: str) -> str:
    url = _clean_str(raw_url)
    if not url:
        raise ValueError("Вставьте ссылку на видеоурок (Rutube, YouTube, VK и др.).")
    if not re.match(r"^https?://", url, re.IGNORECASE):
        raise ValueError("Ссылка должна начинаться с http:// или https://")
    try:
        parsed = urllib.parse.urlparse(url)
    except ValueError:
        raise ValueError("Некорректный формат ссылки на видео.")
    host = (parsed.hostname or "").strip().lower().rstrip(".")
    if not host or host == "localhost" or host.endswith(".localhost") or host.endswith(".local"):
        raise ValueError("Локальные и внутренние адреса не поддерживаются.")
    def _is_public_ip(ip_obj) -> bool:
        if getattr(ip_obj, "ipv4_mapped", None) is not None:
            ip_obj = ip_obj.ipv4_mapped
        return bool(ip_obj.is_global) and not (
            ip_obj.is_private
            or ip_obj.is_loopback
            or ip_obj.is_link_local
            or ip_obj.is_multicast
            or ip_obj.is_reserved
            or ip_obj.is_unspecified
        )

    try:
        ip_literal = ipaddress.ip_address(host)
    except ValueError:
        ip_literal = None
    if ip_literal is not None:
        if not _is_public_ip(ip_literal):
            raise ValueError("Запрещённый IP-адрес источника видео.")
    else:
        try:
            infos = socket.getaddrinfo(host, None)
            if not infos:
                raise ValueError("Не удалось разрешить домен источника видео.")
            for info in infos:
                addr = info[4][0].split("%", 1)[0]
                ip_obj = ipaddress.ip_address(addr)
                if not _is_public_ip(ip_obj):
                    raise ValueError("Адрес ведёт во внутреннюю сеть.")
        except ValueError:
            raise
        except OSError:
            raise ValueError("Не удалось проверить IP-адрес источника видео (ошибка DNS).")
    return url


def _call_yandex_stt_audio(target_url: str, api_key: str, audio_bytes: bytes):
    auth_header = f"Api-Key {api_key}"
    backoffs = (1.0, 2.5)
    for attempt in range(len(backoffs) + 1):
        req = urllib.request.Request(
            target_url,
            data=audio_bytes,
            method="POST",
            headers={
                "Authorization": auth_header,
                "Content-Type": "application/octet-stream",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=35) as resp:
                return (
                    resp.status,
                    resp.headers.get("Content-Type", "application/json; charset=utf-8"),
                    resp.read(),
                )
        except urllib.error.HTTPError as err:
            err_body = err.read()
            if err.code in (429, 500, 502, 503, 504) and attempt < len(backoffs):
                time.sleep(backoffs[attempt])
                continue
            return (
                err.code,
                err.headers.get("Content-Type", "application/json; charset=utf-8"),
                err_body,
            )
        except Exception as err:
            if attempt < len(backoffs):
                time.sleep(backoffs[attempt])
                continue
            return None, "application/json; charset=utf-8", str(err).encode("utf-8", "replace")


def _cleanup_video_jobs_locked(now: float):
    stale = [
        jid
        for jid, j in _VIDEO_JOBS.items()
        if j["status"] in ("done", "error", "cancelled") and (now - j["updated_at"]) > VIDEO_JOB_TTL_SEC
    ]
    for jid in stale:
        _VIDEO_JOBS.pop(jid, None)
    if len(_VIDEO_JOBS) > MAX_VIDEO_JOBS:
        ordered = sorted(_VIDEO_JOBS.items(), key=lambda kv: kv[1]["updated_at"])
        for jid, j in ordered[: len(_VIDEO_JOBS) - MAX_VIDEO_JOBS]:
            if j["status"] in ("done", "error", "cancelled"):
                _VIDEO_JOBS.pop(jid, None)


def _create_video_job(owner_key: str, source_type: str, source_label: str) -> dict:
    job_id = uuid.uuid4().hex[:16]
    now = time.monotonic()
    job = {
        "id": job_id,
        "owner_key": owner_key,
        "source_type": source_type,
        "source_label": source_label,
        "title": "",
        "duration_sec": 0,
        "status": "queued",
        "phase_text": "Подготовка видеопотока...",
        "progress": 2,
        "total_chunks": 0,
        "done_chunks": 0,
        "recognized_chunks": 0,
        "segments": [],
        "error": "",
        "cancel_event": threading.Event(),
        "created_at": now,
        "updated_at": now,
    }
    with _VIDEO_JOBS_LOCK:
        _cleanup_video_jobs_locked(now)
        active_cnt = sum(1 for j in _VIDEO_JOBS.values() if j["status"] in ("queued", "downloading", "transcoding", "recognizing"))
        if active_cnt >= MAX_ACTIVE_VIDEO_JOBS:
            raise RuntimeError("Уже выполняется максимум видеозадач. Дождитесь завершения или отмените текущую.")
        _VIDEO_JOBS[job_id] = job
    return job


def _update_video_job(job: dict, **fields):
    with _VIDEO_JOBS_LOCK:
        for k, v in fields.items():
            job[k] = v
        job["updated_at"] = time.monotonic()


def _append_video_job_segment(job: dict, timestamp_sec: int, text: str):
    with _VIDEO_JOBS_LOCK:
        seq = len(job["segments"])
        job["segments"].append(
            {
                "seq": seq,
                "timestampSec": int(timestamp_sec),
                "text": text,
            }
        )
        job["updated_at"] = time.monotonic()


def _get_video_job_snapshot(job_id: str, owner_key: str, after: int = 0):
    with _VIDEO_JOBS_LOCK:
        job = _VIDEO_JOBS.get(job_id)
        if not job or job["owner_key"] != owner_key:
            return None
        segs = job["segments"][after:] if after < len(job["segments"]) else []
        return {
            "jobId": job["id"],
            "sourceType": job["source_type"],
            "title": job["title"],
            "durationSec": job["duration_sec"],
            "status": job["status"],
            "phaseText": job["phase_text"],
            "progress": job["progress"],
            "totalChunks": job["total_chunks"],
            "doneChunks": job["done_chunks"],
            "recognizedChunks": job["recognized_chunks"],
            "segmentsCount": len(job["segments"]),
            "segments": segs,
            "error": job["error"],
        }


def _cancel_video_job(job_id: str, owner_key: str) -> bool:
    with _VIDEO_JOBS_LOCK:
        job = _VIDEO_JOBS.get(job_id)
        if not job or job["owner_key"] != owner_key:
            return False
        job["cancel_event"].set()
        if job["status"] in ("queued", "downloading", "transcoding", "recognizing"):
            job["status"] = "cancelled"
            job["phase_text"] = "Отменено пользователем."
        job["updated_at"] = time.monotonic()
        return True


def _find_best_split_sample_pcm16(samples, start: int, max_samples: int, sample_rate: int) -> int:
    total = len(samples)
    hard_end = min(total, start + max_samples)
    if hard_end >= total:
        return total

    window = int(0.08 * sample_rate)
    search_start = max(start + int(18 * sample_rate), hard_end - int(4 * sample_rate))
    if search_start + window >= hard_end:
        return hard_end

    best_end = hard_end
    lowest_energy = None
    for pos in range(search_start, hard_end - window + 1, window):
        energy = 0
        for s in samples[pos : pos + window]:
            energy += s * s
        if lowest_energy is None or energy < lowest_energy:
            lowest_energy = energy
            best_end = pos + window // 2
    return best_end


def _transcode_to_pcm16(ffmpeg_exe: str, source_path: str, pcm_path: str, cancel_event: threading.Event):
    cmd = [
        ffmpeg_exe,
        "-y",
        "-hide_banner",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        "-i",
        source_path,
        "-vn",
        "-ac",
        "1",
        "-ar",
        str(VIDEO_SAMPLE_RATE),
        "-f",
        "s16le",
        pcm_path,
    ]
    creationflags = getattr(subprocess, "CREATE_NO_WINDOW", 0)
    err_log_path = pcm_path + ".ffmpeg.err"
    with open(err_log_path, "wb") as err_fh:
        proc = subprocess.Popen(
            cmd,
            stdout=subprocess.DEVNULL,
            stderr=err_fh,
            creationflags=creationflags,
        )
        start_t = time.monotonic()
        while proc.poll() is None:
            if cancel_event.is_set():
                proc.terminate()
                try:
                    proc.wait(timeout=4)
                except Exception:
                    proc.kill()
                raise _VideoJobCancelled()
            if time.monotonic() - start_t > 360:
                proc.kill()
                raise RuntimeError("Таймаут декодирования аудиодорожки видео.")
            time.sleep(0.25)

    try:
        with open(err_log_path, "rb") as rf:
            stderr_out = rf.read(8192).decode("utf-8", "replace").strip()
    except OSError:
        stderr_out = ""
    finally:
        try:
            os.remove(err_log_path)
        except OSError:
            pass

    if proc.returncode != 0 or not os.path.isfile(pcm_path) or os.path.getsize(pcm_path) < 6400:
        if "does not contain any stream" in stderr_out or "Output file #0 does not contain" in stderr_out:
            raise ValueError("В этом видео не найдена звуковая дорожка.")
        raise RuntimeError(stderr_out or "Не удалось извлечь звуковую дорожку из видео.")


def _transcribe_pcm16_with_yandex(
    job: dict,
    pcm_path: str,
    api_key: str,
    folder_id: str,
    lang: str = "ru-RU",
    topic: str = "general",
):
    cancel_event = job["cancel_event"]
    pcm_size = os.path.getsize(pcm_path)
    total_samples = pcm_size // 2
    if total_samples < 3200:
        raise ValueError("Звуковая дорожка слишком короткая для распознавания.")

    duration_sec = max(1, int(round(total_samples / VIDEO_SAMPLE_RATE)))
    _update_video_job(job, duration_sec=duration_sec)

    forward_params = {
        "topic": topic or "general",
        "lang": lang or "ru-RU",
        "format": "lpcm",
        "sampleRateHertz": str(VIDEO_SAMPLE_RATE),
        "literature_text": "true",
    }
    if folder_id:
        forward_params["folderId"] = folder_id
    target_url = f"{YANDEX_STT_URL}?{urllib.parse.urlencode(forward_params)}"

    max_chunk_samples = VIDEO_CHUNK_SEC * VIDEO_SAMPLE_RATE
    est_chunks = max(1, (total_samples + max_chunk_samples - 1) // max_chunk_samples)
    _update_video_job(
        job,
        status="recognizing",
        phase_text=f"Распознавание речи ({duration_sec // 60:02d}:{duration_sec % 60:02d})...",
        progress=35,
        total_chunks=est_chunks,
        done_chunks=0,
    )

    sample_cursor = 0
    chunk_idx = 0
    recognized = 0
    failed = 0
    last_err = ""

    with open(pcm_path, "rb") as fh:
        while sample_cursor < total_samples:
            if cancel_event.is_set():
                raise _VideoJobCancelled()

            fh.seek(sample_cursor * 2)
            raw_window = fh.read(max_chunk_samples * 2)
            if not raw_window or len(raw_window) < 6400:
                break

            samples = array.array("h")
            samples.frombytes(raw_window[: (len(raw_window) // 2) * 2])
            if sys.byteorder != "little":
                samples.byteswap()

            rel_end = _find_best_split_sample_pcm16(samples, 0, max_chunk_samples, VIDEO_SAMPLE_RATE)
            if rel_end <= 0:
                break

            chunk_samples = samples[:rel_end]
            offset_sec = sample_cursor // VIDEO_SAMPLE_RATE
            sample_cursor += rel_end
            chunk_idx += 1

            peak = max(abs(min(chunk_samples)), abs(max(chunk_samples))) if chunk_samples else 0
            pct = min(98, 35 + int(62 * (sample_cursor / max(1, total_samples))))
            if peak < 65 or len(chunk_samples) < 3200:
                _update_video_job(
                    job,
                    done_chunks=chunk_idx,
                    total_chunks=max(est_chunks, chunk_idx),
                    progress=pct,
                )
                continue

            _update_video_job(
                job,
                phase_text=f"Yandex SpeechKit: фрагмент {chunk_idx} (~{offset_sec // 60:02d}:{offset_sec % 60:02d})",
                total_chunks=max(est_chunks, chunk_idx),
                progress=pct,
            )

            pcm_bytes = raw_window[: rel_end * 2]
            status_code, _, resp_body = _call_yandex_stt_audio(target_url, api_key, pcm_bytes)
            if cancel_event.is_set():
                raise _VideoJobCancelled()

            if status_code == 200:
                try:
                    data = json.loads(resp_body.decode("utf-8"))
                except Exception:
                    data = {}
                text = _clean_str(data.get("result"))
                if text:
                    _append_video_job_segment(job, offset_sec, text)
                    recognized += 1
            else:
                detail = _extract_provider_error(resp_body, f"HTTP {status_code or 502}")
                if status_code in (400, 401, 403):
                    raise ValueError(f"Ошибка Yandex SpeechKit ({status_code}): {detail}")
                failed += 1
                last_err = detail

            _update_video_job(
                job,
                done_chunks=chunk_idx,
                recognized_chunks=recognized,
                progress=pct,
            )

    if recognized == 0 and failed > 0:
        raise RuntimeError(f"Yandex SpeechKit не смог распознать аудио: {last_err}")

    if recognized == 0:
        _update_video_job(
            job,
            status="done",
            phase_text="В видео не обнаружено разборчивой речи.",
            progress=100,
            total_chunks=chunk_idx,
            done_chunks=chunk_idx,
            recognized_chunks=0,
        )
    else:
        _update_video_job(
            job,
            status="done",
            phase_text=f"Готово! Распознано фрагментов: {recognized}.",
            progress=100,
            total_chunks=chunk_idx,
            done_chunks=chunk_idx,
            recognized_chunks=recognized,
        )


def _format_yt_dlp_error(err: Exception) -> str:
    msg = str(err or "").strip()
    low = msg.lower()
    if "private" in low or "sign in" in low or "login" in low:
        return "Видео закрыто настройками приватности или требует авторизации на сервисе."
    if "geo" in low or "not available in your country" in low:
        return "Видео недоступно в вашем регионе."
    if "unsupported url" in low:
        return "Этот URL не поддерживается загрузчиком видео. Попробуйте Rutube, YouTube, VK или прямую ссылку на .mp4."
    clean = re.sub(r"\x1b\[[0-9;]*m", "", msg)
    clean = re.sub(r"^ERROR:\s*", "", clean)
    return clean[:260] or "Не удалось загрузить видео по ссылке."


def _run_video_url_job(
    job: dict,
    url: str,
    api_key: str,
    folder_id: str,
    lang: str,
    topic: str,
):
    tmp_dir = tempfile.mkdtemp(prefix="lecmorph_url_")
    cancel_event = job["cancel_event"]
    try:
        ffmpeg_exe = _find_ffmpeg_exe()
        if not ffmpeg_exe:
            raise RuntimeError("На сервере не найден FFmpeg.")

        import yt_dlp

        _update_video_job(
            job,
            status="downloading",
            phase_text="Получаем информацию о видео...",
            progress=5,
        )

        def progress_hook(d):
            if cancel_event.is_set():
                raise _VideoJobCancelled()
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate") or 0
                downloaded = d.get("downloaded_bytes") or 0
                if total > 0:
                    ratio = min(1.0, downloaded / total)
                    _update_video_job(
                        job,
                        status="downloading",
                        phase_text=f"Скачиваем аудиодорожку видео ({int(ratio * 100)}%)...",
                        progress=5 + int(ratio * 20),
                    )
                else:
                    mb = downloaded / (1024 * 1024)
                    _update_video_job(
                        job,
                        status="downloading",
                        phase_text=f"Скачиваем поток видео ({mb:.1f} МБ)...",
                        progress=15,
                    )

        def duration_filter(info_dict, *, incomplete=False):
            dur = info_dict.get("duration") or 0
            if dur and dur > MAX_VIDEO_DURATION_SEC:
                return "Видео длиннее 3 часов — выберите более короткий фрагмент."
            return None

        ydl_opts = {
            "format": "bestaudio[ext=m4a]/bestaudio[ext=webm]/bestaudio/best[height<=480]/best[height<=720]/best",
            "outtmpl": os.path.join(tmp_dir, "source.%(ext)s"),
            "noplaylist": True,
            "playlist_items": "1",
            "quiet": True,
            "no_warnings": True,
            "socket_timeout": 25,
            "retries": 3,
            "fragment_retries": 3,
            "concurrent_fragment_downloads": 3,
            "max_filesize": MAX_VIDEO_UPLOAD_BYTES,
            "match_filter": duration_filter,
            "ffmpeg_location": os.path.dirname(ffmpeg_exe),
            "progress_hooks": [progress_hook],
        }

        with yt_dlp.YoutubeDL(ydl_opts) as ydl:
            info = ydl.extract_info(url, download=True)
            if cancel_event.is_set():
                raise _VideoJobCancelled()
            if info:
                duration = int(info.get("duration") or 0)
                if duration > MAX_VIDEO_DURATION_SEC:
                    raise ValueError("Видео длиннее 3 часов — выберите более короткий фрагмент.")
                title = _clean_str(info.get("title"))[:120]
                _update_video_job(
                    job,
                    title=title or _clean_str(job.get("title")),
                    duration_sec=duration or job.get("duration_sec", 0),
                )
            downloaded_path = ydl.prepare_filename(info) if info else ""

        if not downloaded_path or not os.path.isfile(downloaded_path):
            candidates = [
                os.path.join(tmp_dir, fn)
                for fn in os.listdir(tmp_dir)
                if os.path.isfile(os.path.join(tmp_dir, fn)) and not fn.endswith(".part")
            ]
            if not candidates:
                raise RuntimeError("Не удалось скачать аудиопоток видео.")
            downloaded_path = candidates[0]

        _update_video_job(
            job,
            status="transcoding",
            phase_text="Конвертация аудио в LPCM 16 кГц...",
            progress=28,
        )
        pcm_path = os.path.join(tmp_dir, "audio_16k.s16le")
        _transcode_to_pcm16(ffmpeg_exe, downloaded_path, pcm_path, cancel_event)
        _transcribe_pcm16_with_yandex(job, pcm_path, api_key, folder_id, lang=lang, topic=topic)
    except _VideoJobCancelled:
        _update_video_job(job, status="cancelled", phase_text="Отменено пользователем.")
    except ValueError as err:
        _update_video_job(job, status="error", error=str(err), phase_text=str(err))
    except Exception as err:
        msg = _format_yt_dlp_error(err)
        _update_video_job(job, status="error", error=msg, phase_text=msg)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def _run_video_file_job(
    job: dict,
    tmp_dir: str,
    source_path: str,
    filename: str,
    api_key: str,
    folder_id: str,
):
    cancel_event = job["cancel_event"]
    try:
        ffmpeg_exe = _find_ffmpeg_exe()
        if not ffmpeg_exe:
            raise RuntimeError("На сервере не найден FFmpeg.")
        base_title = os.path.splitext(filename)[0][:80]
        _update_video_job(
            job,
            title=base_title,
            status="transcoding",
            phase_text=f"Извлечение аудиодорожки из «{filename}»...",
            progress=20,
        )
        pcm_path = os.path.join(tmp_dir, "audio_16k.s16le")
        _transcode_to_pcm16(ffmpeg_exe, source_path, pcm_path, cancel_event)
        _transcribe_pcm16_with_yandex(job, pcm_path, api_key, folder_id)
    except _VideoJobCancelled:
        _update_video_job(job, status="cancelled", phase_text="Отменено пользователем.")
    except ValueError as err:
        _update_video_job(job, status="error", error=str(err), phase_text=str(err))
    except Exception as err:
        msg = str(err) or "Ошибка обработки медиафайла."
        _update_video_job(job, status="error", error=msg, phase_text=msg)
    finally:
        shutil.rmtree(tmp_dir, ignore_errors=True)


def _get_lan_ipv4_addresses() -> list:
    """Return sorted non-loopback IPv4 addresses for LAN access notices."""
    addrs = set()
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
                addrs.add(ip)
    except OSError:
        pass
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.connect(("192.0.2.1", 80))
        ip = sock.getsockname()[0]
        sock.close()
        if ip and not ip.startswith("127.") and not ip.startswith("169.254."):
            addrs.add(ip)
    except OSError:
        pass
    return sorted(addrs)


def main():
    _init_db()
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    cfg = _get_server_config()
    host = cfg["HOST"]
    port = cfg["PORT"]
    try:
        server = LecMorphHTTPServer((host, port), LecMorphHandler)
    except OSError as err:
        print(f"Failed to start LecMorph server on {host}:{port}: {err}")
        print("Check if another LecMorph instance is already running on this port.")
        sys.exit(1)
    display_host = "localhost" if host in ("127.0.0.1", "0.0.0.0") else host
    url = f"http://{display_host}:{port}/"
    print(f"LecMorph server running at {url} (bind={host})")
    if host == "0.0.0.0":
        lan_ips = _get_lan_ipv4_addresses()
        if lan_ips:
            lan_urls = ", ".join(f"http://{ip}:{port}/" for ip in lan_ips)
            print(f"Local network URL(s):  {lan_urls}")
        print("GitHub Pages frontend:  https://otecbaikal1350-pixel.github.io/lecmorph/")
    print(f"API keys storage:       SQLite ({DB_PATH}) — per-user BYOK")
    if cfg["ALLOW_SHARED_SERVER_KEYS"]:
        print(f"Shared fallback keys:   ENABLED ({API_KEYS_PATH})")
    else:
        print("Shared fallback keys:   disabled (each user enters their own API keys in UI)")
    if not cfg["GIGACHAT_VERIFY_SSL"]:
        print("Note: GigaChat TLS verification disabled (set GIGACHAT_VERIFY_SSL=true with CA bundle to enforce).")
    should_open = "--open" in sys.argv[1:] or os.environ.get("LECMORPH_OPEN_BROWSER") == "1"
    if should_open:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopping LecMorph server...")
        server.server_close()

if __name__ == "__main__":
    main()

#                                                               ..     .+
#                                                     .:*%@%%%##########%@=
#                                                %%#######################%@
#                                             @%######%@#*===--###-%%#*##%@%.
#                                           +########@---------#%---##------#
#                                           %######%+----------@@----##------%.
#                                         .@%%######@+----------@#----#*------+
#                                        +*@@########%+=---------=@----=------=:
#                                       . .%##%@####@@#@-----------%=----------#
#                                          #@%###%@#%@%------------------------*.
#                                           @%@@%%%##@--------------------------=
#                                           :@%%####@@----=+#@@@@@@@*=-*+--=-%@*%:
#                                           .@%#####%----=-+=*****+=#@@#*=##@*+##--
#                                          ---@@@%##+--==+@@@@@@@@@@@@@@@@%@@@@@@@@@%
#                                          +----@@@@------=@@@@@@@@@@@@@@@-@@@@@@@@@@
#                                           =%@=-+@=-------+%@@###@@@@@@@---@%##@@@@
#                                           +-+%@=-----------%@@###@@@@@#----@%#@@%       .
#                                            #-*-@@=--------------=-=*++=+===--+-+
#                                            .+--@@@*----------------==%--------**
#                                             .*---++==#*#+*****+======-%@@--=@++..
#                                                .%++-==+%=*@@@#==========+@@%==*   .  .:         .*.*#:.
#                                                  @@====++=-@@@@:*+=+#%@@%%%%%#.   #+*@*#==*=:.. =+*#+++- .
#                                                  @@#=====+==+@@@:::::::::::=+%   .*%**%+++*@@@%+%*+++++++@
#                                                  %@@+=========%%+:%=---=-::-*%   @@:::::-@*++#@#@#@%+++++:
#                                                  *@@+*======+===#++::::::::@+*  :#*:::#*+++++++++++@%@#@@#=:
#                                                  #+@@+==============+#-:::*+=*. %+                         *@#%@+%-.         .:
#                                                  *--%@@@+==================+=*-.@#                          +*@------------+
#                                                  :=--*@@@@@@+==========%##%@@#+:*@  |   o   _                 #%---------@+-%
#                                                  .----+@@@@@@@@@#=======@###%%%%+*  |-. |  |- ,-. ,-. ,-.-.  :#------------*
#                                                   ------*@@@@@@@@@@@++*%%#####@@+-  | | |  |  |   `-' | | | :=%--------------=
#                                                   +------%#-%@@@@@@@@@@@%@%%%#%+                            :%--------------+=#.
#                                                  @@--------%---#@@@@@@@#@#%%##@+#   | / o     __  o         %---------------=
#                                                 @%@---------%+----*@@@@@@%@%@%@+=   |<  | ,-. |_  | ,-.    *=-------%@%+=--+-
#                                                @%%@#----------@------+@@%%%@@@%@    | \ | |-' |   | | |    :%------------=-*@+
#                                               @%%%@%@%*%=--------------=@%%%%@*#          |                 @---------------%
#                                              @%%%%%%@%*@*%##*----------%%@*+%@*-                            @---=----------*.
#                                             @%%%%%%%%%@%+@@%*+*%@#+++++*@@#+*+@            |                @--------------+.
#                                            *@%@%%%%%%%%%@%%#%%%#*+++*+#%*%+*@+*           -+- ,-.          -------+---------:
#                                           .@@@%%%%%%%%%%%%@@%%%*+++*###*++++%@-            `' `-'          -==#@@@@@@@=---=*#
#                                            *%%%@@%%%%%%%%%%%@@%%%++++++++++++#-                             %@@@@@@@------%%%%:
#                                           @%%%%%%%%@@%%%%%%%%%@@%@#++++++++++@=   __                           @@@@@---**@@%%%%%@#.
#                                         .@%%%%%%%%%%@%%%%%%%%%%%@%%%+++++%=----   |_) ,-. | | ,-.-. ,-. ,-.    @@@@@@@@%%%%%%%%%%%%%@@=.
#                                        #@%%%%%%%%%%%%@%%%%%%%%%%%%%%@#*%-------   |_) (_| `-' | | | (_| | |   %*@@@@@@%%%%%%%%%%%%%%%%%%%@@@#-:--+::..
#                                      .*@%%%%%%%%%%%%%%@%%%%%%%%%%%%%--------%@                                %*@@@@%%@%%%%%%%%%%%%%%%%%%%%%%%%%%@@@@%%%%*.
#                                     @@%%%%%%%%%%%%%%%%%@%%%%%%@----------%@*+=             o                  *@@@%@@%%@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@@%%%%@:
#                                   *%@%%%%%%%%%%%%%%%%%%%%@%---*=------%%%+%#+= ,-. ,-. ,-. | ,-.,-.,-.,- ,-'  +@@@%%%@@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@%%%%@.
#                                 *@%@%%%%%%%%%%%%%%%%%%%%=----+--=--=@%%%%%*@+- \=- | | `-| | | |\=-\=-|  -`' @+@@@@@@@@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@@%%%=
#                               +@%@%%%%%%%%%%%%%%%%%%%*=----%----=--@%%%%%@+%+-          _/                   @@@@@@@@@@@%@@@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@@%%@.
#                             +@%@%%%%%%%%%%%%%%%%@=------#=---------%%%%%%%+#+-                              *+@@@@@@@@@@@@%@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@@%%#
#                           *@%@%%%%%%%%%%%%@#%=------**--------------@%@%@++*+-                       :+#%++++++@@@@@@@@@@@@@@@@@%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%%@%%@=
#                         @%%@%%%%%%%%%%%--=---------------------------==%@@%*+++++*#%%%####%%@#%%#*+++++++++++@@@@@@@@@@@@@@@@@@@@@%%%%%%%%%%%%%%%%%%%@%%%%%%%%%%%@@%@%
#                       #@%%@%%%%%%%%%%%%%---=-------------------------#=@=%%%%**@%@#*++++++++++++++++++++++++++@@@@@@@@@@@@@@@@@@@@@@@@@%%@@%%%%%@@@%%%%%%%%%%%%@%%@@%%
#                   .@%%%%%%%%%%%%%%%%%%%#---+-------------------------=#*=@%%%@@@++++*@%%@#*+++++++++++++++++++@@@@@@@@@@@@@@@@@@@@@@@@@@@@%%%%%%%%%%%%%%%%%@@%%@@:
#                 -.:@%%%@%%%%@%%%%%@%@%*----+------------------------====@%%%%@@@@@*+++++++@@@@@%@@#*++++++++++@@@@@@@@@@@@@@@@@@@@@@@@@%%%%%%%%%%%%%@@@@%@@@%.
#                    @%%%%%%@%%%@@%@%%@@-----*------------------------#%%%%%%%%%@@@@@@++++++*@@@@@@#@@@@@@%%#@%%@@@@@@@@@@@@@@@@%%%%%%%%%%%%@@@@@@%%@@@@%%
#                    %@%%%%%%%%@%@%@@@@@%----+------------------------@%%%%%%%%%%@@@@@@@+++++%@@@@@@+@@@@@@@@*    .#=@@@@@@@@@@@@@@@@@@@@@@@%@%%%%#:
#                    %@%%%%%%%%@%%@@@@@@@*--@@@@@@@@@@@%=-------=+%=-=%%%%%%%%%%%@@@@@@@@*++++@@@@@@+@@@@@@%%@@                  ..::..
#                    .@%%%%%%%@%%%@@@@@@@@+@@@@@@%%%%%%%%%%----@*=---@%%%%%%%%%%%%@@@@@@@@@++++@@@@@+*@@@@@@%%@%
#                    .@%%%%%%%@%%%%@@@@@@@@@@@@%%%%%%%%%%@%%%+------@@@@%%%%%%%%%%@@@@@@@@@@+++#@@@@++@@@@@@@%%@#
#                     @@%%%%%@%%%%%@@@@@@@@@@@%%%%%%%%%%%%%@%%%%%#@@%@@@@@%@%%%%%%%@#@@@@@@@@+++%@@+++@@@@@@@%%%@=
#                     *@%%%%@@%%%%%%@@@@@@@@@@@@@%%%%%%%%%%%%%%%%%%%%%%@@@@@%%%%%%%@%*#++%@@@#+++@++++*@@@@@@@%%%@.
#                     .@%%%%@%%%%%%%%%@@@@@@@@@@@%%%%%%%%%%%%%%%%%%%%%%%%@@@@%%%%%%@@*@++++++++++++++++@@@@@@@@%%%@
#                      @%%%@%%%%%%%%%%%%%@@@%@@@@%%%%%%%%%%%%%%%%%%%%%%%%%@@@@%%%%%@@#*#+++++++++++++++@@@@@@@@%%%@#
#                      @%%@%%%%%%%%%%%%%%%%%%@@@@%%%%%%%%%%%%%%%%%%%%%%%%%%%@@@@%%%@@%+%+++++++++++++++@@@@@@@@@%%%@.
#                     .@@@%%%%%%%%%%%%%%%%%%@@@@%%%%%%%%%%%%%%%%%%%%%%%%%@%%%@@@%%@@@+@*++++++++++++++#@@@@@@@@@%%%@
#                       @@%%%%%%%%%%%%%%%%%%%@@@@@@@@@@@@@@@@@@@%%%%%%%%%%@%%%%@@@@@@@++#++++++++++++++*@@@@@@@@@%%%@*
#                      @%%%%%%%%%%%%%%%%%%%%%@@@@@@%%%%%%%%%%%%%%%%%%%%%%@%%%%%%@@@@@@++@++++++++++++++*@@@@@@@@@@%%%@
#                   *@+%%@%%%%%%%%%%%%%%%%%%%@@@@@@%@@@%%%%%%%%%%%%%%%%%%%%%@@@%%%@@@@+++%@#*+++++++++*@@@@@@@@@@@%%%%%
#                .%%%@%%%%%%%%%%%%%%%%%%%%%@@@@@@@%%%%%%%%#*-:      . %+@..==.:: .%###%%%#*+-:..                .:=*#
#                  @@@%@@@@@@@@@@@@%%%%%%*+=:.
