import { loadLocalRecordsForCurrentScope, state } from "./state.js";
import {
  initFirebase,
  registerSyncUIHooks,
  retryCloudSync,
  showSyncDiagnostic,
  syncPendingDrivePhotos,
  syncPendingLocalPhotos
} from "./sync.js";
import { exportAllZip } from "./zip.js";
import {
  backToMainListFromResult,
  captureMoreInSameStage,
  capturePhoto,
  closeCamera,
  closeResultModal,
  cycleFontSize,
  deleteCurrentStagePhoto,
  deleteJustCapturedPhoto,
  downloadFileBlob,
  getAllowedSubLanes,
  goNextStage,
  openCamera,
  previewCapturedPhoto,
  previewCurrentStagePhoto,
  registerCameraUIHooks,
  removeSingleStagePhoto,
  requestWakeLock,
  selectStage,
  startCamera,
  stepResultPhoto,
  switchCamera,
  syncCameraUI,
  toggleAlign,
  toggleGPS,
  updateWatermarkPreview
} from "./camera.js";
import {
  applyRoleUIState,
  askDeletePhotoConfirm,
  backToStartView,
  confirmReset,
  enterViewerModeFromModal,
  enterWorkView,
  executeResetWithPin,
  initStartView,
  onCustomStationInput,
  openAddItemModal,
  openPinManageModal,
  openSummaryModal,
  openViewerModal,
  renderList,
  renderSummaryContent,
  renderTabs,
  resolveDeleteConfirm,
  saveNewItem,
  saveStationPin,
  scrollToTop,
  selectStartCycle,
  selectStartStation,
  setFilter,
  switchToWorkerMode,
  toggleAccordionGroup,
  toggleModal,
  updateSingleCard
} from "./ui.js";

// Viewport height fix cho mọi thiết bị
function updateAppViewportHeight() {
  const vh = (window.visualViewport && window.visualViewport.height) || window.innerHeight;
  if (vh > 0) {
    document.documentElement.style.setProperty("--app-vh", `${Math.round(vh)}px`);
  }
}
updateAppViewportHeight();
window.addEventListener("resize", updateAppViewportHeight);
window.addEventListener("orientationchange", () => setTimeout(updateAppViewportHeight, 120));
if (window.visualViewport) {
  window.visualViewport.addEventListener("resize", updateAppViewportHeight);
}

// Register cross-module UI callbacks
registerCameraUIHooks({
  toggleModal,
  askDeletePhotoConfirm,
  renderList,
  updateSingleCard
});

registerSyncUIHooks({
  onStartItemsUpdated: () => {
    if (!document.getElementById("startView").classList.contains("hidden")) {
      initStartView();
    } else {
      renderTabs();
      renderList();
    }
  },
  onRecordsUpdated: changedItemIds => {
    if (!document.getElementById("listView").classList.contains("hidden")) {
      if (Array.isArray(changedItemIds) && changedItemIds.length > 0 && changedItemIds.length <= 5 && state.statusFilter === "all") {
        changedItemIds.forEach(id => updateSingleCard(id));
      } else {
        renderList();
      }
    }
    if (!document.getElementById("camView").classList.contains("hidden")) syncCameraUI();
    if (!document.getElementById("summaryModal").classList.contains("hidden")) renderSummaryContent("done");
  }
});

// Event Listeners
document.getElementById("groupTabs").addEventListener("click", e => {
  const btn = e.target.closest(".tab-chip");
  if (!btn) return;
  state.activeGroup = btn.dataset.group;
  renderTabs();
  renderList();
});

document.getElementById("itemList").addEventListener("click", async e => {
  const toggleBtn = e.target.closest("[data-action='toggle-group']");
  if (toggleBtn) {
    toggleAccordionGroup(toggleBtn.dataset.group);
    return;
  }

  const delBtn = e.target.closest("[data-action='delete-photo']");
  if (delBtn) {
    e.stopPropagation();
    const { id, unit, stage, idx } = delBtn.dataset;
    if (await removeSingleStagePhoto(id, unit, Number(stage), Number(idx), false)) {
      updateSingleCard(id);
    }
    return;
  }

  const unitBtn = e.target.closest("[data-action='select-unit']");
  if (unitBtn) {
    state.selectedUnitByItem[unitBtn.dataset.id] = unitBtn.dataset.unit;
    updateSingleCard(unitBtn.dataset.id);
    return;
  }

  const thumbBtn = e.target.closest("[data-action='preview-photo']");
  if (thumbBtn) {
    e.stopPropagation();
    const { id, unit, stage, idx } = thumbBtn.dataset;
    previewCapturedPhoto(id, unit, Number(stage), Number(idx));
    return;
  }

  const camBtn = e.target.closest("[data-action='open-camera']");
  if (camBtn) {
    const { id, unit, stage } = camBtn.dataset;
    openCamera(id, unit, Number(stage));
  }
});

document.getElementById("camStageStrip").addEventListener("click", e => {
  const thumb = e.target.closest("[data-strip-idx]");
  if (!thumb || !state.currentItem) return;
  previewCapturedPhoto(state.currentItem.id, state.currentUnit, state.currentStage, Number(thumb.dataset.stripIdx));
});

document.getElementById("resultPhotoTabs").addEventListener("click", e => {
  const thumb = e.target.closest("[data-res-idx]");
  if (!thumb || !state.currentItem) return;
  previewCapturedPhoto(state.currentItem.id, state.currentUnit, state.currentStage, Number(thumb.dataset.resIdx));
});

