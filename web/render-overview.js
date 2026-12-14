window.SZG = window.SZG || {};

window.SZG.escapeHtml = function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
};

window.SZG.renderOverview = function renderOverview(data, state) {
  const esc = window.SZG.escapeHtml;
  const info = data.saveInfo || {};
  const stats = data.playerStats || {};
  const cats = data.categories || [];
  const crestData = data.crestBreakdown || { crests: [] };
  const craftList = data.craftmetalBreakdown || [];
  const doorsList = data.simpleKeyDoors || [];
  const isDetail = state.spoilerMode === "detail";

  const statsHtml = `
    <div class="stats-strip">
      <div class="stat-box">
        <div class="stat-label">完成度</div>
        <div class="stat-value">${esc(info.completionPercentage ?? 0)}%</div>
        <div class="stat-extra">版本 ${esc(info.version || "未知")}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">生命值上限</div>
        <div class="stat-value">${esc(stats.maxHealthBase)} / ${esc(stats.maxHealthLimit)}</div>
        <div class="stat-extra">零散面具碎片：${esc(stats.heartPieces)} / 4</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">灵丝上限</div>
        <div class="stat-value">${esc(stats.silkMax)} / ${esc(stats.silkMaxLimit)}</div>
        <div class="stat-extra">零散灵丝轴碎片：${esc(stats.silkSpoolParts)} / 2</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">织针强化</div>
        <div class="stat-value">+${esc(stats.nailUpgrades)} / ${esc(stats.nailUpgradesMax)}</div>
        <div class="stat-extra">当前区域：${esc(info.mapZoneZh || "未知")}</div>
      </div>
      <div class="stat-box">
        <div class="stat-label">游玩时长</div>
        <div class="stat-value">${esc(info.playTimeText || "-")}</div>
        <div class="stat-extra">${esc(info.lastSaved || info.fileName || "")}</div>
      </div>
    </div>
  `;

  const cardsHtml = cats.map((c) => {
    const collected = c.derivedCollected !== null && c.derivedCollected !== undefined
      ? c.derivedCollected : c.scannedCollected;
    const isDone = c.missing === 0;
    const clickAttr = c.isCore ? `data-jump-tab="${esc(c.id)}"` : "";
    const clickCls = c.isCore ? "clickable" : "";
    const pct = Math.min(100, Math.max(0, Number(c.progressPct || 0)));
    return `
      <div class="mat-card ${clickCls}" ${clickAttr}>
        <div class="mat-card-head">
          <span class="mat-name">${esc(c.zhName)}</span>
          <span class="mat-tag">${c.isCore ? "核心补漏 →" : "附带统计"}</span>
        </div>
        <div class="mat-nums">
          <div>
            <div class="mat-num-val">${esc(collected)}</div>
            <div class="mat-num-lbl">累计已获得</div>
          </div>
          <div>
            <div class="mat-num-val">${c.used !== null ? esc(c.used) : "-"}</div>
            <div class="mat-num-lbl">${esc(c.usedLabel || "已使用")}</div>
          </div>
          <div>
            <div class="mat-num-val num-accent">${c.remaining !== null ? esc(c.remaining) : "-"}</div>
            <div class="mat-num-lbl">${esc(c.remLabel || "当前剩余")}</div>
          </div>
        </div>
        <div class="mat-progress-row">
          <span>全图进度 ${esc(c.scannedCollected)} / ${esc(c.total)}（${esc(pct)}%）</span>
          <span class="${isDone ? "num-done" : "num-missing"}">${isDone ? "✓ 已全收集" : `漏 ${c.missing}`}</span>
        </div>
        <div class="progress-track">
          <div class="progress-fill ${isDone ? "done" : ""}" style="width:${pct}%"></div>
        </div>
      </div>
    `;
  }).join("");

  const tableRows = cats.map((c) => {
    const derived = c.derivedCollected !== null && c.derivedCollected !== undefined ? c.derivedCollected : "-";
    const checkText = c.isConsistent
      ? `<span class="num-done">✓ 一致</span>`
      : `<span class="num-missing">⚠ 差 ${c.delta > 0 ? "+" + c.delta : c.delta}</span>`;
    return `
      <tr>
        <td><strong>${esc(c.zhName)}</strong></td>
        <td>${esc(derived)}</td>
        <td>${c.used !== null ? esc(c.used) : "-"}</td>
        <td class="num-accent">${c.remaining !== null ? esc(c.remaining) : "-"}</td>
        <td>${esc(c.scannedCollected)} / ${esc(c.total)}（${esc(c.progressPct)}%）</td>
        <td class="${c.missing === 0 ? "num-done" : "num-missing"}">${c.missing === 0 ? "已集齐" : `漏 ${c.missing}`}</td>
        <td>${checkText}</td>
      </tr>
    `;
  }).join("");

  const crestsHtml = (crestData.crests || []).map((cr) => {
    const unlocked = !!cr.isUnlocked;
    const hideLockedName = !unlocked && !isDetail;
    const displayName = hideLockedName ? "未解锁纹章（简洁模式隐藏）" : cr.zhName;
    const statusCls = cr.isEquipped ? "equipped" : (unlocked ? "unlocked" : "");
    const statusText = cr.isEquipped ? "当前装备" : (unlocked ? "已解锁" : "未获得");
    const pipsHtml = (cr.slots || []).map((s) => {
      const cls = s.opened ? `opened ${esc(s.type)}` : "";
      const txt = s.opened ? `✓ ${esc(s.typeZh)}` : `🔒 ${esc(s.typeZh)}`;
      return `<span class="slot-pip ${cls}">${txt}</span>`;
    }).join("");
    return `
      <div class="crest-card ${unlocked ? "" : "locked"} ${cr.isEquipped ? "equipped" : ""}">
        <div class="crest-head">
          <span>${esc(displayName)}</span>
          <span class="crest-status ${statusCls}">${statusText}</span>
        </div>
        <div class="crest-meta">
          扩展槽：已开 <strong>${esc(cr.openedSlotsCount)}</strong> / ${esc(cr.lockedSlotsCount)}（还差 ${esc(cr.remainingSlotsCount)} 个纪念盒）
        </div>
        <div class="slot-pips">${pipsHtml}</div>
      </div>
    `;
  }).join("");

  const craftChips = craftList.map((cm) => {
    const label = cm.crafted || isDetail ? `${cm.zhName}${isDetail && cm.source ? ` · ${cm.source}` : ""}` : "未打造工具（简洁模式隐藏）";
    return `<span class="mini-chip ${cm.crafted ? "done" : ""}">${cm.crafted ? "✓ " : "○ "}${esc(label)}</span>`;
  }).join("");

  const doorChips = doorsList.map((d) => {
    const label = d.opened || isDetail ? `${d.zhName}（${d.zoneZh}）` : `${d.zoneZh} · 未开启锁门`;
    return `<span class="mini-chip ${d.opened ? "done" : ""}">${d.opened ? "✓ " : "🔒 "}${esc(label)}</span>`;
  }).join("");

  return `
    ${statsHtml}
    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">全材料与收集品总览</h2>
        <span class="panel-sub">点击核心补漏卡片（含迷途跳蚤、工具与技能）可直接跳转对应标签页</span>
      </div>
      <div class="cards-grid">${cardsHtml}</div>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>材料名称</th>
              <th>累计已获得</th>
              <th>已使用 / 已合成</th>
              <th>当前剩余</th>
              <th>全图进度</th>
              <th>漏拿状态</th>
              <th>数据自检</th>
            </tr>
          </thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">忆境纪念盒 · 各纹章扩展槽消耗明细</h2>
        <span class="panel-sub">共 ${esc(crestData.totalLockedSlots || 0)} 个扩展槽：已开 ${esc(crestData.totalOpenedSlots || 0)} 个，待开 ${esc(crestData.totalRemainingSlots || 0)} 个</span>
      </div>
      <div class="crest-grid">${crestsHtml}</div>
    </section>

    <section class="panel">
      <div class="panel-header">
        <h2 class="panel-title">制造金属打造明细 &amp; 简易钥匙锁门状态</h2>
        <span class="panel-sub">${isDetail ? "当前为详细排查模式，已显示全部名称" : "当前为简洁模式，未解锁项名称已防剧透隐藏"}</span>
      </div>
      <div style="margin-bottom:10px;font-size:12px;color:var(--text-muted)">制造金属消耗（8 项）：</div>
      <div class="mini-list" style="margin-bottom:14px">${craftChips}</div>
      <div style="margin-bottom:10px;font-size:12px;color:var(--text-muted)">简易钥匙锁门（5 扇）：</div>
      <div class="mini-list">${doorChips}</div>
    </section>
  `;
};
