import {
  DEFAULT_STATION_PINS,
  GROUPS,
  LANES_GLM_2,
  LANES_OUT_2,
  SINGLE_UNIT,
  STAGES,
  VALID_CYCLES,
  VALID_GROUPS
} from "./config.js";
import { dbClearAllPhotos } from "./db.js";
import {
  clearPersistedDeletedIds,
  getCycleItems,
  getCycleRoomPath,
  getExpectedPin,
  getStagePhotos,
  getStationKey,
  isItemFullyComplete,
  isUnitComplete,
  loadMergedItems,
  markPhotoDeletedPersisted,
  saveState,
  state
} from "./state.js";
import {
  attachStationRealtimeListeners,
  deleteFileFromGoogleDrive,
  encodeFbKey,
  getFbDb
} from "./sync.js";
import { escapeHtml, sanitizeStationName, sanitizeTextInput, showToast, slugify } from "./utils.js";
import { GOOGLE_DRIVE_SYNC_URL } from "./config.js";

// Modal & Scroll Lock Manager
let savedScrollY = 0;
export function syncBodyScrollLock() {
  const anyOpen = ["camView", "resultModal", "deletePhotoModal", "summaryModal", "addModal", "pinModal", "viewerModal", "resetModal", "diagModal", "helpModal"].some(
    id => !document.getElementById(id).classList.contains("hidden")
  );
  if (anyOpen) {
    if (!document.body.classList.contains("modal-open")) {
      savedScrollY = window.scrollY || window.pageYOffset || 0;
      document.body.style.top = `-${savedScrollY}px`;
      document.body.classList.add("modal-open");
    }
  } else if (document.body.classList.contains("modal-open")) {
    document.body.classList.remove("modal-open");
    document.body.style.top = "";
    window.scrollTo(0, savedScrollY);
  }
}

export function toggleModal(id, show) {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle("hidden", !show);
  syncBodyScrollLock();
}

// Custom Confirm Modal cho thao tác xóa ảnh
let pendingDeleteConfirmResolver = null;
export function askDeletePhotoConfirm(message) {
  if (pendingDeleteConfirmResolver) {
    pendingDeleteConfirmResolver(false);
    pendingDeleteConfirmResolver = null;
  }
  document.getElementById("deletePhotoConfirmText").textContent = message;
  toggleModal("deletePhotoModal", true);
  return new Promise(resolve => {
    pendingDeleteConfirmResolver = resolve;
  });
}

export function resolveDeleteConfirm(confirmed) {
  toggleModal("deletePhotoModal", false);
  if (pendingDeleteConfirmResolver) {
    const resolve = pendingDeleteConfirmResolver;
    pendingDeleteConfirmResolver = null;
    resolve(Boolean(confirmed));
  }
}

export function openPinManageModal() {
  document.getElementById("pinModalStationName").textContent = state.station;
  document.getElementById("oldPinInput").value = "";
  document.getElementById("newPinInput").value = "";
  document.getElementById("confirmPinInput").value = "";
  toggleModal("pinModal", true);
  setTimeout(() => document.getElementById("oldPinInput").focus(), 120);
}

export async function saveStationPin() {
  const currentExpected = getExpectedPin(state.station);
  const oldPin = document.getElementById("oldPinInput").value.trim();
  const newPin = document.getElementById("newPinInput").value.trim();
  const confirmPin = document.getElementById("confirmPinInput").value.trim();

  if (oldPin !== currentExpected) {
    document.getElementById("oldPinInput").classList.add("field-invalid");
    showToast(`Mã PIN hiện tại của ${state.station} không đúng (mặc định: ${DEFAULT_STATION_PINS[state.station] || "1234"}).`, "error", 3200);
    return;
  }
  document.getElementById("oldPinInput").classList.remove("field-invalid");
  if (!/^\d{4,6}$/.test(newPin)) {
    document.getElementById("newPinInput").classList.add("field-invalid");
    showToast("Mã PIN mới phải gồm 4 đến 6 chữ số.", "warning");
    return;
  }
  document.getElementById("newPinInput").classList.remove("field-invalid");
  if (newPin !== confirmPin) {
    document.getElementById("confirmPinInput").classList.add("field-invalid");
    showToast("Xác nhận mã PIN mới không khớp.", "warning");
    return;
  }
  document.getElementById("confirmPinInput").classList.remove("field-invalid");

  state.stationPins[state.station] = newPin;
  localStorage.setItem("etc_station_pins_v1", JSON.stringify(state.stationPins));
  const fbDb = getFbDb();
  if (state.fbReady && fbDb) {
    try { await fbDb.ref(`etc_stations/${getStationKey()}/pin`).set(newPin); } catch (e) {}
  }
  showToast(`Đã cập nhật mã PIN mới cho ${state.station}!`, "success");
  toggleModal("pinModal", false);
}