// Touch swipe trái/phải trong Result Photo Viewer
(() => {
  const stageEl = document.getElementById("resultViewerStage");
  if (!stageEl) return;
  let touchStartX = 0;
  let touchStartY = 0;
  let isSwiping = false;

  stageEl.addEventListener("touchstart", e => {
    if (!e.touches || e.touches.length !== 1) {
      isSwiping = false;
      return;
    }
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
    isSwiping = true;
  }, { passive: true });

  stageEl.addEventListener("touchend", e => {
    if (!isSwiping || !e.changedTouches || !e.changedTouches.length) return;
    isSwiping = false;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      stepResultPhoto(dx < 0 ? 1 : -1);
    }
  }, { passive: true });
})();

document.addEventListener("keydown", e => {
  const resModal = document.getElementById("resultModal");
  if (!resModal || resModal.classList.contains("hidden")) return;
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    stepResultPhoto(-1);
  } else if (e.key === "ArrowRight") {
    e.preventDefault();
    stepResultPhoto(1);
  }
});

document.getElementById("laneSelector").addEventListener("click", e => {
  const btn = e.target.closest(".seg-btn");
  if (!btn) return;
  state.currentUnit = btn.dataset.unit;
  state.selectedUnitByItem[state.currentItem.id] = state.currentUnit;
  const savedSubLane = (state.selectedSubLaneByItem && state.selectedSubLaneByItem[state.currentItem.id]) || "";
  const allowed = getAllowedSubLanes(state.currentUnit);
  state.currentSubLane = allowed.includes(savedSubLane) ? savedSubLane : "";
  syncCameraUI();
});

document.getElementById("subLaneSelector").addEventListener("click", e => {
  const btn = e.target.closest(".seg-btn.sublane");
  if (!btn || !state.currentItem) return;
  state.currentSubLane = btn.dataset.sublane || "";
  state.selectedSubLaneByItem[state.currentItem.id] = state.currentSubLane;
  syncCameraUI();
});

document.getElementById("summaryBody").addEventListener("click", e => {
  const badge = e.target.closest("[data-jump-id]");
  if (!badge) return;
  const itemId = badge.dataset.jumpId;
  const unit = badge.dataset.jumpUnit;
  toggleModal("summaryModal", false);
  const it = state.items.find(x => x.id === itemId);
  if (it) {
    state.selectedUnitByItem[itemId] = unit;
    state.activeGroup = it.group;
    renderTabs();
    renderList();
    setTimeout(() => {
      const cardEl = document.getElementById(`card_${itemId.replace(/[^a-zA-Z0-9._-]+/g, "_")}`);
      if (cardEl) cardEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 80);
  }
});

["resultModal", "deletePhotoModal", "summaryModal", "addModal", "pinModal", "viewerModal", "resetModal", "diagModal", "helpModal"].forEach(id => {
  document.getElementById(id).addEventListener("click", e => {
    if (e.target.id === id) {
      if (id === "resultModal") closeResultModal();
      else if (id === "deletePhotoModal") resolveDeleteConfirm(false);
      else toggleModal(id, false);
    }
  });
});

let scrollRafPending = false;
window.addEventListener("scroll", () => {
  if (scrollRafPending) return;
  scrollRafPending = true;
  requestAnimationFrame(() => {
    const btn = document.getElementById("backTopBtn");
    const listVisible = !document.getElementById("listView").classList.contains("hidden");
    btn.classList.toggle("hidden", !listVisible || window.scrollY < 320);
    scrollRafPending = false;
  });
}, { passive: true });

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible" && !document.getElementById("camView").classList.contains("hidden")) {
    requestWakeLock();
    const video = document.getElementById("videoEl");
    if (video && video.srcObject) video.play().catch(() => startCamera());
  }
});

window.addEventListener("online", () => {
  syncPendingLocalPhotos();
  syncPendingDrivePhotos();
});

setInterval(() => {
  if (!document.getElementById("camView").classList.contains("hidden")) updateWatermarkPreview();
}, 1000);

// Expose functions required by inline HTML onclick/oninput attributes
Object.assign(window, {
  toggleModal,
  openViewerModal,
  selectStartStation,
  onCustomStationInput,
  selectStartCycle,
  enterWorkView,
  backToStartView,
  showSyncDiagnostic: () => showSyncDiagnostic(toggleModal),
  openSummaryModal,
  exportAllZip,
  openAddItemModal,
  confirmReset,
  switchToWorkerMode,
  setFilter,
  scrollToTop,
  closeCamera,
  switchCamera,
  selectStage,
  updateWatermarkPreview,
  toggleGPS,
  cycleFontSize,
  toggleAlign,
  previewCurrentStagePhoto,
  deleteCurrentStagePhoto,
  capturePhoto,
  closeResultModal,
  stepResultPhoto,
  captureMoreInSameStage,
  downloadFileBlob,
  deleteJustCapturedPhoto,
  backToMainListFromResult,
  goNextStage,
  resolveDeleteConfirm,
  renderSummaryContent,
  saveNewItem,
  enterViewerModeFromModal,
  executeResetWithPin,
  openPinManageModal,
  saveStationPin,
  retryCloudSync: () => retryCloudSync(toggleModal)
});

// Boot application
state.records = loadLocalRecordsForCurrentScope();
applyRoleUIState();
initStartView();
initFirebase();
