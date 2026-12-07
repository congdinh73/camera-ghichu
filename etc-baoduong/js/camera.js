import { STAGES } from "./config.js";
import { dbDeletePhoto, dbGetPhoto, dbPutPhoto, makePhotoKey } from "./db.js";
import {
  getStagePhotos,
  isUnitComplete,
  markPhotoDeletedPersisted,
  saveState,
  state
} from "./state.js";
import { fetchBlobFromGoogleDrive, syncSinglePhotoMutation, uploadSinglePhotoToDrive } from "./sync.js";
import { escapeHtml, formatNow, sanitizeStationName, showToast, slugify } from "./utils.js";

let wakeLockSentinel = null;
export async function requestWakeLock() {
  try {
    if ("wakeLock" in navigator && !wakeLockSentinel) {
      wakeLockSentinel = await navigator.wakeLock.request("screen");
      wakeLockSentinel.addEventListener("release", () => { wakeLockSentinel = null; });
    }
  } catch (e) {}
}

export async function releaseWakeLock() {
  try {
    if (wakeLockSentinel) {
      await wakeLockSentinel.release();
      wakeLockSentinel = null;
    }
  } catch (e) {}
}

export function getAllowedSubLanes(unit) {
  if (unit === "Làn Vào") return ["", "Làn 1", "Làn 2"];
  if (unit === "Làn Ra") return ["", "Làn 3", "Làn 4"];
  return [""];
}

let camUIHooks = {
  toggleModal: () => {},
  askDeletePhotoConfirm: async () => false,
  renderList: () => {},
  updateSingleCard: () => {}
};

export function registerCameraUIHooks(hooks) {
  camUIHooks = Object.assign(camUIHooks, hooks);
}

export function openCamera(itemId, unit, stageIdx) {
  if (state.roleMode === "viewer") {
    showToast("Đang ở chế độ Giám sát (Chỉ xem). Bấm 'Chuyển sang Chụp' để thao tác.", "warning", 3200);
    return;
  }
  const item = state.items.find(x => x.id === itemId);
  if (!item) return;
  state.currentItem = item;
  state.currentUnit = (unit && item.units.includes(unit)) ? unit : item.units[0];
  state.currentStage = stageIdx;

  // Restore saved sub-lane for this item if still allowed on active unit
  const savedSubLane = (state.selectedSubLaneByItem && state.selectedSubLaneByItem[itemId]) || "";
  const allowed = getAllowedSubLanes(state.currentUnit);
  state.currentSubLane = (item.group === "Giá long môn" && allowed.includes(savedSubLane)) ? savedSubLane : "";

  const laneRow = document.getElementById("laneSelector");
  if (item.units.length > 1) {
    laneRow.classList.remove("hidden");
    laneRow.innerHTML = item.units.map(u => {
      const uDone = isUnitComplete(item.id, u);
      return `<button class="seg-btn lane" data-unit="${escapeHtml(u)}">${escapeHtml(u)}${uDone ? " ✓" : ""}</button>`;
    }).join("");
  } else {
    laneRow.classList.add("hidden");
    laneRow.innerHTML = "";
  }

  document.getElementById("videoEl").classList.remove("hidden");
  camUIHooks.toggleModal("camView", true);
  syncCameraUI();
  startCamera();
}

export function closeCamera() {
  stopCamera();
  releaseWakeLock();
  camUIHooks.toggleModal("camView", false);
  camUIHooks.renderList();
}

export function selectStage(idx) {
  state.currentStage = idx;
  syncCameraUI();
}

