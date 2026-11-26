import type {
  ArtifactFormat,
  QASTDocument,
  QLAYDocument,
  QMASKDocument,
  QNLDocument,
  QPHYDocument,
  QSIMDocument,
  QTNDocument,
} from "../types/index.ts";

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validateHeader(
  doc: unknown,
  expectedFormat: ArtifactFormat,
  errors: string[],
): doc is Record<string, unknown> {
  if (!isObject(doc)) {
    errors.push("Document root must be a JSON object.");
    return false;
  }
  if (doc.format !== expectedFormat) {
    errors.push(
      `Invalid format: expected "${expectedFormat}", got "${String(doc.format)}".`,
    );
  }
  if (doc.version !== "1.0") {
    errors.push(`Unsupported version: "${String(doc.version)}". Expected "1.0".`);
  }
  if (typeof doc.generatedBy !== "string" || doc.generatedBy.length === 0) {
    errors.push("Missing or empty 'generatedBy' header field.");
  }
  if (typeof doc.timestamp !== "string" || doc.timestamp.length === 0) {
    errors.push("Missing or empty 'timestamp' header field.");
  }
  return true;
}

function requireArray(
  obj: Record<string, unknown>,
  field: string,
  errors: string[],
): void {
  if (!Array.isArray(obj[field])) {
    errors.push(`Field "${field}" must be an array.`);
  }
}

export function validateQAST(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-AST", errors)) return { valid: false, errors };
  for (const f of ["signals", "memories", "capacitors", "functions", "modules", "statements"]) {
    requireArray(doc, f, errors);
  }
  if (!isObject(doc.constraints)) {
    errors.push('Field "constraints" must be an object.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateQNL(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-Netlist", errors)) return { valid: false, errors };
  if (typeof doc.topModule !== "string") errors.push('Field "topModule" must be a string.');
  for (const f of ["inputs", "outputs", "clocks", "nets", "gates", "capacitors"]) {
    requireArray(doc, f, errors);
  }
  if (Array.isArray(doc.gates)) {
    const ids = new Set<string>();
    for (const g of doc.gates) {
      if (!isObject(g) || typeof g.id !== "string" || typeof g.type !== "string") {
        errors.push("Each gate must have string 'id' and 'type'.");
        continue;
      }
      if (ids.has(g.id)) errors.push(`Duplicate gate id "${g.id}".`);
      ids.add(g.id);
      if (!Array.isArray(g.inputs) || !Array.isArray(g.outputs)) {
        errors.push(`Gate "${g.id}" must have array 'inputs' and 'outputs'.`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateQSIM(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-Simulation", errors)) return { valid: false, errors };
  if (!isObject(doc.summary)) errors.push('Field "summary" must be an object.');
  for (const f of ["testVectors", "waveforms", "errors"]) {
    requireArray(doc, f, errors);
  }
  return { valid: errors.length === 0, errors };
}

export function validateQTN(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-TransistorNetlist", errors)) {
    return { valid: false, errors };
  }
  if (!isObject(doc.technology)) errors.push('Field "technology" must be an object.');
  if (!isObject(doc.rails)) errors.push('Field "rails" must be an object.');
  for (const f of ["primaryInputs", "primaryOutputs", "nodes", "gateGroups", "transistors"]) {
    requireArray(doc, f, errors);
  }
  if (Array.isArray(doc.transistors)) {
    const ids = new Set<string>();
    for (const t of doc.transistors) {
      if (!isObject(t) || typeof t.id !== "string") {
        errors.push("Each transistor must have string 'id'.");
        continue;
      }
      if (ids.has(t.id)) errors.push(`Duplicate transistor id "${t.id}".`);
      ids.add(t.id);
      if (t.type !== "NMOS" && t.type !== "PMOS") {
        errors.push(`Transistor "${t.id}" has invalid type "${String(t.type)}".`);
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export function validateQLAY(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-Layout", errors)) return { valid: false, errors };
  if (!isObject(doc.dimensions)) errors.push('Field "dimensions" must be an object.');
  for (const f of ["layers", "powerRails", "components", "routedNets", "parasitics", "drcViolations"]) {
    requireArray(doc, f, errors);
  }
  return { valid: errors.length === 0, errors };
}

export function validateQPHY(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-PhysicalReport", errors)) return { valid: false, errors };
  if (!isObject(doc.timing)) errors.push('Field "timing" must be an object.');
  if (!isObject(doc.power)) errors.push('Field "power" must be an object.');
  if (!isObject(doc.signalIntegrity)) errors.push('Field "signalIntegrity" must be an object.');
  requireArray(doc, "constraintResults", errors);
  if (typeof doc.hasCriticalViolations !== "boolean") {
    errors.push('Field "hasCriticalViolations" must be a boolean.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateQMASK(doc: unknown): ValidationResult {
  const errors: string[] = [];
  if (!validateHeader(doc, "QuickBOOL-Mask", errors)) return { valid: false, errors };
  if (typeof doc.verified !== "boolean") errors.push('Field "verified" must be a boolean.');
  if (!isObject(doc.dimensions)) errors.push('Field "dimensions" must be an object.');
  for (const f of ["layers", "shapes", "layoutToMaskMappings"]) {
    requireArray(doc, f, errors);
  }
  return { valid: errors.length === 0, errors };
}

export function assertValid<T>(
  doc: unknown,
  validator: (d: unknown) => ValidationResult,
  label: string,
): asserts doc is T {
  const res = validator(doc);
  if (!res.valid) {
    throw new Error(`Invalid ${label} file:\n - ${res.errors.join("\n - ")}`);
  }
}

export type AnyQuickBOOLDocument =
  | QASTDocument
  | QNLDocument
  | QSIMDocument
  | QTNDocument
  | QLAYDocument
  | QPHYDocument
  | QMASKDocument;
