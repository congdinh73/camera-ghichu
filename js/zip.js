import { STAGES } from "./config.js";
import { dbGetAllPhotos, dbGetPhoto, dbPutPhoto, makePhotoKey } from "./db.js";
import { getStagePhotos, state } from "./state.js";
import { formatNow, sanitizeFolderSegment, showToast, slugify } from "./utils.js";
import { fetchBlobFromGoogleDrive, syncPendingDrivePhotos } from "./sync.js";

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    table[i] = c;
  }
  return table;
})();

function crc32(uint8) {
  let crc = 0xFFFFFFFF;
  for (let i = 0; i < uint8.length; i++) crc = CRC32_TABLE[(crc ^ uint8[i]) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

export async function buildZipBlob(entries, onProgress) {
  const encoder = new TextEncoder();
  const blobParts = [];
  const centralDir = [];
  let offset = 0;

  const now = new Date();
  const dosTime = ((now.getHours() & 0x1F) << 11) | ((now.getMinutes() & 0x3F) << 5) | ((now.getSeconds() >> 1) & 0x1F);
  const dosDate = (((Math.max(1980, now.getFullYear()) - 1980) & 0x7F) << 9) | (((now.getMonth() + 1) & 0x0F) << 5) | (now.getDate() & 0x1F);

  for (let idx = 0; idx < entries.length; idx++) {
    const entry = entries[idx];
    const nameBytes = encoder.encode(entry.name);
    let dataBytes = new Uint8Array(await entry.blob.arrayBuffer());
    const fileCrc = crc32(dataBytes);
    const size = dataBytes.length;
    dataBytes = null;

    const localHeader = new ArrayBuffer(30 + nameBytes.length);
    const lv = new DataView(localHeader);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true);
    lv.setUint16(8, 0, true);
    lv.setUint16(10, dosTime, true);
    lv.setUint16(12, dosDate, true);
    lv.setUint32(14, fileCrc, true);
    lv.setUint32(18, size, true);
    lv.setUint32(22, size, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    new Uint8Array(localHeader, 30).set(nameBytes);

    blobParts.push(localHeader, entry.blob);

    const cdHeader = new ArrayBuffer(46 + nameBytes.length);
    const cv = new DataView(cdHeader);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint16(12, dosTime, true);
    cv.setUint16(14, dosDate, true);
    cv.setUint32(16, fileCrc, true);
    cv.setUint32(20, size, true);
    cv.setUint32(24, size, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    new Uint8Array(cdHeader, 46).set(nameBytes);

    centralDir.push(cdHeader);
    offset += localHeader.byteLength + size;

    if (onProgress && (idx % 8 === 0 || idx === entries.length - 1)) {
      onProgress(idx + 1, entries.length);
      await new Promise(r => setTimeout(r, 0));
    }
  }

  const cdSize = centralDir.reduce((sum, b) => sum + b.byteLength, 0);
  const eocd = new ArrayBuffer(22);
  const ev = new DataView(eocd);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, cdSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...blobParts, ...centralDir, eocd], { type: "application/zip" });
}

export async function exportAllZip() {
  const btn = document.getElementById("exportZipBtn");
  const lbl = document.getElementById("exportZipLabel");
  const oldText = lbl.textContent;
  lbl.textContent = "Đang gom ảnh...";
  btn.disabled = true;

  try {
    await syncPendingDrivePhotos();

    const localPhotos = await dbGetAllPhotos();
    const localByKey = new Map(localPhotos.map(p => [p.key, p]));

    const allManifest = [];
    for (const itemId of Object.keys(state.records || {})) {
      for (const unit of Object.keys(state.records[itemId] || {})) {
        for (const stageIdxStr of Object.keys(state.records[itemId][unit] || {})) {
          const stageIdx = Number(stageIdxStr);
          const list = getStagePhotos(itemId, unit, stageIdx);
          list.forEach((p, pIdx) => {
            allManifest.push({
              itemId,
              unit,
              stageIdx,
              pIdx,
              photo: p,
              key: makePhotoKey(itemId, unit, stageIdx, p.id),
              legacyKey: pIdx === 0 ? makePhotoKey(itemId, unit, stageIdx) : ""
            });
          });
        }
      }
    }

    if (!allManifest.length && !localPhotos.length) {
      showToast("Chưa có ảnh nào được chụp trong đợt bảo dưỡng này.", "warning", 3200);
      return;
    }

    const now = new Date();
    const monthStr = String(now.getMonth() + 1).padStart(2, "0");
    const yearStr = String(now.getFullYear());
    const rootFolder = sanitizeFolderSegment(`Bảo trì bảo dưỡng tuyến - Tháng ${monthStr}-${yearStr}`);
    const stationFolder = sanitizeFolderSegment(state.station || "Trạm QL12A");
    const itemMap = new Map(state.items.map(it => [it.id, it]));

    const entries = [];
    const usedKeys = new Set();
    const usedPaths = new Set();
    let missingDriveCount = 0;

    for (let i = 0; i < allManifest.length; i++) {
      const m = allManifest[i];
      lbl.textContent = `Tải ảnh ${i + 1}/${allManifest.length}...`;

      let stored = localByKey.get(m.key) || (m.legacyKey ? localByKey.get(m.legacyKey) : null);
      let blob = stored && stored.blob ? stored.blob : null;
      let baseName = (stored && stored.fileName) || m.photo.fileName || `anh_${i + 1}.jpg`;

      if (stored && stored.key) usedKeys.add(stored.key);

      if (!blob && m.photo.driveFileId) {
        try {
          blob = await fetchBlobFromGoogleDrive(m.photo.driveFileId);
          if (blob) {
            await dbPutPhoto(m.key, baseName, blob).catch(() => {});
          }
        } catch (e) {}
      }

      if (!blob) {
        missingDriveCount++;
        continue;
      }

      const item = itemMap.get(m.itemId);
      const groupFolder = sanitizeFolderSegment(item ? item.group : "Khác");
      const itemFolder = sanitizeFolderSegment(item ? `${item.id} - ${item.name}` : m.itemId);
      const stageFolder = sanitizeFolderSegment((STAGES[m.stageIdx] && STAGES[m.stageIdx].label) || `Bước ${m.stageIdx + 1}`);

      let fullPath = (m.unit && m.unit !== "Chung")
        ? `${rootFolder}/${stationFolder}/${groupFolder}/${itemFolder}/${sanitizeFolderSegment(m.unit)}/${stageFolder}/${baseName}`
        : `${rootFolder}/${stationFolder}/${groupFolder}/${itemFolder}/${stageFolder}/${baseName}`;

      if (usedPaths.has(fullPath)) fullPath = fullPath.replace(/\.jpg$/i, `_${i + 1}.jpg`);
      usedPaths.add(fullPath);
      entries.push({ name: fullPath, blob });
    }

    localPhotos.forEach((p, idx) => {
      if (usedKeys.has(p.key) || !p.blob) return;
      const baseName = p.fileName || `anh_bo_sung_${idx + 1}.jpg`;
      let fullPath = `${rootFolder}/${stationFolder}/${baseName}`;
      if (usedPaths.has(fullPath)) fullPath = fullPath.replace(/\.jpg$/i, `_${idx + 1}.jpg`);
      usedPaths.add(fullPath);
      entries.push({ name: fullPath, blob: p.blob });
    });

    if (!entries.length) {
      showToast("Các ảnh từ máy khác đang chờ đồng bộ lên Google Drive (do mạng yếu). Vui lòng thử lại sau ít phút.", "warning", 4200);
      return;
    }

    const zipBlob = await buildZipBlob(entries, (cur, tot) => {
      lbl.textContent = `Đang nén ${cur}/${tot}...`;
    });
    const zipFileName = `${slugify(state.station)}_BaoTriBaoDuong_T${monthStr}_${yearStr}_${formatNow().file}.zip`;

    const url = URL.createObjectURL(zipBlob);
    const a = document.createElement("a");
    a.style.display = "none";
    a.href = url;
    a.download = zipFileName;
    document.body.appendChild(a);
    a.click();

    if (missingDriveCount > 0) {
      showToast(`Đã xuất ${entries.length} ảnh (còn ${missingDriveCount} ảnh ở máy khác chưa đồng bộ xong lên Drive).`, "warning", 4500);
    } else {
      showToast(`Đã gộp & xuất đủ ${entries.length} ảnh từ tất cả các máy ra file ZIP!`, "success", 3600);
    }
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 3000);
  } catch (err) {
    showToast("Lỗi tạo file ZIP: " + err.message, "error", 3600);
  } finally {
    lbl.textContent = oldText;
    btn.disabled = false;
  }
}
