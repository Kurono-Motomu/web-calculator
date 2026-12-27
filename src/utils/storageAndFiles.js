const HISTORY_STORAGE_KEY = "react_calc_history_v1";
const NOTES_STORAGE_KEY = "react_calc_notes_v1";
const ACTIVE_NOTE_STORAGE_KEY = "react_calc_active_note_v1";
const CURRENCY_PREFS_STORAGE_KEY = "react_calc_currency_prefs_v1";
const LAST_SAVED_HASH_STORAGE_KEY = "react_calc_last_saved_hash_v1";
const MEMORY_STORAGE_KEY = "react_calc_memory_v1";
const THEME_STORAGE_KEY = "react_calc_theme_v1";

export const WORKSPACE_SCHEMA_VERSION = 1;
export const MAX_NOTE_UNDO_STEPS = 50;

export function createId(prefix = "id") {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

export function createDefaultNote(title = "บันทึกการคำนวณ", content = "") {
  const now = new Date().toISOString();
  return {
    id: createId("note"),
    title,
    content,
    createdAt: now,
    updatedAt: now,
  };
}

export function loadHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalizeHistoryItem).filter(Boolean) : [];
  } catch {
    return [];
  }
}

export function saveHistory(items) {
  try {
    localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadNotesState() {
  try {
    const raw = localStorage.getItem(NOTES_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    const notes = Array.isArray(parsed)
      ? parsed.map(normalizeNoteItem).filter(Boolean)
      : [];

    if (notes.length === 0) {
      const initial = createDefaultNote();
      return { notes: [initial], activeNoteId: initial.id };
    }

    const storedActiveId = localStorage.getItem(ACTIVE_NOTE_STORAGE_KEY);
    const hasActive = notes.some((n) => n.id === storedActiveId);
    return {
      notes,
      activeNoteId: hasActive ? storedActiveId : notes[0].id,
    };
  } catch {
    const initial = createDefaultNote();
    return { notes: [initial], activeNoteId: initial.id };
  }
}

export function saveNotesState(notes, activeNoteId) {
  try {
    localStorage.setItem(NOTES_STORAGE_KEY, JSON.stringify(notes));
    if (activeNoteId) {
      localStorage.setItem(ACTIVE_NOTE_STORAGE_KEY, activeNoteId);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export const DEFAULT_PINNED_CURRENCIES = ["USD", "JPY", "EUR"];

export function loadCurrencyPrefs() {
  const defaults = {
    fromCurrency: "USD",
    toCurrency: "THB",
    watchlistBase: "THB",
    pinnedCurrencies: DEFAULT_PINNED_CURRENCIES,
    feePercent: "0",
  };
  try {
    const raw = localStorage.getItem(CURRENCY_PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const pinnedCurrencies = Array.isArray(parsed.pinnedCurrencies)
      ? Array.from(
          new Set(
            parsed.pinnedCurrencies
              .filter((code) => typeof code === "string" && code.trim())
              .map((code) => code.trim().toUpperCase()),
          ),
        )
      : DEFAULT_PINNED_CURRENCIES;

    const feeRaw = parsed.feePercent;
    const feeStr =
      typeof feeRaw === "string" || typeof feeRaw === "number"
        ? String(feeRaw)
        : "0";

    return {
      fromCurrency: typeof parsed.fromCurrency === "string" ? parsed.fromCurrency : "USD",
      toCurrency: typeof parsed.toCurrency === "string" ? parsed.toCurrency : "THB",
      watchlistBase: typeof parsed.watchlistBase === "string" ? parsed.watchlistBase : "THB",
      pinnedCurrencies,
      feePercent: feeStr,
    };
  } catch {
    return defaults;
  }
}

export function saveCurrencyPrefs(prefs) {
  try {
    localStorage.setItem(CURRENCY_PREFS_STORAGE_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeHistoryItem(item) {
  if (!item || typeof item !== "object") return null;
  if (typeof item.expression !== "string" || typeof item.result !== "string") {
    return null;
  }
  const allowedKinds = new Set(["basic", "advance", "unit", "currency"]);
  return {
    id: typeof item.id === "string" && item.id ? item.id : createId("hist"),
    kind: allowedKinds.has(item.kind) ? item.kind : "basic",
    expression: item.expression,
    result: item.result,
    rawResult:
      typeof item.rawResult === "string" ? item.rawResult : String(item.result),
    note: typeof item.note === "string" ? item.note : "",
    timestamp:
      typeof item.timestamp === "string" && item.timestamp
        ? item.timestamp
        : new Date().toISOString(),
  };
}

function normalizeNoteItem(item) {
  if (!item || typeof item !== "object") return null;
  if (typeof item.content !== "string" && typeof item.title !== "string") {
    return null;
  }
  const now = new Date().toISOString();
  return {
    id: typeof item.id === "string" && item.id ? item.id : createId("note"),
    title: typeof item.title === "string" && item.title.trim() ? item.title : "โน้ตไม่มีชื่อ",
    content: typeof item.content === "string" ? item.content : "",
    createdAt: typeof item.createdAt === "string" ? item.createdAt : now,
    updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : now,
  };
}

export function buildWorkspacePayload({ history, notes, activeNoteId }) {
  return {
    app: "web-calculator",
    schemaVersion: WORKSPACE_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    activeNoteId: activeNoteId || notes[0]?.id || null,
    history,
    notes,
  };
}

/**
 * Parse and validate an imported JSON workspace file.
 * Supports full workspace exports or standalone notes/history arrays.
 */
export function parseImportedWorkspace(jsonText) {
  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error("ไฟล์ไม่ใช่รูปแบบ JSON ที่ถูกต้อง");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("โครงสร้างไฟล์ไม่ถูกต้อง");
  }

  const hasHistory = Array.isArray(parsed.history);
  const hasNotes = Array.isArray(parsed.notes);

  if (!hasHistory && !hasNotes) {
    throw new Error("ไม่พบข้อมูลประวัติคำนวณ (history) หรือบันทึก (notes) ในไฟล์นี้");
  }

  const history = hasHistory ? parsed.history.map(normalizeHistoryItem).filter(Boolean) : [];
  const notes = hasNotes ? parsed.notes.map(normalizeNoteItem).filter(Boolean) : [];

  return {
    history,
    notes,
    activeNoteId: typeof parsed.activeNoteId === "string" ? parsed.activeNoteId : null,
    exportedAt: typeof parsed.exportedAt === "string" ? parsed.exportedAt : null,
  };
}

export function downloadTextFile(filename, content, mimeType = "text/plain;charset=utf-8") {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildHistoryCsv(history, notes = []) {
  const lines = [
    ["วันที่-เวลา", "ประเภท", "รายการคำนวณ", "ผลลัพธ์", "โน้ตกำกับ"]
      .map(escapeCsvCell)
      .join(","),
  ];

  for (const item of history) {
    const dateLabel = formatThaiDateTime(item.timestamp);
    const kindLabel =
      item.kind === "currency"
        ? "อัตราแลกเปลี่ยน"
        : item.kind === "advance"
          ? "Advance"
          : item.kind === "unit"
            ? "หน่วย SI"
            : "คำนวณ";
    lines.push(
      [dateLabel, kindLabel, item.expression, item.result, item.note]
        .map(escapeCsvCell)
        .join(","),
    );
  }

  if (notes.length > 0) {
    lines.push("");
    lines.push(["หัวข้อโน้ต", "อัปเดตล่าสุด", "เนื้อหาบันทึก"].map(escapeCsvCell).join(","));
    for (const note of notes) {
      lines.push(
        [note.title, formatThaiDateTime(note.updatedAt), note.content]
          .map(escapeCsvCell)
          .join(","),
      );
    }
  }

  // UTF-8 BOM ensures Excel renders Thai characters cleanly
  return `\uFEFF${lines.join("\r\n")}`;
}

export function formatThaiDateTime(value) {
  if (!value) return "-";
  const date = typeof value === "number" ? new Date(value) : new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  return new Intl.DateTimeFormat("th-TH", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function getDateFilenameStamp() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

export function supportsFileSystemAccess() {
  return (
    typeof window !== "undefined" &&
    typeof window.showOpenFilePicker === "function" &&
    typeof window.showSaveFilePicker === "function"
  );
}

export async function copyTextToClipboard(text) {
  const value = String(text ?? "");
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch {
      // Fallback below
    }
  }

  if (typeof document !== "undefined") {
    const helper = document.createElement("textarea");
    helper.value = value;
    helper.setAttribute("readonly", "");
    helper.style.position = "fixed";
    helper.style.opacity = "0";
    document.body.appendChild(helper);
    helper.select();
    try {
      const ok = document.execCommand("copy");
      document.body.removeChild(helper);
      return ok;
    } catch {
      document.body.removeChild(helper);
      return false;
    }
  }
  return false;
}

/**
 * Determine whether the workspace has no user data yet (empty history and
 * a single untouched default note).
 */
export function isWorkspaceBlank(history, notes) {
  return (
    (!history || history.length === 0) &&
    Array.isArray(notes) &&
    notes.length === 1 &&
    notes[0].content.trim() === "" &&
    notes[0].title === "บันทึกการคำนวณ"
  );
}

/**
 * Compute a lightweight deterministic FNV-1a hash of the semantic workspace
 * state (history + note ids/titles/contents) for unsaved-file detection.
 */
export function computeWorkspaceHash(history, notes) {
  const canonical = JSON.stringify({
    history: (history || []).map((item) => ({
      id: item.id,
      kind: item.kind,
      expression: item.expression,
      result: item.result,
      rawResult: item.rawResult,
      note: item.note || "",
      timestamp: item.timestamp,
    })),
    notes: (notes || []).map((n) => ({
      id: n.id,
      title: n.title || "",
      content: n.content || "",
    })),
  });

  let hash = 0x811c9dc5;
  for (let i = 0; i < canonical.length; i += 1) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return `${(hash >>> 0).toString(16)}_${canonical.length}`;
}

export function loadLastSavedHash() {
  try {
    return localStorage.getItem(LAST_SAVED_HASH_STORAGE_KEY) || null;
  } catch {
    return null;
  }
}

export function saveLastSavedHash(hash) {
  try {
    if (hash) {
      localStorage.setItem(LAST_SAVED_HASH_STORAGE_KEY, hash);
    } else {
      localStorage.removeItem(LAST_SAVED_HASH_STORAGE_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export function loadMemoryValue() {
  try {
    const raw = localStorage.getItem(MEMORY_STORAGE_KEY);
    if (!raw) return 0;
    const num = Number(raw);
    return Number.isFinite(num) ? num : 0;
  } catch {
    return 0;
  }
}

export function saveMemoryValue(value) {
  try {
    localStorage.setItem(MEMORY_STORAGE_KEY, String(Number.isFinite(value) ? value : 0));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadThemePreference() {
  try {
    const raw = localStorage.getItem(THEME_STORAGE_KEY);
    return raw === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

export function saveThemePreference(theme) {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme === "light" ? "light" : "dark");
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Push a snapshot into a per-note Undo stack with optional coalescing for
 * rapid continuous typing bursts.
 */
export function pushNoteUndoSnapshot(
  stack = { past: [], future: [], lastEditAt: 0, lastField: null },
  snapshot,
  { field = "action", nowMs = Date.now(), forceCheckpoint = false, coalesceMs = 800 } = {},
) {
  const past = Array.isArray(stack.past) ? stack.past : [];
  const lastEntry = past[past.length - 1];

  const isSameAsLast =
    lastEntry &&
    lastEntry.title === snapshot.title &&
    lastEntry.content === snapshot.content;

  if (isSameAsLast && stack.future?.length === 0) {
    return {
      past,
      future: [],
      lastEditAt: nowMs,
      lastField: field,
    };
  }

  const canCoalesce =
    !forceCheckpoint &&
    field === stack.lastField &&
    (field === "content" || field === "title") &&
    past.length > 0 &&
    nowMs - (stack.lastEditAt || 0) < coalesceMs;

  if (canCoalesce) {
    return {
      past,
      future: [],
      lastEditAt: nowMs,
      lastField: field,
    };
  }

  const nextPast = [
    ...past,
    { title: snapshot.title || "", content: snapshot.content || "" },
  ].slice(-MAX_NOTE_UNDO_STEPS);

  return {
    past: nextPast,
    future: [],
    lastEditAt: nowMs,
    lastField: field,
  };
}

export function applyNoteUndo(stack, currentSnapshot) {
  const past = Array.isArray(stack?.past) ? stack.past : [];
  if (past.length === 0) return null;

  const target = past[past.length - 1];
  const nextPast = past.slice(0, -1);
  const nextFuture = [
    { title: currentSnapshot.title || "", content: currentSnapshot.content || "" },
    ...(Array.isArray(stack?.future) ? stack.future : []),
  ].slice(0, MAX_NOTE_UNDO_STEPS);

  return {
    snapshot: target,
    nextStack: {
      past: nextPast,
      future: nextFuture,
      lastEditAt: 0,
      lastField: null,
    },
  };
}

export function applyNoteRedo(stack, currentSnapshot) {
  const future = Array.isArray(stack?.future) ? stack.future : [];
  if (future.length === 0) return null;

  const target = future[0];
  const nextFuture = future.slice(1);
  const nextPast = [
    ...(Array.isArray(stack?.past) ? stack.past : []),
    { title: currentSnapshot.title || "", content: currentSnapshot.content || "" },
  ].slice(-MAX_NOTE_UNDO_STEPS);

  return {
    snapshot: target,
    nextStack: {
      past: nextPast,
      future: nextFuture,
      lastEditAt: 0,
      lastField: null,
    },
  };
}