export function syncCameraUI() {
  const it = state.currentItem;
  if (!it) return;
  const isGlm = it.group === "Giá long môn";
  const subLaneRow = document.getElementById("subLaneSelector");
  if (subLaneRow) {
    const allowedSubLanes = isGlm ? getAllowedSubLanes(state.currentUnit) : [""];
    const showSubLane = isGlm && allowedSubLanes.length > 1;
    subLaneRow.classList.toggle("hidden", !showSubLane);
    if (!showSubLane || !allowedSubLanes.includes(state.currentSubLane)) {
      state.currentSubLane = "";
    }
    if (showSubLane) {
      subLaneRow.innerHTML = `<span class="sublane-label">Làn số:</span>` + allowedSubLanes.map(sl => {
        const label = sl ? sl.replace(/^Làn\s+/i, "") : "Chung";
        const activeCls = sl === state.currentSubLane ? " active" : "";
        return `<button type="button" class="seg-btn sublane${activeCls}" data-sublane="${escapeHtml(sl)}">${escapeHtml(label)}</button>`;
      }).join("");
    } else {
      subLaneRow.innerHTML = "";
    }
  }
  const unitLabel = state.currentUnit === "Chung" ? "" : ` • ${state.currentUnit}`;
  const subLaneLabel = (isGlm && state.currentSubLane) ? ` (${state.currentSubLane})` : "";
  document.getElementById("camSubHeader").textContent = `${state.station} • ${it.group}${unitLabel}${subLaneLabel}`;
  document.getElementById("camItemTitle").textContent = `${it.id} - ${it.name}`;

  document.querySelectorAll("#stageSelector .seg-btn").forEach(btn => {
    const sIdx = Number(btn.dataset.stage);
    const cnt = getStagePhotos(it.id, state.currentUnit, sIdx).length;
    btn.classList.toggle("active", sIdx === state.currentStage);
    btn.textContent = `${cnt > 0 ? `✓ (${cnt}) ` : ""}${STAGES[sIdx].label}`;
  });

  document.querySelectorAll("#laneSelector .seg-btn").forEach(btn => {
    const u = btn.dataset.unit;
    const uDone = isUnitComplete(it.id, u);
    btn.classList.toggle("active", u === state.currentUnit);
    btn.textContent = `${u}${uDone ? " ✓" : ""}`;
  });

  const curStageList = getStagePhotos(it.id, state.currentUnit, state.currentStage);
  const delBtn = document.getElementById("camDeleteStageBtn");
  const viewBtn = document.getElementById("camViewStageBtn");
  const stripEl = document.getElementById("camStageStrip");

  if (curStageList.length > 0) {
    delBtn.classList.remove("hidden");
    viewBtn.classList.remove("hidden");
    stripEl.classList.remove("hidden");
    stripEl.innerHTML = curStageList.map((p, idx) => `
      <div class="cam-strip-thumb" data-strip-idx="${idx}" title="Xem ảnh #${idx + 1}${p.subLane ? ` (${escapeHtml(p.subLane)})` : ""}">
        <img src="${p.thumb || ""}" alt="ảnh ${idx + 1}" />
        <span class="cam-strip-idx">#${idx + 1}${p.subLane ? `·${escapeHtml(p.subLane.replace(/^Làn\s+/i, "L"))}` : ""}</span>
      </div>
    `).join("");
  } else {
    delBtn.classList.add("hidden");
    viewBtn.classList.add("hidden");
    stripEl.classList.add("hidden");
    stripEl.innerHTML = "";
  }

  const subLanePart = (isGlm && state.currentSubLane) ? ` - ${state.currentSubLane}` : "";
  const btnUnit = state.currentUnit === "Chung"
    ? (subLanePart ? ` (${state.currentSubLane})` : "")
    : ` (${state.currentUnit}${subLanePart})`;
  const nextNumLabel = curStageList.length > 0 ? ` (ẢNH #${curStageList.length + 1})` : "";
  document.getElementById("shutterLabel").textContent = `CHỤP: ${STAGES[state.currentStage].tag}${btnUnit}${nextNumLabel}`;
  updateWatermarkPreview();
}

export async function startCamera() {
  stopCamera();
  const video = document.getElementById("videoEl");
  const errBox = document.getElementById("camErrorBox");
  errBox.classList.add("hidden");

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    errBox.classList.remove("hidden");
    return;
  }

  try {
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: state.facingMode }, width: { ideal: 2560 }, height: { ideal: 1920 } },
        audio: false
      });
    } catch (firstErr) {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: state.facingMode }, audio: false });
    }
    state.stream = stream;
    video.srcObject = stream;
    video.setAttribute("playsinline", "true");
    video.setAttribute("muted", "true");
    await video.play().catch(() => {});
    video.classList.remove("hidden");
    requestWakeLock();
  } catch (err) {
    errBox.classList.remove("hidden");
  }
}

export function stopCamera() {
  if (state.stream) {
    state.stream.getTracks().forEach(t => t.stop());
    state.stream = null;
  }
}

export function switchCamera() {
  state.facingMode = state.facingMode === "environment" ? "user" : "environment";
  startCamera();
}

export function restoreLiveCamera() {
  const video = document.getElementById("videoEl");
  if (video) video.classList.remove("hidden");
  const hasLiveTrack = state.stream && state.stream.getVideoTracks().some(t => t.readyState === "live");
  if (!hasLiveTrack) startCamera();
  else if (video) video.play().catch(() => startCamera());
}

async function reverseGeocode(lat, lon) {
  const cacheKey = `${lat.toFixed(3)},${lon.toFixed(3)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 4500);
  try {
    const cached = JSON.parse(localStorage.getItem("etc_geo_cache_v1") || "{}");
    if (cached[cacheKey]) return cached[cacheKey];

    const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lon}&accept-language=vi&zoom=16`;
    const resp = await fetch(url, {
      headers: { Accept: "application/json" },
      signal: controller.signal
    });
    if (!resp.ok) throw new Error("Geocode HTTP " + resp.status);
    const data = await resp.json();
    const a = data.address || {};

    const road = a.road || a.highway || "";
    const ward = a.suburb || a.quarter || a.village || a.town || a.city_district || "";
    const district = a.county || a.district || a.town || a.city || "";
    const province = a.state || a.province || "";

    const parts = [];
    [road, ward, district, province].forEach(p => { if (p && !parts.includes(p)) parts.push(p); });
    const addrText = parts.length ? parts.join(", ") : (data.display_name ? data.display_name.split(",").slice(0, 3).join(",").trim() : "");
    if (addrText) {
      cached[cacheKey] = addrText;
      localStorage.setItem("etc_geo_cache_v1", JSON.stringify(cached));
    }
    return addrText;
  } catch (e) {
    return "";
  } finally {
    clearTimeout(timeoutId);
  }
}

