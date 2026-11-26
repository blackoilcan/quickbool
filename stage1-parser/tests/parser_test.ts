import { assertEquals, assertThrows } from "@std/assert";
import { validateQAST } from "../../common/validators/schema_validator.ts";
import { processStage1 } from "../src/processor.ts";

Deno.test("Stage 1 parses basic gates, functions, modules, generate, sequential, memory, and constraints", () => {
  const src = `
    // Comment
    input A, B: bit[8];
    input CLK, RESET: bit;
    output Y: bit[8];
    output Q: bit;
    memory RAM : bit[8][16];
    capacitor CLOAD(node = Q, capacitance = 5fF);

    function XOR2(X: bit, Y: bit): bit {
      return X ^ Y;
    }

    module MY_BUF(input D: bit, output O: bit) {
      O = D;
    }

    generate i in 0..8 {
      wire T[i];
      gate XOR2 XG(A[i], B[i]) -> T[i];
    }

    always @(posedge CLK) {
      if (RESET)
        Q <= 0;
      else
        Q <= XOR2(A[0], B[0]);
    }

    Y = A + B;

    timing { clock_period = 2ns; max_delay = 1.5ns; }
    power { supply_voltage = 1.0V; max_dynamic_power = 10mW; }
    physical { max_area = 100um2; max_fanout = 8; }
  `;

  const ast = processStage1(src, "test.qbool");
  assertEquals(validateQAST(ast).valid, true);
  assertEquals(ast.signals.length, 6);
  assertEquals(ast.memories.length, 1);
  assertEquals(ast.capacitors.length, 1);
  assertEquals(ast.capacitors[0].capacitanceFf, 5);
  assertEquals(ast.functions.length, 1);
  assertEquals(ast.modules.length, 1);
  assertEquals(ast.constraints.timing?.clockPeriodPs, 2000);
  assertEquals(ast.constraints.power?.maxDynamicPowerMw, 10);
  assertEquals(ast.constraints.physical?.maxAreaUm2, 100);
});

Deno.test("Stage 1 respects operator precedence (AND binds tighter than OR)", () => {
  const ast = processStage1(`
    input A, B, C: bit;
    output Y: bit;
    Y = A | B & C;
  `);
  const stmt = ast.statements[0];
  assertEquals(stmt.type, "Assignment");
  if (stmt.type === "Assignment") {
    assertEquals(stmt.expression.type, "BinaryExpression");
    if (stmt.expression.type === "BinaryExpression") {
      assertEquals(stmt.expression.operator, "OR");
      assertEquals(stmt.expression.right.type, "BinaryExpression");
    }
  }
});

Deno.test("Stage 1 reports syntax and semantic errors", () => {
  assertThrows(() => processStage1(`input A: bit; output Y: bit; Y = UNKNOWN_SIG;`));
  assertThrows(() => processStage1(`input A: bit; input A: bit;`));
  assertThrows(() => processStage1(`input A: bit; output Y: bit; Y = A & ;`));
});
