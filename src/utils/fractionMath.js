import { evaluateExpression, formatDecimalInputString } from "./calculator.js";

let nextNodeId = 1;
function makeFracId() {
  nextNodeId += 1;
  return `frac_${Date.now().toString(36)}_${nextNodeId}`;
}

export function createEmptyDoc() {
  return {
    nodes: [],
    cursor: { path: [], index: 0 },
  };
}

export function cloneNodes(nodes) {
  return nodes.map((node) => {
    if (node.type === "frac") {
      return {
        type: "frac",
        id: node.id,
        num: cloneNodes(node.num),
        den: cloneNodes(node.den),
      };
    }
    return { ...node };
  });
}

/**
 * Retrieve the node array referenced by `path`.
 */
export function getListAtPath(rootNodes, path) {
  let list = rootNodes;
  for (const step of path) {
    const node = list[step.nodeIndex];
    if (!node || node.type !== "frac") return null;
    list = step.slot === "num" ? node.num : node.den;
  }
  return list;
}

/**
 * Convert a plain math expression string (without fractions) into an AST doc.
 */
export function stringToDoc(str) {
  if (!str) return createEmptyDoc();
  const s = String(str);
  const nodes = [];
  let i = 0;

  while (i < s.length) {
    const fnMatch = s.slice(i).match(/^(sqrt\(|√\(|sin\(|cos\(|tan\(|log\(|ln\()/);
    if (fnMatch) {
      nodes.push({ type: "token", value: fnMatch[0] === "sqrt(" ? "√(" : fnMatch[0] });
      i += fnMatch[0].length;
      continue;
    }
    if (s[i] !== " ") {
      nodes.push({ type: "token", value: s[i] });
    }
    i += 1;
  }

  return {
    nodes,
    cursor: { path: [], index: nodes.length },
  };
}

/**
 * Insert a token (digit, operator, function, variable "x") at the current cursor.
 */
export function insertTokenAtCursor(doc, value) {
  const nodes = cloneNodes(doc.nodes);
  const path = [...doc.cursor.path];
  const list = getListAtPath(nodes, path);
  if (!list) return doc;

  const index = Math.max(0, Math.min(doc.cursor.index, list.length));
  list.splice(index, 0, { type: "token", value });
  return {
    nodes,
    cursor: { path, index: index + 1 },
  };
}

/**
 * Insert a stacked 2D fraction at the current cursor.
 * If immediately preceded by a contiguous number/variable term (e.g. "4x" or "15"),
 * lifts that term into the numerator and moves cursor straight into the denominator;
 * otherwise inserts an empty fraction with cursor inside the numerator.
 */
export function insertFractionAtCursor(doc) {
  const nodes = cloneNodes(doc.nodes);
  const path = [...doc.cursor.path];
  const list = getListAtPath(nodes, path);
  if (!list) return doc;

  const index = Math.max(0, Math.min(doc.cursor.index, list.length));

  // Collect immediately preceding contiguous term (digits, '.', 'x', 'π', 'e')
  let liftStart = index;
  while (liftStart > 0) {
    const prev = list[liftStart - 1];
    if (prev.type === "token" && /^[0-9.xXπe]$/.test(prev.value)) {
      liftStart -= 1;
    } else {
      break;
    }
  }

  const lifted = liftStart < index ? list.splice(liftStart, index - liftStart) : [];
  const fracNode = {
    type: "frac",
    id: makeFracId(),
    num: lifted,
    den: [],
  };

  list.splice(liftStart, 0, fracNode);
  const targetSlot = lifted.length > 0 ? "den" : "num";
  return {
    nodes,
    cursor: {
      path: [...path, { nodeIndex: liftStart, slot: targetSlot }],
      index: 0,
    },
  };
}

/**
 * Move cursor left, right, up, or down across root and fraction slots.
 */
export function moveCursor(doc, direction) {
  const { nodes, cursor } = doc;
  const path = [...cursor.path];
  const list = getListAtPath(nodes, path);
  if (!list) return doc;

  const index = Math.max(0, Math.min(cursor.index, list.length));

  if (direction === "up") {
    for (let d = path.length - 1; d >= 0; d -= 1) {
      if (path[d].slot === "den") {
        const nextPath = path.slice(0, d + 1);
        nextPath[d] = { ...nextPath[d], slot: "num" };
        const numList = getListAtPath(nodes, nextPath) || [];
        return {
          nodes,
          cursor: { path: nextPath, index: numList.length },
        };
      }
    }
    return doc;
  }

  if (direction === "down") {
    for (let d = path.length - 1; d >= 0; d -= 1) {
      if (path[d].slot === "num") {
        const nextPath = path.slice(0, d + 1);
        nextPath[d] = { ...nextPath[d], slot: "den" };
        const denList = getListAtPath(nodes, nextPath) || [];
        return {
          nodes,
          cursor: { path: nextPath, index: denList.length },
        };
      }
    }
    return doc;
  }

  if (direction === "left") {
    if (index > 0) {
      const prevNode = list[index - 1];
      if (prevNode.type === "frac") {
        return {
          nodes,
          cursor: {
            path: [...path, { nodeIndex: index - 1, slot: "den" }],
            index: prevNode.den.length,
          },
        };
      }
      return { nodes, cursor: { path, index: index - 1 } };
    }

    if (path.length > 0) {
      const lastStep = path[path.length - 1];
      const parentPath = path.slice(0, -1);
      if (lastStep.slot === "den") {
        const numPath = [...parentPath, { nodeIndex: lastStep.nodeIndex, slot: "num" }];
        const numList = getListAtPath(nodes, numPath) || [];
        return { nodes, cursor: { path: numPath, index: numList.length } };
      }
      return { nodes, cursor: { path: parentPath, index: lastStep.nodeIndex } };
    }

    return doc;
  }

  if (direction === "right") {
    if (index < list.length) {
      const nextNode = list[index];
      if (nextNode.type === "frac") {
        return {
          nodes,
          cursor: {
            path: [...path, { nodeIndex: index, slot: "num" }],
            index: 0,
          },
        };
      }
      return { nodes, cursor: { path, index: index + 1 } };
    }

    if (path.length > 0) {
      const lastStep = path[path.length - 1];
      const parentPath = path.slice(0, -1);
      if (lastStep.slot === "num") {
        const denPath = [...parentPath, { nodeIndex: lastStep.nodeIndex, slot: "den" }];
        return { nodes, cursor: { path: denPath, index: 0 } };
      }
      return { nodes, cursor: { path: parentPath, index: lastStep.nodeIndex + 1 } };
    }

    return doc;
  }

  return doc;
}

/**
 * Delete the token or fraction immediately before the cursor cleanly.
 */
export function deleteBeforeCursor(doc) {
  const nodes = cloneNodes(doc.nodes);
  const path = [...doc.cursor.path];
  const list = getListAtPath(nodes, path);
  if (!list) return doc;

  const index = Math.max(0, Math.min(doc.cursor.index, list.length));

  if (index > 0) {
    const prevNode = list[index - 1];
    if (prevNode.type === "frac") {
      if (prevNode.num.length === 0 && prevNode.den.length === 0) {
        list.splice(index - 1, 1);
        return { nodes, cursor: { path, index: index - 1 } };
      }
      // Step into denominator end so user can delete inside without losing whole fraction
      return {
        nodes,
        cursor: {
          path: [...path, { nodeIndex: index - 1, slot: "den" }],
          index: prevNode.den.length,
        },
      };
    }

    list.splice(index - 1, 1);
    return { nodes, cursor: { path, index: index - 1 } };
  }

  // index === 0 inside a fraction slot
  if (path.length > 0) {
    const lastStep = path[path.length - 1];
    const parentPath = path.slice(0, -1);
    const parentList = getListAtPath(nodes, parentPath);
    if (!parentList) return doc;

    const fracNode = parentList[lastStep.nodeIndex];
    if (!fracNode || fracNode.type !== "frac") return doc;

    if (lastStep.slot === "den" && fracNode.den.length === 0) {
      // Unwrap numerator back into parent
      const lifted = fracNode.num;
      parentList.splice(lastStep.nodeIndex, 1, ...lifted);
      return {
        nodes,
        cursor: { path: parentPath, index: lastStep.nodeIndex + lifted.length },
      };
    }

    if (lastStep.slot === "num" && fracNode.num.length === 0 && fracNode.den.length === 0) {
      parentList.splice(lastStep.nodeIndex, 1);
      return {
        nodes,
        cursor: { path: parentPath, index: lastStep.nodeIndex },
      };
    }

    if (lastStep.slot === "den") {
      return {
        nodes,
        cursor: {
          path: [...parentPath, { nodeIndex: lastStep.nodeIndex, slot: "num" }],
          index: fracNode.num.length,
        },
      };
    }
  }

  return doc;
}

/**
 * Convert AST nodes into an evaluable mathematical expression string.
 * Returns null if any fraction has an empty numerator or denominator.
 */
export function astToExpression(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return "";
  let out = "";

  for (const node of nodes) {
    if (node.type === "token") {
      out += node.value;
    } else if (node.type === "frac") {
      const numStr = astToExpression(node.num);
      const denStr = astToExpression(node.den);
      if (numStr === null || denStr === null || !numStr.trim() || !denStr.trim()) {
        return null;
      }
      out += `((${numStr})÷(${denStr}))`;
    }
  }
  return out;
}

/**
 * Convert AST nodes into a readable single-line representation for History & Notes
 * (e.g., "(4x - 9)/8" or "2 + (15 + 5)/8").
 */
export function astToReadableString(nodes) {
  if (!Array.isArray(nodes) || nodes.length === 0) return "";
  let out = "";

  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    if (node.type === "token") {
      const v = node.value;
      if (["+", "-", "×", "÷"].includes(v)) {
        out += ` ${v} `;
      } else {
        out += v;
      }
    } else if (node.type === "frac") {
      const numStr = astToReadableString(node.num) || "?";
      const denStr = astToReadableString(node.den) || "?";
      const wrapNum = numStr.includes(" ") ? `(${numStr})` : numStr;
      const wrapDen = denStr.includes(" ") ? `(${denStr})` : denStr;
      out += `${wrapNum}/${wrapDen}`;
    }
  }

  return out.replace(/\s+/g, " ").trim();
}

export function docHasFraction(nodes) {
  return (nodes || []).some(
    (n) => n.type === "frac" && (true || docHasFraction(n.num) || docHasFraction(n.den)),
  );
}

/**
 * Evaluate a 2D AST document cleanly via evaluateExpression.
 */
export function evaluateAstDoc(doc, { angleMode = "DEG" } = {}) {
  const expr = astToExpression(doc.nodes);
  if (expr === null) return "Error";
  if (!expr.trim()) return "";
  return evaluateExpression(expr, { angleMode });
}

/**
 * Convert a finite decimal number to a clean reduced fraction string (e.g. 1.375 -> "11/8")
 * using continued fractions when an exact match exists within tolerance and maxDen.
 */
export function decimalToFraction(value, { maxDenominator = 10000, tolerance = 1e-10 } = {}) {
  const num = Number(value);
  if (!Number.isFinite(num) || Number.isInteger(num)) return null;

  const sign = num < 0 ? -1 : 1;
  const x = Math.abs(num);

  let h1 = 1;
  let h2 = 0;
  let k1 = 0;
  let k2 = 1;
  let b = x;

  for (let iter = 0; iter < 32; iter += 1) {
    const a = Math.floor(b);
    const h = a * h1 + h2;
    const k = a * k1 + k2;

    if (k > maxDenominator) break;

    h2 = h1;
    h1 = h;
    k2 = k1;
    k1 = k;

    if (Math.abs(x - h1 / k1) <= tolerance * Math.max(1, x)) {
      if (k1 === 1) return null;
      return {
        numerator: sign * h1,
        denominator: k1,
        text: `${sign * h1}/${k1}`,
      };
    }

    const rem = b - a;
    if (rem < 1e-12) break;
    b = 1 / rem;
  }

  return null;
}

/**
 * Format contiguous digit sequences inside a node list with thousand commas for visual rendering.
 */
export function formatNodeRunForDisplay(nodes) {
  const segments = [];
  let i = 0;
  while (i < nodes.length) {
    const node = nodes[i];
    if (node.type === "token" && /[0-9.]/.test(node.value)) {
      const startIndex = i;
      let raw = "";
      while (i < nodes.length && nodes[i].type === "token" && /[0-9.]/.test(nodes[i].value)) {
        raw += nodes[i].value;
        i += 1;
      }
      segments.push({
        type: "number-run",
        startIndex,
        endIndex: i,
        raw,
        formatted: formatDecimalInputString(raw),
      });
    } else {
      segments.push({ type: "single", index: i, node });
      i += 1;
    }
  }
  return segments;
}
