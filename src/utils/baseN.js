export const SUPPORTED_BASES = [
  { base: 10, id: "DEC", label: "DEC (ฐาน 10)" },
  { base: 2, id: "BIN", label: "BIN (ฐาน 2)" },
  { base: 8, id: "OCT", label: "OCT (ฐาน 8)" },
  { base: 16, id: "HEX", label: "HEX (ฐาน 16)" },
];

const BASE_REGEX = {
  2: /^-?[01]+$/,
  8: /^-?[0-7]+$/,
  10: /^-?[0-9]+$/,
  16: /^-?[0-9a-fA-F]+$/,
};

/**
 * Parse a string in base 2, 8, 10, or 16 into a BigInt without 53-bit float precision loss.
 */
export function parseBaseValue(str, base) {
  if (str === "" || str === null || str === undefined) return null;
  const cleaned = String(str).replace(/[\s,_]/g, "").trim();
  if (!cleaned) return null;

  const pattern = BASE_REGEX[base];
  if (!pattern || !pattern.test(cleaned)) return null;

  const isNeg = cleaned.startsWith("-");
  const digits = isNeg ? cleaned.slice(1) : cleaned;

  let value;
  if (base === 10) {
    value = BigInt(digits);
  } else if (base === 16) {
    value = BigInt(`0x${digits}`);
  } else if (base === 8) {
    value = BigInt(`0o${digits}`);
  } else if (base === 2) {
    value = BigInt(`0b${digits}`);
  } else {
    return null;
  }

  return isNeg ? -value : value;
}

/**
 * Format a BigInt value into base 2, 8, 10, or 16 with optional human-readable grouping.
 */
export function formatBaseValue(bigVal, base, { grouped = true } = {}) {
  if (typeof bigVal !== "bigint") return "";
  const isNeg = bigVal < 0n;
  const absVal = isNeg ? -bigVal : bigVal;
  const raw = absVal.toString(base).toUpperCase();

  if (!grouped) {
    return isNeg ? `-${raw}` : raw;
  }

  let formatted = raw;
  if (base === 10) {
    formatted = raw.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  } else if (base === 2 || base === 16) {
    formatted = raw.replace(/\B(?=(.{4})+(?!.))/g, " ");
  } else if (base === 8) {
    formatted = raw.replace(/\B(?=(.{3})+(?!.))/g, " ");
  }

  return isNeg ? `-${formatted}` : formatted;
}

/**
 * Perform integer & bitwise operations in Base-N using BigInt.
 */
export function computeBaseOperation(lhs, op, rhs = 0n, { bitWidth = 32 } = {}) {
  if (typeof lhs !== "bigint") return null;

  if (op === "NOT") {
    if (bitWidth > 0) {
      const mask = (1n << BigInt(bitWidth)) - 1n;
      return ~lhs & mask;
    }
    return ~lhs;
  }

  if (typeof rhs !== "bigint") return null;

  switch (op) {
    case "+":
      return lhs + rhs;
    case "-":
      return lhs - rhs;
    case "×":
      return lhs * rhs;
    case "÷":
      if (rhs === 0n) return null;
      return lhs / rhs;
    case "AND":
      return lhs & rhs;
    case "OR":
      return lhs | rhs;
    case "XOR":
      return lhs ^ rhs;
    case "<<": {
      if (rhs < 0n || rhs > 256n) return null;
      return lhs << rhs;
    }
    case ">>": {
      if (rhs < 0n || rhs > 256n) return null;
      return lhs >> rhs;
    }
    default:
      return null;
  }
}

export function isDigitAllowedInBase(digit, base) {
  const upper = String(digit).toUpperCase();
  const alphabet = "0123456789ABCDEF".slice(0, base);
  return alphabet.includes(upper);
}