export function toggleGPS() {
  state.gpsEnabled = !state.gpsEnabled;
  const btn = document.getElementById("gpsToggleBtn");
  const lbl = document.getElementById("gpsToggleLabel");
  if (!state.gpsEnabled) {
    btn.classList.remove("on");
    lbl.textContent = "Vị trí: TẮT";
    state.gpsText = "";
    updateWatermarkPreview();
    return;
  }
  btn.classList.add("on");
  lbl.textContent = "Vị trí: Đang định vị...";
  if (!navigator.geolocation) {
    state.gpsText = "Thiết bị không hỗ trợ GPS";
    lbl.textContent = "GPS: Lỗi";
    updateWatermarkPreview();
    return;
  }
  navigator.geolocation.getCurrentPosition(
    async pos => {
      if (!state.gpsEnabled) return;
      const { latitude: lat, longitude: lon } = pos.coords;
      const coordStr = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
      state.gpsText = coordStr;
      lbl.textContent = "Đang dịch địa chỉ...";
      updateWatermarkPreview();
      const addr = await reverseGeocode(lat, lon);
      if (state.gpsEnabled) {
        state.gpsText = addr ? `${addr} (${coordStr})` : coordStr;
        lbl.textContent = addr ? "Vị trí: BẬT" : "GPS: BẬT";
        updateWatermarkPreview();
      }
    },
    () => {
      if (!state.gpsEnabled) return;
      state.gpsText = "Không lấy được GPS";
      lbl.textContent = "GPS: Lỗi";
      updateWatermarkPreview();
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
}

export function cycleFontSize() {
  state.fontSizeIndex = (state.fontSizeIndex + 1) % 3;
  document.getElementById("sizeToggleBtn").textContent = `Cỡ chữ: ${["Nhỏ", "Vừa", "Lớn"][state.fontSizeIndex]}`;
}

export function toggleAlign() {
  state.alignRight = !state.alignRight;
  document.getElementById("alignToggleBtn").textContent = `Căn: ${state.alignRight ? "Phải" : "Trái"}`;
  document.getElementById("wmPreview").classList.toggle("right", state.alignRight);
}

export function getWatermarkData() {
  const it = state.currentItem;
  const stg = STAGES[state.currentStage];
  const note = document.getElementById("extraNoteInput").value.trim();
  const subLanePart = (it.group === "Giá long môn" && state.currentSubLane) ? ` - ${state.currentSubLane}` : "";
  const unitPart = state.currentUnit === "Chung"
    ? (subLanePart ? ` • ${state.currentSubLane}` : "")
    : ` • ${state.currentUnit}${subLanePart}`;
  return {
    line1: `${state.station} • ${it.group}${unitPart}`,
    itemTitle: `${it.id} - ${it.name} `,
    stageTag: `[${stg.tag}]`,
    stageColor: stg.color,
    stageBorder: stg.border,
    timeLine: `Thời gian: ${formatNow().display}`,
    gpsLine: (state.gpsEnabled && state.gpsText) ? `Vị trí: ${state.gpsText}` : "",
    noteLine: note ? `Ghi chú: ${note}` : ""
  };
}

export function updateWatermarkPreview() {
  if (!state.currentItem) return;
  const d = getWatermarkData();
  const box = document.getElementById("wmPreview");
  box.style.borderLeft = state.alignRight ? "none" : `4px solid ${d.stageBorder}`;
  box.style.borderRight = state.alignRight ? `4px solid ${d.stageBorder}` : "none";

  const availW = box.clientWidth - 24;
  document.getElementById("wmLine1").textContent = d.line1;

  const l2 = document.getElementById("wmLine2");
  l2.style.whiteSpace = "nowrap";
  l2.innerHTML = "";
  l2.appendChild(document.createTextNode(d.itemTitle));
  const span = document.createElement("span");
  span.className = "wm-stage-tag";
  span.style.color = d.stageColor;
  span.textContent = d.stageTag;
  l2.appendChild(span);

  if (availW > 0 && l2.scrollWidth > availW) {
    l2.style.whiteSpace = "normal";
    l2.innerHTML = "";
    l2.appendChild(document.createTextNode(d.itemTitle.trim()));
    l2.appendChild(document.createElement("br"));
    l2.appendChild(span);
  }

  document.getElementById("wmLine3").textContent = d.timeLine;
  const extraParts = [d.gpsLine, d.noteLine].filter(Boolean);
  const l4 = document.getElementById("wmLine4");
  if (extraParts.length) {
    l4.textContent = extraParts.join("  |  ");
    l4.classList.remove("hidden");
  } else {
    l4.classList.add("hidden");
  }
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(" ");
  const lines = [];
  let current = "";
  for (const w of words) {
    const test = current ? current + " " + w : w;
    if (ctx.measureText(test).width > maxWidth && current) {
      lines.push(current);
      current = w;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

let previewObjectUrl = null;
export function setResultImageFromBlob(blob, fallbackUrl = "", animDir = 0) {
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  const imgEl = document.getElementById("resultImg");
  if (animDir !== 0 && imgEl) {
    imgEl.style.transition = "none";
    imgEl.style.opacity = "0.35";
    imgEl.style.transform = `translateX(${animDir > 0 ? 22 : -22}px)`;
  }
  if (blob) {
    previewObjectUrl = URL.createObjectURL(blob);
    imgEl.src = previewObjectUrl;
  } else {
    imgEl.src = fallbackUrl;
  }
  if (animDir !== 0 && imgEl) {
    requestAnimationFrame(() => {
      imgEl.style.transition = "transform 0.16s ease-out, opacity 0.16s ease-out";
      imgEl.style.opacity = "1";
      imgEl.style.transform = "translateX(0)";
    });
  }
}

function saveRecordThumbnail(sourceCanvas, fileName = "", photoId = "", subLane = "") {
  const thumbCanvas = document.createElement("canvas");
  thumbCanvas.width = 160;
  thumbCanvas.height = 120;
  thumbCanvas.getContext("2d").drawImage(sourceCanvas, 0, 0, 160, 120);
  const thumbUrl = thumbCanvas.toDataURL("image/jpeg", 0.65);

  const id = state.currentItem.id;
  const unit = state.currentUnit;
  const currentList = getStagePhotos(id, unit, state.currentStage);
  if (!state.records[id]) state.records[id] = {};
  if (!state.records[id][unit]) state.records[id][unit] = {};
  const entry = {
    id: photoId || `p_${Date.now()}`,
    done: true,
    time: formatNow().display,
    thumb: thumbUrl,
    fileName,
    subLane: subLane || "",
    driveFileId: "",
    updatedAt: Date.now(),
    pendingSync: true,
    pendingDriveSync: true
  };
  const updatedList = [...currentList, entry];
  state.records[id][unit][state.currentStage] = updatedList;
  saveState();
  return { entry, list: updatedList, index: updatedList.length - 1 };
}

export function capturePhoto() {
  if (!state.currentItem || !sanitizeStationName(state.station) || !STAGES[state.currentStage]) {
    showToast("Thiếu thông tin trạm hoặc hạng mục bắt buộc. Vui lòng chọn lại.", "error", 3200);
    return;
  }
  const video = document.getElementById("videoEl");
  if (!video || !video.videoWidth) {
    showToast("Chưa có khung hình camera. Hãy kiểm tra quyền truy cập Camera.", "error", 3200);
    return;
  }

  const rawW = video.videoWidth;
  const rawH = video.videoHeight;
  const MAX_DIM = 2200;
  const scale = Math.max(rawW, rawH) > MAX_DIM ? (MAX_DIM / Math.max(rawW, rawH)) : 1;
  const w = Math.round(rawW * scale);
  const h = Math.round(rawH * scale);

  const canvas = document.getElementById("renderCanvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(video, 0, 0, w, h);

  const scaleFactors = [0.022, 0.027, 0.033];
  const baseFont = Math.max(18, Math.round(Math.min(w, h) * scaleFactors[state.fontSizeIndex]));
  const noteFont = Math.round(baseFont * 0.94);
  const pad = Math.round(baseFont * 0.75);
  const maxBoxWidth = w - pad * 2;
  const innerMaxWidth = maxBoxWidth - pad * 2;

  const wm = getWatermarkData();
  const blocks = [];

  ctx.font = `bold ${baseFont}px sans-serif`;
  wrapText(ctx, wm.line1, innerMaxWidth).forEach(txt => {
    blocks.push({ type: "station", text: txt, font: `bold ${baseFont}px sans-serif`, lh: Math.round(baseFont * 1.36) });
  });

  const fullLine2 = wm.itemTitle + wm.stageTag;
  if (ctx.measureText(fullLine2).width <= innerMaxWidth) {
    blocks.push({
      type: "item_with_tag",
      text: fullLine2,
      stageTag: wm.stageTag,
      stageColor: wm.stageColor,
      font: `bold ${baseFont}px sans-serif`,
      lh: Math.round(baseFont * 1.38)
    });
  } else {
    wrapText(ctx, wm.itemTitle.trim(), innerMaxWidth).forEach(txt => {
      blocks.push({ type: "item", text: txt, font: `bold ${baseFont}px sans-serif`, lh: Math.round(baseFont * 1.36) });
    });
    blocks.push({
      type: "item_with_tag",
      text: wm.stageTag,
      stageTag: wm.stageTag,
      stageColor: wm.stageColor,
      font: `bold ${baseFont}px sans-serif`,
      lh: Math.round(baseFont * 1.38)
    });
  }

  wrapText(ctx, wm.timeLine, innerMaxWidth).forEach(txt => {
    blocks.push({ type: "time", text: txt, font: `bold ${baseFont}px sans-serif`, lh: Math.round(baseFont * 1.36) });
  });

  if (wm.gpsLine) {
    ctx.font = `600 ${noteFont}px sans-serif`;
    wrapText(ctx, wm.gpsLine, innerMaxWidth).forEach(txt => {
      blocks.push({ type: "gps", text: txt, font: `600 ${noteFont}px sans-serif`, lh: Math.round(noteFont * 1.36) });
    });
  }

  if (wm.noteLine) {
    ctx.font = `${noteFont}px sans-serif`;
    wrapText(ctx, wm.noteLine, innerMaxWidth).forEach(txt => {
      blocks.push({ type: "note", text: txt, font: `${noteFont}px sans-serif`, lh: Math.round(noteFont * 1.35) });
    });
  }

  const totalTextHeight = blocks.reduce((acc, b) => acc + b.lh, 0);
  const boxHeight = totalTextHeight + pad * 1.5;
  const boxY = h - boxHeight - pad;

  ctx.fillStyle = "rgba(10, 15, 28, 0.80)";
  const r = Math.round(baseFont * 0.45);
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(pad, boxY, maxBoxWidth, boxHeight, r);
  } else {
    ctx.moveTo(pad + r, boxY);
    ctx.lineTo(pad + maxBoxWidth - r, boxY);
    ctx.quadraticCurveTo(pad + maxBoxWidth, boxY, pad + maxBoxWidth, boxY + r);
    ctx.lineTo(pad + maxBoxWidth, boxY + boxHeight - r);
    ctx.quadraticCurveTo(pad + maxBoxWidth, boxY + boxHeight, pad + maxBoxWidth - r, boxY + boxHeight);
    ctx.lineTo(pad + r, boxY + boxHeight);
    ctx.quadraticCurveTo(pad, boxY + boxHeight, pad, boxY + boxHeight - r);
    ctx.lineTo(pad, boxY + r);
    ctx.quadraticCurveTo(pad, boxY, pad + r, boxY);
    ctx.closePath();
  }
  ctx.fill();

  ctx.fillStyle = wm.stageBorder;
  const barW = Math.max(6, Math.round(baseFont * 0.25));
  ctx.fillRect(state.alignRight ? (pad + maxBoxWidth - barW) : pad, boxY, barW, boxHeight);

  let cursorY = boxY + pad * 0.75;
  blocks.forEach(b => {
    ctx.font = b.font;
    const y = cursorY + Math.round(b.lh * 0.78);
    if (b.type === "item_with_tag" && b.text.endsWith(b.stageTag)) {
      const prefix = b.text.slice(0, b.text.length - b.stageTag.length);
      const prefixW = ctx.measureText(prefix).width;
      const tagW = ctx.measureText(b.stageTag).width;
      ctx.textAlign = "left";
      const startX = state.alignRight ? (pad + maxBoxWidth - pad - (prefixW + tagW)) : (pad * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fillText(prefix, startX, y);
      ctx.fillStyle = b.stageColor;
      ctx.fillText(b.stageTag, startX + prefixW, y);
    } else {
      ctx.textAlign = state.alignRight ? "right" : "left";
      const textX = state.alignRight ? (pad + maxBoxWidth - pad) : (pad * 2);
      ctx.fillStyle = b.type === "station" ? "#cbd5e1" : b.type === "gps" ? "#93c5fd" : b.type === "note" ? "#e2e8f0" : "#ffffff";
      ctx.fillText(b.text, textX, y);
    }
    cursorY += b.lh;
  });

  const it = state.currentItem;
  const stg = STAGES[state.currentStage];
  const existingList = getStagePhotos(it.id, state.currentUnit, state.currentStage);
  const photoSeq = existingList.length + 1;
  const photoId = `p_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const activeSubLane = (it.group === "Giá long môn" && state.currentSubLane) ? state.currentSubLane : "";
  const subLaneSlug = activeSubLane ? `_${slugify(activeSubLane)}` : "";
  const unitSlug = state.currentUnit === "Chung" ? subLaneSlug : `_${slugify(state.currentUnit)}${subLaneSlug}`;
  const seqSlug = photoSeq > 1 ? `_Anh${photoSeq}` : "";
  const fileName = `${slugify(state.station)}_${slugify(it.id)}${unitSlug}_${stg.slug}${seqSlug}_${formatNow().file}.jpg`;

  state.lastFileName = fileName;

  canvas.toBlob(async blob => {
    if (!blob) {
      showToast("Trình duyệt không tạo được ảnh JPEG. Vui lòng chụp lại.", "error", 3500);
      return;
    }
    state.lastBlob = blob;
    const { entry: savedEntry, list: updatedList, index: newIndex } = saveRecordThumbnail(canvas, fileName, photoId, activeSubLane);
    state.currentPhotoIdx = newIndex;
    let originalStored = false;
    try {
      originalStored = await dbPutPhoto(makePhotoKey(it.id, state.currentUnit, state.currentStage, photoId), fileName, blob);
    } catch (storageError) {
      console.error("Không lưu được ảnh gốc vào IndexedDB:", storageError);
      showToast("Ảnh đã ghi nhận nhưng chưa lưu được ảnh gốc vào kho ZIP của máy. Hãy kiểm tra dung lượng/bộ nhớ trình duyệt.", "warning", 5000);
    }
    syncSinglePhotoMutation(it.id, state.currentUnit, state.currentStage, savedEntry, false);
    uploadSinglePhotoToDrive(it.id, state.currentUnit, state.currentStage, savedEntry.id);
    syncCameraUI();
    camUIHooks.updateSingleCard(it.id);

    const isViewer = state.roleMode === "viewer";
    document.getElementById("resultMoreBtn").classList.toggle("hidden", isViewer);
    document.getElementById("resultDelBtn").classList.toggle("hidden", isViewer);

    updateResultNavigationUI(updatedList, newIndex);
    renderResultPhotoTabs(it.id, state.currentUnit, state.currentStage, newIndex);
    const subLaneBadge = activeSubLane ? ` (${activeSubLane})` : "";
    document.getElementById("resultModalTitle").textContent = `Ảnh #${newIndex + 1} (${updatedList.length} ảnh)${subLaneBadge} - Đã đóng dấu`;
    document.getElementById("resultSaveHint").innerHTML = originalStored
      ? "Đã lưu ảnh gốc vào kho ZIP. Vuốt trái/phải trên ảnh để xem các ảnh cùng mục hoặc bấm <b>+ Chụp thêm ảnh mục này</b>."
      : "Ảnh xem trước đã được ghi nhận; ảnh gốc chưa lưu được vào kho ZIP của máy. Bấm <b>+ Chụp thêm ảnh mục này</b> nếu cần chụp lại.";
    document.getElementById("resultFileName").textContent = fileName;
    setResultImageFromBlob(blob);
    updateNextStageButton(it, state.currentUnit, state.currentStage);
    camUIHooks.toggleModal("resultModal", true);
  }, "image/jpeg", 0.90);
}

export function downloadFileBlob() {
  if (!state.lastBlob) {
    showToast("Ảnh gốc chỉ lưu tại máy chụp hiện trường.", "warning");
    return;
  }
  const blobUrl = URL.createObjectURL(state.lastBlob);
  const a = document.createElement("a");
  a.style.display = "none";
  a.href = blobUrl;
  a.download = state.lastFileName;
  document.body.appendChild(a);
  a.click();
  showToast("Đã tải ảnh về tệp!", "success");
  setTimeout(() => {
    document.body.removeChild(a);
    URL.revokeObjectURL(blobUrl);
  }, 2000);
}

export function closeResultModal() {
  camUIHooks.toggleModal("resultModal", false);
  if (previewObjectUrl) {
    URL.revokeObjectURL(previewObjectUrl);
    previewObjectUrl = null;
  }
  state.lastBlob = null;
}

export function backToMainListFromResult() {
  closeResultModal();
  closeCamera();
}

export function captureMoreInSameStage() {
  const wasCamHidden = document.getElementById("camView").classList.contains("hidden");
  closeResultModal();
  if (wasCamHidden && state.currentItem) {
    openCamera(state.currentItem.id, state.currentUnit, state.currentStage);
  } else {
    restoreLiveCamera();
    syncCameraUI();
  }
}

export function updateResultNavigationUI(list, activeIdx) {
  const total = (list && list.length) || 0;
  const prevBtn = document.getElementById("resultPrevBtn");
  const nextBtn = document.getElementById("resultNextBtn");
  const counterEl = document.getElementById("resultSwipeCounter");
  const hasMultiple = total > 1;
  if (prevBtn) prevBtn.classList.toggle("hidden", !hasMultiple);
  if (nextBtn) nextBtn.classList.toggle("hidden", !hasMultiple);
  if (counterEl) {
    counterEl.classList.toggle("hidden", !hasMultiple);
    if (hasMultiple) counterEl.textContent = `${activeIdx + 1} / ${total}`;
  }
}

export function stepResultPhoto(delta) {
  if (!state.currentItem) return;
  const list = getStagePhotos(state.currentItem.id, state.currentUnit, state.currentStage);
  if (list.length <= 1) return;
  const nextIdx = (state.currentPhotoIdx + delta + list.length) % list.length;
  previewCapturedPhoto(state.currentItem.id, state.currentUnit, state.currentStage, nextIdx, delta);
}

export function renderResultPhotoTabs(itemId, unit, stageIdx, activeIdx) {
  const tabsEl = document.getElementById("resultPhotoTabs");
  const list = getStagePhotos(itemId, unit, stageIdx);
  if (list.length <= 1) {
    tabsEl.classList.add("hidden");
    tabsEl.innerHTML = "";
    return;
  }
  tabsEl.classList.remove("hidden");
  tabsEl.innerHTML = list.map((p, idx) => `
    <div class="cam-strip-thumb ${idx === activeIdx ? "active" : ""}" data-res-idx="${idx}" title="Xem ảnh #${idx + 1}${p.subLane ? ` (${escapeHtml(p.subLane)})` : ""}">
      <img src="${p.thumb || ""}" alt="ảnh ${idx + 1}" />
      <span class="cam-strip-idx">#${idx + 1}${p.subLane ? `·${escapeHtml(p.subLane.replace(/^Làn\s+/i, "L"))}` : ""}</span>
    </div>
  `).join("");
  const activeTab = tabsEl.querySelector(".cam-strip-thumb.active");
  if (activeTab && activeTab.scrollIntoView) {
    activeTab.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
  }
}

export function updateNextStageButton(item, unit, stageIdx) {
  const nextBtn = document.getElementById("nextStageBtn");
  if (state.roleMode === "viewer") {
    nextBtn.style.display = "none";
    return;
  }
  if (stageIdx < 2) {
    nextBtn.style.display = "inline-flex";
    nextBtn.textContent = `Sang ${STAGES[stageIdx + 1].label} →`;
  } else {
    const curIdx = item.units.indexOf(unit);
    if (curIdx >= 0 && curIdx < item.units.length - 1) {
      nextBtn.style.display = "inline-flex";
      nextBtn.textContent = `Sang ${item.units[curIdx + 1]} →`;
    } else {
      nextBtn.style.display = "none";
    }
  }
}

export async function previewCapturedPhoto(itemId, unit, stageIdx, photoIdx, animDir = 0) {
  const item = state.items.find(x => x.id === itemId);
  if (!item) return;
  state.currentItem = item;
  state.currentUnit = unit;
  state.currentStage = stageIdx;

  const list = getStagePhotos(itemId, unit, stageIdx);
  if (!list.length) {
    openCamera(itemId, unit, stageIdx);
    return;
  }

  const targetIdx = (typeof photoIdx === "number" && photoIdx >= 0 && photoIdx < list.length) ? photoIdx : (list.length - 1);
  state.currentPhotoIdx = targetIdx;
  const rec = list[targetIdx];

  let stored = await dbGetPhoto(makePhotoKey(itemId, unit, stageIdx, rec.id));
  if (!stored && targetIdx === 0) stored = await dbGetPhoto(makePhotoKey(itemId, unit, stageIdx));

  let isFromDrive = false;
  if (stored && stored.blob) {
    state.lastBlob = stored.blob;
    state.lastFileName = stored.fileName;
    setResultImageFromBlob(stored.blob, "", animDir);
  } else {
    state.lastBlob = null;
    state.lastFileName = rec.fileName || `${slugify(state.station)}_${slugify(itemId)}_${STAGES[stageIdx].slug}.jpg`;
    setResultImageFromBlob(null, rec.thumb || "", animDir);
    if (rec.driveFileId) {
      fetchBlobFromGoogleDrive(rec.driveFileId).then(driveBlob => {
        if (!driveBlob) return;
        dbPutPhoto(makePhotoKey(itemId, unit, stageIdx, rec.id), state.lastFileName, driveBlob).catch(() => {});
        if (state.currentItem && state.currentItem.id === itemId && state.currentUnit === unit && state.currentStage === stageIdx && state.currentPhotoIdx === targetIdx) {
          state.lastBlob = driveBlob;
          setResultImageFromBlob(driveBlob, "", 0);
          const hintEl = document.getElementById("resultSaveHint");
          if (hintEl) hintEl.innerHTML = `Chụp lúc: <b>${rec && rec.time ? rec.time : ""}</b> • Đã tải ảnh gốc từ Google Drive (sẵn sàng <b>Xuất ZIP</b>).`;
        }
      }).catch(() => {});
      isFromDrive = true;
    }
  }

  const isViewer = state.roleMode === "viewer";
  document.getElementById("resultMoreBtn").classList.toggle("hidden", isViewer);
  document.getElementById("resultDelBtn").classList.toggle("hidden", isViewer);

  updateResultNavigationUI(list, targetIdx);
  renderResultPhotoTabs(itemId, unit, stageIdx, targetIdx);

  const subLaneText = rec.subLane ? ` - ${rec.subLane}` : "";
  const unitLabel = unit === "Chung" ? (subLaneText ? ` (${rec.subLane})` : "") : ` (${unit}${subLaneText})`;
  const countLabel = list.length > 1 ? ` • Ảnh ${targetIdx + 1}/${list.length}` : "";
  document.getElementById("resultModalTitle").textContent = `Xem lại: ${itemId}${unitLabel} - ${STAGES[stageIdx].label}${countLabel}`;
  document.getElementById("resultFileName").textContent = state.lastFileName;
  document.getElementById("resultSaveHint").innerHTML = stored
    ? `Chụp lúc: <b>${rec && rec.time ? rec.time : ""}</b> • ${list.length > 1 ? "Vuốt trái/phải để xem các ảnh khác." : "Đã nằm sẵn trong kho <b>Xuất ZIP</b>."}`
    : (isFromDrive ? `Đang tải ảnh gốc từ Google Drive...` : `Đang xem ảnh thu nhỏ đồng bộ (ảnh gốc đang chờ đồng bộ Drive).`);

  updateNextStageButton(item, unit, stageIdx);
  camUIHooks.toggleModal("resultModal", true);
}

export function previewCurrentStagePhoto() {
  if (!state.currentItem) return;
  const list = getStagePhotos(state.currentItem.id, state.currentUnit, state.currentStage);
  previewCapturedPhoto(state.currentItem.id, state.currentUnit, state.currentStage, Math.max(0, list.length - 1));
}

export function goNextStage() {
  const wasCamHidden = document.getElementById("camView").classList.contains("hidden");
  closeResultModal();
  const it = state.currentItem;
  if (state.currentStage < 2) {
    if (wasCamHidden) openCamera(it.id, state.currentUnit, state.currentStage + 1);
    else { restoreLiveCamera(); selectStage(state.currentStage + 1); }
  } else {
    const curIdx = it.units.indexOf(state.currentUnit);
    if (curIdx >= 0 && curIdx < it.units.length - 1) {
      const nextUnit = it.units[curIdx + 1];
      state.selectedUnitByItem[it.id] = nextUnit;
      if (wasCamHidden) openCamera(it.id, nextUnit, 0);
      else {
        restoreLiveCamera();
        state.currentUnit = nextUnit;
        if (!getAllowedSubLanes(nextUnit).includes(state.currentSubLane)) state.currentSubLane = "";
        selectStage(0);
      }
    } else {
      closeCamera();
    }
  }
}

export async function removeSingleStagePhoto(itemId, unit, stageIdx, photoIdx, skipConfirm = false) {
  if (state.roleMode === "viewer") {
    showToast("Chế độ Giám sát không được phép xóa ảnh.", "warning");
    return false;
  }
  const list = getStagePhotos(itemId, unit, stageIdx);
  if (!list.length) return false;
  const targetIdx = (typeof photoIdx === "number" && photoIdx >= 0 && photoIdx < list.length) ? photoIdx : (list.length - 1);
  const target = list[targetIdx];
  const stgLabel = STAGES[stageIdx] ? STAGES[stageIdx].label : "";
  const subLaneText = target.subLane ? ` - ${target.subLane}` : "";
  const unitLabel = unit === "Chung" ? (subLaneText ? ` (${target.subLane})` : "") : ` (${unit}${subLaneText})`;
  if (!skipConfirm) {
    const ok = await camUIHooks.askDeletePhotoConfirm(`Xóa ảnh #${targetIdx + 1} của mục ${itemId}${unitLabel} - ${stgLabel}?`);
    if (!ok) return false;
  }

  if (target && target.id) markPhotoDeletedPersisted(target.id);
  const nextList = list.filter((_, idx) => idx !== targetIdx);
  if (!state.records[itemId]) state.records[itemId] = {};
  if (!state.records[itemId][unit]) state.records[itemId][unit] = {};
  if (nextList.length > 0) {
    state.records[itemId][unit][stageIdx] = nextList;
  } else {
    delete state.records[itemId][unit][stageIdx];
    if (!Object.keys(state.records[itemId][unit]).length) delete state.records[itemId][unit];
    if (!Object.keys(state.records[itemId]).length) delete state.records[itemId];
  }
  saveState();

  await dbDeletePhoto(makePhotoKey(itemId, unit, stageIdx, target.id));
  if (targetIdx === 0) await dbDeletePhoto(makePhotoKey(itemId, unit, stageIdx));
  await syncSinglePhotoMutation(itemId, unit, stageIdx, target, true);
  showToast(`Đã xóa ảnh #${targetIdx + 1} (${itemId} - ${stgLabel})`, "info");
  return true;
}

export async function deleteCurrentStagePhoto() {
  if (!state.currentItem) return;
  const list = getStagePhotos(state.currentItem.id, state.currentUnit, state.currentStage);
  if (!list.length) return;
  if (await removeSingleStagePhoto(state.currentItem.id, state.currentUnit, state.currentStage, list.length - 1, false)) {
    restoreLiveCamera();
    syncCameraUI();
    camUIHooks.updateSingleCard(state.currentItem.id);
  }
}

export async function deleteJustCapturedPhoto() {
  if (!state.currentItem) return;
  const list = getStagePhotos(state.currentItem.id, state.currentUnit, state.currentStage);
  if (!list.length) return;
  const targetIdx = (typeof state.currentPhotoIdx === "number" && state.currentPhotoIdx >= 0 && state.currentPhotoIdx < list.length)
    ? state.currentPhotoIdx : (list.length - 1);
  if (await removeSingleStagePhoto(state.currentItem.id, state.currentUnit, state.currentStage, targetIdx, false)) {
    const remaining = getStagePhotos(state.currentItem.id, state.currentUnit, state.currentStage);
    if (remaining.length > 0) {
      previewCapturedPhoto(state.currentItem.id, state.currentUnit, state.currentStage, Math.min(targetIdx, remaining.length - 1));
    } else {
      closeResultModal();
      if (!document.getElementById("camView").classList.contains("hidden")) {
        restoreLiveCamera();
        syncCameraUI();
      }
    }
    camUIHooks.renderList();
  }
}
