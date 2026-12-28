import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import NaturalMathDisplay from "./NaturalMathDisplay";
import EquationModePanel from "./EquationModePanel";
import BaseNModePanel from "./BaseNModePanel";
import {
  formatDecimalInputString,
  formatDisplayNumber,
  formatExpressionDisplay,
  formatPlainNumber,
  getLivePreview,
} from "../utils/calculator";
import {
  astToExpression,
  astToReadableString,
  createEmptyDoc,
  decimalToFraction,
  deleteBeforeCursor,
  evaluateAstDoc,
  insertFractionAtCursor,
  insertTokenAtCursor,
  moveCursor,
  stringToDoc,
} from "../utils/fractionMath";
import { copyTextToClipboard } from "../utils/storageAndFiles";
import {
  BASE_UNIT_SYMBOLS,
  SI_UNIT_CATEGORIES,
  convertCategoryUnit,
  formatScientificAndSi,
  getDisplayUnitSymbol,
  getUnitCategory,
  isBelowAbsoluteZero,
  toSuperscript,
} from "../utils/unitPrefixes";

const ADVANCE_MODES = [
  {
    id: "sci",
    icon: "√x",
    label: "วิทยาศาสตร์ & เศษส่วน",
    desc: "ยกกำลัง 10ˣ, ตรีโกณมิติ, ลอการิทึม, พิมพ์เศษส่วนบน–ล่าง",
  },
  {
    id: "si",
    icon: "SI",
    label: "แปลงหน่วย SI & วิศวกรรม",
    desc: "เวลา (ms/µs/ns), คำอุปสรรค 10ⁿ, Bit/Byte, อุณหภูมิ",
  },
  {
    id: "equation",
    icon: "f(x)",
    label: "สมการ & แทนค่า x",
    desc: "เศษส่วนติดตัวแปร (4x-9)/8, แก้สมการ, กำลังสอง ax²+bx+c=0",
  },
  {
    id: "base_n",
    icon: "01",
    label: "ฐานเลข (Base-N)",
    desc: "DEC / BIN / OCT / HEX และ Bitwise (AND, OR, XOR, NOT)",
  },
];

const QUICK_UNIT_POWERS = [
  { label: "10⁻⁹", value: "0.000000001" },
  { label: "10⁻⁶", value: "0.000001" },
  { label: "10⁻³", value: "0.001" },
  { label: "1", value: "1" },
  { label: "10³", value: "1000" },
  { label: "10⁶", value: "1000000" },
];

const QUICK_TEMP_VALUES = [
  { label: "-40", value: "-40" },
  { label: "0", value: "0" },
  { label: "25", value: "25" },
  { label: "37", value: "37" },
  { label: "100", value: "100" },
];

const QUICK_DATA_VALUES = [
  { label: "1", value: "1" },
  { label: "8", value: "8" },
  { label: "100", value: "100" },
  { label: "1,024", value: "1024" },
  { label: "4,096", value: "4096" },
];

