import { describe, expect, it } from "vitest";
import { analyzeAsset } from "./analysis/analyze";
import { EQUIPMENT, recommendInterval } from "./data/equipment";
import type { OrgAsset, Reading } from "./types";
const asset = (criticality: OrgAsset["criticality"] = "Medium"): OrgAsset => ({
  id: "P-1",
  name: "Pump",
  type: "Pump",
  manufacturer: "",
  model: "",
  serial: "",
  location: "",
  system: "",
  criticality,
  lifecycle: "Active",
  signals: EQUIPMENT.Pump.signals().slice(0, 1),
  intervalDays: 3,
  createdAt: 0,
});
const rd = (vals: number[]): Reading[] =>
  vals.map((v, i) => ({
    id: String(i),
    assetId: "P-1",
    at: i * 864e5,
    values: { Vibration: v },
  }));
describe("analysis", () => {
  it("walks Normal → Investigation → Maintenance as readings degrade", async () => {
    expect((await analyzeAsset(asset(), rd([5.1]))).status).toBe("Normal");
    expect((await analyzeAsset(asset(), rd([5.1, 5.4, 5.3, 7.8]))).status).toBe(
      "Investigation recommended",
    );
    expect((await analyzeAsset(asset(), rd([5.1, 5.4, 7.0, 7.8]))).status).toBe(
      "Maintenance recommended",
    );
  });
  it("escalates for high criticality and shortens the next interval", async () => {
    const a = await analyzeAsset(asset("Critical"), rd([5.1, 5.4, 5.3, 12]), 0);
    expect(["High risk", "Critical"]).toContain(a.status);
    expect(a.nextReadingDue).toBe(864e5);
  });
  it("states data sufficiency instead of a fake confidence number", async () => {
    expect((await analyzeAsset(asset(), rd([5.1]))).dataSufficiency).toBe(
      "Insufficient history",
    );
  });
  it("recommends shorter intervals for more critical equipment", () => {
    expect(recommendInterval("Pump", "Critical").days).toBeLessThan(
      recommendInterval("Pump", "Low").days,
    );
  });
  it("flags in-range readings that are trending toward the limit, without claiming prediction", async () => {
    const a = await analyzeAsset(asset(), rd([5.5, 5.7, 5.8, 5.9]));
    expect(a.status).toBe("Monitor");
    expect(a.findings.join(" ")).toMatch(
      /upper end.*not a validated prediction/,
    );
  });
  it("does not project a trend from readings taken moments apart", async () => {
    const now = Date.now(),
      moments = [5.1, 5.4, 5.3].map((v, i) => ({
        id: String(i),
        assetId: "P-1",
        at: now + i * 1000,
        values: { Vibration: v },
      }));
    const a = await analyzeAsset(asset(), moments);
    expect(a.status).toBe("Normal");
    expect(a.findings.join(" ")).not.toMatch(/rate of change/);
  });
});
