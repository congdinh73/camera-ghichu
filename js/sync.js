import { initializeApp, getApps } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import { getAuth, signInAnonymously } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import { getDatabase, ref, onValue, off, set, remove } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-database.js";
import {
  EMBEDDED_FIREBASE_CONFIG,
  GOOGLE_DRIVE_SYNC_URL,
  SINGLE_UNIT,
  STAGES,
  VALID_CYCLES,
  VALID_GROUPS
} from "./config.js";
import { dbGetPhoto, makePhotoKey } from "./db.js";
import {
  getCycleRoomPath,
  getLocalRecordsStorageKey,
  getPersistedDeletedIds,
  getStagePhotos,
  getStationKey,
  loadLocalRecordsForCurrentScope,
  loadMergedItems,
  loadStationCustomItems,
  normalizeStagePhotoList,
  saveState,
  saveStationCustomItems,
  state
} from "./state.js";
import { escapeHtml, sanitizeFolderSegment, showToast } from "./utils.js";

let fbAuth = null;
let fbDb = null;
let fbRecordsRef = null;
let fbPinRef = null;
let fbCustomItemsRef = null;
let lastSyncError = "";

export function getFbDb() {
  return fbDb;
}

export async function fbSetPath(path, value) {
  if (!fbDb) return;
  await set(ref(fbDb, path), value);
}

export async function fbRemovePath(path) {
  if (!fbDb) return;
  await remove(ref(fbDb, path));
}

export function encodeFbKey(k) {
  return String(k || "").replace(/\./g, "_dot_").replace(/[#$\[\]\/]/g, "_");
}

export function decodeFbKey(k) {
  return String(k || "").replace(/_dot_/g, ".");
}

async function getFirebaseIdToken() {
  try {
    if (fbAuth && fbAuth.currentUser) {
      return await fbAuth.currentUser.getIdToken();
    }
  } catch (e) {}
  return "";
}

export function buildPhotoFolderSegments(itemId, unit, stageIdx) {
  const now = new Date();
  const monthStr = String(now.getMonth() + 1).padStart(2, "0");
  const yearStr = String(now.getFullYear());
  const rootFolder = sanitizeFolderSegment(`Bảo trì bảo dưỡng tuyến - Tháng ${monthStr}-${yearStr}`);
  const stationFolder = sanitizeFolderSegment(state.station || "Trạm QL12A");
  const item = state.items.find(it => it.id === itemId);
  const groupFolder = sanitizeFolderSegment(item ? item.group : "Khác");
  const itemFolder = sanitizeFolderSegment(item ? `${item.id} - ${item.name}` : itemId);
  const stageFolder = sanitizeFolderSegment((STAGES[stageIdx] && STAGES[stageIdx].label) || `Bước ${stageIdx + 1}`);
  return (unit && unit !== "Chung")
    ? [rootFolder, stationFolder, groupFolder, itemFolder, sanitizeFolderSegment(unit), stageFolder]
    : [rootFolder, stationFolder, groupFolder, itemFolder, stageFolder];
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || "");
      const idx = res.indexOf(",");
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error || new Error("FILE_READ_ERROR"));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64, mimeType = "image/jpeg") {
  const byteChars = atob(base64);
  const byteArrays = [];
  for (let offset = 0; offset < byteChars.length; offset += 8192) {
    const slice = byteChars.slice(offset, offset + 8192);
    const byteNumbers = new Array(slice.length);
    for (let i = 0; i < slice.length; i++) byteNumbers[i] = slice.charCodeAt(i);
    byteArrays.push(new Uint8Array(byteNumbers));
  }
  return new Blob(byteArrays, { type: mimeType });
}

export async function uploadBlobToGoogleDrive(blob, fileName, folders) {
  if (!GOOGLE_DRIVE_SYNC_URL || !blob) return null;
  const base64 = await blobToBase64(blob);
  const idToken = await getFirebaseIdToken();
  const resp = await fetch(GOOGLE_DRIVE_SYNC_URL, {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({
      action: "upload",
      idToken,
      stationKey: getStationKey(),
      fileName,
      folders,
      base64
    })
  });
  const data = await resp.json();
  if (!data || !data.ok || !data.fileId) {
    throw new Error((data && data.error) || "DRIVE_UPLOAD_FAILED");
  }
  return data.fileId;
}

