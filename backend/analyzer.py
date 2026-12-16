import json
from datetime import datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple


class SaveAnalyzer:
    def __init__(self, data_path: Path):
        self.data_path = data_path
        self._mtime_ns: int = -1
        self._config: Dict[str, Any] = {}
        self._zone_by_id: Dict[int, Dict[str, Any]] = {}
        self._load_config()

    def _load_config(self) -> None:
        st = self.data_path.stat()
        if st.st_mtime_ns == self._mtime_ns and self._config:
            return
        with open(self.data_path, "r", encoding="utf-8") as f:
            self._config = json.load(f)
        self._mtime_ns = st.st_mtime_ns
        self._zone_by_id = {
            int(v["id"]): v for v in self._config.get("mapZones", {}).values() if "id" in v
        }

    @property
    def config(self) -> Dict[str, Any]:
        self._load_config()
        return self._config

    def zone_zh_from_id(self, zone_id: Any) -> str:
        self._load_config()
        try:
            zid = int(zone_id)
        except (TypeError, ValueError):
            return "未知区域"
        z = self._zone_by_id.get(zid)
        return z["zh"] if z else f"未知区域 ({zid})"

    def extract_slot_summary(
        self,
        save_data: Dict[str, Any],
        slot: Optional[int],
        file_name: str,
        file_path: Optional[Path] = None,
    ) -> Dict[str, Any]:
        pd = save_data.get("playerData") or {}
        play_seconds = float(pd.get("playTime") or 0.0)
        hours = int(play_seconds // 3600)
        minutes = int((play_seconds % 3600) // 60)

        last_saved = None
        mtime_ns = None
        file_size = None
        if file_path is not None and file_path.is_file():
            st = file_path.stat()
            mtime_ns = st.st_mtime_ns
            file_size = st.st_size
            last_saved = datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%d %H:%M:%S")

        return {
            "slot": slot,
            "exists": True,
            "fileName": file_name,
            "version": pd.get("version") or "未知",
            "playTimeSeconds": round(play_seconds, 1),
            "playTimeText": f"{hours}小时 {minutes:02d}分",
            "mapZoneId": pd.get("mapZone", 0),
            "mapZoneZh": self.zone_zh_from_id(pd.get("mapZone", 0)),
            "respawnScene": pd.get("respawnScene") or "",
            "completionPercentage": round(float(pd.get("completionPercentage") or 0.0), 1),
            "maxHealth": int(pd.get("maxHealthBase") or 5),
            "silkMax": int(pd.get("silkMax") or 9),
            "lastSaved": last_saved,
            "mtimeNs": mtime_ns,
            "fileSize": file_size,
        }

    def _eval_check(
        self,
        check: Dict[str, Any],
        pd: Dict[str, Any],
        pbools: Dict[Tuple[str, str], bool],
        quests: Dict[str, Dict[str, Any]],
        tools: Dict[str, Dict[str, Any]],
    ) -> bool:
        ctype = check.get("type")
        if ctype == "scene_bool":
            return bool(pbools.get((check.get("scene", ""), check.get("id", "")), False))
        if ctype == "pd_bool":
            return bool(pd.get(check.get("field", ""), False))
        if ctype == "pd_int_gte":
            val = pd.get(check.get("field", ""), 0)
            return int(val or 0) >= int(check.get("value", 1))
        if ctype == "quest_completed":
            q = quests.get(check.get("quest", "")) or {}
            return bool(q.get("IsCompleted", False))
        if ctype == "tool_unlocked":
            t = tools.get(check.get("tool", "")) or {}
            return bool(t.get("IsUnlocked", False))
        if ctype == "any":
            return any(self._eval_check(sub, pd, pbools, quests, tools) for sub in check.get("conditions", []))
        if ctype == "all":
            conds = check.get("conditions", [])
            return bool(conds) and all(self._eval_check(sub, pd, pbools, quests, tools) for sub in conds)
        return False

    def analyze(
        self,
        save_data: Dict[str, Any],
        slot: Optional[int] = None,
        file_name: str = "uploaded.dat",
        file_path: Optional[Path] = None,
    ) -> Dict[str, Any]:
        cfg = self.config
        pd = save_data.get("playerData") or {}
        sd = save_data.get("sceneData") or {}

        pbools: Dict[Tuple[str, str], bool] = {
            (entry.get("SceneName", ""), entry.get("ID", "")): bool(entry.get("Value", False))
            for entry in (sd.get("persistentBools") or {}).get("serializedList") or []
            if isinstance(entry, dict)
        }
        collectables: Dict[str, int] = {
            entry.get("Name", ""): int((entry.get("Data") or {}).get("Amount") or 0)
            for entry in (pd.get("Collectables") or {}).get("savedData") or []
            if isinstance(entry, dict)
        }
        quests: Dict[str, Dict[str, Any]] = {
            entry.get("Name", ""): (entry.get("Data") or {})
            for entry in (pd.get("QuestCompletionData") or {}).get("savedData") or []
            if isinstance(entry, dict)
        }
        tools: Dict[str, Dict[str, Any]] = {
            entry.get("Name", ""): (entry.get("Data") or {})
            for entry in (pd.get("Tools") or {}).get("savedData") or []
            if isinstance(entry, dict)
        }
        crests_save: Dict[str, Dict[str, Any]] = {
            entry.get("Name", ""): (entry.get("Data") or {})
            for entry in (pd.get("ToolEquips") or {}).get("savedData") or []
            if isinstance(entry, dict)
        }

        source_labels = cfg.get("sourceTypeLabels", {})
        current_crest_id = pd.get("CurrentCrestID") or ""

        # 1. Crest breakdown for Memory Lockets
        crest_breakdown: List[Dict[str, Any]] = []
        locket_used_total = 0
        locket_slots_total = 0
        for crest_cfg in cfg.get("crests", []):
            versions = crest_cfg["versions"]
            active_version = None
            for v in versions:
                if (crests_save.get(v) or {}).get("IsUnlocked"):
                    active_version = v
            is_unlocked = active_version is not None
            slots_save = (crests_save.get(active_version) or {}).get("Slots") or [] if active_version else []
            slot_details = []
            used_on_crest = 0
            for slot_cfg in crest_cfg["lockedSlots"]:
                idx = slot_cfg["index"]
                opened = bool(idx < len(slots_save) and (slots_save[idx] or {}).get("IsUnlocked"))
                if opened:
                    used_on_crest += 1
                slot_details.append({
                    "index": idx,
                    "type": slot_cfg["type"],
                    "typeZh": slot_cfg["typeZh"],
                    "opened": opened,
                })
            locked_total = int(crest_cfg["lockedSlotsCount"])
            locket_used_total += used_on_crest
            locket_slots_total += locked_total
            crest_breakdown.append({
                "id": crest_cfg["id"],
                "zhName": crest_cfg["zhName"],
                "isUnlocked": is_unlocked,
                "isEquipped": current_crest_id in versions,
                "activeVersion": active_version,
                "totalSlots": int(crest_cfg["totalSlots"]),
                "defaultSlots": int(crest_cfg["defaultSlots"]),
                "lockedSlotsCount": locked_total,
                "openedSlotsCount": used_on_crest,
                "remainingSlotsCount": locked_total - used_on_crest,
                "slots": slot_details,
            })

        # 2. Craftmetal consumption breakdown
        craft_breakdown: List[Dict[str, Any]] = []
        metal_used_total = 0
        for sink in cfg.get("craftmetalSinks", []):
            unlocked_variants = [t for t in sink["tools"] if (tools.get(t) or {}).get("IsUnlocked")]
            crafted = len(unlocked_variants) > 0
            if crafted:
                metal_used_total += 1
            craft_breakdown.append({
                "id": sink["id"],
                "zhName": sink["zhName"],
                "source": sink["source"],
                "crafted": crafted,
                "unlockedVariant": unlocked_variants[0] if unlocked_variants else None,
            })

        # 3. Simple Key doors breakdown
        door_breakdown: List[Dict[str, Any]] = []
        key_used_total = 0
        for door in cfg.get("simpleKeyDoors", []):
            if "check" in door:
                opened = self._eval_check(door["check"], pd, pbools, quests, tools)
            else:
                opened = bool(pbools.get((door["scene"], door["persistentId"]), False))
            if opened:
                key_used_total += 1
            door_breakdown.append({
                "id": door["id"],
                "zhName": door["zhName"],
                "zoneZh": door["zoneZh"],
                "scene": door["scene"],
                "opened": opened,
            })

        # 4. Evaluate all points from collectibles.json
        points_by_cat: Dict[str, List[Dict[str, Any]]] = {}
        for pt in cfg.get("points", []):
            collected = self._eval_check(pt["check"], pd, pbools, quests, tools)
            cat_id = pt["category"]
            item = {
                "id": pt["id"],
                "category": cat_id,
                "subType": pt.get("subType"),
                "subTypeZh": pt.get("subTypeZh"),
                "sourceType": pt["sourceType"],
                "sourceTypeZh": source_labels.get(pt["sourceType"], pt["sourceType"]),
                "mapZone": pt["mapZone"],
                "zoneZh": pt["zoneZh"],
                "scene": pt["scene"],
                "detailTitle": pt["detailTitle"],
                "detailNote": pt.get("detailNote", ""),
                "collected": collected,
            }
            points_by_cat.setdefault(cat_id, []).append(item)

        # 5. Compute derived stats per category
        max_health_base = int(pd.get("maxHealthBase") or 5)
        heart_pieces = int(pd.get("heartPieces") or 0)
        silk_max = int(pd.get("silkMax") or 9)
        silk_spool_parts = int(pd.get("silkSpoolParts") or 0)
        nail_upgrades = int(pd.get("nailUpgrades") or 0)

        flea_ordinary_saved = sum(
            1 for k, v in pd.items() if k.startswith("SavedFlea_") and bool(v)
        )
        flea_special_fields = ("CaravanLechSaved", "MetTroupeHunterWild", "tamedGiantFlea")
        flea_special_saved = sum(1 for k in flea_special_fields if bool(pd.get(k)))
        flea_order_list = pd.get("FleasCollectedTargetOrder")
        flea_derived_total = (
            len(flea_order_list)
            if isinstance(flea_order_list, list) and (len(flea_order_list) > 0 or (flea_ordinary_saved + flea_special_saved) == 0)
            else (flea_ordinary_saved + flea_special_saved)
        )

        # Official ToolItemManager.GetCount deduplication from playerData.Tools + skill pd_bools
        non_counted_tools = {"Extractor", "Silk Snare"}
        tool_count_key_alias = {
            "Curve Claws Upgraded": "Curve Claws",
            "Dazzle Bind Upgraded": "Dazzle Bind",
            "Mosscreep Tool 2": "Mosscreep Tool 1",
            "Shell Satchel": "Dead Mans Purse",
            "WebShot Forge": "SilkShot",
            "WebShot Architect": "SilkShot",
            "WebShot Weaver": "SilkShot",
        }
        skill_alt_fields = {
            "Silk Spear": "hasNeedleThrow",
            "Thread Sphere": "hasThreadSphere",
            "Parry": "hasParry",
            "Silk Charge": "hasSilkCharge",
            "Silk Bomb": "hasSilkBomb",
            "Silk Boss Needle": "hasSilkBossNeedle",
        }
        unlocked_skill_keys = {
            sname for sname, pdfield in skill_alt_fields.items()
            if (tools.get(sname) or {}).get("IsUnlocked") or bool(pd.get(pdfield, False))
        }
        unlocked_rby_keys = set()
        for tname, tdata in tools.items():
            if not (tdata or {}).get("IsUnlocked"):
                continue
            if tname in non_counted_tools or tname in skill_alt_fields:
                continue
            unlocked_rby_keys.add(tool_count_key_alias.get(tname, tname))
        tool_rby_count = len(unlocked_rby_keys)
        tool_skill_count = len(unlocked_skill_keys)
        tool_derived_total = tool_rby_count + tool_skill_count

        derived_map: Dict[str, Tuple[Optional[int], Optional[int], Optional[int], str]] = {
            "memory_locket": (
                collectables.get("Crest Socket Unlocker", 0) + locket_used_total,
                locket_used_total,
                collectables.get("Crest Socket Unlocker", 0),
                f"背包剩余({collectables.get('Crest Socket Unlocker', 0)}) + 纹章已开锁槽({locket_used_total})",
            ),
            "mask_shard": (
                (max_health_base - 5) * 4 + heart_pieces,
                (max_health_base - 5) * 4,
                heart_pieces,
                f"({max_health_base} - 5) × 4 + 零散碎片({heart_pieces})",
            ),
            "spool_fragment": (
                (silk_max - 9) * 2 + silk_spool_parts,
                (silk_max - 9) * 2,
                silk_spool_parts,
                f"({silk_max} - 9) × 2 + 零散碎片({silk_spool_parts})",
            ),
            "craftmetal": (
                collectables.get("Tool Metal", 0) + metal_used_total,
                metal_used_total,
                collectables.get("Tool Metal", 0),
                f"背包剩余({collectables.get('Tool Metal', 0)}) + 已打造工具({metal_used_total})",
            ),
            "lost_flea": (
                flea_derived_total,
                flea_ordinary_saved,
                flea_special_saved,
                f"存档 FleasCollectedTargetOrder 长度({flea_derived_total})；普通跳蚤({flea_ordinary_saved}/27) + 特殊跳蚤({flea_special_saved}/3)",
            ),
            "tool_skill": (
                tool_derived_total,
                tool_rby_count,
                tool_skill_count,
                f"playerData.Tools 按官方 CountKey 去重({tool_derived_total})：红蓝黄工具({tool_rby_count}/56) + 灵丝技能({tool_skill_count}/6)",
            ),
            "pale_oil": (
                collectables.get("Pale_Oil", 0) + max(0, nail_upgrades - 1),
                max(0, nail_upgrades - 1),
                collectables.get("Pale_Oil", 0),
                f"背包剩余({collectables.get('Pale_Oil', 0)}) + 付费锻针次数({max(0, nail_upgrades - 1)})",
            ),
            "simple_key": (
                collectables.get("Simple Key", 0) + key_used_total,
                key_used_total,
                collectables.get("Simple Key", 0),
                f"背包剩余({collectables.get('Simple Key', 0)}) + 已开启锁门({key_used_total})",
            ),
        }

        categories_out: List[Dict[str, Any]] = []
        cat_lookup: Dict[str, Dict[str, Any]] = {}

        for cat_cfg in cfg.get("categories", []):
            cid = cat_cfg["id"]
            pts = points_by_cat.get(cid, [])
            total = len(pts)
            scanned_collected = sum(1 for p in pts if p["collected"])
            missing = total - scanned_collected

            if cid in derived_map:
                derived_collected, used_val, rem_val, formula_desc = derived_map[cid]
            else:
                # For user-extended custom categories without reverse-derived formula
                internal = cat_cfg.get("internalItem")
                rem_val = collectables.get(internal, 0) if internal else None
                used_val = None
                derived_collected = None
                formula_desc = "按点位清单统计"

            delta = (derived_collected - scanned_collected) if derived_collected is not None else 0
            is_consistent = (delta == 0)
            progress_pct = round((scanned_collected / total * 100.0), 1) if total > 0 else 100.0

            # Group points by Chinese region
            zones_map: Dict[str, Dict[str, Any]] = {}
            for p in pts:
                zk = p["mapZone"]
                if zk not in zones_map:
                    zones_map[zk] = {
                        "mapZone": zk,
                        "zoneZh": p["zoneZh"],
                        "total": 0,
                        "collected": 0,
                        "missing": 0,
                        "items": [],
                    }
                zobj = zones_map[zk]
                zobj["total"] += 1
                if p["collected"]:
                    zobj["collected"] += 1
                else:
                    zobj["missing"] += 1
                zobj["items"].append(p)

            zone_groups = []
            for zobj in zones_map.values():
                # Sort missing items before collected items inside each region
                zobj["items"].sort(key=lambda x: (1 if x["collected"] else 0, x["sourceType"], x["id"]))
                zobj["isComplete"] = zobj["missing"] == 0
                zone_groups.append(zobj)

            # Pin regions with missing items to the top (most missing first), then completed regions
            zone_groups.sort(key=lambda z: (1 if z["isComplete"] else 0, -z["missing"], z["zoneZh"]))

            cat_summary = {
                "id": cid,
                "zhName": cat_cfg["zhName"],
                "enName": cat_cfg.get("enName", ""),
                "isCore": bool(cat_cfg.get("isCore", False)),
                "description": cat_cfg.get("description", ""),
                "usedLabel": cat_cfg.get("usedLabel", "已使用"),
                "remLabel": cat_cfg.get("remLabel", "当前剩余"),
                "total": total,
                "scannedCollected": scanned_collected,
                "missing": missing,
                "derivedCollected": derived_collected,
                "used": used_val,
                "remaining": rem_val,
                "formulaDesc": formula_desc,
                "delta": delta,
                "isConsistent": is_consistent,
                "progressPct": progress_pct,
                "zones": zone_groups,
            }
            categories_out.append(cat_summary)
            cat_lookup[cid] = cat_summary

        # 6. Region Sweep aggregation across all core categories
        core_cat_ids = [c["id"] for c in cfg.get("categories", []) if c.get("isCore")]
        sweep_map: Dict[str, Dict[str, Any]] = {}
        for cid in core_cat_ids:
            czh = cat_lookup[cid]["zhName"]
            for p in points_by_cat.get(cid, []):
                zk = p["mapZone"]
                if zk not in sweep_map:
                    sweep_map[zk] = {
                        "mapZone": zk,
                        "zoneZh": p["zoneZh"],
                        "total": 0,
                        "collected": 0,
                        "missing": 0,
                        "byCategory": {
                            k: {"total": 0, "collected": 0, "missing": 0, "zhName": cat_lookup[k]["zhName"]}
                            for k in core_cat_ids
                        },
                        "items": [],
                    }
                r = sweep_map[zk]
                r["total"] += 1
                r["byCategory"][cid]["total"] += 1
                if p["collected"]:
                    r["collected"] += 1
                    r["byCategory"][cid]["collected"] += 1
                else:
                    r["missing"] += 1
                    r["byCategory"][cid]["missing"] += 1
                item_copy = dict(p)
                item_copy["categoryZh"] = czh
                r["items"].append(item_copy)

        region_sweep: List[Dict[str, Any]] = []
        for r in sweep_map.values():
            r["isComplete"] = r["missing"] == 0
            r["items"].sort(key=lambda x: (1 if x["collected"] else 0, core_cat_ids.index(x["category"]), x["sourceType"], x["id"]))
            region_sweep.append(r)

        region_sweep.sort(key=lambda r: (1 if r["isComplete"] else 0, -r["missing"], r["zoneZh"]))

        return {
            "saveInfo": self.extract_slot_summary(save_data, slot, file_name, file_path),
            "playerStats": {
                "maxHealthBase": max_health_base,
                "maxHealthLimit": 10,
                "heartPieces": heart_pieces,
                "silkMax": silk_max,
                "silkMaxLimit": 18,
                "silkSpoolParts": silk_spool_parts,
                "nailUpgrades": nail_upgrades,
                "nailUpgradesMax": 4,
            },
            "categories": categories_out,
            "crestBreakdown": {
                "totalLockedSlots": locket_slots_total,
                "totalOpenedSlots": locket_used_total,
                "totalRemainingSlots": locket_slots_total - locket_used_total,
                "crests": crest_breakdown,
            },
            "craftmetalBreakdown": craft_breakdown,
            "simpleKeyDoors": door_breakdown,
            "regionSweep": region_sweep,
            "schemaMeta": {
                "gameVersionExtracted": cfg.get("gameVersionExtracted", ""),
                "coreCategoryIds": core_cat_ids,
            },
        }
