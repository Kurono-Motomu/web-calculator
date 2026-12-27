const BINARY_OPERATORS = new Set(["+", "-", "*", "/", "^"]);
const CONSTANTS = {
  π: Math.PI,
  pi: Math.PI,
  e: Math.E,
};
const FUNCTIONS = new Set(["sqrt", "log", "ln", "sin", "cos", "tan", "abs"]);

function isValueEndToken(token) {
  return (
    token &&
    (token.type === "num" || token.type === "rparen")
  );
}

function isValueStartToken(token) {
  return (
    token &&
    (token.type === "num" || token.type === "lparen" || token.type === "func")
  );
}

/**
 * Tokenize a mathematical expression supporting +, -, *, /, ^, parentheses,
 * scientific numbers (e.g. 1e-3), constants (π, e), and math functions.
 */
function tokenize(rawExpr) {
  const normalizedExpr = String(rawExpr)
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/√\s*\(/g, "sqrt(")
    .replace(/√(?=[0-9πe(])/g, "sqrt(") // only if explicit, handled nicely below
    .trim();

  const rawTokens = [];
  let i = 0;

  while (i < normalizedExpr.length) {
    const ch = normalizedExpr[i];

    if (ch === " ") {
      i += 1;
      continue;
    }

    // Numbers (supports optional scientific exponent e.g. 1e-3, 2.5e+6)
    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let hasDigit = false;
      let dotCount = 0;

      while (i < normalizedExpr.length && /[0-9.]/.test(normalizedExpr[i])) {
        if (normalizedExpr[i] === ".") {
          dotCount += 1;
          if (dotCount > 1) return null;
        } else {
          hasDigit = true;
        }
        numStr += normalizedExpr[i];
        i += 1;
      }

      if (!hasDigit) return null;

      // Scientific notation e/E ONLY when followed by optional +/- and at least one digit
      if (
        i < normalizedExpr.length &&
        (normalizedExpr[i] === "e" || normalizedExpr[i] === "E")
      ) {
        let lookahead = i + 1;
        if (
          lookahead < normalizedExpr.length &&
          (normalizedExpr[lookahead] === "+" || normalizedExpr[lookahead] === "-")
        ) {
          lookahead += 1;
        }
        if (lookahead < normalizedExpr.length && /[0-9]/.test(normalizedExpr[lookahead])) {
          numStr += normalizedExpr[i];
          i += 1;
          if (normalizedExpr[i] === "+" || normalizedExpr[i] === "-") {
            numStr += normalizedExpr[i];
            i += 1;
          }
          while (i < normalizedExpr.length && /[0-9]/.test(normalizedExpr[i])) {
            numStr += normalizedExpr[i];
            i += 1;
          }
        }
      }

      const value = Number(numStr);
      if (!Number.isFinite(value)) return null;
      rawTokens.push({ type: "num", value });
      continue;
    }

    if (ch === "(") {
      rawTokens.push({ type: "lparen" });
      i += 1;
      continue;
    }

    if (ch === ")") {
      rawTokens.push({ type: "rparen" });
      i += 1;
      continue;
    }

    if (BINARY_OPERATORS.has(ch)) {
      rawTokens.push({ type: "op", value: ch });
      i += 1;
      continue;
    }

    if (ch === "π") {
      rawTokens.push({ type: "num", value: Math.PI });
      i += 1;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let ident = "";
      while (i < normalizedExpr.length && /[a-zA-Z]/.test(normalizedExpr[i])) {
        ident += normalizedExpr[i];
        i += 1;
      }
      const lower = ident.toLowerCase();
      if (FUNCTIONS.has(lower)) {
        rawTokens.push({ type: "func", value: lower });
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, lower)) {
        rawTokens.push({ type: "num", value: CONSTANTS[lower] });
        continue;
      }
      return null;
    }

    return null;
  }

  // Insert implicit multiplication (e.g. 2(3+4), 2π, (2)(3), 2sin(30))
  const tokens = [];
  for (let idx = 0; idx < rawTokens.length; idx += 1) {
    const curr = rawTokens[idx];
    const prev = tokens[tokens.length - 1];
    if (isValueEndToken(prev) && isValueStartToken(curr)) {
      tokens.push({ type: "op", value: "*" });
    }
    tokens.push(curr);
  }

  return tokens;
}

