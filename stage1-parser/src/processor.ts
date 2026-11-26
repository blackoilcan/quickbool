import type { QASTDocument } from "../../common/types/index.ts";
import { parseQuickBOOL } from "./parser.ts";

export function processStage1(source: string, sourceFile?: string): QASTDocument {
  const doc = parseQuickBOOL(source, sourceFile);
  const errors = (doc.diagnostics ?? []).filter((d) => d.severity === "error");
  if (errors.length > 0) {
    const summary = errors.map((e) =>
      `${e.code}: ${e.message}${e.location ? ` (line ${e.location.line}, col ${e.location.column})` : ""}`
    ).join("\n");
    throw new Error(`QuickBOOL semantic/parse errors:\n${summary}`);
  }
  return doc;
}

export { parseQuickBOOL } from "./parser.ts";
export { tokenize } from "./lexer.ts";
