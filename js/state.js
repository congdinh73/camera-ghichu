import { DEFAULT_ITEMS, DEFAULT_STATION_PINS, SINGLE_UNIT, VALID_CYCLES, VALID_GROUPS } from "./config.js";
import { sanitizeStationName, slugify } from "./utils.js";

export function getInitialStation() {
  const saved = sanitizeStationName(localStorage.getItem("etc_station_v5"));
  return saved || "Trạm QL12A";
}

export function getInitialCycle() {
  const saved = String(localStorage.getItem("etc_cycle_mode_v1") || "").trim();
  return VALID_CYCLES.includes(saved) ? saved : "month";
}

export function getStationCustomItemsStorageKey(stationName) {
  const stKey = slugify(stationName || "tram_default").toLowerCase();
  return `etc_custom_items_v1_${stKey}`;
}

export function loadStationCustomItems(stationName) {
  try {
    const raw = JSON.parse(localStorage.getItem(getStationCustomItemsStorageKey(stationName)) || "[]");
    return Array.isArray(raw) ? raw : [];
  } catch (e) {
    return [];
  }
}

export function saveStationCustomItems(stationName, customItems) {
  try {
    localStorage.setItem(getStationCustomItemsStorageKey(stationName), JSON.stringify(customItems || []));
  } catch (e) {}
}

export function loadMergedItems(stationName) {
  const map = new Map(DEFAULT_ITEMS.map(d => [d.id, { ...d }]));
  const localCustoms = loadStationCustomItems(stationName);
  localCustoms.forEach(it => {
    if (it && it.id && it.name && VALID_GROUPS.includes(it.group) && VALID_CYCLES.includes(it.cycle)) {
      map.set(it.id, {
        id: it.id,
        group: it.group,
        name: it.name,
        units: Array.isArray(it.units) && it.units.length ? it.units : SINGLE_UNIT,
        cycle: it.cycle,
        freqLabel: it.freqLabel || "",
        isCustom: true
      });
    }
  });
  return Array.from(map.values());
}

const INITIAL_STATION = getInitialStation();

export const state = {
  station: INITIAL_STATION,
  cycleMode: getInitialCycle(),
  roleMode: localStorage.getItem("etc_role_mode_v1") === "viewer" ? "viewer" : "worker",
  stationPins: Object.assign({}, DEFAULT_STATION_PINS, JSON.parse(localStorage.getItem("etc_station_pins_v1") || "{}")),
  items: loadMergedItems(INITIAL_STATION),
  records: {},
  selectedUnitByItem: {},
  selectedSubLaneByItem: {},
  collapsedGroups: JSON.parse(localStorage.getItem("etc_collapsed_v1") || "{}"),
  userToggledGroups: {},
  activeGroup: "Tất cả",
  statusFilter: "all",
  currentItem: null,
  currentStage: 0,
  currentUnit: "Làn Vào",
  currentSubLane: "",
  currentPhotoIdx: 0,
  facingMode: "environment",
  stream: null,
  gpsEnabled: false,
  gpsText: "",
  fontSizeIndex: 1,
  alignRight: false,
  lastBlob: null,
  lastFileName: "",
  fbReady: false
};

export function getStationKey() {
  return slugify(state.station || "tram_default").toLowerCase();
}