function applyMathFunction(name, arg, angleMode) {
  if (!Number.isFinite(arg)) return NaN;

  if (name === "sqrt") {
    return arg < 0 ? NaN : Math.sqrt(arg);
  }
  if (name === "log") {
    return arg <= 0 ? NaN : Math.log10(arg);
  }
  if (name === "ln") {
    return arg <= 0 ? NaN : Math.log(arg);
  }
  if (name === "abs") {
    return Math.abs(arg);
  }

  if (name === "sin" || name === "cos" || name === "tan") {
    if (angleMode === "DEG") {
      const mod180 = ((arg % 180) + 180) % 180;
      if (name === "sin" && mod180 === 0) return 0;
      if (name === "cos" && mod180 === 90) return 0;
      if (name === "tan") {
        if (mod180 === 90) return NaN;
        if (mod180 === 0) return 0;
      }
      const rad = (arg * Math.PI) / 180;
      return name === "sin" ? Math.sin(rad) : name === "cos" ? Math.cos(rad) : Math.tan(rad);
    }

    return name === "sin" ? Math.sin(arg) : name === "cos" ? Math.cos(arg) : Math.tan(arg);
  }

  return NaN;
}

/**
 * Recursive-descent parser:
 *   expr    := term (('+' | '-') term)*
 *   term    := unary (('*' | '/') unary)*
 *   unary   := ('+' | '-') unary | power
 *   power   := primary ('^' unary)?     (right-associative, supports 10^-3)
 *   primary := num | '(' expr ')' | func '(' expr ')'
 */
function parseAndEval(tokens, angleMode) {
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => {
    const t = tokens[pos];
    pos += 1;
    return t;
  };

  function parseExpression() {
    let left = parseTerm();
    if (!Number.isFinite(left)) return NaN;

    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      if (!Number.isFinite(right)) return NaN;
      left = op === "+" ? left + right : left - right;
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    if (!Number.isFinite(left)) return NaN;

    while (peek()?.type === "op" && (peek().value === "*" || peek().value === "/")) {
      const op = consume().value;
      const right = parseUnary();
      if (!Number.isFinite(right)) return NaN;
      if (op === "/" && right === 0) return NaN;
      left = op === "*" ? left * right : left / right;
    }
    return left;
  }

  function parseUnary() {
    if (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const sign = consume().value;
      const val = parseUnary();
      if (!Number.isFinite(val)) return NaN;
      return sign === "-" ? -val : val;
    }
    return parsePower();
  }

  function parsePower() {
    const base = parsePrimary();
    if (!Number.isFinite(base)) return NaN;

    if (peek()?.type === "op" && peek().value === "^") {
      consume();
      const exponent = parseUnary();
      if (!Number.isFinite(exponent)) return NaN;
      const powered = Math.pow(base, exponent);
      return Number.isFinite(powered) ? powered : NaN;
    }
    return base;
  }

  function parsePrimary() {
    const t = peek();
    if (!t) return NaN;

    if (t.type === "num") {
      consume();
      return t.value;
    }

    if (t.type === "lparen") {
      consume();
      const inside = parseExpression();
      if (!Number.isFinite(inside) || peek()?.type !== "rparen") return NaN;
      consume();
      return inside;
    }

    if (t.type === "func") {
      const fnName = consume().value;
      if (peek()?.type !== "lparen") return NaN;
      consume();
      const arg = parseExpression();
      if (!Number.isFinite(arg) || peek()?.type !== "rparen") return NaN;
      consume();
      return applyMathFunction(fnName, arg, angleMode);
    }

    return NaN;
  }

  const value = parseExpression();
  if (pos !== tokens.length || !Number.isFinite(value)) {
    return NaN;
  }
  return value;
}

/**
 * Evaluate a display arithmetic/scientific expression safely without eval/new Function.
 * Returns empty string for empty input, or "Error" for malformed expressions.
 */
export function evaluateExpression(expr, { angleMode = "DEG" } = {}) {
  if (!expr || !String(expr).trim()) return "";

  let openCount = 0;
  let closeCount = 0;
  for (const ch of String(expr)) {
    if (ch === "(") openCount += 1;
    else if (ch === ")") closeCount += 1;
  }

  let prepared = String(expr);
  if (openCount > closeCount) {
    prepared += ")".repeat(openCount - closeCount);
  }

  const tokens = tokenize(prepared);
  if (!tokens || tokens.length === 0) return "Error";

  const total = parseAndEval(tokens, angleMode);
  if (!Number.isFinite(total)) return "Error";

  const normalized = Object.is(total, -0) ? 0 : Number(total.toPrecision(12));
  return String(Object.is(normalized, -0) ? 0 : normalized);
}

/**
 * Compute a silent live preview while typing before pressing "=".
 * Returns empty string for plain single numbers or incomplete/invalid expressions.
 */
export function getLivePreview(expr, { angleMode = "DEG" } = {}) {
  if (!expr || !String(expr).trim()) return "";

  const trimmed = String(expr).trim();
  const bodyWithoutLeadingSign = trimmed.replace(/^[+\-]/, "");
  const hasOperationOrSymbol = /[+\-×÷*/^()πa-zA-Z]/.test(bodyWithoutLeadingSign);
  if (!hasOperationOrSymbol) return "";

  const evaluated = evaluateExpression(trimmed, { angleMode });
  if (!evaluated || evaluated === "Error") return "";
  return evaluated;
}

