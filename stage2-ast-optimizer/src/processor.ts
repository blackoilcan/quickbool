import type {
  ASTExpression,
  ASTStatement,
  QASTDocument,
} from "../../common/types/index.ts";
import { createHeader } from "../../common/utilities/units.ts";
import { assertValid, validateQAST } from "../../common/validators/schema_validator.ts";
import { quineMcCluskeyMinimize } from "./quine_mccluskey.ts";

export function countNodes(expr: ASTExpression): number {
  switch (expr.type) {
    case "UnaryExpression":
      return 1 + countNodes(expr.operand);
    case "BinaryExpression":
      return 1 + countNodes(expr.left) + countNodes(expr.right);
    case "FunctionCall":
      return 1 + expr.args.reduce((s, a) => s + countNodes(a), 0);
    case "IndexExpression":
      return 1 + countNodes(expr.index);
    case "ReplicateExpression":
      return 1 + countNodes(expr.value);
    case "StructReturn":
      return 1 + Object.values(expr.fields).reduce((s, f) => s + countNodes(f), 0);
    default:
      return 1;
  }
}

export function exprDepth(expr: ASTExpression): number {
  switch (expr.type) {
    case "UnaryExpression":
      return 1 + exprDepth(expr.operand);
    case "BinaryExpression":
      return 1 + Math.max(exprDepth(expr.left), exprDepth(expr.right));
    case "FunctionCall":
      return 1 + Math.max(0, ...expr.args.map(exprDepth));
    default:
      return 1;
  }
}

export function serializeExpr(expr: ASTExpression): string {
  switch (expr.type) {
    case "Literal":
      return String(expr.value);
    case "Identifier":
      return expr.name;
    case "IndexExpression":
      return `${expr.target}[${serializeExpr(expr.index)}]`;
    case "SliceExpression":
      return `${expr.target}[${expr.msb}:${expr.lsb}]`;
    case "UnaryExpression":
      return `!${serializeExpr(expr.operand)}`;
    case "BinaryExpression":
      return `(${serializeExpr(expr.left)} ${expr.operator} ${serializeExpr(expr.right)})`;
    case "FunctionCall":
      return `${expr.name}(${expr.args.map(serializeExpr).join(",")})`;
    case "ReplicateExpression":
      return `rep(${serializeExpr(expr.value)},${expr.count})`;
    case "StructReturn":
      return `{${Object.entries(expr.fields).map(([k, v]) => `${k}:${serializeExpr(v)}`).join(",")}}`;
  }
}

function isConst(expr: ASTExpression, val: "0" | "1"): boolean {
  return expr.type === "Literal" && (expr.value === val || expr.value === Number(val));
}

function isComplementPair(a: ASTExpression, b: ASTExpression): boolean {
  return (
    (a.type === "UnaryExpression" && a.operator === "NOT" && serializeExpr(a.operand) === serializeExpr(b)) ||
    (b.type === "UnaryExpression" && b.operator === "NOT" && serializeExpr(b.operand) === serializeExpr(a))
  );
}