export async function fetchBlobFromGoogleDrive(fileId) {
  if (!GOOGLE_DRIVE_SYNC_URL || !fileId) return null;
  const idToken = await getFirebaseIdToken();
  const url = `${GOOGLE_DRIVE_SYNC_URL}?action=get&fileId=${encodeURIComponent(fileId)}&idToken=${encodeURIComponent(idToken)}`;
  const resp = await fetch(url);
  const data = await resp.json();
  if (!data || !data.ok || !data.base64) return null;
  return base64ToBlob(data.base64, data.mimeType || "image/jpeg");
}

export async function deleteFileFromGoogleDrive(fileId) {
  if (!GOOGLE_DRIVE_SYNC_URL || !fileId) return false;
  try {
    const idToken = await getFirebaseIdToken();
    const resp = await fetch(GOOGLE_DRIVE_SYNC_URL, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({
        action: "delete",
        idToken,
        stationKey: getStationKey(),
        fileId
      })
    });
    const data = await resp.json().catch(() => null);
    if (data && data.ok === false) {
      console.warn("Drive delete error:", data.error);
      return false;
    }
    return true;
  } catch (e) {
    console.warn("Drive delete request failed:", e);
    return false;
  }
}

export function updateCloudStatusUI(status, text) {
  const startEl = document.getElementById("startFirebaseStatus");
  const pill = document.getElementById("headerCloudPill");
  const lbl = document.getElementById("headerCloudLabel");
  if (startEl) startEl.textContent = `Cloud Real-time: ${text}`;
  if (pill && lbl) {
    pill.classList.remove("online", "syncing");
    if (status === "online") pill.classList.add("online");
    if (status === "syncing") pill.classList.add("syncing");
    lbl.textContent = text;
  }
}

export function showSyncDiagnostic(toggleModalFn) {
  const path = getCycleRoomPath();
  const diagEl = document.getElementById("diagBody");
  if (diagEl) {
    if (lastSyncError) {
      diagEl.innerHTML = `
        <div style="color:var(--danger-dark); font-weight:700; margin-bottom:6px;">Trạng thái: LỖI ĐỒNG BỘ</div>
        <div><b>Mã lỗi:</b> ${escapeHtml(lastSyncError)}</div>
        <div style="margin-top:4px;"><b>Đường dẫn:</b> ${escapeHtml(path)}</div>
        <div style="margin-top:8px; font-size:11.5px; color:var(--text-muted);">Không bật quyền đọc/ghi công khai. Hãy kiểm tra Firebase Authentication và cấu hình Realtime Database Rules để chỉ tài khoản được phép mới truy cập dữ liệu.</div>
      `;
    } else {
      diagEl.innerHTML = `
        <div style="color:${state.fbReady ? "var(--success-dark)" : "var(--text-sub)"}; font-weight:700; margin-bottom:6px;">
          Trạng thái: ${state.fbReady ? "ĐÃ KẾT NỐI (Live)" : "CHƯA KẾT NỐI"}
        </div>
        <div><b>Trạm đang chọn:</b> ${escapeHtml(state.station)}</div>
        <div style="margin-top:4px;"><b>Phòng dữ liệu:</b> ${escapeHtml(path)}</div>
      `;
    }
  }
  toggleModalFn("diagModal", true);
}

let uiHooks = {
  onStartItemsUpdated: () => {},
  onRecordsUpdated: () => {}
};

export function registerSyncUIHooks(hooks) {
  uiHooks = Object.assign(uiHooks, hooks);
}

export async function initFirebase() {
  if (!EMBEDDED_FIREBASE_CONFIG.apiKey) {
    state.fbReady = false;
    updateCloudStatusUI("offline", "Offline");
    return false;
  }
  try {
    updateCloudStatusUI("syncing", "Đang kết nối...");
    const app = getApps().length ? getApps()[0] : initializeApp(EMBEDDED_FIREBASE_CONFIG);
    fbAuth = getAuth(app);
    if (!fbAuth.currentUser) await signInAnonymously(fbAuth);
    if (!fbAuth.currentUser) throw new Error("AUTHENTICATION_FAILED");
    fbDb = getDatabase(app);
    state.fbReady = true;
    updateCloudStatusUI("syncing", "Đã xác thực, đang kiểm tra dữ liệu...");
    attachStationRealtimeListeners();
    return true;
  } catch (err) {
    state.fbReady = false;
    updateCloudStatusUI("offline", "Lỗi kết nối");
    return false;
  }
}

export async function retryCloudSync(toggleModalFn) {
  toggleModalFn("diagModal", false);
  if (!state.fbReady) {
    await initFirebase();
  } else {
    attachStationRealtimeListeners();
    showToast("Đã làm mới kết nối đồng bộ trạm!", "success");
  }
}

