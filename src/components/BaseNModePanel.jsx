import React, { useEffect, useRef, useState } from "react";
import {
  SUPPORTED_BASES,
  computeBaseOperation,
  formatBaseValue,
  isDigitAllowedInBase,
  parseBaseValue,
} from "../utils/baseN";
import { copyTextToClipboard } from "../utils/storageAndFiles";

const BIT_WIDTHS = [
  { label: "8-bit", value: 8 },
  { label: "16-bit", value: 16 },
  { label: "32-bit", value: 32 },
  { label: "ไม่จำกัด", value: 0 },
];

export default function BaseNModePanel({ onSaveHistory, onInsertTextToNote }) {
  const [activeBase, setActiveBase] = useState(10);
  const [bitWidth, setBitWidth] = useState(32);
  const [currentText, setCurrentText] = useState("255");
  const [pendingLhs, setPendingLhs] = useState(null); // BigInt | null
  const [pendingOp, setPendingOp] = useState(null);
  const [justEvaluated, setJustEvaluated] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const [copiedBase, setCopiedBase] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const currentVal = parseBaseValue(currentText, activeBase);

  const handleBaseSwitch = (nextBase) => {
    if (nextBase === activeBase) return;
    if (currentVal !== null) {
      setCurrentText(formatBaseValue(currentVal, nextBase, { grouped: false }));
    } else {
      setCurrentText("0");
    }
    setActiveBase(nextBase);
    setErrorMsg("");
  };

  const handleDigit = (digit) => {
    if (!isDigitAllowedInBase(digit, activeBase)) return;
    setErrorMsg("");
    if (justEvaluated || currentText === "0") {
      setCurrentText(digit);
      setJustEvaluated(false);
      return;
    }
    if (currentText === "-0") {
      setCurrentText(`-${digit}`);
      return;
    }
    setCurrentText((prev) => prev + digit);
  };

  const handleToggleSign = () => {
    setErrorMsg("");
    if (currentVal === null || currentVal === 0n) return;
    setCurrentText((prev) => (prev.startsWith("-") ? prev.slice(1) : `-${prev}`));
  };

  const handleBackspace = () => {
    setErrorMsg("");
    if (justEvaluated) {
      setCurrentText("0");
      setJustEvaluated(false);
      return;
    }
    setCurrentText((prev) => {
      const next = prev.slice(0, -1);
      if (!next || next === "-") return "0";
      return next;
    });
  };

  const handleClear = () => {
    setCurrentText("0");
    setPendingLhs(null);
    setPendingOp(null);
    setJustEvaluated(false);
    setErrorMsg("");
  };

  const handleNot = () => {
    if (currentVal === null) return;
    setErrorMsg("");
    const res = computeBaseOperation(currentVal, "NOT", 0n, { bitWidth });
    if (res === null) {
      setErrorMsg("ไม่สามารถคำนวณ NOT ได้");
      return;
    }
    setCurrentText(formatBaseValue(res, activeBase, { grouped: false }));
    setJustEvaluated(true);
  };

  const handleBinaryOp = (op) => {
    if (currentVal === null) return;
    setErrorMsg("");
    if (pendingLhs !== null && pendingOp && !justEvaluated) {
      const interim = computeBaseOperation(pendingLhs, pendingOp, currentVal, { bitWidth });
      if (interim === null) {
        setErrorMsg("คำนวณไม่สำเร็จ (เช่น หารด้วย 0 หรือ shift เกินช่วง)");
        return;
      }
      setPendingLhs(interim);
      setPendingOp(op);
      setCurrentText(formatBaseValue(interim, activeBase, { grouped: false }));
      setJustEvaluated(true);
      return;
    }
    setPendingLhs(currentVal);
    setPendingOp(op);
    setJustEvaluated(true);
  };

  const handleEqual = () => {
    if (pendingLhs === null || !pendingOp || currentVal === null) return;
    setErrorMsg("");
    const res = computeBaseOperation(pendingLhs, pendingOp, currentVal, { bitWidth });
    if (res === null) {
      setErrorMsg("คำนวณไม่สำเร็จ (เช่น หารด้วย 0 หรือ shift เกิน 0–256)");
      return;
    }
    const baseTag = SUPPORTED_BASES.find((b) => b.base === activeBase)?.id || "DEC";
    const exprLabel = `${formatBaseValue(pendingLhs, activeBase)} ${pendingOp} ${formatBaseValue(
      currentVal,
      activeBase,
    )} (${baseTag})`;
    const resGrouped = formatBaseValue(res, activeBase);

    setCurrentText(formatBaseValue(res, activeBase, { grouped: false }));
    setPendingLhs(null);
    setPendingOp(null);
    setJustEvaluated(true);

    onSaveHistory({
      expression: exprLabel,
      result: `${resGrouped} (${baseTag})`,
      rawResult: formatBaseValue(res, 10, { grouped: false }),
    });
  };

  const handleCopyBase = async (baseObj) => {
    if (currentVal === null) return;
    const text = formatBaseValue(currentVal, baseObj.base, { grouped: false });
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedBase(baseObj.id);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedBase(null), 1500);
  };

  const handleSendAllToNote = () => {
    if (currentVal === null) return;
    const summary = SUPPORTED_BASES.map(
      (b) => `${b.id}: ${formatBaseValue(currentVal, b.base)}`,
    ).join(" | ");
    onInsertTextToNote(summary);
  };

  const activeBaseId = SUPPORTED_BASES.find((b) => b.base === activeBase)?.id || "DEC";

  return (
    <div className="basen-panel">
      <div className="filter-pills" role="tablist" aria-label="เลือกฐานเลข">
        {SUPPORTED_BASES.map((b) => (
          <button
            key={b.id}
            type="button"
            role="tab"
            aria-selected={activeBase === b.base}
            className={`filter-pill ${activeBase === b.base ? "is-active" : ""}`}
            onClick={() => handleBaseSwitch(b.base)}
          >
            {b.id}
          </button>
        ))}
      </div>

      <div className="screen basen-screen" aria-live="polite">
        <div className="screen-status-row">
          <span className="ans-indicator">ฐาน {activeBase} ({activeBaseId})</span>
          <select
            aria-label="ความกว้างบิตสำหรับ NOT"
            className="select-input select-compact"
            value={bitWidth}
            onChange={(e) => setBitWidth(Number(e.target.value))}
          >
            {BIT_WIDTHS.map((w) => (
              <option key={w.value} value={w.value}>
                NOT: {w.label}
              </option>
            ))}
          </select>
        </div>
        <div className="expression-text">
          {pendingLhs !== null && pendingOp
            ? `${formatBaseValue(pendingLhs, activeBase)} ${pendingOp}`
            : ""}
        </div>
        <div className={`result-text ${errorMsg ? "is-error" : ""}`}>
          {errorMsg ||
            (currentVal !== null ? formatBaseValue(currentVal, activeBase) : currentText)}
        </div>
      </div>

      {/* Live 4-base simultaneous table */}
      <div className="basen-readout-list">
        {SUPPORTED_BASES.map((b) => (
          <div
            key={b.id}
            className={`basen-readout-row ${activeBase === b.base ? "is-active" : ""}`}
          >
            <button
              type="button"
              className="basen-row-select"
              onClick={() => handleBaseSwitch(b.base)}
            >
              <span className="basen-tag">{b.id}</span>
              <span className="basen-val">
                {currentVal !== null ? formatBaseValue(currentVal, b.base) : "-"}
              </span>
            </button>
            <button
              type="button"
              className="chip-btn"
              onClick={() => handleCopyBase(b)}
              disabled={currentVal === null}
            >
              {copiedBase === b.id ? "✓" : "คัดลอก"}
            </button>
          </div>
        ))}
      </div>

      <div className="quick-result-actions">
        <button
          type="button"
          className="chip-btn"
          onClick={handleSendAllToNote}
          disabled={currentVal === null}
        >
          + ส่งค่าทุกฐานเข้าโน้ต
        </button>
      </div>

      {/* Bitwise row */}
      <div className="sci-grid">
        {["AND", "OR", "XOR", "NOT", "<<"].map((op) => (
          <button
            key={op}
            type="button"
            className="btn-sci btn-sci-accent"
            onClick={() => (op === "NOT" ? handleNot() : handleBinaryOp(op))}
          >
            {op}
          </button>
        ))}
      </div>

      {/* Hex A-F row */}
      <div className="basen-hex-grid">
        {["A", "B", "C", "D", "E", "F"].map((hex) => (
          <button
            key={hex}
            type="button"
            className="btn-sci"
            disabled={!isDigitAllowedInBase(hex, activeBase)}
            onClick={() => handleDigit(hex)}
          >
            {hex}
          </button>
        ))}
      </div>

      {/* Numeric & integer arithmetic keypad */}
      <div className="grid grid-compact">
        <button type="button" className="btn btn-compact btn-action" onClick={handleClear}>
          AC
        </button>
        <button type="button" className="btn btn-compact btn-action" onClick={handleBackspace}>
          ⌫
        </button>
        <button
          type="button"
          className="btn btn-compact btn-action"
          onClick={() => handleBinaryOp(">>")}
          title="Right Shift (>>)"
        >
          &gt;&gt;
        </button>
        <button
          type="button"
          className="btn btn-compact btn-operator"
          onClick={() => handleBinaryOp("÷")}
        >
          ÷
        </button>

        {["7", "8", "9"].map((d) => (
          <button
            key={d}
            type="button"
            className="btn btn-compact"
            disabled={!isDigitAllowedInBase(d, activeBase)}
            onClick={() => handleDigit(d)}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-compact btn-operator"
          onClick={() => handleBinaryOp("×")}
        >
          ×
        </button>

        {["4", "5", "6"].map((d) => (
          <button
            key={d}
            type="button"
            className="btn btn-compact"
            disabled={!isDigitAllowedInBase(d, activeBase)}
            onClick={() => handleDigit(d)}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-compact btn-operator"
          onClick={() => handleBinaryOp("-")}
        >
          -
        </button>

        {["1", "2", "3"].map((d) => (
          <button
            key={d}
            type="button"
            className="btn btn-compact"
            disabled={!isDigitAllowedInBase(d, activeBase)}
            onClick={() => handleDigit(d)}
          >
            {d}
          </button>
        ))}
        <button
          type="button"
          className="btn btn-compact btn-operator"
          onClick={() => handleBinaryOp("+")}
        >
          +
        </button>

        <button type="button" className="btn btn-compact" onClick={handleToggleSign}>
          ±
        </button>
        <button type="button" className="btn btn-compact" onClick={() => handleDigit("0")}>
          0
        </button>
        <button type="button" className="btn btn-compact btn-equal btn-zero" onClick={handleEqual}>
          =
        </button>
      </div>
    </div>
  );
}
