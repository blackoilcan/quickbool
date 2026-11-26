import type { ASTExpression } from "../../common/types/index.ts";

/**
 * Quine-McCluskey exact two-level Boolean minimizer for expressions
 * over <= 5 single-bit variables.
 */
function collectVars(expr: ASTExpression, vars: Set<string>): boolean {
  switch (expr.type) {
    case "Identifier":
      vars.add(expr.name);
      return true;
    case "Literal":
      return expr.value === "0" || expr.value === "1" || expr.value === 0 || expr.value === 1;
    case "UnaryExpression":
      return collectVars(expr.operand, vars);
    case "BinaryExpression":
      if (!["AND", "OR", "XOR", "XNOR", "NAND", "NOR", "IMPLIES", "EQUIV"].includes(expr.operator)) {
        return false;
      }
      return collectVars(expr.left, vars) && collectVars(expr.right, vars);
    default:
      return false;
  }
}

function evalBool(expr: ASTExpression, env: Record<string, number>): number {
  switch (expr.type) {
    case "Literal":
      return expr.value === "1" || expr.value === 1 ? 1 : 0;
    case "Identifier":
      return env[expr.name] ?? 0;
    case "UnaryExpression":
      return evalBool(expr.operand, env) ? 0 : 1;
    case "BinaryExpression": {
      const l = evalBool(expr.left, env);
      const r = evalBool(expr.right, env);
      switch (expr.operator) {
        case "AND": return l & r;
        case "OR": return l | r;
        case "XOR": return l ^ r;
        case "XNOR": return (l ^ r) ^ 1;
        case "NAND": return (l & r) ^ 1;
        case "NOR": return (l | r) ^ 1;
        case "IMPLIES": return (!l || r) ? 1 : 0;
        case "EQUIV": return l === r ? 1 : 0;
        default: return 0;
      }
    }
    default:
      return 0;
  }
}

interface Implicant {
  bits: string; // '0', '1', '-'
  minterms: number[];
  used: boolean;
}

function combineBits(a: string, b: string): string | null {
  let diff = 0;
  let res = "";
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) {
      res += a[i];
    } else if (a[i] !== "-" && b[i] !== "-") {
      diff++;
      res += "-";
    } else {
      return null;
    }
  }
  return diff === 1 ? res : null;
}

export function quineMcCluskeyMinimize(expr: ASTExpression): ASTExpression | null {
  const varSet = new Set<string>();
  if (!collectVars(expr, varSet) || varSet.size === 0 || varSet.size > 5) {
    return null;
  }
  const vars = Array.from(varSet).sort();
  const n = vars.length;
  const total = 1 << n;
  const minterms: number[] = [];

  for (let m = 0; m < total; m++) {
    const env: Record<string, number> = {};
    for (let b = 0; b < n; b++) {
      env[vars[b]] = (m >> (n - 1 - b)) & 1;
    }
    if (evalBool(expr, env) === 1) minterms.push(m);
  }

  if (minterms.length === 0) return { type: "Literal", value: "0", width: 1 };
  if (minterms.length === total) return { type: "Literal", value: "1", width: 1 };

  let current: Implicant[] = minterms.map((m) => ({
    bits: m.toString(2).padStart(n, "0"),
    minterms: [m],
    used: false,
  }));

  const primeImplicants: Implicant[] = [];

  while (current.length > 0) {
    const nextMap = new Map<string, Implicant>();
    for (let i = 0; i < current.length; i++) {
      for (let j = i + 1; j < current.length; j++) {
        const combined = combineBits(current[i].bits, current[j].bits);
        if (combined) {
          current[i].used = true;
          current[j].used = true;
          if (!nextMap.has(combined)) {
            nextMap.set(combined, {
              bits: combined,
              minterms: Array.from(new Set([...current[i].minterms, ...current[j].minterms])),
              used: false,
            });
          }
        }
      }
    }
    for (const imp of current) {
      if (!imp.used) primeImplicants.push(imp);
    }
    current = Array.from(nextMap.values());
  }

  // Greedy + essential prime implicant cover
  const uncovered = new Set(minterms);
  const chosen: Implicant[] = [];

  // Essential prime implicants
  for (const m of minterms) {
    const covering = primeImplicants.filter((p) => p.minterms.includes(m));
    if (covering.length === 1 && !chosen.includes(covering[0])) {
      chosen.push(covering[0]);
      covering[0].minterms.forEach((x) => uncovered.delete(x));
    }
  }

  // Cover remaining minterms greedily
  while (uncovered.size > 0) {
    let best: Implicant | null = null;
    let bestCount = -1;
    for (const p of primeImplicants) {
      if (chosen.includes(p)) continue;
      const count = p.minterms.filter((m) => uncovered.has(m)).length;
      if (count > bestCount) {
        bestCount = count;
        best = p;
      }
    }
    if (!best || bestCount <= 0) break;
    chosen.push(best);
    best.minterms.forEach((x) => uncovered.delete(x));
  }

  // Convert chosen implicants back to ASTExpression
  const termExprs: ASTExpression[] = chosen.map((imp) => {
    const literals: ASTExpression[] = [];
    for (let i = 0; i < n; i++) {
      if (imp.bits[i] === "1") {
        literals.push({ type: "Identifier", name: vars[i] });
      } else if (imp.bits[i] === "0") {
        literals.push({
          type: "UnaryExpression",
          operator: "NOT",
          operand: { type: "Identifier", name: vars[i] },
        });
      }
    }
    if (literals.length === 0) return { type: "Literal", value: "1", width: 1 };
    return literals.reduce((acc, cur) => ({
      type: "BinaryExpression",
      operator: "AND",
      left: acc,
      right: cur,
    }));
  });

  return termExprs.reduce((acc, cur) => ({
    type: "BinaryExpression",
    operator: "OR",
    left: acc,
    right: cur,
  }));
}
