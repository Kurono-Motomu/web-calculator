import React, { useState } from "react";
import {
  copyTextToClipboard,
  downloadTextFile,
  formatThaiDateTime,
  getDateFilenameStamp,
} from "../utils/storageAndFiles";
import {
  formatDisplayNumber,
  formatExpressionDisplay,
  sumNumbersInNoteText,
} from "../utils/calculator";

export default function NotesPanel({
  notes,
  activeNote,
  activeNoteId,
  textareaRef,
  lastCalcExpression,
  lastCalcResult,
  canUndo,
  canRedo,
  onSelectNote,
  onCreateNote,
  onDeleteNote,
  onUpdateNote,
  onUndoNote,
  onRedoNote,
  onInsertText,
}) {
  const [copied, setCopied] = useState(false);
  const [confirmDeleteNoteId, setConfirmDeleteNoteId] = useState(null);
  const [quickSumInfo, setQuickSumInfo] = useState(null);
  const [copiedSum, setCopiedSum] = useState(false);

  if (!activeNote) return null;

  const charCount = activeNote.content.length;
  const lineCount = activeNote.content ? activeNote.content.split(/\r?\n/).length : 0;
  const hasValidCalc = lastCalcResult !== "" && lastCalcResult !== "Error";

  const handleCopy = async () => {
    const fullText = activeNote.title
      ? `${activeNote.title}\n${"-".repeat(24)}\n${activeNote.content}`
      : activeNote.content;
    const ok = await copyTextToClipboard(fullText);
    if (!ok) return;
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleEditorKeyDown = (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod || e.altKey) return;
    const key = e.key.toLowerCase();

    if (key === "z" && !e.shiftKey) {
      if (canUndo) {
        e.preventDefault();
        onUndoNote(activeNote.id);
      }
      return;
    }

    if (key === "y" || (key === "z" && e.shiftKey)) {
      if (canRedo) {
        e.preventDefault();
        onRedoNote(activeNote.id);
      }
    }
  };

  const handleExportSingleTxt = () => {
    const safeTitle = (activeNote.title || "note")
      .trim()
      .replace(/[\\/:*?"<>|]/g, "-")
      .slice(0, 40);
    const body = `# ${activeNote.title}\nอัปเดตเมื่อ: ${formatThaiDateTime(activeNote.updatedAt)}\n\n${activeNote.content}`;
    downloadTextFile(
      `${safeTitle || "note"}-${getDateFilenameStamp()}.txt`,
      body,
      "text/plain;charset=utf-8",
    );
  };

  const handleInsertCurrentTime = () => {
    const stamp = formatThaiDateTime(Date.now());
    onInsertText(`[${stamp}] `);
  };

  const handleInsertLastCalc = () => {
    if (!hasValidCalc) return;
    const formatted = formatDisplayNumber(lastCalcResult, 10);
    const formattedExpr = formatExpressionDisplay(lastCalcExpression);
    const line = formattedExpr
      ? `${formattedExpr} = ${formatted}`
      : `${formatted}`;
    onInsertText(line);
  };

  const handleQuickSumNote = () => {
    const textarea = textareaRef?.current;
    const hasSelection =
      textarea &&
      typeof textarea.selectionStart === "number" &&
      typeof textarea.selectionEnd === "number" &&
      textarea.selectionEnd > textarea.selectionStart;

    const targetText = hasSelection
      ? activeNote.content.slice(textarea.selectionStart, textarea.selectionEnd)
      : activeNote.content;

    const summary = sumNumbersInNoteText(targetText);
    setQuickSumInfo({
      ...summary,
      scopeLabel: hasSelection ? "ข้อความที่คลุมเลือก" : "ทั้งหน้าโน้ต",
    });
  };

  const handleCopyQuickSum = async () => {
    if (!quickSumInfo) return;
    const ok = await copyTextToClipboard(quickSumInfo.formattedTotal);
    if (!ok) return;
    setCopiedSum(true);
    setTimeout(() => setCopiedSum(false), 1600);
  };

  return (
    <section className="panel-card notes-panel" aria-label="หน้าต่างจดโน้ต">
      <div className="panel-header">
        <div>
          <h2 className="panel-title">หน้าต่างจดโน้ต</h2>
          <p className="panel-subtitle">
            จดบันทึกระหว่างคำนวณ • อัปเดตล่าสุด {formatThaiDateTime(activeNote.updatedAt)}
          </p>
        </div>

        <button
          type="button"
          className="chip-btn chip-btn-accent"
          onClick={onCreateNote}
          title="สร้างหน้าโน้ตใหม่"
        >
          + โน้ตใหม่
        </button>
      </div>

      {/* Note sheets tabs */}
      <div className="notes-tabs" role="tablist" aria-label="รายการแผ่นโน้ต">
        {notes.map((note) => {
          const isActive = note.id === activeNoteId;
          return (
            <button
              key={note.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={`note-tab ${isActive ? "is-active" : ""}`}
              onClick={() => {
                setConfirmDeleteNoteId(null);
                setQuickSumInfo(null);
                onSelectNote(note.id);
              }}
            >
              <span className="note-tab-title">{note.title || "โน้ตไม่มีชื่อ"}</span>
            </button>
          );
        })}
      </div>

      {/* Active note title + delete */}
      <div className="note-title-row">
        <input
          type="text"
          className="text-input note-title-input"
          value={activeNote.title}
          onChange={(e) => onUpdateNote(activeNote.id, { title: e.target.value }, { field: "title" })}
          onKeyDown={handleEditorKeyDown}
          placeholder="ตั้งชื่อหัวข้อบันทึก เช่น สรุปค่าใช้จ่าย..."
          aria-label="หัวข้อบันทึก"
        />

        {confirmDeleteNoteId === activeNote.id ? (
          <div className="clear-actions">
            <button
              type="button"
              className="chip-btn chip-btn-danger"
              onClick={() => {
                onDeleteNote(activeNote.id);
                setConfirmDeleteNoteId(null);
              }}
            >
              ลบโน้ตนี้
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => setConfirmDeleteNoteId(null)}
            >
              ยกเลิก
            </button>
          </div>
        ) : (
          <button
            type="button"
            className="chip-btn chip-btn-danger-subtle"
            onClick={() => setConfirmDeleteNoteId(activeNote.id)}
            title={notes.length > 1 ? "ลบหน้าโน้ตนี้" : "ล้างข้อความในหน้าโน้ตนี้"}
          >
            {notes.length > 1 ? "ลบหน้า" : "ล้างข้อความ"}
          </button>
        )}
      </div>

      {/* Quick insert & export toolbar */}
      <div className="note-toolbar">
        <button
          type="button"
          className="chip-btn"
          onClick={() => onUndoNote(activeNote.id)}
          disabled={!canUndo}
          title="ย้อนกลับการแก้ไขโน้ต (Ctrl+Z)"
        >
          ↶ ย้อนกลับ
        </button>
        <button
          type="button"
          className="chip-btn"
          onClick={() => onRedoNote(activeNote.id)}
          disabled={!canRedo}
          title="ทำซ้ำการแก้ไขโน้ต (Ctrl+Y)"
        >
          ↷ ทำซ้ำ
        </button>
        {hasValidCalc && (
          <button
            type="button"
            className="chip-btn chip-btn-accent"
            onClick={handleInsertLastCalc}
            title="แทรกผลคำนวณล่าสุดลงในโน้ต"
          >
            + แทรกผลคิดเลขล่าสุด
          </button>
        )}
        <button
          type="button"
          className="chip-btn chip-btn-accent"
          onClick={handleQuickSumNote}
          title="รวมตัวเลขทั้งหมดในโน้ต (หรือคลุมดำเฉพาะบรรทัดที่ต้องการรวม)"
        >
          ∑ รวมเลข
        </button>
        <button type="button" className="chip-btn" onClick={handleInsertCurrentTime}>
          + แทรกเวลา
        </button>
        <button type="button" className="chip-btn" onClick={handleCopy}>
          {copied ? "คัดลอกแล้ว ✓" : "คัดลอก"}
        </button>
        <button
          type="button"
          className="chip-btn"
          onClick={handleExportSingleTxt}
          title="บันทึกเฉพาะโน้ตหน้านี้เป็นไฟล์ข้อความ (.txt)"
        >
          เซฟโน้ต (.txt)
        </button>
      </div>

      {quickSumInfo && (
        <div className="note-sum-bar" role="status">
          <div className="note-sum-info">
            {quickSumInfo.count > 0 ? (
              <>
                <span>
                  รวมเลข ({quickSumInfo.scopeLabel} • {quickSumInfo.count} ค่า):
                </span>
                <strong>= {quickSumInfo.formattedTotal}</strong>
              </>
            ) : (
              <span>ไม่พบตัวเลขใน{quickSumInfo.scopeLabel}</span>
            )}
          </div>
          <div className="note-sum-actions">
            {quickSumInfo.count > 0 && (
              <>
                <button
                  type="button"
                  className="chip-btn chip-btn-accent"
                  onClick={() =>
                    onInsertText(
                      `รวมยอด (${quickSumInfo.count} รายการ) = ${quickSumInfo.formattedTotal}`,
                    )
                  }
                >
                  + แทรกลงโน้ต
                </button>
                <button type="button" className="chip-btn" onClick={handleCopyQuickSum}>
                  {copiedSum ? "คัดลอกแล้ว ✓" : "คัดลอก"}
                </button>
              </>
            )}
            <button
              type="button"
              className="chip-btn"
              onClick={() => setQuickSumInfo(null)}
              aria-label="ปิดแถบสรุปยอด"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Main Note Editor */}
      <textarea
        ref={textareaRef}
        className="note-textarea"
        value={activeNote.content}
        onChange={(e) =>
          onUpdateNote(activeNote.id, { content: e.target.value }, { field: "content" })
        }
        onKeyDown={handleEditorKeyDown}
        placeholder={
          "พิมพ์จดบันทึกระหว่างคำนวณได้เลย...\n" +
          "• กด '+ ส่งเข้าโน้ต' จากเครื่องคิดเลข ค่าเงิน หรือประวัติ เพื่อแทรกตัวเลขอัตโนมัติ\n" +
          "• ข้อมูลจะบันทึกอัตโนมัติในเบราว์เซอร์ และสามารถเซฟเป็นไฟล์ .json เพื่อกลับมาเปิดจดต่อภายหลังได้"
        }
        aria-label="พื้นที่จดโน้ต"
      />

      <div className="note-footer">
        <span>บันทึกอัตโนมัติในเบราว์เซอร์แล้ว</span>
        <span>
          {lineCount} บรรทัด • {charCount.toLocaleString("th-TH")} ตัวอักษร
        </span>
      </div>
    </section>
  );
}