export function getSessionScopeKey() {
  const now = new Date();
  const ym = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, "0")}`;
  return `${getStationKey()}__${ym}_${state.cycleMode || "month"}`;
}

export function getCycleRoomPath() {
  const now = new Date();
  const ym = `${now.getFullYear()}_${String(now.getMonth() + 1).padStart(2, "0")}`;
  return `etc_stations/${getStationKey()}/sessions/${ym}_${state.cycleMode}`;
}

export function getLocalRecordsStorageKey() {
  return `etc_records_v6_${getSessionScopeKey()}`;
}

export function loadLocalRecordsForCurrentScope() {
  try {
    return JSON.parse(localStorage.getItem(getLocalRecordsStorageKey()) || "{}");
  } catch (e) {
    return {};
  }
}

// In-memory cached deleted IDs per scope to avoid repeated localStorage parsing on every card render
const DELETED_TTL_MS = 24 * 60 * 60 * 1000;
let cachedDeletedScope = "";
let cachedDeletedSet = null;

function getDeletedIdsStorageKey() {
  return `etc_deleted_ids_v1_${getSessionScopeKey()}`;
}

export function getPersistedDeletedIds() {
  const scope = getSessionScopeKey();
  if (cachedDeletedSet && cachedDeletedScope === scope) return cachedDeletedSet;
  try {
    const raw = JSON.parse(localStorage.getItem(getDeletedIdsStorageKey()) || "{}");
    const now = Date.now();
    const valid = {};
    let changed = false;
    for (const [id, ts] of Object.entries(raw || {})) {
      if (now - Number(ts) < DELETED_TTL_MS) valid[id] = ts;
      else changed = true;
    }
    if (changed) localStorage.setItem(getDeletedIdsStorageKey(), JSON.stringify(valid));
    cachedDeletedScope = scope;
    cachedDeletedSet = new Set(Object.keys(valid));
    return cachedDeletedSet;
  } catch (e) {
    cachedDeletedScope = scope;
    cachedDeletedSet = new Set();
    return cachedDeletedSet;
  }
}

export function markPhotoDeletedPersisted(photoId) {
  if (!photoId) return;
  try {
    const set = getPersistedDeletedIds();
    set.add(photoId);
    const raw = JSON.parse(localStorage.getItem(getDeletedIdsStorageKey()) || "{}");
    raw[photoId] = Date.now();
    localStorage.setItem(getDeletedIdsStorageKey(), JSON.stringify(raw));
  } catch (e) {}
}

export function clearPersistedDeletedIds() {
  cachedDeletedSet = new Set();
  cachedDeletedScope = getSessionScopeKey();
  try {
    localStorage.removeItem(getDeletedIdsStorageKey());
  } catch (e) {}
}

export function saveState() {
  const validStation = sanitizeStationName(state.station);
  if (validStation) {
    state.station = validStation;
    localStorage.setItem("etc_station_v5", validStation);
  }
  const validCycle = VALID_CYCLES.includes(state.cycleMode) ? state.cycleMode : "month";
  state.cycleMode = validCycle;
  localStorage.setItem("etc_cycle_mode_v1", validCycle);

  if (validStation) {
    const defaultIds = new Set(DEFAULT_ITEMS.map(d => d.id));
    const customOnly = state.items.filter(it => !defaultIds.has(it.id) || it.isCustom);
    saveStationCustomItems(validStation, customOnly);
  }

  try {
    localStorage.setItem(getLocalRecordsStorageKey(), JSON.stringify(state.records));
  } catch (e) {}
}

export function normalizeStagePhotoList(raw) {
  if (!raw) return [];
  const deletedIds = getPersistedDeletedIds();
  const arr = Array.isArray(raw)
    ? raw
    : (typeof raw === "object"
      ? ((raw.done || raw.thumb || raw.fileName) ? [raw] : Object.values(raw))
      : []);
  return arr
    .filter(p => p && typeof p === "object" && (p.done || p.thumb || p.fileName || p.id))
    .filter(p => !p.id || !deletedIds.has(p.id))
    .map((p, i) => ({
      id: p.id || `legacy_${i}`,
      done: true,
      time: p.time || "",
      thumb: p.thumb || "",
      fileName: p.fileName || "",
      subLane: p.subLane || "",
      driveFileId: p.driveFileId || "",
      updatedAt: p.updatedAt || 0,
      pendingSync: !!p.pendingSync,
      pendingDriveSync: Boolean(p.pendingDriveSync && !p.driveFileId)
    }))
    .sort((a, b) => (a.updatedAt || 0) - (b.updatedAt || 0));
}

export function getUnitRecord(itemId, unit) {
  return (state.records[itemId] && state.records[itemId][unit]) || {};
}

export function getStagePhotos(itemId, unit, stageIdx) {
  const raw = getUnitRecord(itemId, unit)[stageIdx];
  if (!raw) return [];
  const deletedIds = getPersistedDeletedIds();
  if (Array.isArray(raw) && raw._normalized && deletedIds.size === 0) return raw;
  const list = normalizeStagePhotoList(raw);
  list._normalized = true;
  return list;
}

export function isUnitComplete(itemId, unit) {
  return [0, 1, 2].every(s => getStagePhotos(itemId, unit, s).length > 0);
}

export function isItemFullyComplete(item) {
  return item.units.every(u => isUnitComplete(item.id, u));
}

export function getCycleItems() {
  return state.items.filter(it => it.cycle === state.cycleMode);
}

export function getExpectedPin(stationName) {
  return state.stationPins[stationName] || DEFAULT_STATION_PINS[stationName] || "1234";
}
