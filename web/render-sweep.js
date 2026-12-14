window.SZG = window.SZG || {};

window.SZG.renderRegionSweep = function renderRegionSweep(data, state) {
  const esc = window.SZG.escapeHtml;
  const regions = data.regionSweep || [];
  const coreCats = (data.categories || []).filter((c) => c.isCore);
  const selectedCats = state.sweepCats;
  const onlyMissing = state.sweepOnlyMissing;
  const showCollected = state.sweepShowCollected;
  const keyword = (state.sweepSearch || "").trim().toLowerCase();
  const isDetail = state.spoilerMode === "detail";

  const catCheckboxesHtml = coreCats.map((c) => `
    <label class="check-pill">
      <input type="checkbox" data-sweep-cat="${esc(c.id)}" ${selectedCats.has(c.id) ? "checked" : ""} />
      ${esc(c.zhName)}
    </label>
  `).join("");

  const filteredRegions = regions.map((r) => {
    const items = (r.items || []).filter((it) => selectedCats.has(it.category));
    const missingCount = items.filter((it) => !it.collected).length;
    const collectedCount = items.length - missingCount;
    return { ...r, filteredItems: items, filteredTotal: items.length, filteredMissing: missingCount, filteredCollected: collectedCount };
  }).filter((r) => {
    if (r.filteredTotal === 0) return false;
    if (onlyMissing && r.filteredMissing === 0) return false;
    if (!keyword) return true;
    if ((r.zoneZh || "").toLowerCase().includes(keyword)) return true;
    if (isDetail) {
      return r.filteredItems.some((it) =>
        `${it.detailTitle || ""} ${it.detailNote || ""} ${it.scene || ""}`.toLowerCase().includes(keyword)
      );
    }
    return false;
  }).sort((a, b) => {
    if ((a.filteredMissing === 0) !== (b.filteredMissing === 0)) {
      return a.filteredMissing === 0 ? 1 : -1;
    }
    if (b.filteredMissing !== a.filteredMissing) {
      return b.filteredMissing - a.filteredMissing;
    }
    return (a.zoneZh || "").localeCompare(b.zoneZh || "", "zh-CN");
  });

  const totalFilteredMissing = filteredRegions.reduce((acc, r) => acc + r.filteredMissing, 0);

  const listHtml = filteredRegions.length === 0
    ? `<div class="empty-state">${selectedCats.size === 0 ? "请至少勾选一种核心材料进行扫图筛选。" : "🎉 当前筛选条件下没有遗漏点位！"}</div>`
    : filteredRegions.map((r) => {
        const isDone = r.filteredMissing === 0;
        const catPillsHtml = coreCats.map((c) => {
          if (!selectedCats.has(c.id)) return "";
          const sub = (r.byCategory || {})[c.id];
          if (!sub || sub.missing === 0) return "";
          return `<span class="sweep-pill">${esc(c.zhName)} ×${sub.missing}</span>`;
        }).join("");

        const visibleItems = r.filteredItems.filter((it) => showCollected || !it.collected);
        const itemsHtml = visibleItems.length === 0
          ? `<div class="item-row"><span class="item-detail-note">该区域筛选品类均已集齐（勾选「显示已收集点位」可查看）</span></div>`
          : visibleItems.map((it) => {
              const srcCls = `src-${esc(it.sourceType || "world")}`;
              const statusHtml = it.collected
                ? `<span class="item-status collected">✓ 已拿</span>`
                : `<span class="item-status missing">● 漏拿</span>`;
              const detailHtml = isDetail
                ? `
                  <span class="item-detail-title">${esc(it.detailTitle || "")}</span>
                  ${it.detailNote ? `<span class="item-detail-note">${esc(it.detailNote)}</span>` : ""}
                `
                : `<span class="item-detail-note">${esc(r.zoneZh)} · ${it.collected ? "已收集" : "未收集（开启「详细排查」查看具体位置）"}</span>`;
              const rightHtml = isDetail && it.scene
                ? `<span class="item-scene-code">${esc(it.scene)}</span>`
                : "";
              const subBadge = it.subType
                ? `<span class="sub-badge sub-${esc(it.subType)}">${esc(it.subTypeZh || it.subType)}</span>`
                : "";
              return `
                <div class="item-row ${it.collected ? "collected" : ""}">
                  <div class="item-left">
                    ${statusHtml}
                    <span class="cat-badge">${esc(it.categoryZh || it.category)}</span>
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
                <span>${esc(r.zoneZh)}</span>
                <span class="tab-badge ${isDone ? "complete" : ""}">${isDone ? "✓ 已清完" : `共漏 ${r.filteredMissing} 项`}</span>
                ${catPillsHtml}
              </div>
              <div class="zone-progress">
                <span>已拿 <strong>${esc(r.filteredCollected)}</strong> / ${esc(r.filteredTotal)}</span>
              </div>
            </summary>
            <div class="zone-body">${itemsHtml}</div>
          </details>
        `;
      }).join("");

  return `
    <section class="panel">
      <div class="panel-header">
        <div>
          <h2 class="panel-title">按区域扫图（Region Sweep）</h2>
          <div class="panel-sub">将四大核心材料、迷途跳蚤与工具/技能按区域聚合，方便进入一个区域一次性清干净</div>
        </div>
        <div class="panel-sub">
          当前显示 <strong>${filteredRegions.length}</strong> 个区域 · 合计漏拿 <strong class="${totalFilteredMissing === 0 ? "num-done" : "num-missing"}">${totalFilteredMissing}</strong> 项
        </div>
      </div>

      <div class="filter-bar">
        <div class="filter-group">
          <label class="check-pill">
            <input type="checkbox" data-sweep-filter="onlyMissing" ${onlyMissing ? "checked" : ""} />
            仅看有漏拿的区域
          </label>
          <label class="check-pill">
            <input type="checkbox" data-sweep-filter="showCollected" ${showCollected ? "checked" : ""} />
            显示已收集点位
          </label>
          ${catCheckboxesHtml}
        </div>
        <input
          type="search"
          class="search-input"
          data-sweep-search="1"
          placeholder="${isDetail ? "搜索区域 / 房间 / 商店 / 任务…" : "搜索中文区域名…"}"
          value="${esc(state.sweepSearch || "")}"
        />
      </div>

      <div class="zone-list">${listHtml}</div>
    </section>
  `;
};
