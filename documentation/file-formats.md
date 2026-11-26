# QuickBOOL Intermediate File Formats

All intermediate files use UTF-8 JSON with a mandatory header:
- `format`: `"QuickBOOL-AST" | "QuickBOOL-Netlist" | "QuickBOOL-Simulation" | "QuickBOOL-TransistorNetlist" | "QuickBOOL-Layout" | "QuickBOOL-PhysicalReport" | "QuickBOOL-Mask"`
- `version`: `"1.0"`
- `generatedBy`: Stage identifier
- `timestamp`: ISO-8601 timestamp

All schemas are defined in TypeScript under `common/types/` and validated at runtime by `common/validators/schema_validator.ts`.
