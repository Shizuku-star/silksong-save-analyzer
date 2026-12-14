(() => {
  const esc = window.SZG.escapeHtml;
  const CORE_IDS = ["memory_locket", "mask_shard", "spool_fragment", "craftmetal", "lost_flea", "tool_skill"];

  const state = {
    saveDir: null,
    slots: [],
    activeSlot: null,
    uploadedFileName: null,
    lastMtimeNs: null,
    lastFileSize: null,
    analysis: null,
    activeTab: localStorage.getItem("szg_tab") || "overview",
    theme: localStorage.getItem("szg_theme") || "light",
    spoilerMode: localStorage.getItem("szg_spoiler") || "concise",
    autoWatch: true,
    catOnlyMissingZones: false,
    catShowCollected: false,
    catSubType: "all",
    catSearch: "",
    sweepOnlyMissing: true,
    sweepShowCollected: false,
    sweepSearch: "",
    sweepCats: new Set(CORE_IDS),
  };

  const els = {
    saveDirLabel: document.getElementById("saveDirLabel"),
    slotsGrid: document.getElementById("slotsGrid"),
    uploadedBanner: document.getElementById("uploadedBanner"),
    uploadedFileName: document.getElementById("uploadedFileName"),
    btnBackToLocal: document.getElementById("btnBackToLocal"),
    tabsBar: document.getElementById("tabsBar"),
    tabContent: document.getElementById("tabContent"),
    btnModeConcise: document.getElementById("btnModeConcise"),
    btnModeDetail: document.getElementById("btnModeDetail"),
    toggleWatch: document.getElementById("toggleWatch"),
    btnRefresh: document.getElementById("btnRefresh"),
    btnUpload: document.getElementById("btnUpload"),
    fileInput: document.getElementById("fileInput"),
    dropOverlay: document.getElementById("dropOverlay"),
    toast: document.getElementById("toast"),
    footerMeta: document.getElementById("footerMeta"),
    footerStatus: document.getElementById("footerStatus"),
  };

  let toastTimer = null;
  function showToast(msg) {
    els.toast.textContent = msg;
    els.toast.classList.remove("hidden");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => els.toast.classList.add("hidden"), 2800);
  }

  function applyTheme() {
    document.documentElement.setAttribute("data-theme", state.theme);
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.themeChoice === state.theme);
    });
  }

  function updateSpoilerButtons() {
    const isDetail = state.spoilerMode === "detail";
    els.btnModeConcise.classList.toggle("active", !isDetail);
    els.btnModeDetail.classList.toggle("active", isDetail);
  }

  function renderSlots() {
    els.saveDirLabel.textContent = state.saveDir
      ? `存档目录：${state.saveDir}`
      : "未自动检测到本机存档目录，请拖拽 .dat 文件分析";
    els.saveDirLabel.title = state.saveDir || "";

    els.slotsGrid.innerHTML = state.slots.map((s) => {
      if (!s.exists) {
        return `
          <div class="slot-card empty">
            <div class="slot-top"><span>存档槽 ${s.slot}</span><span>空</span></div>
            <div class="slot-zone">暂无存档</div>
            <div class="slot-sub"><span>${esc(s.fileName)}</span><span>-</span></div>
          </div>
        `;
      }
      if (s.error) {
        return `
          <button class="slot-card" type="button" data-slot="${s.slot}">
            <div class="slot-top"><span>存档槽 ${s.slot}</span><span class="num-missing">读取异常</span></div>
            <div class="slot-zone">${esc(s.error)}</div>
            <div class="slot-sub"><span>${esc(s.fileName)}</span><span>点击重试</span></div>
          </button>
        `;
      }
      const isActive = !state.uploadedFileName && state.activeSlot === s.slot;
      return `
        <button class="slot-card ${isActive ? "active" : ""}" type="button" data-slot="${s.slot}">
          <div class="slot-top">
            <span>存档槽 ${s.slot}（${esc(s.fileName)}）</span>
            <span class="slot-pct">${esc(s.completionPercentage)}%</span>
          </div>
          <div class="slot-zone">${esc(s.mapZoneZh || "未知区域")} · ${esc(s.playTimeText || "")}</div>
          <div class="slot-sub">
            <span>v${esc(s.version)}</span>
            <span>${esc(s.lastSaved || "")}</span>
          </div>
        </button>
      `;
    }).join("");

    if (state.uploadedFileName) {
      els.uploadedBanner.classList.remove("hidden");
      els.uploadedFileName.textContent = `当前正在分析手动导入文件：${state.uploadedFileName}（只读内存模式）`;
    } else {
      els.uploadedBanner.classList.add("hidden");
    }
  }

  function updateTabBadges() {
    const data = state.analysis;
    if (!data) return;
    for (const c of data.categories || []) {
      const badge = els.tabsBar.querySelector(`[data-badge="${c.id}"]`);
      if (!badge) continue;
      if (c.missing === 0) {
        badge.textContent = "✓";
        badge.classList.add("complete");
      } else {
        badge.textContent = `漏 ${c.missing}`;
        badge.classList.remove("complete");
      }
    }
    const sweepBadge = els.tabsBar.querySelector(`[data-badge="region_sweep"]`);
    if (sweepBadge) {
      const missingRegions = (data.regionSweep || []).filter((r) => r.missing > 0).length;
      if (missingRegions === 0) {
        sweepBadge.textContent = "✓";
        sweepBadge.classList.add("complete");
      } else {
        sweepBadge.textContent = `${missingRegions} 区`;
        sweepBadge.classList.remove("complete");
      }
    }
  }

  function renderActiveTab(preserveFocusSelector) {
    let focusPos = null;
    if (preserveFocusSelector && document.activeElement?.matches(preserveFocusSelector)) {
      focusPos = document.activeElement.selectionStart;
    }

    els.tabsBar.querySelectorAll(".tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === state.activeTab);
    });

    if (!state.analysis) {
      els.tabContent.innerHTML = `<div class="empty-state">暂无可展示的存档数据，请点击上方存档槽或拖拽 .dat 存档文件到页面。</div>`;
      return;
    }

    const d = state.analysis;
    if (state.activeTab === "overview") {
      els.tabContent.innerHTML = window.SZG.renderOverview(d, state);
    } else if (state.activeTab === "region_sweep") {
      els.tabContent.innerHTML = window.SZG.renderRegionSweep(d, state);
    } else {
      els.tabContent.innerHTML = window.SZG.renderCategoryTab(d, state.activeTab, state);
    }

    const ver = d.schemaMeta?.gameVersionExtracted || "";
    els.footerMeta.textContent = `资产基线：${ver || "本机提取"} · 配置文件：data/collectibles.json`;

    if (preserveFocusSelector && focusPos !== null) {
      const inp = els.tabContent.querySelector(preserveFocusSelector);
      if (inp) {
        inp.focus();
        inp.setSelectionRange(focusPos, focusPos);
      }
    }
  }

  async function loadSlots(selectDefault = false) {
    const resp = await fetch("/api/slots", { cache: "no-store" });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const payload = await resp.json();
    state.saveDir = payload.saveDir;
    state.slots = payload.slots || [];
    if (selectDefault && payload.defaultSlot) {
      state.activeSlot = payload.defaultSlot;
    }
    renderSlots();
  }

  function formatFetchError(err) {
    const msg = err?.message || String(err);
    if (msg === "Failed to fetch" || msg.includes("NetworkError")) {
      return "本地服务未运行（127.0.0.1:8765 未连接），请先运行「启动丝之歌存档分析器.bat」后再点击刷新。";
    }
    return msg;
  }

  async function loadSlotAnalysis(slot, silent = false) {
    if (!slot) return;
    try {
      const resp = await fetch(`/api/analyze/slot/${slot}`, { cache: "no-store" });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }
      const data = await resp.json();
      state.uploadedFileName = null;
      state.activeSlot = slot;
      state.analysis = data;
      state.lastMtimeNs = data.saveInfo?.mtimeNs ?? null;
      state.lastFileSize = data.saveInfo?.fileSize ?? null;
      renderSlots();
      updateTabBadges();
      renderActiveTab();
      const now = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      els.footerStatus.textContent = `已同步存档槽 ${slot}（${now}）`;
      if (!silent) showToast(`已加载存档槽 ${slot}（${data.saveInfo?.mapZoneZh || ""}）`);
    } catch (err) {
      const friendly = formatFetchError(err);
      els.tabContent.innerHTML = `<div class="empty-state">读取失败：${esc(friendly)}</div>`;
      showToast(friendly);
    }
  }

  async function uploadSaveFile(file) {
    try {
      const buf = await file.arrayBuffer();
      const resp = await fetch(`/api/analyze/upload?filename=${encodeURIComponent(file.name)}`, {
        method: "POST",
        headers: { "Content-Type": "application/octet-stream" },
        body: buf,
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }
      state.analysis = await resp.json();
      state.uploadedFileName = file.name;
      renderSlots();
      updateTabBadges();
      renderActiveTab();
      els.footerStatus.textContent = `已只读解析导入文件：${file.name}`;
      showToast(`已成功解析 ${file.name}`);
    } catch (err) {
      showToast(`解析导入文件失败：${err.message}`);
    }
  }

  async function pollSaveChange() {
    if (!state.autoWatch || state.uploadedFileName || !state.activeSlot) return;
    try {
      const resp = await fetch(`/api/slot/${state.activeSlot}/meta`, { cache: "no-store" });
      if (!resp.ok) return;
      const meta = await resp.json();
      if (!meta.exists) return;
      if (state.lastMtimeNs !== null && (meta.mtimeNs !== state.lastMtimeNs || meta.fileSize !== state.lastFileSize)) {
        await loadSlots(false);
        await loadSlotAnalysis(state.activeSlot, true);
        showToast(`检测到存档槽 ${state.activeSlot} 更新，已自动刷新！`);
      }
    } catch (_) {
      // Ignore transient poll errors
    }
  }

  function bindEvents() {
    document.querySelectorAll("[data-theme-choice]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.theme = btn.dataset.themeChoice;
        localStorage.setItem("szg_theme", state.theme);
        applyTheme();
      });
    });

    els.btnModeConcise.addEventListener("click", () => {
      state.spoilerMode = "concise";
      localStorage.setItem("szg_spoiler", "concise");
      updateSpoilerButtons();
      renderActiveTab();
    });
    els.btnModeDetail.addEventListener("click", () => {
      state.spoilerMode = "detail";
      localStorage.setItem("szg_spoiler", "detail");
      updateSpoilerButtons();
      renderActiveTab();
    });

    els.toggleWatch.addEventListener("change", () => {
      state.autoWatch = els.toggleWatch.checked;
      showToast(state.autoWatch ? "已开启自动监听存档变化" : "已暂停自动监听");
    });

    els.btnRefresh.addEventListener("click", async () => {
      await loadSlots(false);
      if (!state.uploadedFileName && state.activeSlot) {
        await loadSlotAnalysis(state.activeSlot, false);
      }
    });

    els.btnUpload.addEventListener("click", () => els.fileInput.click());
    els.fileInput.addEventListener("change", (e) => {
      const file = e.target.files?.[0];
      if (file) uploadSaveFile(file);
      e.target.value = "";
    });

    els.btnBackToLocal.addEventListener("click", () => {
      state.uploadedFileName = null;
      if (state.activeSlot) loadSlotAnalysis(state.activeSlot, false);
      else renderSlots();
    });

    els.slotsGrid.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-slot]");
      if (!btn) return;
      loadSlotAnalysis(Number(btn.dataset.slot), false);
    });

    els.tabsBar.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab-btn");
      if (!btn) return;
      state.activeTab = btn.dataset.tab;
      localStorage.setItem("szg_tab", state.activeTab);
      renderActiveTab();
    });

    els.tabContent.addEventListener("click", (e) => {
      const jump = e.target.closest("[data-jump-tab]");
      if (jump) {
        state.activeTab = jump.dataset.jumpTab;
        localStorage.setItem("szg_tab", state.activeTab);
        renderActiveTab();
        return;
      }
      const subBtn = e.target.closest("[data-cat-subtype]");
      if (subBtn) {
        state.catSubType = subBtn.dataset.catSubtype;
        renderActiveTab();
      }
    });

    els.tabContent.addEventListener("change", (e) => {
      const t = e.target;
      if (t.dataset.catFilter === "onlyMissingZones") {
        state.catOnlyMissingZones = t.checked;
        renderActiveTab();
      } else if (t.dataset.catFilter === "showCollected") {
        state.catShowCollected = t.checked;
        renderActiveTab();
      } else if (t.dataset.sweepFilter === "onlyMissing") {
        state.sweepOnlyMissing = t.checked;
        renderActiveTab();
      } else if (t.dataset.sweepFilter === "showCollected") {
        state.sweepShowCollected = t.checked;
        renderActiveTab();
      } else if (t.dataset.sweepCat) {
        if (t.checked) state.sweepCats.add(t.dataset.sweepCat);
        else state.sweepCats.delete(t.dataset.sweepCat);
        renderActiveTab();
      }
    });

    els.tabContent.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.catSearch) {
        state.catSearch = t.value;
        renderActiveTab("[data-cat-search]");
      } else if (t.dataset.sweepSearch) {
        state.sweepSearch = t.value;
        renderActiveTab("[data-sweep-search]");
      }
    });

    let dragDepth = 0;
    window.addEventListener("dragenter", (e) => {
      e.preventDefault();
      dragDepth++;
      els.dropOverlay.classList.remove("hidden");
    });
    window.addEventListener("dragover", (e) => e.preventDefault());
    window.addEventListener("dragleave", () => {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) els.dropOverlay.classList.add("hidden");
    });
    window.addEventListener("drop", (e) => {
      e.preventDefault();
      dragDepth = 0;
      els.dropOverlay.classList.add("hidden");
      const file = e.dataTransfer?.files?.[0];
      if (file) uploadSaveFile(file);
    });
  }

  async function init() {
    applyTheme();
    updateSpoilerButtons();
    bindEvents();
    try {
      await loadSlots(true);
      if (state.activeSlot) {
        await loadSlotAnalysis(state.activeSlot, true);
      } else {
        renderActiveTab();
      }
    } catch (err) {
      els.tabContent.innerHTML = `<div class="empty-state">初始化失败：${esc(err.message)}</div>`;
    }
    setInterval(pollSaveChange, 2500);
  }

  init();
})();