export function applyRoleUIState() {
  const isViewer = state.roleMode === "viewer";
  const addBtn = document.getElementById("addItemBtn");
  const resetBtn = document.getElementById("resetBtn");
  if (addBtn) addBtn.classList.toggle("hidden", isViewer);
  if (resetBtn) resetBtn.classList.toggle("hidden", isViewer);
}

export function selectStartRole(role) {
  state.roleMode = role;
  localStorage.setItem("etc_role_mode_v1", role);
  const sub = document.getElementById("startRoleSubtitle");
  if (sub) sub.textContent = role === "viewer" ? "Chế độ: Giám sát (Chỉ xem)" : "Chọn trạm & kỳ bảo dưỡng";
  applyRoleUIState();
}

export function openViewerModal() {
  const stSel = document.getElementById("viewerStationSelect");
  const cySel = document.getElementById("viewerCycleSelect");
  if (stSel) {
    if (state.station && !Array.from(stSel.options).some(o => o.value === state.station)) {
      const opt = document.createElement("option");
      opt.value = opt.textContent = state.station;
      stSel.appendChild(opt);
    }
    stSel.value = state.station || "Trạm QL12A";
  }
  if (cySel) cySel.value = state.cycleMode;
  toggleModal("viewerModal", true);
}

export function enterViewerModeFromModal() {
  const cleanStation = sanitizeStationName(document.getElementById("viewerStationSelect").value);
  const rawCycle = String(document.getElementById("viewerCycleSelect").value || "").trim();
  if (!cleanStation) {
    showToast("Vui lòng chọn Trạm thu phí hợp lệ để giám sát.", "warning");
    return;
  }
  if (!VALID_CYCLES.includes(rawCycle)) {
    showToast("Vui lòng chọn Kỳ bảo dưỡng hợp lệ.", "warning");
    return;
  }
  state.station = cleanStation;
  state.cycleMode = rawCycle;
  selectStartRole("viewer");
  toggleModal("viewerModal", false);
  launchListView(true);
}

export function switchToWorkerMode() {
  selectStartRole("worker");
  document.getElementById("viewerBanner").classList.add("hidden");
  renderList();
  showToast("Đã chuyển sang chế độ Kỹ thuật viên chụp ảnh.", "info");
}

export function validateStartForm(highlight = false) {
  const cleanStation = sanitizeStationName(state.station);
  const isStationOk = Boolean(cleanStation);
  const isCycleOk = VALID_CYCLES.includes(state.cycleMode);
  const isValid = isStationOk && isCycleOk;

  const submitBtn = document.getElementById("startSubmitBtn");
  if (submitBtn) {
    submitBtn.disabled = !isValid;
    submitBtn.classList.toggle("disabled", !isValid);
  }

  if (highlight) {
    const gridEl = document.getElementById("stationGrid");
    const inputEl = document.getElementById("customStationInput");
    const cycleEl = document.querySelector(".cycle-grid");
    [gridEl, inputEl, cycleEl].forEach(el => el && el.classList.remove("field-invalid"));
    if (!isStationOk) {
      if (gridEl) gridEl.classList.add("field-invalid");
      if (inputEl) inputEl.classList.add("field-invalid");
    }
    if (!isCycleOk && cycleEl) {
      cycleEl.classList.add("field-invalid");
    }
  }
  return { isValid, isStationOk, isCycleOk, cleanStation };
}

export function initStartView() {
  state.station = sanitizeStationName(state.station);
  if (state.station) {
    state.items = loadMergedItems(state.station);
  }
  const counts = { month: 0, quarter: 0, other: 0 };
  state.items.forEach(it => { if (counts[it.cycle] !== undefined) counts[it.cycle]++; });
  document.getElementById("monthCountHint").textContent = `${counts.month} mục (12 lần/năm)`;
  document.getElementById("quarterCountHint").textContent = `${counts.quarter} mục (4 lần/năm)`;
  document.getElementById("otherCountHint").textContent = `${counts.other} mục (2T/6T/Năm)`;

  if (!VALID_CYCLES.includes(state.cycleMode)) state.cycleMode = "month";

  let matchedPreset = false;
  document.querySelectorAll("#stationGrid .station-opt").forEach(btn => {
    const btnStation = sanitizeStationName(btn.dataset.station);
    const isMatch = Boolean(state.station) && btnStation === state.station;
    btn.classList.toggle("active", isMatch);
    if (isMatch) matchedPreset = true;
  });
  document.getElementById("customStationInput").value = matchedPreset ? "" : state.station;

  document.getElementById("cycleOptMonth").classList.toggle("active", state.cycleMode === "month");
  document.getElementById("cycleOptQuarter").classList.toggle("active", state.cycleMode === "quarter");
  document.getElementById("cycleOptOther").classList.toggle("active", state.cycleMode === "other");
  selectStartRole(state.roleMode || "worker");
  validateStartForm(false);
}