export function algebraicSimplify(
  expr: ASTExpression,
  constEnv: Map<string, ASTExpression>,
): ASTExpression {
  switch (expr.type) {
    case "Identifier": {
      const bound = constEnv.get(expr.name);
      return bound ? structuredClone(bound) : expr;
    }
    case "UnaryExpression": {
      const op = algebraicSimplify(expr.operand, constEnv);
      // Constant folding
      if (isConst(op, "0")) return { type: "Literal", value: "1", width: 1 };
      if (isConst(op, "1")) return { type: "Literal", value: "0", width: 1 };
      // Double-negation elimination: !!A -> A
      if (op.type === "UnaryExpression" && op.operator === "NOT") {
        return op.operand;
      }
      // De Morgan's law for NAND/NOR normalization
      if (op.type === "BinaryExpression" && op.operator === "NAND") {
        return algebraicSimplify({ type: "BinaryExpression", operator: "AND", left: op.left, right: op.right }, constEnv);
      }
      if (op.type === "BinaryExpression" && op.operator === "NOR") {
        return algebraicSimplify({ type: "BinaryExpression", operator: "OR", left: op.left, right: op.right }, constEnv);
      }
      return { ...expr, operand: op };
    }
    case "BinaryExpression": {
      const left = algebraicSimplify(expr.left, constEnv);
      const right = algebraicSimplify(expr.right, constEnv);
      const op = expr.operator;

      // Constant folding
      if (
        (isConst(left, "0") || isConst(left, "1")) &&
        (isConst(right, "0") || isConst(right, "1"))
      ) {
        const l = isConst(left, "1") ? 1 : 0;
        const r = isConst(right, "1") ? 1 : 0;
        const bit = (v: number): ASTExpression => ({ type: "Literal", value: v ? "1" : "0", width: 1 });
        if (op === "AND") return bit(l & r);
        if (op === "OR") return bit(l | r);
        if (op === "XOR") return bit(l ^ r);
        if (op === "XNOR") return bit((l ^ r) ^ 1);
        if (op === "NAND") return bit((l & r) ^ 1);
        if (op === "NOR") return bit((l | r) ^ 1);
      }

      const same = serializeExpr(left) === serializeExpr(right);

      if (op === "AND") {
        if (isConst(left, "0") || isConst(right, "0")) return { type: "Literal", value: "0", width: 1 };
        if (isConst(left, "1")) return right;
        if (isConst(right, "1")) return left;
        if (same) return left;
        if (isComplementPair(left, right)) return { type: "Literal", value: "0", width: 1 };
      } else if (op === "OR") {
        if (isConst(left, "1") || isConst(right, "1")) return { type: "Literal", value: "1", width: 1 };
        if (isConst(left, "0")) return right;
        if (isConst(right, "0")) return left;
        if (same) return left;
        if (isComplementPair(left, right)) return { type: "Literal", value: "1", width: 1 };
      } else if (op === "XOR") {
        if (isConst(left, "0")) return right;
        if (isConst(right, "0")) return left;
        if (isConst(left, "1")) return algebraicSimplify({ type: "UnaryExpression", operator: "NOT", operand: right }, constEnv);
        if (isConst(right, "1")) return algebraicSimplify({ type: "UnaryExpression", operator: "NOT", operand: left }, constEnv);
        if (same) return { type: "Literal", value: "0", width: 1 };
        if (isComplementPair(left, right)) return { type: "Literal", value: "1", width: 1 };
      } else if (op === "ADD" && isConst(right, "0")) {
        return left;
      } else if (op === "ADD" && isConst(left, "0")) {
        return right;
      }

      return { ...expr, left, right };
    }
    case "FunctionCall":
      return { ...expr, args: expr.args.map((a) => algebraicSimplify(a, constEnv)) };
    case "ReplicateExpression":
      return { ...expr, value: algebraicSimplify(expr.value, constEnv) };
    case "StructReturn": {
      const fields: Record<string, ASTExpression> = {};
      for (const [k, v] of Object.entries(expr.fields)) {
        fields[k] = algebraicSimplify(v, constEnv);
      }
      return { ...expr, fields };
    }
    default:
      return expr;
  }
}

export function optimizeExpression(
  expr: ASTExpression,
  constEnv: Map<string, ASTExpression>,
): ASTExpression {
  const alg = algebraicSimplify(expr, constEnv);
  const qm = quineMcCluskeyMinimize(alg);
  if (qm && countNodes(qm) < countNodes(alg)) {
    return qm;
  }
  return alg;
}

