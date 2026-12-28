import React, { useEffect, useMemo, useRef, useState } from "react";
import NaturalMathDisplay from "./NaturalMathDisplay";
import { formatDisplayNumber, formatPlainNumber } from "../utils/calculator";
import {
  astToExpression,
  astToReadableString,
  createEmptyDoc,
  decimalToFraction,
  deleteBeforeCursor,
  insertFractionAtCursor,
  insertTokenAtCursor,
  moveCursor,
} from "../utils/fractionMath";
import { evaluateWithX, solveEquationForX, solveQuadratic } from "../utils/equationSolver";

function createSampleFractionDoc() {
  // Builds (4x - 9) / 8 as an initial interactive example
  let doc = createEmptyDoc();
  doc = insertFractionAtCursor(doc);
  for (const ch of ["4", "x", "-", "9"]) {
    doc = insertTokenAtCursor(doc, ch);
  }
  doc = moveCursor(doc, "down");
  doc = insertTokenAtCursor(doc, "8");
  return doc;
}

export default function EquationModePanel({
  angleMode,
  isActive = true,
  onSaveHistory,
  onInsertTextToNote,
}) {
  const [eqTab, setEqTab] = useState("fx"); // "fx" | "quad"
  const scopeRef = useRef(null);

  // f(x) & Solve-for-x state
  const [doc, setDoc] = useState(() => createSampleFractionDoc());
  const [fxAction, setFxAction] = useState("eval"); // "eval" | "solve"
  const [xInput, setXInput] = useState("5");
  const [rhsInput, setRhsInput] = useState("2");

  // Quadratic state
  const [coefA, setCoefA] = useState("1");
  const [coefB, setCoefB] = useState("-5");
  const [coefC, setCoefC] = useState("6");

  // Keyboard support (Arrow keys move fraction cursor without scrolling the page)
  useEffect(() => {
    if (!isActive || eqTab !== "fx") return undefined;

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
      if (key === "ArrowLeft") {
        e.preventDefault();
        setDoc((prev) => moveCursor(prev, "left"));
      } else if (key === "ArrowRight") {
        e.preventDefault();
        setDoc((prev) => moveCursor(prev, "right"));
      } else if (key === "ArrowUp") {
        e.preventDefault();
        setDoc((prev) => moveCursor(prev, "up"));
      } else if (key === "ArrowDown") {
        e.preventDefault();
        setDoc((prev) => moveCursor(prev, "down"));
      } else if (/^[0-9]$/.test(key) || key === ".") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, key));
      } else if (key === "x" || key === "X") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, "x"));
      } else if (key === "+") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, "+"));
      } else if (key === "-") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, "-"));
      } else if (key === "*") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, "×"));
      } else if (key === "/") {
        e.preventDefault();
        setDoc((prev) => insertFractionAtCursor(prev));
      } else if (key === "^") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, "^"));
      } else if (key === "(" || key === ")") {
        e.preventDefault();
        setDoc((prev) => insertTokenAtCursor(prev, key));
      } else if (key === "Backspace") {
        e.preventDefault();
        setDoc((prev) => deleteBeforeCursor(prev));
      } else if (key === "Escape") {
        e.preventDefault();
        setDoc(createEmptyDoc());
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [eqTab, isActive]);

  const lhsExpr = useMemo(() => astToExpression(doc.nodes), [doc.nodes]);
  const readableLhs = useMemo(() => astToReadableString(doc.nodes), [doc.nodes]);

  const evalResult = useMemo(() => {
    if (fxAction !== "eval" || !lhsExpr) return null;
    if (xInput.trim() === "" || xInput.trim() === "-") return null;
    const raw = evaluateWithX(lhsExpr, xInput, { angleMode });
    if (!raw || raw === "Error") return { error: true };
    const frac = decimalToFraction(raw);
    return {
      error: false,
      raw,
      formatted: formatDisplayNumber(raw, 10),
      plain: formatPlainNumber(raw, 10),
      fraction: frac,
    };
  }, [angleMode, fxAction, lhsExpr, xInput]);

  const solveResult = useMemo(() => {
    if (fxAction !== "solve" || !lhsExpr || !rhsInput.trim()) return null;
    return solveEquationForX(lhsExpr, rhsInput, { angleMode });
  }, [angleMode, fxAction, lhsExpr, rhsInput]);

  const quadResult = useMemo(() => {
    if (eqTab !== "quad") return null;
    if (coefA.trim() === "" || coefB.trim() === "" || coefC.trim() === "") return null;
    return solveQuadratic(coefA, coefB, coefC);
  }, [coefA, coefB, coefC, eqTab]);

  const handleSaveFxHistory = () => {
    if (fxAction === "eval" && evalResult && !evalResult.error) {
      const fracText = evalResult.fraction ? ` (${evalResult.fraction.text})` : "";
      onSaveHistory({
        expression: `${readableLhs} [x=${xInput}]`,
        result: `${evalResult.formatted}${fracText}`,
        rawResult: evalResult.plain,
      });
    } else if (fxAction === "solve" && solveResult?.status === "solved") {
      const rootsLabel = solveResult.roots
        .map((r) => `${formatDisplayNumber(r.value, 8)}${r.fraction ? ` (${r.fraction.text})` : ""}`)
        .join(", ");
      onSaveHistory({
        expression: `${readableLhs} = ${rhsInput}`,
        result: `x = ${rootsLabel}`,
        rawResult: formatPlainNumber(solveResult.roots[0].value, 10),
      });
    }
  };

  const handleSendFxToNote = () => {
    if (fxAction === "eval" && evalResult && !evalResult.error) {
      const fracText = evalResult.fraction ? ` = ${evalResult.fraction.text}` : "";
      onInsertTextToNote(`${readableLhs} (เมื่อ x = ${xInput}) = ${evalResult.formatted}${fracText}`);
    } else if (fxAction === "solve" && solveResult?.status === "solved") {
      const rootsLabel = solveResult.roots
        .map((r) => `${formatDisplayNumber(r.value, 8)}${r.fraction ? ` (${r.fraction.text})` : ""}`)
        .join(", ");
      onInsertTextToNote(`แก้สมการ ${readableLhs} = ${rhsInput} → x = ${rootsLabel}`);
    }
  };

  const handleSaveQuadHistory = () => {
    if (!quadResult) return;
    const exprLabel = `${coefA}x² + (${coefB})x + (${coefC}) = 0`;
    if (quadResult.status === "two-real" || quadResult.status === "one-real" || quadResult.status === "linear") {
      const rootsLabel = quadResult.roots
        .map((r) => `${formatDisplayNumber(r.value, 8)}${r.fraction ? ` (${r.fraction.text})` : ""}`)
        .join(", ");
      onSaveHistory({
        expression: exprLabel,
        result: `x = ${rootsLabel}`,
        rawResult: formatPlainNumber(quadResult.roots[0].value, 10),
      });
    } else if (quadResult.status === "complex") {
      const { real, imag } = quadResult.complex;
      onSaveHistory({
        expression: exprLabel,
        result: `x = ${formatDisplayNumber(real, 6)} ± ${formatDisplayNumber(imag, 6)}i`,
        rawResult: formatPlainNumber(real, 8),
      });
    }
  };

  const handleSendQuadToNote = () => {
    if (!quadResult) return;
    const exprLabel = `${coefA}x² + (${coefB})x + (${coefC}) = 0`;
    if (quadResult.status === "two-real" || quadResult.status === "one-real" || quadResult.status === "linear") {
      const rootsLabel = quadResult.roots
        .map((r) => `${formatDisplayNumber(r.value, 8)}${r.fraction ? ` (${r.fraction.text})` : ""}`)
        .join(", ");
      onInsertTextToNote(`${exprLabel} → x = ${rootsLabel}`);
    } else if (quadResult.status === "complex") {
      const { real, imag } = quadResult.complex;
      onInsertTextToNote(
        `${exprLabel} → x = ${formatDisplayNumber(real, 6)} ± ${formatDisplayNumber(imag, 6)}i`,
      );
    }
  };

  return (
    <div ref={scopeRef} className="equation-panel">
      <div className="filter-pills" role="tablist" aria-label="ประเภทสมการ">
        <button
          type="button"
          role="tab"
          aria-selected={eqTab === "fx"}
          className={`filter-pill ${eqTab === "fx" ? "is-active" : ""}`}
          onClick={() => setEqTab("fx")}
        >
          เศษส่วน &amp; สมการ (x)
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={eqTab === "quad"}
          className={`filter-pill ${eqTab === "quad" ? "is-active" : ""}`}
          onClick={() => setEqTab("quad")}
        >
          กำลังสอง (ax²+bx+c=0)
        </button>
      </div>

      {eqTab === "fx" ? (
        <>
          <div className="screen natural-screen">
            <div className="screen-status-row">
              <span className="ans-indicator">พิมพ์เศษส่วนบน–ล่างได้</span>
              <button
                type="button"
                className="text-link-btn"
                onClick={() => setDoc(createSampleFractionDoc())}
              >
                ตัวอย่าง (4x-9)/8
              </button>
            </div>
            <NaturalMathDisplay
              doc={doc}
              onSelectCursor={(cursor) => setDoc((prev) => ({ ...prev, cursor }))}
              placeholder="กด a/b เพื่อพิมพ์เศษส่วน"
            />
          </div>

          {/* 4-Way Cross D-Pad + Fraction / Variable Quick Controls */}
          <div className="dpad-cluster" role="group" aria-label="เลื่อนเคอร์เซอร์และเศษส่วน">
            <div className="dpad-side-actions">
              <button
                type="button"
                className="btn-sci btn-sci-accent dpad-action-btn"
                onClick={() => setDoc((prev) => insertFractionAtCursor(prev))}
                title="แทรกเศษส่วนบน–ล่าง (a/b หรือกด /)"
              >
                a/b (เศษส่วน)
              </button>
              <button
                type="button"
                className="btn-sci btn-sci-accent dpad-action-btn"
                onClick={() => setDoc((prev) => insertTokenAtCursor(prev, "x"))}
                title="ใส่ตัวแปร x"
              >
                x (ตัวแปร)
              </button>
            </div>

            <div className="dpad-pad" aria-label="ปุ่มทิศทาง">
              <button
                type="button"
                className="dpad-btn dpad-up"
                onClick={() => setDoc((prev) => moveCursor(prev, "up"))}
                aria-label="ขึ้นไปตัวเศษ"
                title="ขึ้นไปตัวเศษ (↑)"
              >
                ▲
              </button>
              <button
                type="button"
                className="dpad-btn dpad-left"
                onClick={() => setDoc((prev) => moveCursor(prev, "left"))}
                aria-label="เลื่อนซ้าย"
                title="เลื่อนซ้าย (←)"
              >
                ◀
              </button>
              <span className="dpad-center" aria-hidden="true" />
              <button
                type="button"
                className="dpad-btn dpad-right"
                onClick={() => setDoc((prev) => moveCursor(prev, "right"))}
                aria-label="เลื่อนขวา"
                title="เลื่อนขวา (→)"
              >
                ▶
              </button>
              <button
                type="button"
                className="dpad-btn dpad-down"
                onClick={() => setDoc((prev) => moveCursor(prev, "down"))}
                aria-label="ลงมาตัวส่วน"
                title="ลงมาตัวส่วน (↓)"
              >
                ▼
              </button>
            </div>
          </div>

          {/* Mini keypad for equation input */}
          <div className="sci-grid">
            <button type="button" className="btn-sci" onClick={() => setDoc((p) => insertTokenAtCursor(p, "("))}>(</button>
            <button type="button" className="btn-sci" onClick={() => setDoc((p) => insertTokenAtCursor(p, ")"))}>)</button>
            <button type="button" className="btn-sci" onClick={() => setDoc((p) => insertTokenAtCursor(p, "^"))}>^</button>
            <button type="button" className="btn-sci" onClick={() => setDoc((p) => insertTokenAtCursor(p, "√("))}>√</button>
            <button type="button" className="btn-sci" onClick={() => setDoc((p) => deleteBeforeCursor(p))}>⌫</button>
          </div>

          <div className="grid grid-compact">
            {["7", "8", "9", "÷", "4", "5", "6", "×", "1", "2", "3", "-", "0", ".", "+"].map((key) => (
              <button
                key={key}
                type="button"
                className={`btn btn-compact ${["+", "-", "×", "÷"].includes(key) ? "btn-operator" : ""}`}
                onClick={() => setDoc((prev) => insertTokenAtCursor(prev, key))}
              >
                {key}
              </button>
            ))}
            <button
              type="button"
              className="btn btn-compact btn-action"
              onClick={() => setDoc(createEmptyDoc())}
            >
              AC
            </button>
          </div>

          {/* Evaluate vs Solve toggle */}
          <div className="equation-solve-box">
            <div className="filter-pills">
              <button
                type="button"
                className={`filter-pill ${fxAction === "eval" ? "is-active" : ""}`}
                onClick={() => setFxAction("eval")}
              >
                แทนค่า x หาผลลัพธ์
              </button>
              <button
                type="button"
                className={`filter-pill ${fxAction === "solve" ? "is-active" : ""}`}
                onClick={() => setFxAction("solve")}
              >
                แก้สมการหาค่า x
              </button>
            </div>

            {fxAction === "eval" ? (
              <div className="eq-input-row">
                <label htmlFor="eq-x-input" className="field-label">
                  กำหนด x =
                </label>
                <input
                  id="eq-x-input"
                  type="number"
                  step="any"
                  className="text-input eq-mini-input"
                  value={xInput}
                  onChange={(e) => setXInput(e.target.value)}
                />
              </div>
            ) : (
              <div className="eq-input-row">
                <label htmlFor="eq-rhs-input" className="field-label">
                  ฝั่งขวา ( = )
                </label>
                <input
                  id="eq-rhs-input"
                  type="text"
                  className="text-input eq-mini-input"
                  value={rhsInput}
                  onChange={(e) => setRhsInput(e.target.value)}
                  placeholder="เช่น 2 หรือ x+1"
                />
              </div>
            )}

            <div className="conversion-result-card" aria-live="polite">
              {fxAction === "eval" ? (
                evalResult && !evalResult.error ? (
                  <>
                    <div className="conversion-equation">
                      {readableLhs} (เมื่อ x = {xInput})
                    </div>
                    <div className="conversion-main-value">
                      = {evalResult.formatted}
                      {evalResult.fraction && (
                        <span className="fraction-pill">({evalResult.fraction.text})</span>
                      )}
                    </div>
                  </>
                ) : (
                  <div className="rate-loading-text">
                    {lhsExpr === null
                      ? "กรุณากรอกทั้งตัวเศษและตัวส่วนให้ครบ"
                      : "กรอกสมการและค่า x เพื่อดูผลลัพธ์"}
                  </div>
                )
              ) : solveResult?.status === "solved" ? (
                <>
                  <div className="conversion-equation">
                    {readableLhs} = {rhsInput}
                  </div>
                  <div className="conversion-main-value">
                    x ={" "}
                    {solveResult.roots.map((r, i) => (
                      <span key={r.value}>
                        {i > 0 ? ", " : ""}
                        {formatDisplayNumber(r.value, 8)}
                        {r.fraction && <span className="fraction-pill">({r.fraction.text})</span>}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <div className="rate-loading-text">
                  {solveResult?.message || "กรอกสมการและค่าฝั่งขวาเพื่อแก้หาค่า x"}
                </div>
              )}

              <div className="quick-result-actions">
                <button
                  type="button"
                  className="chip-btn chip-btn-accent"
                  onClick={handleSaveFxHistory}
                  disabled={
                    fxAction === "eval"
                      ? !evalResult || evalResult.error
                      : solveResult?.status !== "solved"
                  }
                >
                  + บันทึกลงประวัติ
                </button>
                <button
                  type="button"
                  className="chip-btn"
                  onClick={handleSendFxToNote}
                  disabled={
                    fxAction === "eval"
                      ? !evalResult || evalResult.error
                      : solveResult?.status !== "solved"
                  }
                >
                  + ส่งเข้าโน้ต
                </button>
              </div>
            </div>
          </div>
        </>
      ) : (
        /* Quadratic Solver ax² + bx + c = 0 */
        <div className="quad-panel">
          <p className="panel-subtitle">กรอกค่าสัมประสิทธิ์ของสมการ ax² + bx + c = 0</p>
          <div className="quad-inputs">
            <div className="field-group">
              <label htmlFor="quad-a" className="field-label">a (หน้า x²)</label>
              <input
                id="quad-a"
                type="number"
                step="any"
                className="text-input"
                value={coefA}
                onChange={(e) => setCoefA(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="quad-b" className="field-label">b (หน้า x)</label>
              <input
                id="quad-b"
                type="number"
                step="any"
                className="text-input"
                value={coefB}
                onChange={(e) => setCoefB(e.target.value)}
              />
            </div>
            <div className="field-group">
              <label htmlFor="quad-c" className="field-label">c (ค่าคงที่)</label>
              <input
                id="quad-c"
                type="number"
                step="any"
                className="text-input"
                value={coefC}
                onChange={(e) => setCoefC(e.target.value)}
              />
            </div>
          </div>

          <div className="conversion-result-card" aria-live="polite">
            <div className="conversion-equation">
              {coefA || "0"}x² + ({coefB || "0"})x + ({coefC || "0"}) = 0
            </div>

            {!quadResult ? (
              <div className="rate-loading-text">กรอกค่า a, b, c ให้ครบ</div>
            ) : quadResult.status === "two-real" || quadResult.status === "one-real" || quadResult.status === "linear" ? (
              <>
                <div className="conversion-main-value">
                  {quadResult.roots.map((r, i) => (
                    <div key={`${i}-${r.value}`}>
                      x{quadResult.roots.length > 1 ? (i === 0 ? "₁" : "₂") : ""} ={" "}
                      {formatDisplayNumber(r.value, 8)}
                      {r.fraction && <span className="fraction-pill">({r.fraction.text})</span>}
                    </div>
                  ))}
                </div>
                {quadResult.vertex && (
                  <div className="unit-rates-meta">
                    <span>Δ = {formatDisplayNumber(quadResult.discriminant, 6)}</span>
                    <span>•</span>
                    <span>
                      จุดยอด ({formatDisplayNumber(quadResult.vertex.x, 4)},{" "}
                      {formatDisplayNumber(quadResult.vertex.y, 4)})
                    </span>
                  </div>
                )}
              </>
            ) : quadResult.status === "complex" ? (
              <>
                <div className="conversion-main-value">
                  x = {formatDisplayNumber(quadResult.complex.real, 6)} ±{" "}
                  {formatDisplayNumber(quadResult.complex.imag, 6)}i
                </div>
                <div className="unit-rates-meta">
                  <span>Δ = {formatDisplayNumber(quadResult.discriminant, 6)} (รากจำนวนเชิงซ้อน)</span>
                </div>
              </>
            ) : (
              <div className="rate-loading-text">{quadResult.message}</div>
            )}

            <div className="quick-result-actions">
              <button
                type="button"
                className="chip-btn chip-btn-accent"
                onClick={handleSaveQuadHistory}
                disabled={
                  !quadResult ||
                  ["error", "none", "infinite"].includes(quadResult.status)
                }
              >
                + บันทึกลงประวัติ
              </button>
              <button
                type="button"
                className="chip-btn"
                onClick={handleSendQuadToNote}
                disabled={
                  !quadResult ||
                  ["error", "none", "infinite"].includes(quadResult.status)
                }
              >
                + ส่งเข้าโน้ต
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
