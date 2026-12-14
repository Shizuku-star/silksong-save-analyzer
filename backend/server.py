import argparse
import os
import sys
import threading
import time
import webbrowser
from pathlib import Path
from typing import Any, Dict, List, Optional

import uvicorn
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_PATH = ROOT_DIR / "data" / "collectibles.json"
WEB_DIR = ROOT_DIR / "web"

sys.path.insert(0, str(ROOT_DIR))
from backend.analyzer import SaveAnalyzer
from backend.save_reader import (
    decode_save_bytes,
    find_save_directory,
    get_slot_path,
    read_and_decode_save,
)

class NoCacheStaticFiles(StaticFiles):
    async def get_response(self, path: str, scope):
        resp = await super().get_response(path, scope)
        resp.headers["Cache-Control"] = "no-cache"
        return resp


app = FastAPI(title="空洞骑士：丝之歌 存档分析器", version="1.0.0")
analyzer = SaveAnalyzer(DATA_PATH)

app.mount("/static", NoCacheStaticFiles(directory=str(WEB_DIR)), name="static")


@app.get("/")
def index() -> FileResponse:
    return FileResponse(str(WEB_DIR / "index.html"), headers={"Cache-Control": "no-store"})


@app.get("/api/slots")
def list_slots() -> JSONResponse:
    save_dir = find_save_directory()
    slots: List[Dict[str, Any]] = []
    latest_slot: Optional[int] = None
    latest_mtime = -1

    for slot_num in range(1, 5):
        if save_dir is not None:
            p = get_slot_path(save_dir, slot_num)
            if p.is_file():
                try:
                    save_data = read_and_decode_save(p)
                    summary = analyzer.extract_slot_summary(save_data, slot_num, p.name, p)
                    slots.append(summary)
                    mtime = summary.get("mtimeNs") or 0
                    if mtime > latest_mtime:
                        latest_mtime = mtime
                        latest_slot = slot_num
                    continue
                except Exception as exc:
                    slots.append({
                        "slot": slot_num,
                        "exists": True,
                        "error": str(exc),
                        "fileName": p.name,
                    })
                    continue
        slots.append({
            "slot": slot_num,
            "exists": False,
            "fileName": f"user{slot_num}.dat",
        })

    return JSONResponse(
        {
            "saveDir": str(save_dir) if save_dir else None,
            "defaultSlot": latest_slot,
            "slots": slots,
        },
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/slot/{slot}/meta")
def slot_meta(slot: int) -> JSONResponse:
    """Lightweight stat-only endpoint for auto-watch polling (no file content reads)."""
    save_dir = find_save_directory()
    if save_dir is None:
        return JSONResponse({"exists": False, "mtimeNs": None, "fileSize": None})
    try:
        p = get_slot_path(save_dir, slot)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not p.is_file():
        return JSONResponse({"exists": False, "mtimeNs": None, "fileSize": None})
    st = p.stat()
    return JSONResponse(
        {"exists": True, "mtimeNs": st.st_mtime_ns, "fileSize": st.st_size},
        headers={"Cache-Control": "no-store"},
    )


@app.get("/api/analyze/slot/{slot}")
def analyze_slot(slot: int) -> JSONResponse:
    save_dir = find_save_directory()
    if save_dir is None:
        raise HTTPException(status_code=404, detail="未自动找到本机丝之歌存档目录，请直接拖拽 .dat 存档文件到页面分析。")
    try:
        p = get_slot_path(save_dir, slot)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    if not p.is_file():
        raise HTTPException(status_code=404, detail=f"存档槽 {slot}（{p.name}）不存在。")
    try:
        save_data = read_and_decode_save(p)
        result = analyzer.analyze(save_data, slot=slot, file_name=p.name, file_path=p)
        return JSONResponse(result, headers={"Cache-Control": "no-store"})
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"解析存档槽 {slot} 失败：{exc}")


@app.post("/api/analyze/upload")
async def analyze_upload(
    request: Request,
    filename: str = Query(default="uploaded.dat"),
) -> JSONResponse:
    try:
        raw = await request.body()
        save_data = decode_save_bytes(raw)
        result = analyzer.analyze(save_data, slot=None, file_name=filename, file_path=None)
        return JSONResponse(result, headers={"Cache-Control": "no-store"})
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"无法解析上传的存档文件：{exc}")


def main() -> None:
    parser = argparse.ArgumentParser(description="空洞骑士：丝之歌 本地只读存档分析器")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--no-browser", action="store_true")
    args = parser.parse_args()

    url = f"http://{args.host}:{args.port}"
    print("=" * 56)
    print("  《空洞骑士：丝之歌》本地存档全材料统计与补漏分析器")
    print(f"  访问地址: {url}")
    print("  运行模式: 纯只读共享读取（不会修改或锁定原存档）")
    print("  关闭本窗口即可停止本地服务。")
    print("=" * 56)

    if not args.no_browser:
        def _open() -> None:
            time.sleep(0.8)
            webbrowser.open(url)
        threading.Thread(target=_open, daemon=True).start()

    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
