window.SZG = window.SZG || {};

window.SZG.renderCategoryTab = function renderCategoryTab(data, catId, state) {
  const esc = window.SZG.escapeHtml;
  const cat = (data.categories || []).find((c) => c.id === catId);
  if (!cat) {
    return `<div class="empty-state">未找到该材料分类数据。</div>`;
  }

  const isDetail = state.spoilerMode === "detail";
  const onlyMissingZones = state.catOnlyMissingZones;
  const showCollectedItems = state.catShowCollected;
  const keyword = (state.catSearch || "").trim().toLowerCase();

  const allItems = (cat.zones || []).flatMap((z) => z.items || []);
  const hasSubTypes = allItems.some((it) => !!it.subType);
  const subOrder = [
    { id: "red", label: "🔴 攻击(红)" },
    { id: "blue", label: "🔵 防御(蓝)" },
    { id: "yellow", label: "🟡 探索(黄)" },
    { id: "skill", label: "🟣 灵丝技能" },
  ];
  const activeSub = hasSubTypes ? (state.catSubType || "all") : "all";

  let subFilterHtml = "";
  if (hasSubTypes) {
    const pills = [
      `<button type="button" class="sub-filter-btn ${activeSub === "all" ? "active" : ""}" data-cat-subtype="all">全部（${cat.scannedCollected}/${cat.total}）</button>`,
    ];
    for (const s of subOrder) {
      const subset = allItems.filter((it) => it.subType === s.id);
      if (subset.length === 0) continue;
      const got = subset.filter((it) => it.collected).length;
      const miss = subset.length - got;
      const suffix = miss === 0 ? "✓" : `漏 ${miss}`;
      pills.push(
        `<button type="button" class="sub-filter-btn ${activeSub === s.id ? "active" : ""}" data-cat-subtype="${s.id}">${s.label} ${got}/${subset.length} · ${suffix}</button>`
      );
    }
    subFilterHtml = `<div class="subtype-bar">${pills.join("")}</div>`;
  }

  const zones = (cat.zones || []).map((z) => {
    const items = activeSub === "all"
      ? (z.items || [])
      : (z.items || []).filter((it) => it.subType === activeSub);
    const collected = items.filter((it) => it.collected).length;
    const missing = items.length - collected;
    return { ...z, items, total: items.length, collected, missing };
  }).filter((z) => {
    if (z.total === 0) return false;
    if (onlyMissingZones && z.missing === 0) return false;
    if (!keyword) return true;
    if ((z.zoneZh || "").toLowerCase().includes(keyword)) return true;
    if (isDetail) {
      return z.items.some((it) =>
        `${it.detailTitle || ""} ${it.detailNote || ""} ${it.scene || ""} ${it.subTypeZh || ""}`.toLowerCase().includes(keyword)
      );
    }
    return false;
  }).sort((a, b) => {
    if ((a.missing === 0) !== (b.missing === 0)) return a.missing === 0 ? 1 : -1;
    if (b.missing !== a.missing) return b.missing - a.missing;
    return (a.zoneZh || "").localeCompare(b.zoneZh || "", "zh-CN");
  });

  const zoneCardsHtml = zones.length === 0
    ? `<div class="empty-state">${cat.missing === 0 && onlyMissingZones ? "🎉 该品类已全图收集完成！" : "没有符合当前筛选条件的区域。"}</div>`
    : zones.map((z) => {
        const isDone = z.missing === 0;
        const visibleItems = z.items.filter((it) => showCollectedItems || !it.collected);
        const itemsHtml = visibleItems.length === 0
          ? `<div class="item-row"><span class="item-detail-note">该区域点位已全部收集（勾选「显示已收集点位」可查看明细）</span></div>`
          : visibleItems.map((it) => {
              const srcCls = `src-${esc(it.sourceType || "world")}`;
              const subBadge = it.subType
                ? `<span class="sub-badge sub-${esc(it.subType)}">${esc(it.subTypeZh || it.subType)}</span>`
                : "";
              const statusHtml = it.collected
                ? `<span class="item-status collected">✓ 已拿</span>`
                : `<span class="item-status missing">● 漏拿</span>`;
              const detailHtml = isDetail
                ? `
                  <span class="item-detail-title">${esc(it.detailTitle || "")}</span>
                  ${it.detailNote ? `<span class="item-detail-note">${esc(it.detailNote)}</span>` : ""}
                `
                : `<span class="item-detail-note">${esc(z.zoneZh)} · ${it.collected ? "已收集点位" : "未收集点位（切换「详细排查」可查看具体名称/房间/商店/任务）"}</span>`;
              const rightHtml = isDetail && it.scene
                ? `<span class="item-scene-code">${esc(it.scene)}</span>`
                : "";
              return `
                <div class="item-row ${it.collected ? "collected" : ""}">
                  <div class="item-left">
                    ${statusHtml}
                    ${subBadge}
                    <span class="src-badge ${srcCls}">${esc(it.sourceTypeZh || it.sourceType)}</span>
                    ${detailHtml}
                  </div>
                  ${rightHtml}
                </div>
              `;
            }).join("");

        return `
          <details class="zone-card ${isDone ? "complete" : "has-missing"}" ${isDone ? "" : "open"}>
            <summary class="zone-summary">
              <div class="zone-title">
                <span>${esc(z.zoneZh)}</span>
                <span class="tab-badge ${isDone ? "complete" : ""}">${isDone ? "✓ 已全拿" : `漏 ${z.missing} 个`}</span>
              </div>
              <div class="zone-progress">
                <span>已拿 <strong>${esc(z.collected)}</strong> / ${esc(z.total)}</span>
              </div>
            </summary>
            <div class="zone-body">${itemsHtml}</div>
          </details>
        `;
      }).join("");

  const selfCheckClass = cat.isConsistent ? "selfcheck-bar" : "selfcheck-bar warn";
  const derivedText = cat.derivedCollected !== null && cat.derivedCollected !== undefined
    ? `${cat.derivedCollected}`
    : "无反推公式";
  const selfCheckMsg = cat.isConsistent
    ? `✓ 数据自检通过：点位清单已拿数（${cat.scannedCollected}）与存档反推累计获得数（${derivedText}）完全一致（差值 0）。`
    : `⚠ 数据自检提示：点位清单已拿数（${cat.scannedCollected}）与存档反推累计获得数（${derivedText}）存在差额 ${cat.delta > 0 ? "+" + cat.delta : cat.delta}，可能存在未收录点位或特殊消耗。`;

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">${esc(cat.zhName)} <span class="tab-badge ${cat.missing === 0 ? "complete" : ""}">${cat.missing === 0 ? "✓ 全收集" : `全图漏 ${cat.missing} 个`}</span></h2>
          <div class="panel-sub">${esc(cat.description || "")}</div>
        </div>
        <div class="panel-sub">
          已获得 <strong>${esc(cat.derivedCollected ?? cat.scannedCollected)}</strong> / ${esc(cat.total)} ·
          ${esc(cat.usedLabel || "已使用")} <strong>${cat.used !== null ? esc(cat.used) : "-"}</strong> ·
          ${esc(cat.remLabel || "当前剩余")} <strong class="num-accent">${cat.remaining !== null ? esc(cat.remaining) : "-"}</strong>
        </div>
      </div>

      ${subFilterHtml}

      <div class="filter-bar">
        <div class="filter-group">
          <label class="check-pill">
            <input type="checkbox" data-cat-filter="onlyMissingZones" ${onlyMissingZones ? "checked" : ""} />
            仅看有漏拿的区域
          </label>
          <label class="check-pill">
            <input type="checkbox" data-cat-filter="showCollected" ${showCollectedItems ? "checked" : ""} />
            显示已收集点位
          </label>
        </div>
        <input
          type="search"
          class="search-input"
          data-cat-search="1"
          placeholder="${isDetail ? "搜索区域 / 名称 / 房间 / 商店 / 任务…" : "搜索中文区域名…"}"
          value="${esc(state.catSearch || "")}"
        />
      </div>

      <div class="zone-list">${zoneCardsHtml}</div>

      <div class="${selfCheckClass}">
        <span>${esc(selfCheckMsg)}</span>
        <span class="selfcheck-formula">反推公式：${esc(cat.formulaDesc || "-")}</span>
      </div>
    </section>
  `;
};