let customStationTimer = null;

export function selectStartStation(btn) {
  clearTimeout(customStationTimer);
  const picked = sanitizeStationName(btn && btn.dataset ? btn.dataset.station : "");
  if (!picked) {
    showToast("Tên trạm không hợp lệ.", "error");
    return;
  }
  state.station = picked;
  state.items = loadMergedItems(picked);
  document.querySelectorAll("#stationGrid .station-opt").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  const inputEl = document.getElementById("customStationInput");
  inputEl.value = "";
  inputEl.classList.remove("field-invalid");
  document.getElementById("stationGrid").classList.remove("field-invalid");
  saveState();
  initStartView();
  attachStationRealtimeListeners();
}

export function onCustomStationInput(val) {
  clearTimeout(customStationTimer);
  const cleaned = sanitizeStationName(val);
  document.querySelectorAll("#stationGrid .station-opt").forEach(b => b.classList.remove("active"));
  if (!cleaned) {
    state.station = "";
    validateStartForm(false);
    return;
  }
  state.station = cleaned;
  state.items = loadMergedItems(cleaned);
  document.getElementById("customStationInput").classList.remove("field-invalid");
  document.getElementById("stationGrid").classList.remove("field-invalid");
  saveState();
  validateStartForm(false);
  customStationTimer = setTimeout(() => {
    initStartView();
    attachStationRealtimeListeners();
  }, 250);
}

export function selectStartCycle(mode) {
  clearTimeout(customStationTimer);
  if (!VALID_CYCLES.includes(mode)) {
    showToast("Kỳ bảo dưỡng không hợp lệ.", "error");
    return;
  }
  state.cycleMode = mode;
  document.getElementById("cycleOptMonth").classList.toggle("active", mode === "month");
  document.getElementById("cycleOptQuarter").classList.toggle("active", mode === "quarter");
  document.getElementById("cycleOptOther").classList.toggle("active", mode === "other");
  const cycleEl = document.querySelector(".cycle-grid");
  if (cycleEl) cycleEl.classList.remove("field-invalid");
  saveState();
  validateStartForm(false);
  attachStationRealtimeListeners();
}

export function launchListView(isViewer) {
  clearTimeout(customStationTimer);
  const check = validateStartForm(true);
  if (!check.isValid) {
    showToast(!check.isStationOk ? "Bắt buộc chọn hoặc nhập tên Trạm thu phí hợp lệ!" : "Bắt buộc chọn Kỳ bảo trì, bảo dưỡng!", "warning");
    return;
  }
  state.station = check.cleanStation;
  state.items = loadMergedItems(check.cleanStation);
  state.activeGroup = "Tất cả";
  state.userToggledGroups = {};
  saveState();
  attachStationRealtimeListeners();
  applyRoleUIState();
  document.getElementById("startView").classList.add("hidden");
  document.getElementById("listView").classList.remove("hidden");
  document.getElementById("viewerBanner").classList.toggle("hidden", !isViewer);
  renderTabs();
  renderList();
  window.scrollTo(0, 0);
}

export function enterWorkView() {
  const check = validateStartForm(true);
  if (!check.isStationOk) {
    showToast("Vui lòng chọn trạm hoặc nhập tên trạm thu phí hợp lệ (không để trống/ký tự đặc biệt).", "warning", 3200);
    document.getElementById("customStationInput").focus();
    return;
  }
  if (!check.isCycleOk) {
    showToast("Vui lòng chọn kỳ bảo trì, bảo dưỡng bắt buộc.", "warning", 3000);
    return;
  }
  selectStartRole("worker");
  launchListView(false);
}

export function backToStartView() {
  clearTimeout(customStationTimer);
  document.getElementById("listView").classList.add("hidden");
  document.getElementById("startView").classList.remove("hidden");
  initStartView();
  window.scrollTo(0, 0);
}

