import type { ArtifactFormat, QuickBOOLArtifactHeader } from "../types/index.ts";

export function createHeader<F extends ArtifactFormat>(
  format: F,
  generatedBy: string,
  sourceFile?: string,
): Omit<QuickBOOLArtifactHeader, "format"> & { format: F } {
  return {
    format,
    version: "1.0",
    generatedBy,
    timestamp: new Date().toISOString(),
    ...(sourceFile ? { sourceFile } : {}),
  };
}

/** Parses time strings like "2ns", "100ps", "1.5us" into picoseconds. */
export function parseTimeToPs(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(ps|ns|us|ms|s)?$/i);
  if (!m) throw new Error(`Invalid time literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "ps").toLowerCase();
  const multipliers: Record<string, number> = {
    ps: 1,
    ns: 1e3,
    us: 1e6,
    ms: 1e9,
    s: 1e12,
  };
  return val * multipliers[unit];
}

/** Parses capacitance strings like "5fF", "0.2pF", "10aF" into femtofarads. */
export function parseCapacitanceToFf(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(af|ff|pf|nf|uf)?$/i);
  if (!m) throw new Error(`Invalid capacitance literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "ff").toLowerCase();
  const multipliers: Record<string, number> = {
    af: 1e-3,
    ff: 1,
    pf: 1e3,
    nf: 1e6,
    uf: 1e9,
  };
  return val * multipliers[unit];
}

/** Parses power strings like "10mW", "500uW", "1W" into milliwatts. */
export function parsePowerToMw(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(nw|uw|mw|w)?$/i);
  if (!m) throw new Error(`Invalid power literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "mw").toLowerCase();
  const multipliers: Record<string, number> = {
    nw: 1e-6,
    uw: 1e-3,
    mw: 1,
    w: 1e3,
  };
  return val * multipliers[unit];
}

/** Parses voltage strings like "1.0V", "900mV" into volts. */
export function parseVoltageToV(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(mv|v)?$/i);
  if (!m) throw new Error(`Invalid voltage literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "v").toLowerCase();
  return unit === "mv" ? val * 1e-3 : val;
}

/** Parses length strings like "500um", "100nm", "1mm" into micrometers. */
export function parseLengthToUm(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(nm|um|mm)?$/i);
  if (!m) throw new Error(`Invalid length literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "um").toLowerCase();
  const multipliers: Record<string, number> = {
    nm: 1e-3,
    um: 1,
    mm: 1e3,
  };
  return val * multipliers[unit];
}

/** Parses area strings like "100um2", "50000nm2" into square micrometers. */
export function parseAreaToUm2(raw: string): number {
  const m = raw.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*(nm2|um2|mm2)?$/i);
  if (!m) throw new Error(`Invalid area literal: "${raw}"`);
  const val = Number(m[1]);
  const unit = (m[2] ?? "um2").toLowerCase();
  const multipliers: Record<string, number> = {
    nm2: 1e-6,
    um2: 1,
    mm2: 1e6,
  };
  return val * multipliers[unit];
}
