import type { CMOSTechnologySpec, MaskLayerDefinition } from "../types/index.ts";

/**
 * Educational 100nm CMOS Technology Model used consistently across
 * Stages 6 (Transistor Gen), 7 (Layout & Routing), 8 (Physical Sim),
 * and 9 (Lithography Mask Gen).
 */
export const EDUCATIONAL_CMOS_100NM: CMOSTechnologySpec = {
  name: "QuickBOOL-EduCMOS-100nm",
  supplyVoltageV: 1.0,
  nominalLengthNm: 100,
  nmosNominalWidthNm: 250,
  pmosNominalWidthNm: 500, // 2:1 ratio for balanced rise/fall drive strength
  vthNmosV: 0.25,
  vthPmosV: -0.25,
  nmosOnResistanceOhm: 1200,
  pmosOnResistanceOhm: 1200,
  gateCapacitanceFf: 0.8,
  staticLeakageNwPerTransistor: 1.5,
};

export const INTERCONNECT_MODEL = {
  metal1SheetResistanceOhmPerSq: 0.08,
  metal2SheetResistanceOhmPerSq: 0.05,
  polySheetResistanceOhmPerSq: 8.0,
  metal1WidthUm: 0.15,
  metal2WidthUm: 0.2,
  wireCapacitanceFfPerUm: 0.18,
  couplingCapFfPerUmAdjacent: 0.08,
  viaResistanceOhm: 5.0,
  minSpacingUm: 0.1, // 100nm
  gridPitchUm: 0.25,
} as const;

export const MASK_LAYER_DEFINITIONS: MaskLayerDefinition[] = [
  { name: "N_WELL", purpose: "N-well region for PMOS devices", colorHex: "#2e7d32", gdsLayerNumber: 1 },
  { name: "ACTIVE_DIFF", purpose: "Active diffusion areas", colorHex: "#66bb6a", gdsLayerNumber: 2 },
  { name: "POLYSILICON", purpose: "Transistor gates and local poly", colorHex: "#ef5350", gdsLayerNumber: 3 },
  { name: "N_IMPLANT", purpose: "N+ source/drain implant", colorHex: "#ffa726", gdsLayerNumber: 4 },
  { name: "P_IMPLANT", purpose: "P+ source/drain implant", colorHex: "#ab47bc", gdsLayerNumber: 5 },
  { name: "CONTACT", purpose: "Contacts from diff/poly to Metal 1", colorHex: "#26c6da", gdsLayerNumber: 6 },
  { name: "METAL1", purpose: "Metal 1 local interconnect", colorHex: "#42a5f5", gdsLayerNumber: 7 },
  { name: "VIA", purpose: "Vias between Metal 1 and Metal 2", colorHex: "#ffee58", gdsLayerNumber: 8 },
  { name: "METAL2", purpose: "Metal 2 global interconnect", colorHex: "#ec407a", gdsLayerNumber: 9 },
];