export default function AdvancePanel({
  expression,
  result,
  isEvaluated,
  angleMode,
  isActive,
  memoryValue = 0,
  lastAnswer = "",
  onToggleAngleMode,
  onInput,
  onScientificToken,
  onMemoryAction,
  onRecallAns,
  onPasteDigits,
  onClear,
  onDelete,
  onEqual,
  onInsertTextToNote,
  onSaveUnitHistory,
  onSaveAdvanceHistory,
}) {
  const [subTab, setSubTab] = useState("sci"); // "sci" | "si" | "equation" | "base_n"
  const [modeMenuOpen, setModeMenuOpen] = useState(false);
  const [copiedMode, setCopiedMode] = useState(null);
  const scopeRef = useRef(null);
  const copyTimerRef = useRef(null);

  // 2D Stacked Fraction state for Scientific mode (null when in standard linear mode)
  const [fracDoc, setFracDoc] = useState(null);
  const [fracResult, setFracResult] = useState("");
  const [fracEvaluated, setFracEvaluated] = useState(false);

  // SI Unit converter state
  const [categoryId, setCategoryId] = useState("time");
  const [baseSymbol, setBaseSymbol] = useState("s");
  const [fromUnitId, setFromUnitId] = useState("s");
  const [toUnitId, setToUnitId] = useState("ms");
  const [unitAmountText, setUnitAmountText] = useState("0.001");
  const unitInputRef = useRef(null);
  const pendingCaretRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isFracActive = fracDoc !== null;

  const handleFracInsertToken = (token) => {
    if (fracEvaluated) {
      const isOp = ["+", "-", "×", "÷", "^"].includes(token);
      if (isOp && fracResult && fracResult !== "Error") {
        let next = stringToDoc(fracResult);
        next = insertTokenAtCursor(next, token);
        setFracDoc(next);
      } else {
        let next = createEmptyDoc();
        next = insertTokenAtCursor(next, token);
        setFracDoc(next);
      }
      setFracResult("");
      setFracEvaluated(false);
      return;
    }
    setFracDoc((prev) => insertTokenAtCursor(prev || createEmptyDoc(), token));
  };

  const handleFracInsertFraction = () => {
    if (!isFracActive) {
      const seed = isEvaluated
        ? result && result !== "Error"
          ? stringToDoc(result)
          : createEmptyDoc()
        : stringToDoc(expression);
      setFracDoc(insertFractionAtCursor(seed));
      setFracResult("");
      setFracEvaluated(false);
      return;
    }
    if (fracEvaluated) {
      const seed =
        fracResult && fracResult !== "Error" ? stringToDoc(fracResult) : createEmptyDoc();
      setFracDoc(insertFractionAtCursor(seed));
      setFracResult("");
      setFracEvaluated(false);
      return;
    }
    setFracDoc((prev) => insertFractionAtCursor(prev));
  };

  const handleFracClear = () => {
    setFracDoc(null);
    setFracResult("");
    setFracEvaluated(false);
    onClear();
  };

  const handleFracDelete = () => {
    if (fracEvaluated) {
      handleFracClear();
      return;
    }
    setFracDoc((prev) => {
      if (!prev) return null;
      const next = deleteBeforeCursor(prev);
      return next.nodes.length === 0 ? null : next;
    });
  };

  const handleFracEqual = () => {
    if (!fracDoc) return;
    const res = evaluateAstDoc(fracDoc, { angleMode });
    setFracResult(res);
    setFracEvaluated(true);

    if (res && res !== "Error") {
      const readable = astToReadableString(fracDoc.nodes);
      const fracExact = decimalToFraction(res);
      const displayVal = formatDisplayNumber(res, 10);
      const resLabel = fracExact ? `${displayVal} (${fracExact.text})` : displayVal;
      onSaveAdvanceHistory({
        expression: readable,
        result: resLabel,
        rawResult: res,
      });
    }
  };

  const handleSciButton = (val) => {
    if (isFracActive) {
      handleFracInsertToken(val);
    } else {
      onInput(val);
    }
  };

  const handleSciTokenButton = (type, value) => {
    if (!isFracActive) {
      onScientificToken(type, value);
      return;
    }
    if (type === "raw" || type === "const" || type === "func") {
      handleFracInsertToken(value);
    } else if (type === "tenPow") {
      handleFracInsertToken("1");
      handleFracInsertToken("0");
      handleFracInsertToken("^");
    } else if (type === "timesTenPow") {
      handleFracInsertToken("×");
      handleFracInsertToken("1");
      handleFracInsertToken("0");
      handleFracInsertToken("^");
    } else if (type === "square") {
      handleFracInsertToken("^");
      handleFracInsertToken("2");
    } else if (type === "reciprocal") {
      handleFracInsertToken("1");
      handleFracInsertToken("÷");
      handleFracInsertToken("(");
    }
  };

  useEffect(() => {
    if (!isActive || subTab !== "sci") return undefined;

    const handleKeyDown = (e) => {
      if (!scopeRef.current || scopeRef.current.offsetParent === null) return;
      const target = e.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const key = e.key;

      if (isFracActive) {
        if (key === "ArrowLeft") {
          e.preventDefault();
          setFracDoc((p) => (p ? moveCursor(p, "left") : p));
          return;
        }
        if (key === "ArrowRight") {
          e.preventDefault();
          setFracDoc((p) => (p ? moveCursor(p, "right") : p));
          return;
        }
        if (key === "ArrowUp") {
          e.preventDefault();
          setFracDoc((p) => (p ? moveCursor(p, "up") : p));
          return;
        }
        if (key === "ArrowDown") {
          e.preventDefault();
          setFracDoc((p) => (p ? moveCursor(p, "down") : p));
          return;
        }
      }

      if (/^[0-9]$/.test(key) || key === ".") {
        e.preventDefault();
        handleSciButton(key);
      } else if (key === "+") {
        e.preventDefault();
        handleSciButton("+");
      } else if (key === "-") {
        e.preventDefault();
        handleSciButton("-");
      } else if (key === "*") {
        e.preventDefault();
        handleSciButton("×");
      } else if (key === "/") {
        e.preventDefault();
        handleSciButton("÷");
      } else if (key === "^") {
        e.preventDefault();
        handleSciButton("^");
      } else if (key === "(" || key === ")") {
        e.preventDefault();
        handleSciTokenButton("raw", key);
      } else if (key === "Backspace") {
        e.preventDefault();
        if (isFracActive) handleFracDelete();
        else onDelete();
      } else if (key === "Escape") {
        e.preventDefault();
        handleFracClear();
      } else if (key === "Enter" || key === "=") {
        const isOutsideCalcButton =
          target && target.tagName === "BUTTON" && !target.closest(".advance-keypad-scope");
        if (isOutsideCalcButton) return;
        e.preventDefault();
        if (isFracActive) handleFracEqual();
        else onEqual();
      }
    };

    const handlePaste = (e) => {
      if (!scopeRef.current || scopeRef.current.offsetParent === null) return;
      if (isFracActive) return;
      const target = e.target;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      const pasted = e.clipboardData?.getData("text");
      if (pasted && onPasteDigits) {
        onPasteDigits(pasted);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("paste", handlePaste);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("paste", handlePaste);
    };
  });

  const formattedUnitAmount = useMemo(
    () => formatDecimalInputString(unitAmountText),
    [unitAmountText],
  );

  useLayoutEffect(() => {
    if (pendingCaretRef.current !== null && unitInputRef.current) {
      const pos = pendingCaretRef.current;
      unitInputRef.current.setSelectionRange(pos, pos);
      pendingCaretRef.current = null;
    }
  }, [formattedUnitAmount]);

  const handleUnitAmountChange = (e) => {
    const rawInput = e.target.value;
    const caret = e.target.selectionStart ?? rawInput.length;

    let rawCharsBeforeCaret = 0;
    let seenDot = false;
    for (let i = 0; i < caret; i += 1) {
      const ch = rawInput[i];
      if (/[0-9]/.test(ch)) {
        rawCharsBeforeCaret += 1;
      } else if (ch === "." && !seenDot) {
        rawCharsBeforeCaret += 1;
        seenDot = true;
      } else if (ch === "-" && i === 0) {
        rawCharsBeforeCaret += 1;
      }
    }

    let cleaned = "";
    let hasDot = false;
    for (let idx = 0; idx < rawInput.length; idx += 1) {
      const ch = rawInput[idx];
      if (ch === "-" && idx === 0 && cleaned === "") {
        cleaned += "-";
      } else if (/[0-9]/.test(ch)) {
        cleaned += ch;
      } else if (ch === "." && !hasDot) {
        if (cleaned === "" || cleaned === "-") {
          cleaned += "0.";
          rawCharsBeforeCaret += 1;
        } else {
          cleaned += ".";
        }
        hasDot = true;
      }
    }

    const nextFormatted = formatDecimalInputString(cleaned);
    let nextCaret = 0;
    let counted = 0;
    while (nextCaret < nextFormatted.length && counted < rawCharsBeforeCaret) {
      if (/[0-9.\-]/.test(nextFormatted[nextCaret])) {
        counted += 1;
      }
      nextCaret += 1;
    }

    pendingCaretRef.current = nextCaret;
    setUnitAmountText(cleaned);
  };

  const handleCopy = async (mode, text) => {
    if (!text) return;
    const ok = await copyTextToClipboard(text);
    if (!ok) return;
    setCopiedMode(mode);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedMode(null), 1600);
  };

  // Active Scientific readout values (supports both linear expression and 2D fraction doc)
  const activeResult = isFracActive ? fracResult : result;
  const activeEvaluated = isFracActive ? fracEvaluated : isEvaluated;
  const hasValidResult = activeResult !== "" && activeResult !== "Error";
  const formattedExpression = isFracActive
    ? astToReadableString(fracDoc.nodes)
    : formatExpressionDisplay(expression);
  const formattedResult =
    activeResult === "Error"
      ? "Error"
      : activeResult
        ? formatDisplayNumber(activeResult, 10)
        : "";
  const plainResult = hasValidResult ? formatPlainNumber(activeResult, 10) : "";

  const livePreview = useMemo(() => {
    if (activeEvaluated) return "";
    if (isFracActive) {
      const expr = astToExpression(fracDoc.nodes);
      if (!expr) return "";
      const evaluated = evaluateAstDoc(fracDoc, { angleMode });
      return evaluated && evaluated !== "Error" ? evaluated : "";
    }
    return getLivePreview(expression, { angleMode });
  }, [activeEvaluated, angleMode, expression, fracDoc, isFracActive]);

  const formattedPreview = livePreview ? formatDisplayNumber(livePreview, 10) : "";
  const exactFractionResult = useMemo(
    () => (hasValidResult ? decimalToFraction(activeResult) : null),
    [activeResult, hasValidResult],
  );
  const sciInfo = useMemo(
    () => (hasValidResult ? formatScientificAndSi(activeResult) : null),
    [activeResult, hasValidResult],
  );

  // SI Converter values
  const category = useMemo(() => getUnitCategory(categoryId), [categoryId]);
  const numericUnitAmount = useMemo(() => {
    if (!unitAmountText || unitAmountText === "-") return NaN;
    const n = Number(unitAmountText);
    return Number.isFinite(n) ? n : NaN;
  }, [unitAmountText]);

  const fromUnit = category.units.find((u) => u.id === fromUnitId) || category.units[0];
  const toUnit = category.units.find((u) => u.id === toUnitId) || category.units[1] || category.units[0];

  const convertedUnitValue = useMemo(() => {
    if (Number.isNaN(numericUnitAmount)) return null;
    return convertCategoryUnit(numericUnitAmount, fromUnit.id, toUnit.id, category.id);
  }, [numericUnitAmount, fromUnit.id, toUnit.id, category.id]);

  const fromSymbol = getDisplayUnitSymbol(fromUnit, category.id, baseSymbol);
  const toSymbol = getDisplayUnitSymbol(toUnit, category.id, baseSymbol);
  const formattedUnitConverted =
    convertedUnitValue !== null ? formatDisplayNumber(convertedUnitValue, 10) : "-";
  const plainUnitConverted =
    convertedUnitValue !== null ? formatPlainNumber(convertedUnitValue, 10) : "";
  const unitSciInfo = useMemo(
    () => (convertedUnitValue !== null ? formatScientificAndSi(convertedUnitValue) : null),
    [convertedUnitValue],
  );

  const handleCategoryChange = (nextCategoryId) => {
    const nextCat = getUnitCategory(nextCategoryId);
    setCategoryId(nextCat.id);
    setFromUnitId(nextCat.defaultFrom);
    setToUnitId(nextCat.defaultTo);
    if (nextCat.id === "temperature") {
      setUnitAmountText("25");
    } else if (nextCat.id === "data") {
      setUnitAmountText("1");
    }
  };

  const quickUnitPresets =
    category.id === "temperature"
      ? QUICK_TEMP_VALUES
      : category.id === "data"
        ? QUICK_DATA_VALUES
        : QUICK_UNIT_POWERS;

  const belowAbsoluteZero =
    category.id === "temperature" &&
    !Number.isNaN(numericUnitAmount) &&
    isBelowAbsoluteZero(numericUnitAmount, fromUnit.id);

  const handleSendSciToSiConverter = () => {
    if (!hasValidResult) return;
    setUnitAmountText(formatPlainNumber(activeResult, 12));
    setSubTab("si");
  };

  const activeModeObj = ADVANCE_MODES.find((m) => m.id === subTab) || ADVANCE_MODES[0];

  return (
    <div ref={scopeRef} className="advance-panel advance-keypad-scope">
      {/* Compact MODE ▾ Dropdown Header */}
      <div className="advance-mode-bar">
        <button
          type="button"
          className={`advance-mode-trigger ${modeMenuOpen ? "is-open" : ""}`}
          onClick={() => setModeMenuOpen((prev) => !prev)}
          aria-expanded={modeMenuOpen}
          aria-haspopup="listbox"
        >
          <span className="mode-icon-badge">{activeModeObj.icon}</span>
          <span className="mode-trigger-label">{activeModeObj.label}</span>
          <span className="mode-trigger-caret" aria-hidden="true">
            {modeMenuOpen ? "▲" : "▾"}
          </span>
        </button>

        {(subTab === "sci" || subTab === "equation") && (
          <button
            type="button"
            className="angle-badge-btn"
            onClick={onToggleAngleMode}
            title="สลับหน่วยมุมสำหรับ sin, cos, tan (องศา / เรเดียน)"
          >
            {angleMode}
          </button>
        )}
      </div>

      {modeMenuOpen && (
        <div className="advance-mode-menu" role="listbox" aria-label="เลือกโหมดขั้นสูง">
          {ADVANCE_MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="option"
              aria-selected={subTab === m.id}
              className={`advance-mode-option ${subTab === m.id ? "is-selected" : ""}`}
              onClick={() => {
                setSubTab(m.id);
                setModeMenuOpen(false);
              }}
            >
              <span className="mode-icon-badge">{m.icon}</span>
              <span className="mode-option-text">
                <strong>{m.label}</strong>
                <small>{m.desc}</small>
              </span>
            </button>
          ))}
        </div>
      )}

      {subTab === "sci" ? (
        <>
          <div className={`screen ${isFracActive ? "natural-screen" : ""}`} aria-live="polite">
            {(memoryValue !== 0 || lastAnswer) && (
              <div className="screen-status-row">
                {memoryValue !== 0 ? (
                  <span className="memory-indicator">
                    M = {formatDisplayNumber(memoryValue, 8)}
                  </span>
                ) : (
                  <span />
                )}
                {lastAnswer && (
                  <span className="ans-indicator">
                    Ans = {formatDisplayNumber(lastAnswer, 8)}
                  </span>
                )}
              </div>
            )}

            {isFracActive ? (
              <NaturalMathDisplay
                doc={fracDoc}
                onSelectCursor={(cursor) => setFracDoc((prev) => (prev ? { ...prev, cursor } : prev))}
              />
            ) : (
              <div className="expression-text">{formattedExpression || "0"}</div>
            )}

            <div
              className={`result-text ${activeResult === "Error" ? "is-error" : ""} ${
                !formattedResult && formattedPreview ? "is-preview" : ""
              }`}
            >
              {formattedResult ? (
                <>
                  = {formattedResult}
                  {exactFractionResult && (
                    <span className="fraction-pill">({exactFractionResult.text})</span>
                  )}
                </>
              ) : formattedPreview ? (
                `≈ ${formattedPreview}`
              ) : (
                ""
              )}
            </div>

            {sciInfo && (
              <div className="sci-readout-line">
                <span>{sciInfo.sciText}</span>
                {sciInfo.siHint && sciInfo.siHint.power10 !== 0 && (
                  <>
                    <span>•</span>
                    <span className="si-hint-highlight">
                      {sciInfo.siHint.scaledDisplay} {sciInfo.siHint.symbol || "ฐาน"} (
                      {sciInfo.siHint.thName})
                    </span>
                  </>
                )}
              </div>
            )}
          </div>

          {hasValidResult && (
            <div className="quick-result-actions">
              <button
                type="button"
                className="chip-btn"
                onClick={() =>
                  onInsertTextToNote(
                    `${formattedExpression} = ${formattedResult}${
                      exactFractionResult ? ` (${exactFractionResult.text})` : ""
                    }${sciInfo ? ` [${sciInfo.sciText}]` : ""}`,
                  )
                }
              >
                + ส่งเข้าโน้ต
              </button>
              <button
                type="button"
                className="chip-btn chip-btn-accent"
                onClick={handleSendSciToSiConverter}
                title="ส่งเลขนี้ไปแปลงเป็น ms / µs / หน่วย SI"
              >
                แปลงหน่วย SI →
              </button>
              <button
                type="button"
                className="chip-btn"
                onClick={() => handleCopy("sci-comma", formattedResult)}
              >
                {copiedMode === "sci-comma" ? "คัดลอกแล้ว ✓" : `คัดลอก ${formattedResult}`}
              </button>
              {formattedResult !== plainResult && (
                <button
                  type="button"
                  className="chip-btn"
                  onClick={() => handleCopy("sci-plain", plainResult)}
                >
                  {copiedMode === "sci-plain" ? "คัดลอกแล้ว ✓" : `คัดลอก ${plainResult}`}
                </button>
              )}
            </div>
          )}

          {/* 4-Way Cross D-Pad + Fraction button */}
          <div className="dpad-cluster" role="group" aria-label="เศษส่วนและลูกศรเลื่อนเคอร์เซอร์">
            <div className="dpad-side-actions">
              <button
                type="button"
                className="btn-sci btn-sci-accent dpad-action-btn"
                onClick={handleFracInsertFraction}
                title="พิมพ์เศษส่วนบน–ล่าง (a/b)"
              >
                a/b (เศษส่วน)
              </button>
              <button
                type="button"
                className="btn-sci dpad-action-btn"
                onClick={() => handleSciTokenButton("tenPow")}
                title="ใส่ 10^ เช่น 10^-3"
              >
                10ˣ (ยกกำลัง 10)
              </button>
            </div>

            <div className="dpad-pad" aria-label="ปุ่มทิศทาง">
              <button
                type="button"
                className="dpad-btn dpad-up"
                onClick={() => setFracDoc((p) => (p ? moveCursor(p, "up") : p))}
                disabled={!isFracActive}
                aria-label="ขึ้นไปตัวเศษ"
                title="ขึ้นไปตัวเศษ (↑)"
              >
                ▲
              </button>
              <button
                type="button"
                className="dpad-btn dpad-left"
                onClick={() => setFracDoc((p) => (p ? moveCursor(p, "left") : p))}
                disabled={!isFracActive}
                aria-label="เลื่อนซ้าย"
                title="เลื่อนซ้าย (←)"
              >
                ◀
              </button>
              <span className="dpad-center" aria-hidden="true" />
              <button
                type="button"
                className="dpad-btn dpad-right"
                onClick={() => setFracDoc((p) => (p ? moveCursor(p, "right") : p))}
                disabled={!isFracActive}
                aria-label="เลื่อนขวา"
                title="เลื่อนขวา (→)"
              >
                ▶
              </button>
              <button
                type="button"
                className="dpad-btn dpad-down"
                onClick={() => setFracDoc((p) => (p ? moveCursor(p, "down") : p))}
                disabled={!isFracActive}
                aria-label="ลงมาตัวส่วน"
                title="ลงมาตัวส่วน (↓)"
              >
                ▼
              </button>
            </div>
          </div>

          {/* Memory & Ans compact row */}
          <div className="memory-vat-bar" role="group" aria-label="หน่วยความจำและ Ans">
            <button
              type="button"
              className="mini-func-btn"
              onClick={() => onMemoryAction("MC")}
              disabled={memoryValue === 0}
            >
              MC
            </button>
            <button
              type="button"
              className="mini-func-btn"
              onClick={() => onMemoryAction("MR")}
              disabled={memoryValue === 0}
            >
              MR
            </button>
            <button
              type="button"
              className="mini-func-btn"
              onClick={() => onMemoryAction("M+")}
            >
              M+
            </button>
            <button
              type="button"
              className="mini-func-btn"
              onClick={() => onMemoryAction("M-")}
            >
              M-
            </button>
            <button
              type="button"
              className="mini-func-btn mini-func-accent"
              onClick={() => {
                if (isFracActive && lastAnswer) {
                  for (const ch of String(lastAnswer)) {
                    handleFracInsertToken(ch);
                  }
                } else {
                  onRecallAns();
                }
              }}
              disabled={!lastAnswer}
            >
              Ans
            </button>
          </div>

          {/* Scientific & Powers rows */}
          <div className="sci-grid">
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("raw", "(")}>
              (
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("raw", ")")}>
              )
            </button>
            <button
              type="button"
              className="btn-sci btn-sci-accent"
              onClick={() => handleSciButton("^")}
              title="ยกกำลัง เช่น 2^10 หรือ 10^-3"
            >
              xʸ
            </button>
            <button
              type="button"
              className="btn-sci btn-sci-accent"
              onClick={() => handleSciTokenButton("tenPow")}
              title="ใส่ 10^ สำหรับเลขยกกำลัง เช่น 10^-3"
            >
              10ˣ
            </button>
            <button
              type="button"
              className="btn-sci btn-sci-accent"
              onClick={() => handleSciTokenButton("timesTenPow")}
              title="คูณ 10 ยกกำลัง เช่น 5×10^-3"
            >
              ×10ⁿ
            </button>

            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("square")}>
              x²
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "√(")}>
              √
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "log(")}>
              log
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "ln(")}>
              ln
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("reciprocal")}>
              1/x
            </button>

            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "sin(")}>
              sin
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "cos(")}>
              cos
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("func", "tan(")}>
              tan
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("const", "π")}>
              π
            </button>
            <button type="button" className="btn-sci" onClick={() => handleSciTokenButton("const", "e")}>
              e
            </button>
          </div>

          {/* Standard numeric keypad */}
          <div className="grid grid-compact">
            <button type="button" className="btn btn-compact btn-action" onClick={handleFracClear}>
              AC
            </button>
            <button
              type="button"
              className="btn btn-compact btn-action"
              onClick={isFracActive ? handleFracDelete : onDelete}
              aria-label="ลบ"
            >
              ⌫
            </button>
            <button
              type="button"
              className="btn btn-compact btn-action"
              onClick={() => handleSciButton("^")}
              title="เครื่องหมายยกกำลัง ^"
            >
              ^
            </button>
            <button
              type="button"
              className="btn btn-compact btn-operator"
              onClick={() => handleSciButton("÷")}
            >
              ÷
            </button>

            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("7")}>
              7
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("8")}>
              8
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("9")}>
              9
            </button>
            <button
              type="button"
              className="btn btn-compact btn-operator"
              onClick={() => handleSciButton("×")}
            >
              ×
            </button>

            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("4")}>
              4
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("5")}>
              5
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("6")}>
              6
            </button>
            <button
              type="button"
              className="btn btn-compact btn-operator"
              onClick={() => handleSciButton("-")}
            >
              -
            </button>

            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("1")}>
              1
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("2")}>
              2
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton("3")}>
              3
            </button>
            <button
              type="button"
              className="btn btn-compact btn-operator"
              onClick={() => handleSciButton("+")}
            >
              +
            </button>

            <button
              type="button"
              className="btn btn-compact btn-zero"
              onClick={() => handleSciButton("0")}
            >
              0
            </button>
            <button type="button" className="btn btn-compact" onClick={() => handleSciButton(".")}>
              .
            </button>
            <button
              type="button"
              className={`btn btn-compact btn-equal ${activeEvaluated ? "is-evaluated" : ""}`}
              onClick={isFracActive ? handleFracEqual : onEqual}
            >
              =
            </button>
          </div>
          <p className="keyboard-hint">
            กด a/b เพื่อพิมพ์เศษส่วนบน–ล่าง และใช้ปุ่ม ▲ ▼ ◀ ▶ หรือคลิกที่ช่องเพื่อย้ายตำแหน่ง
          </p>
        </>
      ) : subTab === "si" ? (
        /* SI Prefix & Unit Converter Sub-tab */
        <div className="unit-converter-panel">
          <div className="field-group">
            <label htmlFor="si-category-select" className="field-label">
              หมวดหมู่หน่วยวัด
            </label>
            <select
              id="si-category-select"
              className="select-input"
              value={category.id}
              onChange={(e) => handleCategoryChange(e.target.value)}
            >
              {SI_UNIT_CATEGORIES.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.label}
                </option>
              ))}
            </select>
          </div>

          {category.supportsBaseSymbol && (
            <div className="field-group">
              <label htmlFor="si-base-symbol" className="field-label">
                หน่วยฐานที่ใช้คู่กัน (เช่น ms, mV, kHz)
              </label>
              <select
                id="si-base-symbol"
                className="select-input"
                value={baseSymbol}
                onChange={(e) => setBaseSymbol(e.target.value)}
              >
                {BASE_UNIT_SYMBOLS.map((item) => (
                  <option key={item.symbol} value={item.symbol}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="field-group">
            <div className="field-label-row">
              <label htmlFor="unit-amount-input" className="field-label">
                ค่าที่ต้องการแปลง
              </label>
              {hasValidResult && (
                <button
                  type="button"
                  className="text-link-btn"
                  onClick={() => setUnitAmountText(formatPlainNumber(activeResult, 12))}
                >
                  ใช้ผลคิดเลข ({formattedResult})
                </button>
              )}
            </div>
            <input
              ref={unitInputRef}
              id="unit-amount-input"
              type="text"
              inputMode="decimal"
              className="text-input amount-input"
              value={formattedUnitAmount}
              onChange={handleUnitAmountChange}
              placeholder="กรอกตัวเลข เช่น 0.001 หรือ 1000"
            />
            <div className="preset-row">
              {quickUnitPresets.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  className={`preset-pill ${unitAmountText === p.value ? "is-active" : ""}`}
                  onClick={() => setUnitAmountText(p.value)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="currency-pair-row">
            <div className="currency-select-wrap">
              <label htmlFor="from-unit-select" className="field-label">
                จากหน่วย
              </label>
              <select
                id="from-unit-select"
                className="select-input"
                value={fromUnit.id}
                onChange={(e) => setFromUnitId(e.target.value)}
              >
                {category.units.map((u) => {
                  const sym = getDisplayUnitSymbol(u, category.id, baseSymbol);
                  const powerLabel =
                    typeof u.power10 === "number" ? ` • 10${toSuperscript(u.power10)}` : "";
                  return (
                    <option key={u.id} value={u.id}>
                      {sym} ({u.name}
                      {powerLabel})
                    </option>
                  );
                })}
              </select>
            </div>

            <button
              type="button"
              className="swap-btn"
              onClick={() => {
                setFromUnitId(toUnit.id);
                setToUnitId(fromUnit.id);
              }}
              title="สลับหน่วย"
              aria-label="สลับหน่วย"
            >
              ⇄
            </button>

            <div className="currency-select-wrap">
              <label htmlFor="to-unit-select" className="field-label">
                เป็นหน่วย
              </label>
              <select
                id="to-unit-select"
                className="select-input"
                value={toUnit.id}
                onChange={(e) => setToUnitId(e.target.value)}
              >
                {category.units.map((u) => {
                  const sym = getDisplayUnitSymbol(u, category.id, baseSymbol);
                  const powerLabel =
                    typeof u.power10 === "number" ? ` • 10${toSuperscript(u.power10)}` : "";
                  return (
                    <option key={u.id} value={u.id}>
                      {sym} ({u.name}
                      {powerLabel})
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <div className="conversion-result-card" aria-live="polite">
            <div className="conversion-equation">
              {Number.isNaN(numericUnitAmount)
                ? "0"
                : formatDisplayNumber(numericUnitAmount, 10)}{" "}
              {fromSymbol} =
            </div>
            <div className="conversion-main-value">
              {formattedUnitConverted} <span className="currency-code-badge">{toSymbol}</span>
            </div>
            {belowAbsoluteZero && (
              <div className="fee-breakdown-line">
                หมายเหตุ: ค่านี้ต่ำกว่าศูนย์สัมบูรณ์ทางฟิสิกส์ (0 K = -273.15 °C = -459.67 °F)
              </div>
            )}
            {unitSciInfo && category.id !== "temperature" && (
              <div className="unit-rates-meta">
                <span>
                  รูปสัญกรณ์: {unitSciInfo.sciText} {toSymbol}
                </span>
              </div>
            )}

            <div className="quick-result-actions">
              <button
                type="button"
                className="chip-btn chip-btn-accent"
                disabled={convertedUnitValue === null}
                onClick={() =>
                  onSaveUnitHistory({
                    expression: `${formatDisplayNumber(numericUnitAmount, 10)} ${fromSymbol} → ${toSymbol}`,
                    result: `${formattedUnitConverted} ${toSymbol}`,
                    rawResult: plainUnitConverted,
                  })
                }
              >
                + บันทึกลงประวัติ
              </button>
              <button
                type="button"
                className="chip-btn"
                disabled={convertedUnitValue === null}
                onClick={() =>
                  onInsertTextToNote(
                    `${formatDisplayNumber(numericUnitAmount, 10)} ${fromSymbol} = ${formattedUnitConverted} ${toSymbol}`,
                  )
                }
              >
                + ส่งเข้าโน้ต
              </button>
              {convertedUnitValue !== null && (
                <>
                  <button
                    type="button"
                    className="chip-btn"
                    onClick={() => handleCopy("si-comma", formattedUnitConverted)}
                  >
                    {copiedMode === "si-comma"
                      ? "คัดลอกแล้ว ✓"
                      : `คัดลอก ${formattedUnitConverted}`}
                  </button>
                  {formattedUnitConverted !== plainUnitConverted && (
                    <button
                      type="button"
                      className="chip-btn"
                      onClick={() => handleCopy("si-plain", plainUnitConverted)}
                    >
                      {copiedMode === "si-plain"
                        ? "คัดลอกแล้ว ✓"
                        : `คัดลอก ${plainUnitConverted}`}
                    </button>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="watchlist-box">
            <div className="watchlist-header">
              <div>
                <h3 className="subpanel-title">ตารางเทียบทุกหน่วย ({category.label})</h3>
                <p className="subpanel-subtitle">คลิกแถวเพื่อเลือกเป็นหน่วยปลายทาง</p>
              </div>
            </div>

            <div className="watchlist-list" role="list">
              {category.units.map((u) => {
                const sym = getDisplayUnitSymbol(u, category.id, baseSymbol);
                const val = Number.isNaN(numericUnitAmount)
                  ? null
                  : convertCategoryUnit(numericUnitAmount, fromUnit.id, u.id, category.id);
                const isSelected = u.id === toUnit.id;
                const powerBadge =
                  u.badge ||
                  (typeof u.power10 === "number" ? `10${toSuperscript(u.power10)}` : "×");

                return (
                  <button
                    key={u.id}
                    type="button"
                    role="listitem"
                    className={`watchlist-row ${isSelected ? "is-highlighted" : ""}`}
                    onClick={() => setToUnitId(u.id)}
                  >
                    <div className="watchlist-country">
                      <span className="si-power-badge">{powerBadge}</span>
                      <div className="watchlist-names">
                        <span className="currency-code">{sym}</span>
                        <span className="currency-name">{u.name}</span>
                      </div>
                    </div>
                    <div className="watchlist-rate">
                      <span className="rate-number">
                        {val !== null ? formatDisplayNumber(val, 10) : "-"}
                      </span>
                      <span className="rate-pair-caption">{sym}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : subTab === "equation" ? (
        <EquationModePanel
          angleMode={angleMode}
          isActive={isActive && subTab === "equation"}
          onSaveHistory={onSaveAdvanceHistory}
          onInsertTextToNote={onInsertTextToNote}
        />
      ) : (
        <BaseNModePanel
          onSaveHistory={onSaveAdvanceHistory}
          onInsertTextToNote={onInsertTextToNote}
        />
      )}
    </div>
  );
}
