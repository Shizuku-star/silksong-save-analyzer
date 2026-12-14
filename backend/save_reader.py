import base64
import ctypes
import ctypes.wintypes as wintypes
import json
import os
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from Crypto.Cipher import AES
from Crypto.Util.Padding import unpad

# Extracted from TeamCherry.SharedUtils.Encryption._keyArray
AES_KEY = b"UKu52ePUBwetZ9wNX88o54dnfKRu0T1l"
NRBF_HEADER_PREFIX = b"\x00\x01\x00\x00\x00\xff\xff\xff\xff\x01\x00\x00\x00\x00\x00\x00\x00"


def read_file_shared_readonly(path: Path) -> bytes:
    """
    Read the entire file into memory in absolute read-only shared mode so we never
    lock, modify, or conflict with Hollow Knight: Silksong while it is running.
    """
    if os.name == "nt":
        GENERIC_READ = 0x80000000
        FILE_SHARE_READ = 0x00000001
        FILE_SHARE_WRITE = 0x00000002
        FILE_SHARE_DELETE = 0x00000004
        OPEN_EXISTING = 3
        FILE_ATTRIBUTE_NORMAL = 0x80
        INVALID_HANDLE_VALUE = wintypes.HANDLE(-1).value

        kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
        CreateFileW = kernel32.CreateFileW
        CreateFileW.argtypes = [
            wintypes.LPCWSTR,
            wintypes.DWORD,
            wintypes.DWORD,
            wintypes.LPVOID,
            wintypes.DWORD,
            wintypes.DWORD,
            wintypes.HANDLE,
        ]
        CreateFileW.restype = wintypes.HANDLE

        ReadFile = kernel32.ReadFile
        ReadFile.argtypes = [
            wintypes.HANDLE,
            wintypes.LPVOID,
            wintypes.DWORD,
            ctypes.POINTER(wintypes.DWORD),
            wintypes.LPVOID,
        ]
        ReadFile.restype = wintypes.BOOL

        CloseHandle = kernel32.CloseHandle
        CloseHandle.argtypes = [wintypes.HANDLE]
        CloseHandle.restype = wintypes.BOOL

        handle = CreateFileW(
            str(path),
            GENERIC_READ,
            FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE,
            None,
            OPEN_EXISTING,
            FILE_ATTRIBUTE_NORMAL,
            None,
        )
        if handle == INVALID_HANDLE_VALUE:
            err = ctypes.get_last_error()
            raise OSError(err, f"Unable to open save file read-only: {path}")

        try:
            chunks: List[bytes] = []
            buf_size = 256 * 1024
            buf = ctypes.create_string_buffer(buf_size)
            bytes_read = wintypes.DWORD(0)
            while True:
                ok = ReadFile(handle, buf, buf_size, ctypes.byref(bytes_read), None)
                if not ok:
                    err = ctypes.get_last_error()
                    raise OSError(err, f"Failed reading save file: {path}")
                n = bytes_read.value
                if n == 0:
                    break
                chunks.append(buf.raw[:n])
            return b"".join(chunks)
        finally:
            CloseHandle(handle)

    with open(path, "rb") as f:
        return f.read()


def decode_save_bytes(raw_bytes: bytes) -> Dict[str, Any]:
    """
    Decode Hollow Knight: Silksong save bytes (either NRBF-wrapped Base64+AES-256-ECB
    or plain UTF-8 JSON, including RestorePointFileWrapper).
    """
    if not raw_bytes:
        raise ValueError("存档文件为空")

    stripped = raw_bytes.lstrip()
    if stripped.startswith(b"{"):
        data = json.loads(raw_bytes.decode("utf-8-sig"))
    else:
        if len(raw_bytes) < 24 or raw_bytes[:17] != NRBF_HEADER_PREFIX or raw_bytes[17] != 0x06:
            raise ValueError("无法识别的存档文件格式（非丝之歌 NRBF 加密存档或明文 JSON）")

        idx = 22  # 17 header + 1 record type (0x06) + 4 ObjectId
        length = 0
        shift = 0
        while idx < len(raw_bytes):
            b = raw_bytes[idx]
            idx += 1
            length |= (b & 0x7F) << shift
            if not (b & 0x80):
                break
            shift += 7
            if shift > 35:
                raise ValueError("存档长度字段损坏")

        b64_bytes = raw_bytes[idx : idx + length]
        encrypted = base64.b64decode(b64_bytes)
        cipher = AES.new(AES_KEY, AES.MODE_ECB)
        decrypted = unpad(cipher.decrypt(encrypted), 16)
        data = json.loads(decrypted.decode("utf-8-sig"))

    # Handle RestorePointFileWrapper if user drops a restore point .dat
    if isinstance(data, dict) and "playerData" not in data:
        if "saveGameData" in data and isinstance(data["saveGameData"], dict):
            data = data["saveGameData"]
        elif "data" in data and isinstance(data["data"], str):
            nested = decode_save_bytes(base64.b64decode(data["data"]))
            if "saveGameData" in nested:
                data = nested["saveGameData"]
            else:
                data = nested

    if not isinstance(data, dict) or "playerData" not in data:
        raise ValueError("解码成功但缺少 playerData 字段，可能不是有效的丝之歌存档")
    return data


def read_and_decode_save(path: Path, retries: int = 3) -> Dict[str, Any]:
    """
    Read and decode a save file with brief retry handling in case the game is mid-save.
    """
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            raw = read_file_shared_readonly(path)
            return decode_save_bytes(raw)
        except Exception as exc:
            last_err = exc
            if attempt < retries - 1:
                time.sleep(0.12)
    raise RuntimeError(f"读取或解码存档失败：{last_err}") from last_err


def find_save_directory() -> Optional[Path]:
    """
    Locate the active Hollow Knight: Silksong save directory under LocalLow.
    """
    env_override = os.environ.get("SILKSONG_SAVE_DIR")
    if env_override:
        p = Path(env_override)
        if p.is_dir():
            return p

    local_low = Path(os.environ.get("USERPROFILE", str(Path.home()))) / "AppData" / "LocalLow" / "Team Cherry" / "Hollow Knight Silksong"
    if not local_low.is_dir():
        return None

    # Check direct user*.dat or Steam/platform userId subdirectories
    candidates: List[Tuple[float, Path]] = []
    for slot in range(1, 5):
        f = local_low / f"user{slot}.dat"
        if f.is_file():
            candidates.append((f.stat().st_mtime, local_low))

    for sub in local_low.iterdir():
        if not sub.is_dir():
            continue
        newest = 0.0
        found = False
        for slot in range(1, 5):
            f = sub / f"user{slot}.dat"
            if f.is_file():
                found = True
                newest = max(newest, f.stat().st_mtime)
        if found:
            candidates.append((newest, sub))

    if not candidates:
        return local_low

    candidates.sort(key=lambda item: item[0], reverse=True)
    return candidates[0][1]


def get_slot_path(save_dir: Path, slot: int) -> Path:
    if slot < 1 or slot > 4:
        raise ValueError("存档槽编号必须在 1 到 4 之间")
    return save_dir / f"user{slot}.dat"