function stageArrayToFbMap(list) {
  const map = {};
  (list || []).forEach(p => {
    if (!p) return;
    const pid = encodeFbKey(p.id || `p_${Date.now()}`);
    map[pid] = {
      id: p.id || pid,
      done: true,
      time: p.time || "",
      thumb: p.thumb || "",
      fileName: p.fileName || "",
      subLane: p.subLane || "",
      driveFileId: p.driveFileId || "",
      updatedAt: p.updatedAt || Date.now()
    };
  });
  return map;
}

function encodeRecordsForFb(records) {
  const out = {};
  for (const itemId of Object.keys(records || {})) {
    const encItem = encodeFbKey(itemId);
    out[encItem] = {};
    for (const unit of Object.keys(records[itemId] || {})) {
      const encUnit = encodeFbKey(unit);
      out[encItem][encUnit] = {};
      const unitObj = records[itemId][unit] || {};
      for (const stg of Object.keys(unitObj)) {
        const arr = normalizeStagePhotoList(unitObj[stg]);
        if (arr.length) out[encItem][encUnit][stg] = stageArrayToFbMap(arr);
      }
    }
  }
  return out;
}

function decodeRecordsFromFb(remote) {
  const out = {};
  for (const encItem of Object.keys(remote || {})) {
    const itemId = decodeFbKey(encItem);
    out[itemId] = {};
    for (const encUnit of Object.keys(remote[encItem] || {})) {
      const unit = decodeFbKey(encUnit);
      out[itemId][unit] = {};
      const unitObj = remote[encItem][encUnit] || {};
      for (const stg of Object.keys(unitObj)) {
        const arr = normalizeStagePhotoList(unitObj[stg]);
        if (arr.length) out[itemId][unit][stg] = arr;
      }
    }
  }
  return out;
}

function mergeRemoteAndPendingLocal(remoteData, localData) {
  const deletedIds = getPersistedDeletedIds();
  const merged = JSON.parse(JSON.stringify(remoteData || {}));
  for (const itemId of Object.keys(localData || {})) {
    for (const unit of Object.keys(localData[itemId] || {})) {
      for (const stg of Object.keys(localData[itemId][unit] || {})) {
        const localList = normalizeStagePhotoList(localData[itemId][unit][stg]);
        const remoteList = (merged[itemId] && merged[itemId][unit])
          ? normalizeStagePhotoList(merged[itemId][unit][stg]).filter(p => !deletedIds.has(p.id))
          : [];
        const remoteIds = new Set(remoteList.map(p => p.id));
        const localById = new Map(localList.map(p => [p.id, p]));
        const reconciledRemote = remoteList.map(rp => {
          const lp = localById.get(rp.id);
          if (lp && lp.driveFileId && !rp.driveFileId) {
            return { ...rp, driveFileId: lp.driveFileId, pendingDriveSync: false };
          }
          return rp;
        });
        const unsyncedLocal = localList.filter(p => !deletedIds.has(p.id) && !remoteIds.has(p.id) && (p.pendingSync || p.pendingDriveSync));
        if (unsyncedLocal.length || reconciledRemote.some((r, i) => r !== remoteList[i])) {
          if (!merged[itemId]) merged[itemId] = {};
          if (!merged[itemId][unit]) merged[itemId][unit] = {};
          merged[itemId][unit][stg] = [...reconciledRemote, ...unsyncedLocal].sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
        } else if (merged[itemId] && merged[itemId][unit]) {
          merged[itemId][unit][stg] = reconciledRemote;
        }
      }
    }
  }
  return merged;
}

function mergeCustomItemsFromCloud(remoteCustomObj) {
  const baseItems = loadMergedItems(state.station);
  const map = new Map(baseItems.map(it => [it.id, it]));
  const syncedCustoms = [];
  if (remoteCustomObj && typeof remoteCustomObj === "object") {
    Object.values(remoteCustomObj).forEach(it => {
      if (it && it.id && it.name && VALID_GROUPS.includes(it.group) && VALID_CYCLES.includes(it.cycle)) {
        const itemObj = {
          id: it.id,
          group: it.group,
          name: it.name,
          units: Array.isArray(it.units) && it.units.length ? it.units : SINGLE_UNIT,
          cycle: it.cycle,
          freqLabel: it.freqLabel || "",
          isCustom: true
        };
        map.set(it.id, itemObj);
        syncedCustoms.push(itemObj);
      }
    });
  }
  state.items = Array.from(map.values());
  if (syncedCustoms.length) {
    const localCustoms = loadStationCustomItems(state.station);
    const customMap = new Map(localCustoms.map(c => [c.id, c]));
    syncedCustoms.forEach(c => customMap.set(c.id, c));
    saveStationCustomItems(state.station, Array.from(customMap.values()));
  }
}