export function renderTabs() {
  const cycleItems = getCycleItems();
  const availableGroups = GROUPS.filter(g => g === "Tất cả" || cycleItems.some(it => it.group === g));
  if (!availableGroups.includes(state.activeGroup)) state.activeGroup = "Tất cả";

  const container = document.getElementById("groupTabs");
  const prevScrollLeft = container.scrollLeft;
  container.innerHTML = availableGroups.map(g => `
    <button class="tab-chip ${state.activeGroup === g ? "active" : ""}" data-group="${escapeHtml(g)}">${escapeHtml(g)}</button>
  `).join("");
  container.scrollLeft = prevScrollLeft;
  const activeBtn = container.querySelector(".tab-chip.active");
  if (activeBtn && activeBtn.scrollIntoView) {
    activeBtn.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }
}

export function setFilter(f, btn) {
  state.statusFilter = f;
  document.querySelectorAll(".status-btn").forEach(b => b.classList.remove("active"));
  btn.classList.add("active");
  renderList();
}

export function updateHeaderStats() {
  document.getElementById("stationTitle").textContent = state.station;
  const modeLabels = { month: "Theo Tháng", quarter: "Theo Quý", other: "Kỳ khác" };
  document.getElementById("cycleBadgeLabel").textContent = modeLabels[state.cycleMode] || "Theo Quý";

  let totalUnits = 0, doneUnits = 0, totalPhotos = 0;
  getCycleItems().forEach(it => {
    it.units.forEach(u => {
      totalUnits++;
      let stagesDone = 0;
      [0, 1, 2].forEach(s => {
        const cnt = getStagePhotos(it.id, u, s).length;
        totalPhotos += cnt;
        if (cnt > 0) stagesDone++;
      });
      if (stagesDone === 3) doneUnits++;
    });
  });

  document.getElementById("doneUnitsCount").textContent = doneUnits;
  document.getElementById("totalUnitsCount").textContent = totalUnits;
  document.getElementById("photoCount").textContent = totalPhotos;

  const zipBtn = document.getElementById("exportZipBtn");
  document.getElementById("exportZipLabel").textContent = totalPhotos > 0 ? `Xuất ZIP (${totalPhotos})` : "Xuất ZIP";
  if (zipBtn) zipBtn.style.opacity = "1";
}

export function updateGroupAccordionBadge(groupName) {
  const accEl = Array.from(document.querySelectorAll(".acc-group")).find(el => el.dataset.group === groupName);
  if (!accEl) return;
  let grpTotalUnits = 0, grpDoneUnits = 0;
  getCycleItems().filter(it => it.group === groupName).forEach(it => {
    it.units.forEach(u => {
      grpTotalUnits++;
      if (isUnitComplete(it.id, u)) grpDoneUnits++;
    });
  });
  const grpAllDone = grpTotalUnits > 0 && grpDoneUnits === grpTotalUnits;
  accEl.classList.toggle("all-done", grpAllDone);
  const badgeEl = accEl.querySelector(".acc-badge");
  if (badgeEl) {
    badgeEl.classList.toggle("done", grpAllDone);
    badgeEl.textContent = `${grpDoneUnits}/${grpTotalUnits} xong${grpAllDone ? " ✓" : ""}`;
  }
}

export function updateSingleCard(itemId) {
  updateHeaderStats();
  const it = state.items.find(x => x.id === itemId);
  if (!it || state.statusFilter !== "all") {
    renderList();
    return;
  }
  const cardEl = document.getElementById(`card_${slugify(itemId)}`);
  if (!cardEl) {
    renderList();
    return;
  }
  const showGroupTag = !(state.activeGroup === "Tất cả" && !document.getElementById("searchInput").value.trim());
  const temp = document.createElement("div");
  temp.innerHTML = buildItemCardHtml(it, showGroupTag).trim();
  if (temp.firstElementChild) cardEl.replaceWith(temp.firstElementChild);
  updateGroupAccordionBadge(it.group);
}

