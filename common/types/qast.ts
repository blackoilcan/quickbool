import type {
  ArithmeticOperator,
  BooleanOperator,
  DesignConstraints,
  Diagnostic,
  LogicValue,
  PrimitiveGateType,
  QuickBOOLArtifactHeader,
  SignalKind,
  SourceLocation,
} from "./common.ts";

export interface TokenRecord {
  kind: string;
  value: string;
  location: SourceLocation;
}

export interface SignalDeclaration {
  name: string;
  kind: SignalKind;
  width: number;
  initialValue?: ASTExpression;
  location?: SourceLocation;
}

export interface MemoryDeclaration {
  name: string;
  wordWidth: number;
  depth: number;
  location?: SourceLocation;
}

export interface CapacitorDeclaration {
  id: string;
  node: string;
  capacitanceFf: number;
  location?: SourceLocation;
}

export type ASTExpression =
  | {
      type: "Literal";
      value: LogicValue | number;
      width?: number;
      location?: SourceLocation;
    }
  | {
      type: "Identifier";
      name: string;
      location?: SourceLocation;
    }
  | {
      type: "IndexExpression";
      target: string;
      index: ASTExpression;
      location?: SourceLocation;
    }
  | {
      type: "SliceExpression";
      target: string;
      msb: number;
      lsb: number;
      location?: SourceLocation;
    }
  | {
      type: "UnaryExpression";
      operator: "NOT";
      operand: ASTExpression;
      location?: SourceLocation;
    }
  | {
      type: "BinaryExpression";
      operator: BooleanOperator | ArithmeticOperator;
      left: ASTExpression;
      right: ASTExpression;
      location?: SourceLocation;
    }
  | {
      type: "FunctionCall";
      name: string;
      args: ASTExpression[];
      location?: SourceLocation;
    }
  | {
      type: "ReplicateExpression";
      value: ASTExpression;
      count: number;
      location?: SourceLocation;
    }
  | {
      type: "StructReturn";
      fields: Record<string, ASTExpression>;
      location?: SourceLocation;
    };

export type ASTTarget =
  | { type: "SignalTarget"; name: string }
  | { type: "IndexTarget"; name: string; index: ASTExpression }
  | { type: "SliceTarget"; name: string; msb: number; lsb: number };

export type ASTStatement =
  | {
      type: "Assignment";
      nonBlocking: boolean;
      target: ASTTarget;
      expression: ASTExpression;
      location?: SourceLocation;
    }
  | {
      type: "GateInstance";
      gateType: PrimitiveGateType;
      instanceName: string;
      inputs: ASTExpression[];
      outputs: ASTTarget[];
      location?: SourceLocation;
    }
  | {
      type: "ModuleInstance";
      moduleName: string;
      instanceName: string;
      portConnections: Record<string, ASTExpression>;
      location?: SourceLocation;
    }
  | {
      type: "GenerateBlock";
      iterator: string;
      start: number;
      end: number;
      signals: SignalDeclaration[];
      statements: ASTStatement[];
      location?: SourceLocation;
    }
  | {
      type: "SequentialBlock";
      clockSignal: string;
      edge: "posedge" | "negedge";
      body: ASTStatement[];
      location?: SourceLocation;
    }
  | {
      type: "IfStatement";
      condition: ASTExpression;
      thenBranch: ASTStatement[];
      elseBranch?: ASTStatement[];
      location?: SourceLocation;
    }
  | {
      type: "SwitchStatement";
      selector: ASTExpression;
      cases: Array<{
        match: number | "default";
        body: ASTStatement[];
      }>;
      location?: SourceLocation;
    }
  | {
      type: "ReturnStatement";
      expression: ASTExpression;
      location?: SourceLocation;
    };

export interface FunctionParameter {
  name: string;
  width: number;
}

export interface FunctionDeclaration {
  name: string;
  params: FunctionParameter[];
  returnWidth: number;
  returnFields?: string[];
  body: ASTStatement[];
  location?: SourceLocation;
}

export interface ModulePort {
  name: string;
  direction: "input" | "output";
  width: number;
}

export interface ModuleDeclaration {
  name: string;
  ports: ModulePort[];
  signals: SignalDeclaration[];
  memories: MemoryDeclaration[];
  capacitors: CapacitorDeclaration[];
  statements: ASTStatement[];
  location?: SourceLocation;
}

export interface ASTOptimizationReport {
  originalExpressionCount: number;
  optimizedExpressionCount: number;
  eliminatedNodes: number;
  commonSubexpressionsDetected: number;
  estimatedDepthReduction: number;
  passesApplied: string[];
  simplifiedTargets: string[];
}

export interface QASTDocument extends QuickBOOLArtifactHeader {
  format: "QuickBOOL-AST";
  signals: SignalDeclaration[];
  memories: MemoryDeclaration[];
  capacitors: CapacitorDeclaration[];
  functions: FunctionDeclaration[];
  modules: ModuleDeclaration[];
  statements: ASTStatement[];
  constraints: DesignConstraints;
  tokens?: TokenRecord[];
  diagnostics?: Diagnostic[];
  optimizationReport?: ASTOptimizationReport;
}