export function attachStationRealtimeListeners() {
  state.items = loadMergedItems(state.station);
  state.records = loadLocalRecordsForCurrentScope();
  if (!state.fbReady || !fbDb) return;
  if (fbRecordsRef) off(fbRecordsRef);
  if (fbPinRef) off(fbPinRef);
  if (fbCustomItemsRef) off(fbCustomItemsRef);

  fbPinRef = ref(fbDb, `etc_stations/${getStationKey()}/pin`);
  onValue(fbPinRef, snap => {
    const remotePin = snap.val();
    if (remotePin && typeof remotePin === "string") {
      state.stationPins[state.station] = remotePin;
      localStorage.setItem("etc_station_pins_v1", JSON.stringify(state.stationPins));
    }
  });

  fbCustomItemsRef = ref(fbDb, `etc_stations/${getStationKey()}/custom_items`);
  onValue(fbCustomItemsRef, snap => {
    mergeCustomItemsFromCloud(snap.val());
    uiHooks.onStartItemsUpdated();
  });

  let fbRenderTimer = null;
  let lastRemoteSnapshotHash = "";
  fbRecordsRef = ref(fbDb, `${getCycleRoomPath()}/records`);
  onValue(fbRecordsRef, snap => {
    const rawRemote = snap.val();
    if (!rawRemote && Object.keys(state.records || {}).length > 0) {
      set(fbRecordsRef, encodeRecordsForFb(state.records)).catch(() => {});
      return;
    }
    const prevRecords = state.records;
    const remoteData = (rawRemote && typeof rawRemote === "object") ? decodeRecordsFromFb(rawRemote) : {};
    const mergedData = mergeRemoteAndPendingLocal(remoteData, state.records);
    const nextHash = JSON.stringify(mergedData);
    if (nextHash === lastRemoteSnapshotHash) return;
    lastRemoteSnapshotHash = nextHash;

    const changedItemIds = [];
    const allIds = new Set([...Object.keys(prevRecords || {}), ...Object.keys(mergedData || {})]);
    allIds.forEach(id => {
      if (JSON.stringify(prevRecords[id] || null) !== JSON.stringify(mergedData[id] || null)) {
        changedItemIds.push(id);
      }
    });

    state.records = mergedData;
    try {
      localStorage.setItem(getLocalRecordsStorageKey(), nextHash);
    } catch (e) {}
    lastSyncError = "";
    updateCloudStatusUI("online", "Live");
    syncPendingLocalPhotos();

    clearTimeout(fbRenderTimer);
    fbRenderTimer = setTimeout(() => {
      uiHooks.onRecordsUpdated(changedItemIds);
    }, 140);
  }, err => {
    lastSyncError = (err && (err.code || err.message)) || "READ_ERROR";
    updateCloudStatusUI("offline", "Lỗi: " + lastSyncError);
  });
}

let pendingSyncInProgress = false;
export async function syncPendingLocalPhotos() {
  if (pendingSyncInProgress || !state.fbReady || !fbDb) return;
  pendingSyncInProgress = true;
  try {
    const pending = [];
    for (const itemId of Object.keys(state.records || {})) {
      for (const unit of Object.keys(state.records[itemId] || {})) {
        for (const stageIdx of Object.keys(state.records[itemId][unit] || {})) {
          for (const photo of getStagePhotos(itemId, unit, Number(stageIdx))) {
            if (photo.pendingSync || (photo.pendingDriveSync && !photo.driveFileId)) {
              pending.push({ itemId, unit, stageIdx: Number(stageIdx), photo });
            }
          }
        }
      }
    }
    for (const entry of pending) {
      await syncSinglePhotoMutation(entry.itemId, entry.unit, entry.stageIdx, entry.photo, false);
      if (!state.fbReady || lastSyncError) break;
    }
    await syncPendingDrivePhotos();
  } finally {
    pendingSyncInProgress = false;
  }
}