export function buildItemCardHtml(it, showGroupTag) {
  const isViewer = state.roleMode === "viewer";
  const activeUnit = (state.selectedUnitByItem[it.id] && it.units.includes(state.selectedUnitByItem[it.id]))
    ? state.selectedUnitByItem[it.id] : it.units[0];
  const doneSubCount = it.units.filter(u => isUnitComplete(it.id, u)).length;
  const fullDone = doneSubCount === it.units.length;
  const eId = escapeHtml(it.id);

  const unitPillsHtml = it.units.length > 1 ? `
    <div class="subunit-pills">
      ${it.units.map(u => {
        const uCnt = [0, 1, 2].filter(s => getStagePhotos(it.id, u, s).length > 0).length;
        const uPhotos = [0, 1, 2].reduce((acc, s) => acc + getStagePhotos(it.id, u, s).length, 0);
        const uDone = uCnt === 3;
        return `
          <button class="sub-pill ${activeUnit === u ? "active" : ""} ${uDone ? "sub-done" : ""}"
                  data-action="select-unit" data-id="${eId}" data-unit="${escapeHtml(u)}">
            ${escapeHtml(u)} (${uCnt}/3${uPhotos > uCnt ? ` • ${uPhotos} ảnh` : ""})${uDone ? " ✓" : ""}
          </button>
        `;
      }).join("")}
    </div>
  ` : "";

  const activeStagesDone = [0, 1, 2].filter(s => getStagePhotos(it.id, activeUnit, s).length > 0).length;
  const activeTotalPhotos = [0, 1, 2].reduce((acc, s) => acc + getStagePhotos(it.id, activeUnit, s).length, 0);
  const eUnit = escapeHtml(activeUnit);

  return `
    <div id="card_${slugify(it.id)}" class="card ${fullDone ? "done" : ""}">
      <div class="card-header">
        <div>
          <span class="item-code">${eId}</span>
          ${it.freqLabel ? `<span class="item-cycle-tag">${escapeHtml(it.freqLabel)}</span>` : ""}
          ${showGroupTag ? `<span class="item-group-tag">${escapeHtml(it.group)}</span>` : ""}
          <div class="item-title">${escapeHtml(it.name)}</div>
        </div>
        <span class="unit-progress-badge ${fullDone ? "complete" : ""}">
          ${it.units.length > 1 ? `${doneSubCount}/${it.units.length} phần` : `${activeStagesDone}/3 bước (${activeTotalPhotos} ảnh)`}${fullDone ? " ✓" : ""}
        </span>
      </div>

      ${unitPillsHtml}

      <div class="stage-grid">
        ${[0, 1, 2].map(s => {
          const photos = getStagePhotos(it.id, activeUnit, s);
          const hasPhotos = photos.length > 0;
          return `
            <div class="stage-cell">
              <div class="stage-btn ${hasPhotos ? "captured" : ""}"
                   data-action="${hasPhotos ? "preview-photo" : "open-camera"}"
                   data-id="${eId}" data-unit="${eUnit}" data-stage="${s}" data-idx="${photos.length - 1}">
                <span class="stage-label-text">${STAGES[s].label}${hasPhotos ? ` (${photos.length})` : ""}</span>
                ${hasPhotos ? `
                  <div class="stage-thumbs-grid ${photos.length === 1 ? "single" : ""}">
                    ${photos.map((p, pIdx) => `
                      <div class="stage-thumb-item" data-action="preview-photo" data-id="${eId}" data-unit="${eUnit}" data-stage="${s}" data-idx="${pIdx}" title="Xem ảnh #${pIdx + 1}${p.subLane ? ` (${escapeHtml(p.subLane)})` : ""}">
                        <img src="${p.thumb || ""}" alt="ảnh ${pIdx + 1}" />
                        ${p.subLane ? `<span class="stage-thumb-lane">${escapeHtml(p.subLane.replace(/^Làn\s+/i, "L"))}</span>` : ""}
                        ${!isViewer ? `
                          <button class="stage-thumb-del" data-action="delete-photo" data-id="${eId}" data-unit="${eUnit}" data-stage="${s}" data-idx="${pIdx}" title="Xóa ảnh #${pIdx + 1}" aria-label="Xóa ảnh">
                            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>
                          </button>
                        ` : ""}
                      </div>
                    `).join("")}
                  </div>
                  ${!isViewer ? `
                    <button type="button" class="stage-add-more-btn" data-action="open-camera" data-id="${eId}" data-unit="${eUnit}" data-stage="${s}">
                      + Chụp thêm
                    </button>
                  ` : ""}
                ` : `
                  <div class="stage-empty-cue">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/></svg>
                    <span>${isViewer ? "Chưa có ảnh" : "Chạm chụp"}</span>
                  </div>
                `}
              </div>
            </div>
          `;
        }).join("")}
      </div>
    </div>
  `;
}