/**
 * Apply retail-friendly percentage behavior:
 * - "1000+7"  -> "1000+70"   (7% of 1000)
 * - "1000-15" -> "1000-150"  (15% of 1000)
 * - "1000×7"  -> "1000×0.07" (simple percentage multiplier)
 * - "7"       -> "0.07"
 */
export function applySmartPercentage(expr, { angleMode = "DEG" } = {}) {
  if (!expr) return expr;
  const str = String(expr);
  const match = str.match(/^(.*?)([+\-×÷^])?([0-9]+(?:\.[0-9]+)?|\.[0-9]+)$/);
  if (!match) return str;

  const [, prefix, op, lastNumStr] = match;
  const lastNum = Number(lastNumStr);
  if (!Number.isFinite(lastNum)) return str;

  let pctVal;
  if ((op === "+" || op === "-") && prefix && prefix.trim() !== "") {
    const baseEval = evaluateExpression(prefix, { angleMode });
    if (baseEval && baseEval !== "Error") {
      const baseNum = Number(baseEval);
      if (Number.isFinite(baseNum)) {
        pctVal = (Math.abs(baseNum) * lastNum) / 100;
      }
    }
  }

  if (pctVal === undefined) {
    pctVal = lastNum / 100;
  }

  if (!Number.isFinite(pctVal)) return str;
  const normalized = Object.is(pctVal, -0) ? 0 : Number(pctVal.toPrecision(12));
  const formattedPct = String(Object.is(normalized, -0) ? 0 : normalized);
  return `${prefix || ""}${op || ""}${formattedPct}`;
}

/**
 * Extract and sum numeric values from note text intelligently:
 * - Ignores bracketed timestamps like [27 ธ.ค. 2569 21:30] and HH:MM clock times
 * - Skips summary lines starting with "รวมยอด"
 * - On lines containing "= <number>", uses only the result after "=" so
 *   equations like "11,000 × 9 = 99,000" contribute 99,000 instead of all operands
 */
export function sumNumbersInNoteText(text) {
  if (!text || !String(text).trim()) {
    return { count: 0, values: [], total: 0, formattedTotal: "0", plainTotal: "0" };
  }

  const lines = String(text).split(/\r?\n/);
  const values = [];
  const numPattern = /(?<![0-9.,])(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/g;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    if (/^(รวมยอด|SUM\b)/i.test(trimmed)) continue;

    // Strip bracketed timestamps [...], parenthetical rate/fee notes (...), and HH:MM clock strings
    const cleanedLine = trimmed
      .replace(/\[[^\]]*\]/g, " ")
      .replace(/\([^)]*\)/g, " ")
      .replace(/\b\d{1,2}:\d{2}(?::\d{2})?\b/g, " ");

    // If line has "= <number>", extract only the value right after the last "="
    const eqIndex = cleanedLine.lastIndexOf("=");
    if (eqIndex >= 0) {
      const afterEq = cleanedLine.slice(eqIndex + 1);
      const eqMatch = afterEq.match(
        /^\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)/,
      );
      if (eqMatch) {
        const n = Number(eqMatch[1].replace(/,/g, ""));
        if (Number.isFinite(n)) {
          values.push(n);
          continue;
        }
      }
    }

    let match;
    numPattern.lastIndex = 0;
    while ((match = numPattern.exec(cleanedLine)) !== null) {
      const n = Number(match[1].replace(/,/g, ""));
      if (Number.isFinite(n)) {
        values.push(n);
      }
    }
  }

  const rawTotal = values.reduce((acc, v) => acc + v, 0);
  const total = Object.is(rawTotal, -0) ? 0 : Number(rawTotal.toPrecision(12));
  const cleanTotal = Object.is(total, -0) ? 0 : total;

  return {
    count: values.length,
    values,
    total: cleanTotal,
    formattedTotal: formatDisplayNumber(cleanTotal, 10),
    plainTotal: formatPlainNumber(cleanTotal, 10),
  };
}

/**
 * Format numeric values cleanly with thousand separators for display.
 * Switches to scientific format for extreme magnitudes (< 1e-9 or >= 1e15).
 */
export function formatDisplayNumber(value, maxDecimals = 10) {
  if (value === "" || value === null || value === undefined) return "";
  if (value === "Error") return "Error";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);

  const normalized = Object.is(num, -0) ? 0 : num;
  if (normalized === 0) return "0";

  const abs = Math.abs(normalized);
  if (abs < 1e-9 || abs >= 1e15) {
    return normalized.toExponential(6).replace(/\.?0+e/, "e");
  }

  const minSignificantDigits = abs < Math.pow(10, -maxDecimals) ? 10 : maxDecimals;
  return new Intl.NumberFormat("th-TH", {
    maximumFractionDigits: Math.max(maxDecimals, minSignificantDigits),
  }).format(normalized);
}