export async function syncSinglePhotoMutation(itemId, unit, stageIdx, photoEntry, isDelete = false) {
  if (!state.fbReady || !fbDb) {
    updateCloudStatusUI("offline", "Chưa kết nối");
    return;
  }
  updateCloudStatusUI("syncing", "Đang đồng bộ...");
  try {
    const pid = encodeFbKey(photoEntry.id);
    const fbPhotoPath = `${getCycleRoomPath()}/records/${encodeFbKey(itemId)}/${encodeFbKey(unit)}/${stageIdx}/${pid}`;
    if (isDelete) {
      await remove(ref(fbDb, fbPhotoPath));
      if (photoEntry.driveFileId) {
        deleteFileFromGoogleDrive(photoEntry.driveFileId);
      }
    } else {
      await set(ref(fbDb, fbPhotoPath), {
        id: photoEntry.id,
        done: true,
        time: photoEntry.time || "",
        thumb: photoEntry.thumb || "",
        fileName: photoEntry.fileName || "",
        subLane: photoEntry.subLane || "",
        driveFileId: photoEntry.driveFileId || "",
        updatedAt: photoEntry.updatedAt || Date.now()
      });
      const list = getStagePhotos(itemId, unit, stageIdx);
      const idx = list.findIndex(p => p.id === photoEntry.id);
      if (idx >= 0) {
        list[idx].pendingSync = false;
        state.records[itemId][unit][stageIdx] = list;
        saveState();
      }
      if (!photoEntry.driveFileId) {
        uploadSinglePhotoToDrive(itemId, unit, stageIdx, photoEntry.id);
      }
    }
    lastSyncError = "";
    updateCloudStatusUI("online", "Live");
  } catch (err) {
    lastSyncError = (err && (err.code || err.message)) || "UNKNOWN";
    updateCloudStatusUI("offline", "Lỗi: " + lastSyncError);
  }
}

const activeDriveUploads = new Set();
export async function uploadSinglePhotoToDrive(itemId, unit, stageIdx, photoId) {
  if (!GOOGLE_DRIVE_SYNC_URL || !photoId || activeDriveUploads.has(photoId)) return false;
  activeDriveUploads.add(photoId);
  try {
    const list = getStagePhotos(itemId, unit, stageIdx);
    const idx = list.findIndex(p => p.id === photoId);
    if (idx < 0) return false;
    const target = list[idx];
    if (target.driveFileId) return true;

    let stored = await dbGetPhoto(makePhotoKey(itemId, unit, stageIdx, photoId));
    if (!stored && idx === 0) stored = await dbGetPhoto(makePhotoKey(itemId, unit, stageIdx));
    if (!stored || !stored.blob) return false;

    const folders = buildPhotoFolderSegments(itemId, unit, stageIdx);
    const fileName = target.fileName || stored.fileName || `${photoId}.jpg`;
    const driveFileId = await uploadBlobToGoogleDrive(stored.blob, fileName, folders);
    if (!driveFileId) return false;

    if (getPersistedDeletedIds().has(photoId)) {
      await deleteFileFromGoogleDrive(driveFileId);
      return true;
    }

    const latestList = getStagePhotos(itemId, unit, stageIdx);
    const latestIdx = latestList.findIndex(p => p.id === photoId);
    if (latestIdx < 0) {
      await deleteFileFromGoogleDrive(driveFileId);
      return true;
    }
    latestList[latestIdx].driveFileId = driveFileId;
    latestList[latestIdx].pendingDriveSync = false;
    state.records[itemId][unit][stageIdx] = latestList;
    saveState();
    if (state.fbReady && fbDb) {
      const pid = encodeFbKey(photoId);
      const fbDrivePath = `${getCycleRoomPath()}/records/${encodeFbKey(itemId)}/${encodeFbKey(unit)}/${stageIdx}/${pid}/driveFileId`;
      await set(ref(fbDb, fbDrivePath), driveFileId);
    }
    return true;
  } catch (err) {
    console.warn("Drive upload deferred:", err);
    return false;
  } finally {
    activeDriveUploads.delete(photoId);
  }
}

let driveQueueRunning = false;
export async function syncPendingDrivePhotos() {
  if (driveQueueRunning || !GOOGLE_DRIVE_SYNC_URL) return;
  driveQueueRunning = true;
  try {
    const tasks = [];
    for (const itemId of Object.keys(state.records || {})) {
      for (const unit of Object.keys(state.records[itemId] || {})) {
        for (const stageIdx of Object.keys(state.records[itemId][unit] || {})) {
          for (const p of getStagePhotos(itemId, unit, Number(stageIdx))) {
            if (!p.driveFileId) {
              tasks.push({ itemId, unit, stageIdx: Number(stageIdx), photoId: p.id });
            }
          }
        }
      }
    }
    for (const t of tasks) {
      await uploadSinglePhotoToDrive(t.itemId, t.unit, t.stageIdx, t.photoId);
    }
  } finally {
    driveQueueRunning = false;
  }
}
