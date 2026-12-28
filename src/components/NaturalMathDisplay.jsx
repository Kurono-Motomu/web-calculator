import React from "react";

function pathsEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i].nodeIndex !== b[i].nodeIndex || a[i].slot !== b[i].slot) {
      return false;
    }
  }
  return true;
}

function MathSequence({ nodes, path, cursor, onSelectCursor, placeholder }) {
  const isActiveList = pathsEqual(path, cursor.path);

  const renderCaret = (idx) =>
    isActiveList && cursor.index === idx ? (
      <span className="math-caret" aria-hidden="true" />
    ) : null;

  if (nodes.length === 0) {
    return (
      <span
        className={`math-slot-empty ${isActiveList ? "is-active-slot" : ""}`}
        onClick={(e) => {
          e.stopPropagation();
          onSelectCursor({ path, index: 0 });
        }}
      >
        {renderCaret(0)}
        {!isActiveList && <span className="math-slot-box">{placeholder || "□"}</span>}
      </span>
    );
  }

  return (
    <span className="math-sequence">
      {renderCaret(0)}
      {nodes.map((node, idx) => {
        if (node.type === "frac") {
          const numPath = [...path, { nodeIndex: idx, slot: "num" }];
          const denPath = [...path, { nodeIndex: idx, slot: "den" }];
          const numActive = pathsEqual(numPath, cursor.path);
          const denActive = pathsEqual(denPath, cursor.path);

          return (
            <React.Fragment key={node.id}>
              <span className="math-frac">
                <span
                  className={`math-frac-num ${numActive ? "is-focused-slot" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCursor({ path: numPath, index: node.num.length });
                  }}
                >
                  <MathSequence
                    nodes={node.num}
                    path={numPath}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    placeholder="□"
                  />
                </span>
                <span className="math-frac-bar" aria-hidden="true" />
                <span
                  className={`math-frac-den ${denActive ? "is-focused-slot" : ""}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectCursor({ path: denPath, index: node.den.length });
                  }}
                >
                  <MathSequence
                    nodes={node.den}
                    path={denPath}
                    cursor={cursor}
                    onSelectCursor={onSelectCursor}
                    placeholder="□"
                  />
                </span>
              </span>
              {renderCaret(idx + 1)}
            </React.Fragment>
          );
        }

        const isOp = ["+", "-", "×", "÷"].includes(node.value);
        const isVar = node.value === "x" || node.value === "X";

        return (
          <React.Fragment key={`${idx}-${node.value}`}>
            <span
              className={`math-token ${isOp ? "is-op" : ""} ${isVar ? "is-var" : ""}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectCursor({ path, index: idx + 1 });
              }}
            >
              {node.value}
            </span>
            {renderCaret(idx + 1)}
          </React.Fragment>
        );
      })}
    </span>
  );
}

export default function NaturalMathDisplay({
  doc,
  onSelectCursor,
  placeholder = "0",
}) {
  return (
    <div
      className="natural-math-display"
      onClick={() => onSelectCursor({ path: [], index: doc.nodes.length })}
      role="textbox"
      aria-label="หน้าจอพิมพ์สมการและเศษส่วน"
    >
      {doc.nodes.length === 0 ? (
        <span className="math-empty-root">
          <span className="math-caret" aria-hidden="true" />
          <span className="math-placeholder">{placeholder}</span>
        </span>
      ) : (
        <MathSequence
          nodes={doc.nodes}
          path={[]}
          cursor={doc.cursor}
          onSelectCursor={onSelectCursor}
        />
      )}
    </div>
  );
}
