import { evaluateExpression } from "./calculator.js";
import { decimalToFraction } from "./fractionMath.js";

/**
 * Substitute variable x / X inside an expression with a numeric value,
 * preserving implicit multiplication (e.g. "4x-9" with x=5 -> "4(5)-9").
 */
export function substituteVariableX(expr, xValue) {
  if (!expr) return "";
  const valStr = String(xValue);
  return String(expr).replace(/(?<![a-zA-Z])[xX](?![a-zA-Z])/g, `(${valStr})`);
}

export function evaluateWithX(expr, xValue, { angleMode = "DEG" } = {}) {
  const numX = Number(xValue);
  if (!Number.isFinite(numX)) return "Error";
  const substituted = substituteVariableX(expr, numX);
  return evaluateExpression(substituted, { angleMode });
}

function normalizeRoot(val) {
  if (!Number.isFinite(val)) return NaN;
  if (Math.abs(val) < 1e-11) return 0;
  const rounded = Number(val.toPrecision(10));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function evalDiff(lhsExpr, rhsExpr, x, angleMode) {
  const lStr = evaluateWithX(lhsExpr, x, { angleMode });
  const rStr = evaluateWithX(rhsExpr, x, { angleMode });
  if (!lStr || lStr === "Error" || !rStr || rStr === "Error") return NaN;
  const diff = Number(lStr) - Number(rStr);
  return Number.isFinite(diff) ? diff : NaN;
}

function bisectRoot(lhsExpr, rhsExpr, a, b, angleMode) {
  let lo = a;
  let hi = b;
  let fLo = evalDiff(lhsExpr, rhsExpr, lo, angleMode);
  let fHi = evalDiff(lhsExpr, rhsExpr, hi, angleMode);
  if (!Number.isFinite(fLo) || !Number.isFinite(fHi)) return NaN;
  if (Math.abs(fLo) < 1e-12) return lo;
  if (Math.abs(fHi) < 1e-12) return hi;
  if (fLo * fHi > 0) return NaN;

  for (let i = 0; i < 64; i += 1) {
    const mid = (lo + hi) / 2;
    const fMid = evalDiff(lhsExpr, rhsExpr, mid, angleMode);
    if (!Number.isFinite(fMid)) return NaN;
    if (Math.abs(fMid) < 1e-12 || Math.abs(hi - lo) < 1e-12) {
      return mid;
    }
    if (fLo * fMid <= 0) {
      hi = mid;
      fHi = fMid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return (lo + hi) / 2;
}

/**
 * Solve LHS(x) = RHS(x) for real values of x.
 * Uses exact analytical detection for linear equations (like (4x-9)/8 = 2)
 * and bracketed bisection for general nonlinear equations.
 */
export function solveEquationForX(lhsExpr, rhsExpr, { angleMode = "DEG" } = {}) {
  if (!lhsExpr || !rhsExpr) {
    return { status: "error", message: "กรุณากรอกสมการทั้งฝั่งซ้ายและฝั่งขวา" };
  }

  // 1. Check exact linear behavior across 5 sample points
  const g0 = evalDiff(lhsExpr, rhsExpr, 0, angleMode);
  const g1 = evalDiff(lhsExpr, rhsExpr, 1, angleMode);
  const g2 = evalDiff(lhsExpr, rhsExpr, 2, angleMode);
  const gm1 = evalDiff(lhsExpr, rhsExpr, -1, angleMode);
  const g35 = evalDiff(lhsExpr, rhsExpr, 3.5, angleMode);

  if (
    Number.isFinite(g0) &&
    Number.isFinite(g1) &&
    Number.isFinite(g2) &&
    Number.isFinite(gm1) &&
    Number.isFinite(g35)
  ) {
    const slope = g1 - g0;
    const isLinear =
      Math.abs(g2 - (g0 + 2 * slope)) < 1e-8 &&
      Math.abs(gm1 - (g0 - slope)) < 1e-8 &&
      Math.abs(g35 - (g0 + 3.5 * slope)) < 1e-7;

    if (isLinear) {
      if (Math.abs(slope) < 1e-12) {
        if (Math.abs(g0) < 1e-10) {
          return {
            status: "infinite",
            message: "สมการเป็นจริงสำหรับทุกค่า x (คำตอบเป็นอนันต์)",
          };
        }
        return { status: "none", message: "ไม่มีคำตอบของสมการนี้" };
      }

      const root = normalizeRoot(-g0 / slope);
      const check = evalDiff(lhsExpr, rhsExpr, root, angleMode);
      if (Number.isFinite(check) && Math.abs(check) < 1e-6) {
        return {
          status: "solved",
          kind: "linear",
          roots: [
            {
              value: root,
              fraction: decimalToFraction(root),
            },
          ],
        };
      }
    }
  }

  // 2. General numerical scan for nonlinear real roots
  const samplePoints = [];
  for (let x = -1000; x < -50; x += 2) samplePoints.push(x);
  for (let x = -50; x <= 50; x += 0.25) samplePoints.push(x);
  for (let x = 52; x <= 1000; x += 2) samplePoints.push(x);

  const foundRoots = [];
  const addRoot = (candidate) => {
    const r = normalizeRoot(candidate);
    if (!Number.isFinite(r)) return;
    const residual = evalDiff(lhsExpr, rhsExpr, r, angleMode);
    if (!Number.isFinite(residual) || Math.abs(residual) > 1e-5) return;
    if (foundRoots.some((existing) => Math.abs(existing - r) < 1e-4)) return;
    foundRoots.push(r);
  };

  let prevX = samplePoints[0];
  let prevY = evalDiff(lhsExpr, rhsExpr, prevX, angleMode);

  for (let i = 1; i < samplePoints.length; i += 1) {
    const currX = samplePoints[i];
    const currY = evalDiff(lhsExpr, rhsExpr, currX, angleMode);

    if (Number.isFinite(currY) && Math.abs(currY) < 1e-10) {
      addRoot(currX);
    } else if (
      Number.isFinite(prevY) &&
      Number.isFinite(currY) &&
      prevY * currY < 0
    ) {
      // Guard against vertical asymptote jump (e.g. 1/x around 0)
      if (Math.abs(currY - prevY) < 1e6) {
        const root = bisectRoot(lhsExpr, rhsExpr, prevX, currX, angleMode);
        addRoot(root);
      }
    }

    prevX = currX;
    prevY = currY;
  }

  if (foundRoots.length === 0) {
    return {
      status: "none",
      message: "ไม่พบคำตอบที่เป็นจำนวนจริงในช่วง [-1,000, 1,000]",
    };
  }

  foundRoots.sort((a, b) => a - b);
  return {
    status: "solved",
    kind: "nonlinear",
    roots: foundRoots.slice(0, 8).map((val) => ({
      value: val,
      fraction: decimalToFraction(val),
    })),
  };
}

/**
 * Solve quadratic equation ax^2 + bx + c = 0 (with linear fallback when a = 0).
 */
export function solveQuadratic(aRaw, bRaw, cRaw) {
  const a = Number(aRaw);
  const b = Number(bRaw);
  const c = Number(cRaw);

  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) {
    return { status: "error", message: "กรุณากรอกค่าสัมประสิทธิ์ a, b, c เป็นตัวเลข" };
  }

  if (a === 0) {
    if (b === 0) {
      return c === 0
        ? { status: "infinite", message: "สมการเป็นจริงสำหรับทุกค่า x" }
        : { status: "none", message: "ไม่มีคำตอบ (0 = c)" };
    }
    const x = normalizeRoot(-c / b);
    return {
      status: "linear",
      roots: [{ value: x, fraction: decimalToFraction(x) }],
    };
  }

  const discriminant = Number((b * b - 4 * a * c).toPrecision(12));
  const vertexX = normalizeRoot(-b / (2 * a));
  const vertexY = normalizeRoot(a * vertexX * vertexX + b * vertexX + c);

  if (discriminant > 0) {
    const sqrtD = Math.sqrt(discriminant);
    const x1 = normalizeRoot((-b + sqrtD) / (2 * a));
    const x2 = normalizeRoot((-b - sqrtD) / (2 * a));
    return {
      status: "two-real",
      discriminant,
      vertex: { x: vertexX, y: vertexY },
      roots: [
        { value: x1, fraction: decimalToFraction(x1) },
        { value: x2, fraction: decimalToFraction(x2) },
      ],
    };
  }

  if (Math.abs(discriminant) < 1e-12) {
    const x = normalizeRoot(-b / (2 * a));
    return {
      status: "one-real",
      discriminant: 0,
      vertex: { x: vertexX, y: vertexY },
      roots: [{ value: x, fraction: decimalToFraction(x) }],
    };
  }

  const realPart = normalizeRoot(-b / (2 * a));
  const imagPart = normalizeRoot(Math.sqrt(-discriminant) / (2 * Math.abs(a)));
  return {
    status: "complex",
    discriminant,
    vertex: { x: vertexX, y: vertexY },
    complex: {
      real: realPart,
      imag: imagPart,
    },
  };
}