export function renderList() {
  updateHeaderStats();
  const q = document.getElementById("searchInput").value.trim().toLowerCase();
  const cycleItems = getCycleItems();

  const filtered = cycleItems.filter(it => {
    if (state.activeGroup !== "Tất cả" && it.group !== state.activeGroup) return false;
    if (q && !it.id.toLowerCase().includes(q) && !it.name.toLowerCase().includes(q)) return false;
    const fullDone = isItemFullyComplete(it);
    if (state.statusFilter === "done" && !fullDone) return false;
    if (state.statusFilter === "pending" && fullDone) return false;
    return true;
  });

  const listEl = document.getElementById("itemList");
  if (!filtered.length) {
    listEl.innerHTML = `<div style="text-align:center; color:#94a3b8; padding:24px;">Không có hạng mục phù hợp.</div>`;
    return;
  }

  if (state.activeGroup === "Tất cả" && !q) {
    const sections = [];
    GROUPS.filter(g => g !== "Tất cả").forEach(gName => {
      const itemsInGroup = filtered.filter(it => it.group === gName);
      if (!itemsInGroup.length) return;

      let grpTotalUnits = 0, grpDoneUnits = 0;
      getCycleItems().filter(it => it.group === gName).forEach(it => {
        it.units.forEach(u => {
          grpTotalUnits++;
          if (isUnitComplete(it.id, u)) grpDoneUnits++;
        });
      });
      const grpAllDone = grpTotalUnits > 0 && grpDoneUnits === grpTotalUnits;
      const isCollapsed = state.userToggledGroups[gName]
        ? !!state.collapsedGroups[gName]
        : grpAllDone;

      sections.push(`
        <div class="acc-group ${isCollapsed ? "" : "open"} ${grpAllDone ? "all-done" : ""}" data-group="${escapeHtml(gName)}">
          <button class="acc-header" data-action="toggle-group" data-group="${escapeHtml(gName)}">
            <div class="acc-header-left">
              <svg class="acc-chevron" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>
              <span class="acc-title">${escapeHtml(gName)}</span>
            </div>
            <span class="acc-badge ${grpAllDone ? "done" : ""}">${grpDoneUnits}/${grpTotalUnits} xong${grpAllDone ? " ✓" : ""}</span>
          </button>
          <div class="acc-body">
            ${itemsInGroup.map(it => buildItemCardHtml(it, false)).join("")}
          </div>
        </div>
      `);
    });
    listEl.innerHTML = sections.join("");
  } else {
    listEl.innerHTML = filtered.map(it => buildItemCardHtml(it, true)).join("");
  }
}

export function toggleAccordionGroup(gName) {
  let grpTotalUnits = 0, grpDoneUnits = 0;
  getCycleItems().filter(it => it.group === gName).forEach(it => it.units.forEach(u => {
    grpTotalUnits++;
    if (isUnitComplete(it.id, u)) grpDoneUnits++;
  }));
  const grpAllDone = grpTotalUnits > 0 && grpDoneUnits === grpTotalUnits;
  const currentlyCollapsed = state.userToggledGroups[gName]
    ? !!state.collapsedGroups[gName]
    : grpAllDone;

  const prevY = window.scrollY || window.pageYOffset || 0;
  state.userToggledGroups[gName] = true;
  state.collapsedGroups[gName] = !currentlyCollapsed;
  renderList();
  window.scrollTo(0, prevY);
}