export function processStage2(inputDoc: QASTDocument): QASTDocument {
  assertValid<QASTDocument>(inputDoc, validateQAST, "QAST");
  const doc: QASTDocument = structuredClone(inputDoc);

  const constEnv = new Map<string, ASTExpression>();
  for (const s of doc.signals) {
    if (s.kind === "const" && s.initialValue) {
      constEnv.set(s.name, s.initialValue);
    }
  }

  let originalExpressionCount = 0;
  let optimizedExpressionCount = 0;
  let originalNodes = 0;
  let optimizedNodes = 0;
  let depthBefore = 0;
  let depthAfter = 0;
  const seenSubexprs = new Map<string, number>();
  const simplifiedTargets: string[] = [];

  const recordSubexprs = (expr: ASTExpression) => {
    if (expr.type === "BinaryExpression" || expr.type === "UnaryExpression") {
      const key = serializeExpr(expr);
      seenSubexprs.set(key, (seenSubexprs.get(key) ?? 0) + 1);
    }
    if (expr.type === "BinaryExpression") {
      recordSubexprs(expr.left);
      recordSubexprs(expr.right);
    } else if (expr.type === "UnaryExpression") {
      recordSubexprs(expr.operand);
    }
  };

  const transformStmts = (stmts: ASTStatement[]): ASTStatement[] => {
    return stmts.map((st) => {
      if (st.type === "Assignment") {
        originalExpressionCount++;
        originalNodes += countNodes(st.expression);
        depthBefore = Math.max(depthBefore, exprDepth(st.expression));
        const opt = optimizeExpression(st.expression, constEnv);
        optimizedExpressionCount++;
        optimizedNodes += countNodes(opt);
        depthAfter = Math.max(depthAfter, exprDepth(opt));
        recordSubexprs(opt);
        if (serializeExpr(opt) !== serializeExpr(st.expression)) {
          simplifiedTargets.push(st.target.name);
        }
        return { ...st, expression: opt };
      }
      if (st.type === "IfStatement") {
        return {
          ...st,
          condition: optimizeExpression(st.condition, constEnv),
          thenBranch: transformStmts(st.thenBranch),
          elseBranch: st.elseBranch ? transformStmts(st.elseBranch) : undefined,
        };
      }
      if (st.type === "SequentialBlock") {
        return { ...st, body: transformStmts(st.body) };
      }
      if (st.type === "GenerateBlock") {
        return { ...st, statements: transformStmts(st.statements) };
      }
      if (st.type === "SwitchStatement") {
        return {
          ...st,
          cases: st.cases.map((c) => ({ ...c, body: transformStmts(c.body) })),
        };
      }
      if (st.type === "ReturnStatement") {
        return { ...st, expression: optimizeExpression(st.expression, constEnv) };
      }
      return st;
    });
  };

  doc.statements = transformStmts(doc.statements);
  doc.functions = doc.functions.map((f) => ({ ...f, body: transformStmts(f.body) }));
  doc.modules = doc.modules.map((m) => ({ ...m, statements: transformStmts(m.statements) }));

  // Dead wire elimination at top-level
  const referenced = new Set<string>();
  const collectRefs = (expr: ASTExpression) => {
    if (expr.type === "Identifier") referenced.add(expr.name);
    else if (expr.type === "IndexExpression" || expr.type === "SliceExpression") referenced.add(expr.target);
    else if (expr.type === "UnaryExpression") collectRefs(expr.operand);
    else if (expr.type === "BinaryExpression") {
      collectRefs(expr.left);
      collectRefs(expr.right);
    } else if (expr.type === "FunctionCall") expr.args.forEach(collectRefs);
    else if (expr.type === "ReplicateExpression") collectRefs(expr.value);
    else if (expr.type === "StructReturn") Object.values(expr.fields).forEach(collectRefs);
  };
  const scanStmts = (stmts: ASTStatement[]) => {
    for (const s of stmts) {
      if (s.type === "Assignment") collectRefs(s.expression);
      else if (s.type === "GateInstance") s.inputs.forEach(collectRefs);
      else if (s.type === "ModuleInstance") Object.values(s.portConnections).forEach(collectRefs);
      else if (s.type === "SequentialBlock") scanStmts(s.body);
      else if (s.type === "GenerateBlock") scanStmts(s.statements);
      else if (s.type === "IfStatement") {
        collectRefs(s.condition);
        scanStmts(s.thenBranch);
        if (s.elseBranch) scanStmts(s.elseBranch);
      } else if (s.type === "SwitchStatement") {
        collectRefs(s.selector);
        s.cases.forEach((c) => scanStmts(c.body));
      }
    }
  };
  scanStmts(doc.statements);
  doc.capacitors.forEach((c) => referenced.add(c.node));

  const deadWires = new Set(
    doc.signals
      .filter((s) => s.kind === "wire" && !referenced.has(s.name))
      .map((s) => s.name),
  );
  if (deadWires.size > 0) {
    doc.signals = doc.signals.filter((s) => !deadWires.has(s.name));
    doc.statements = doc.statements.filter(
      (st) => !(st.type === "Assignment" && deadWires.has(st.target.name)),
    );
  }

  const commonSubexpressionsDetected = Array.from(seenSubexprs.values()).filter((c) => c > 1).length;
  const header = createHeader("QuickBOOL-AST", "stage2-ast-optimizer", doc.sourceFile);

  return {
    ...doc,
    ...header,
    optimizationReport: {
      originalExpressionCount,
      optimizedExpressionCount,
      eliminatedNodes: Math.max(0, originalNodes - optimizedNodes) + deadWires.size,
      commonSubexpressionsDetected,
      estimatedDepthReduction: Math.max(0, depthBefore - depthAfter),
      passesApplied: [
        "constant_propagation",
        "constant_folding",
        "boolean_identity_elimination",
        "double_negation_elimination",
        "de_morgan_normalization",
        "quine_mccluskey_minimization",
        "common_subexpression_detection",
        "dead_signal_elimination",
      ],
      simplifiedTargets,
    },
  };
}