/**
 * Format numeric values without thousand separators (plain number for copying).
 */
export function formatPlainNumber(value, maxDecimals = 10) {
  if (value === "" || value === null || value === undefined) return "";
  if (value === "Error") return "Error";
  const num = Number(value);
  if (!Number.isFinite(num)) return String(value);

  const normalized = Object.is(num, -0) ? 0 : num;
  if (normalized === 0) return "0";

  const abs = Math.abs(normalized);
  if (abs < 1e-9 || abs >= 1e15) {
    return String(Number(normalized.toPrecision(12)));
  }

  const minSignificantDigits = abs < Math.pow(10, -maxDecimals) ? 10 : maxDecimals;
  return new Intl.NumberFormat("en-US", {
    useGrouping: false,
    maximumFractionDigits: Math.max(maxDecimals, minSignificantDigits),
  }).format(normalized);
}

/**
 * Format a partial or complete decimal string with thousand separators while
 * preserving trailing decimal point and trailing fractional zeros during typing.
 */
export function formatDecimalInputString(numStr) {
  if (numStr === "" || numStr === null || numStr === undefined) return "";
  const str = String(numStr);
  const sign = str.startsWith("-") ? "-" : "";
  const unsigned = sign ? str.slice(1) : str;

  const dotIndex = unsigned.indexOf(".");
  const intPart = dotIndex >= 0 ? unsigned.slice(0, dotIndex) : unsigned;
  const decPart = dotIndex >= 0 ? unsigned.slice(dotIndex + 1) : "";

  const formattedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return dotIndex >= 0
    ? `${sign}${formattedInt}.${decPart}`
    : `${sign}${formattedInt}`;
}

/**
 * Format an arithmetic/scientific expression string so every number has thousand
 * commas (e.g., "11000×9" -> "11,000 × 9", "10^-3" -> "10^-3") while preserving
 * decimal typing and scientific functions.
 */
export function formatExpressionDisplay(expr) {
  if (!expr) return "";
  const str = String(expr);
  let out = "";
  let i = 0;
  let expectUnary = true;

  while (i < str.length) {
    const ch = str[i];
    if (ch === " ") {
      i += 1;
      continue;
    }

    const isUnaryMinus = ch === "-" && expectUnary;
    if (isUnaryMinus || /[0-9.]/.test(ch)) {
      let numToken = "";
      if (isUnaryMinus) {
        numToken += "-";
        i += 1;
      }
      while (i < str.length && /[0-9.]/.test(str[i])) {
        numToken += str[i];
        i += 1;
      }

      // Preserve scientific notation tokens (e.g. 1e-3) without splitting commas
      if (i < str.length && (str[i] === "e" || str[i] === "E")) {
        let lookahead = i + 1;
        if (lookahead < str.length && (str[lookahead] === "+" || str[lookahead] === "-")) {
          lookahead += 1;
        }
        if (lookahead < str.length && /[0-9]/.test(str[lookahead])) {
          let sciSuffix = str[i];
          i += 1;
          if (str[i] === "+" || str[i] === "-") {
            sciSuffix += str[i];
            i += 1;
          }
          while (i < str.length && /[0-9]/.test(str[i])) {
            sciSuffix += str[i];
            i += 1;
          }
          out += `${formatDecimalInputString(numToken)}${sciSuffix}`;
          expectUnary = false;
          continue;
        }
      }

      out += formatDecimalInputString(numToken);
      expectUnary = false;
      continue;
    }

    if (ch === "^") {
      out += "^";
      expectUnary = true;
      i += 1;
      continue;
    }

    if (ch === "(") {
      out += "(";
      expectUnary = true;
      i += 1;
      continue;
    }

    if (ch === ")") {
      out += ")";
      expectUnary = false;
      i += 1;
      continue;
    }

    if (["+", "-", "×", "÷", "*", "/"].includes(ch)) {
      const displayOp = ch === "*" ? "×" : ch === "/" ? "÷" : ch;
      out += ` ${displayOp} `;
      expectUnary = true;
      i += 1;
      continue;
    }

    if (/[a-zA-Z]/.test(ch)) {
      let word = "";
      while (i < str.length && /[a-zA-Z]/.test(str[i])) {
        word += str[i];
        i += 1;
      }
      out += word;
      expectUnary = false;
      continue;
    }

    out += ch;
    expectUnary = false;
    i += 1;
  }

  return out.trim();
}