export function scrollToTop() {
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// Summary Modal
export function openSummaryModal() {
  document.getElementById("sumStationName").textContent = state.station;
  renderSummaryContent("done");
  toggleModal("summaryModal", true);
}

export function renderSummaryContent(mode) {
  document.getElementById("sumTabDone").classList.toggle("active", mode === "done");
  document.getElementById("sumTabPartial").classList.toggle("active", mode === "partial");
  document.getElementById("sumTabAll").classList.toggle("active", mode === "all");

  let totalUnits = 0, doneUnits = 0;
  const cycleItems = getCycleItems();
  cycleItems.forEach(it => it.units.forEach(u => {
    totalUnits++;
    if (isUnitComplete(it.id, u)) doneUnits++;
  }));

  const modeLabels = { month: "Theo Tháng", quarter: "Theo Quý", other: "Kỳ khác" };
  document.getElementById("sumOverviewText").textContent = `${modeLabels[state.cycleMode] || ""} • Đã hoàn thành ${doneUnits}/${totalUnits} đầu mục chi tiết`;

  let html = "";
  GROUPS.filter(g => g !== "Tất cả").forEach(gName => {
    const groupItems = cycleItems.filter(it => it.group === gName);
    let groupTotalUnits = 0, groupDoneUnits = 0;
    const rowsHtml = [];

    groupItems.forEach(it => {
      it.units.forEach(u => {
        groupTotalUnits++;
        if (isUnitComplete(it.id, u)) groupDoneUnits++;
      });

      const unitBadges = [];
      it.units.forEach(u => {
        const cnt = [0, 1, 2].filter(s => getStagePhotos(it.id, u, s).length > 0).length;
        const totalP = [0, 1, 2].reduce((acc, s) => acc + getStagePhotos(it.id, u, s).length, 0);
        const attrs = `data-jump-id="${escapeHtml(it.id)}" data-jump-unit="${escapeHtml(u)}"`;
        if (mode === "done" && cnt === 3) {
          unitBadges.push(`<span class="mini-badge done" ${attrs}>${u === "Chung" ? `Đủ 3/3 (${totalP} ảnh) ✓` : `${escapeHtml(u)} (3/3 • ${totalP} ảnh) ✓`}</span>`);
        } else if (mode === "partial" && cnt > 0 && cnt < 3) {
          unitBadges.push(`<span class="mini-badge partial" ${attrs}>${u === "Chung" ? `Mới chụp ${cnt}/3 (${totalP} ảnh)` : `${escapeHtml(u)} (${cnt}/3 • ${totalP} ảnh)`}</span>`);
        } else if (mode === "all" && cnt > 0) {
          unitBadges.push(`<span class="mini-badge ${cnt === 3 ? "done" : "partial"}" ${attrs}>${u === "Chung" ? `${cnt}/3 (${totalP} ảnh)` : `${escapeHtml(u)} (${cnt}/3 • ${totalP} ảnh)`}${cnt === 3 ? " ✓" : ""}</span>`);
        }
      });

      if (unitBadges.length > 0) {
        rowsHtml.push(`
          <div class="summary-item-row">
            <div><strong>${escapeHtml(it.id)}</strong> · ${escapeHtml(it.name)}</div>
            <div class="summary-sub-badges">${unitBadges.join("")}</div>
          </div>
        `);
      }
    });

    if (groupTotalUnits > 0 && (rowsHtml.length > 0 || mode === "all")) {
      const isGroupComplete = groupDoneUnits === groupTotalUnits;
      html += `
        <div class="summary-group">
          <div class="summary-group-head">
            <span>${escapeHtml(gName)}</span>
            <span style="color:${isGroupComplete ? "#059669" : "#1e293b"}">${groupDoneUnits}/${groupTotalUnits} xong</span>
          </div>
          ${rowsHtml.length > 0 ? rowsHtml.join("") : '<div style="font-size:12px; color:#64748b;">Chưa có ảnh chụp nào trong nhóm này.</div>'}
        </div>
      `;
    }
  });

  document.getElementById("summaryBody").innerHTML = html || `<div style="text-align:center; color:#64748b; padding:24px 10px; font-size:13px;">
    ${mode === "done" ? "Chưa có hạng mục nào hoàn thành đủ 3/3 ảnh." : "Không có hạng mục nào đang chụp dở."}
  </div>`;
}

// Add & Reset
export function openAddItemModal() {
  if (state.roleMode === "viewer") {
    showToast("Chế độ Giám sát không được phép thêm hạng mục.", "warning");
    return;
  }
  document.getElementById("newItemCode").value = "";
  document.getElementById("newItemName").value = "";
  document.getElementById("newItemName").classList.remove("field-invalid");
  document.getElementById("newItemCode").classList.remove("field-invalid");
  toggleModal("addModal", true);
  setTimeout(() => document.getElementById("newItemName").focus(), 120);
}

export async function saveNewItem() {
  if (state.roleMode === "viewer") {
    showToast("Chế độ Giám sát không được phép thêm hạng mục.", "warning");
    return;
  }
  const group = sanitizeTextInput(document.getElementById("newItemGroup").value, 60);
  const cycle = String(document.getElementById("newItemCycle").value || "").trim();
  const splitMode = String(document.getElementById("newItemSplitMode").value || "single").trim();
  const rawCode = sanitizeTextInput(document.getElementById("newItemCode").value, 30).replace(/[#$\[\]\/]/g, "-");
  const code = rawCode || `BS.${state.items.length + 1}`;
  const name = sanitizeTextInput(document.getElementById("newItemName").value, 180);

  if (!VALID_GROUPS.includes(group)) {
    return showToast("Vui lòng chọn Nhóm thiết bị hợp lệ.", "warning");
  }
  if (!VALID_CYCLES.includes(cycle)) {
    return showToast("Vui lòng chọn Kỳ bảo dưỡng hợp lệ.", "warning");
  }
  if (!name || !/[a-zA-Z0-9\u00C0-\u1EF9]/.test(name)) {
    const nameEl = document.getElementById("newItemName");
    nameEl.classList.add("field-invalid");
    nameEl.focus();
    return showToast("Bắt buộc nhập tên thiết bị / hạng mục hợp lệ.", "warning");
  }
  if (state.items.some(it => it.id.toLowerCase() === code.toLowerCase())) {
    const codeEl = document.getElementById("newItemCode");
    codeEl.classList.add("field-invalid");
    codeEl.focus();
    return showToast(`Mã hạng mục "${code}" đã tồn tại. Vui lòng nhập mã khác.`, "warning");
  }

  document.getElementById("newItemName").classList.remove("field-invalid");
  document.getElementById("newItemCode").classList.remove("field-invalid");
  const units = splitMode === "glm_2" ? LANES_GLM_2 : splitMode === "out_2" ? LANES_OUT_2 : SINGLE_UNIT;
  const newItem = { id: code, group, name, units, cycle, isCustom: true };
  state.items.push(newItem);
  saveState();

  const fbDb = getFbDb();
  if (state.fbReady && fbDb) {
    try {
      await fbDb.ref(`etc_stations/${getStationKey()}/custom_items/${encodeFbKey(code)}`).set(newItem);
    } catch (e) {}
  }

  document.getElementById("newItemCode").value = "";
  document.getElementById("newItemName").value = "";
  toggleModal("addModal", false);
  renderTabs();
  renderList();
  showToast(`Đã thêm mục ${code} cho ${state.station}`, "success");
}

export function confirmReset() {
  if (state.roleMode === "viewer") {
    showToast("Chế độ Giám sát không được phép Reset dữ liệu trạm.", "warning");
    return;
  }
  const modeLabels = { month: "Theo Tháng", quarter: "Theo Quý", other: "Kỳ khác" };
  document.getElementById("resetModalStationLabel").textContent = `${state.station} • ${modeLabels[state.cycleMode] || ""}`;
  document.getElementById("resetPinInput").value = "";
  document.getElementById("resetPinInput").classList.remove("field-invalid");
  toggleModal("resetModal", true);
  setTimeout(() => document.getElementById("resetPinInput").focus(), 120);
}

export async function executeResetWithPin() {
  const pinInput = document.getElementById("resetPinInput");
  const pin = (pinInput.value || "").trim();
  if (!/^\d{4,6}$/.test(pin)) {
    pinInput.classList.add("field-invalid");
    showToast("Bắt buộc nhập mã PIN gồm 4–6 chữ số.", "warning");
    pinInput.focus();
    return;
  }
  if (pin !== getExpectedPin(state.station)) {
    pinInput.classList.add("field-invalid");
    showToast(`Sai mã PIN của ${state.station}! (Mặc định ban đầu: ${DEFAULT_STATION_PINS[state.station] || "1234"})`, "error", 3400);
    pinInput.focus();
    return;
  }
  pinInput.classList.remove("field-invalid");
  toggleModal("resetModal", false);

  const driveFileIds = [];
  for (const itemId of Object.keys(state.records || {})) {
    for (const unit of Object.keys(state.records[itemId] || {})) {
      for (const stageIdxStr of Object.keys(state.records[itemId][unit] || {})) {
        const list = getStagePhotos(itemId, unit, Number(stageIdxStr));
        list.forEach(p => {
          if (p && p.id) markPhotoDeletedPersisted(p.id);
          if (p && p.driveFileId) driveFileIds.push(p.driveFileId);
        });
      }
    }
  }

  state.records = {};
  saveState();
  await dbClearAllPhotos();
  const fbDb = getFbDb();
  if (state.fbReady && fbDb) {
    try { await fbDb.ref(`${getCycleRoomPath()}/records`).remove(); } catch (e) {}
  }
  clearPersistedDeletedIds();
  renderList();

  if (driveFileIds.length > 0 && GOOGLE_DRIVE_SYNC_URL) {
    showToast(`Đang xóa ${driveFileIds.length} ảnh trên Google Drive...`, "info", 3000);
    await Promise.allSettled(driveFileIds.map(id => deleteFileFromGoogleDrive(id)));
    showToast(`Đã Reset dữ liệu & xóa ${driveFileIds.length} ảnh trên Drive của ${state.station}!`, "success", 3400);
  } else {
    showToast(`Đã Reset dữ liệu ${state.station}!`, "success");
  }
}
