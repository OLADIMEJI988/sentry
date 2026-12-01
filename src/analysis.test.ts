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

// --- Condition rules (see the table in analyze.ts) -------------------------------------------------------------------
const DAY = 864e5;
const sig = (name: string, lo: number, hi: number, unit = "") => ({ name, unit, lo, hi });
const rig = (signals: OrgAsset["signals"], criticality: OrgAsset["criticality"] = "Medium", intervalDays = 3): OrgAsset => ({ ...asset(criticality), signals, intervalDays });
/** Readings `gapDays` apart (oldest first), each carrying the given values. */
const rows = (vals: Record<string, number>[], gapDays = 1): Reading[] => vals.map((values, i) => ({ id: String(i), assetId: "P-1", at: i * gapDays * DAY, values }));
const one = (name: string, vs: number[], gapDays = 1) => rows(vs.map((v) => ({ [name]: v })), gapDays);
const PRESSURE = sig("Pressure", 4.5, 5.5, "bar");
const VIB = sig("Vibration", 0, 6.1, "mm/s");

describe("analysis: both directions", () => {
  it("flags a signal falling toward its lower limit, mirroring one rising toward its upper limit", async () => {
    const down = await analyzeAsset(rig([PRESSURE]), one("Pressure", [5.4, 5.3, 5.2, 5.1, 5.0]));
    const up = await analyzeAsset(rig([PRESSURE]), one("Pressure", [4.6, 4.7, 4.8, 4.9, 5.0]));
    expect(down.status).not.toBe("Normal");
    expect(down.status).toBe(up.status);
    expect(down.findings.join(" ")).toMatch(/lower end.*not a validated prediction/);
    expect(up.findings.join(" ")).toMatch(/upper end.*not a validated prediction/);
  });
  it("reports a large fall inside the range instead of 'all within range'", async () => {
    const a = await analyzeAsset(rig([sig("Temperature", 10, 75, "°C")]), one("Temperature", [70, 60, 50, 40, 30]));
    expect(a.status).not.toBe("Normal");
    expect(a.findings.join(" ")).toMatch(/decreased \d+%/);
  });
  it("treats a breach below the lower limit like one above the upper limit", async () => {
    const a = await analyzeAsset(rig([PRESSURE]), one("Pressure", [5, 5, 5, 4.2]));
    expect(a.status).toBe("Investigation recommended");
    expect(a.findings[0]).toMatch(/below its expected range/);
  });
});

describe("analysis: condition does not depend on how many signals are configured", () => {
  const five = ["S1", "S2", "S3", "S4", "S5"].map((n) => sig(n, 0, 100));
  const drift = (n: number) => rows([0, 1, 2, 3].map((i) => Object.fromEntries(five.slice(0, n).map((s) => [s.name, i < 3 ? 50 : 58]))));
  it("five signals each drifting inside their range is an Investigation, not High risk", async () => {
    const a = await analyzeAsset(rig(five), drift(5));
    expect(a.status).toBe("Investigation recommended");
    expect(a.riskLevel).toBe("Elevated");
    expect(a.supportingSignals).toHaveLength(5);
  });
  it("one drifting signal is Monitor however many others are healthy", async () => {
    const a = await analyzeAsset(rig(five), drift(1).map((r) => ({ ...r, values: { ...r.values, S2: 50, S3: 50, S4: 50, S5: 50 } })));
    expect(a.status).toBe("Monitor");
  });
  it("a single signal can reach Critical once a severe excursion has been confirmed by a second reading", async () => {
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 5, 12]))).status).toBe("Investigation recommended");
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 5, 12, 13]))).status).toBe("Critical");
  });
  it("two flagged signals with a persistent excursion is High risk", async () => {
    const a = await analyzeAsset(rig([VIB, sig("Temperature", 10, 75, "°C")]), rows([{ Vibration: 5, Temperature: 60 }, { Vibration: 5, Temperature: 60 }, { Vibration: 7, Temperature: 60 }, { Vibration: 7.5, Temperature: 80 }]));
    expect(a.status).toBe("High risk");
    expect(a.riskLevel).toBe("High");
  });
  it("derives riskLevel from the condition", async () => {
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 5, 5]))).riskLevel).toBe("Low");
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 5, 7]))).riskLevel).toBe("Elevated");
  });
});

describe("analysis: history, not just the latest reading", () => {
  it("does not forget an excursion the moment one reading is back in range", async () => {
    const a = await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 9, 5]));
    expect(a.status).toBe("Monitor");
    expect(a.findings.join(" ")).toMatch(/back within its expected range after 1 recent reading outside it/);
  });
  it("lets a recovered excursion age out after a few steady readings", async () => {
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 9, 5, 5, 5, 5]))).status).toBe("Normal");
  });
  it("keeps assessing a signal that was left out of the latest reading, and says so", async () => {
    const a = await analyzeAsset(rig([VIB, sig("Temperature", 10, 75, "°C")]), rows([{ Vibration: 5, Temperature: 60 }, { Vibration: 7, Temperature: 60 }, { Vibration: 7.5, Temperature: 60 }, { Temperature: 61 }]));
    expect(a.status).toBe("Maintenance recommended");
    expect(a.supportingSignals).toEqual(["Vibration"]);
    expect(a.findings.join(" ")).toMatch(/Vibration was not recorded in the latest reading/);
  });
  it("reports how long an excursion has lasted", async () => {
    const a = await analyzeAsset(rig([VIB]), one("Vibration", [5, 5, 7, 7.5, 7.8], 2));
    expect(a.findings.join(" ")).toMatch(/outside its expected range for 3 readings over 4 days/);
  });
  it("does not count an old excursion in the baseline: a normal reading after it is normal", async () => {
    const a = await analyzeAsset(rig([VIB]), one("Vibration", [12, 12, 5, 5, 5, 5, 5, 5.1]));
    expect(a.status).toBe("Normal");
  });
});

describe("analysis: rate of change follows the schedule and the readings' own spacing", () => {
  it("projects a slow trend only when the limit is within a few scheduled intervals", async () => {
    // 0.1/day: 28 days from the limit with daily readings (too far), but monthly readings rising 0.5 per month are ~3 months out.
    expect((await analyzeAsset(rig([VIB], "Medium", 1), one("Vibration", [3, 3.1, 3.2, 3.3]))).status).toBe("Normal");
    const monthly = await analyzeAsset(rig([VIB], "Medium", 30), one("Vibration", [3, 3.5, 4, 4.5], 30));
    expect(monthly.status).toBe("Monitor");
    expect(monthly.findings.join(" ")).toMatch(/about 96 day\(s\)/);
  });
  it("does not project from readings taken hours apart", async () => {
    const a = await analyzeAsset(rig([VIB]), one("Vibration", [5, 5.1, 5.2, 5.3], 0.2));
    expect(a.status).toBe("Normal");
    expect(a.findings.join(" ")).not.toMatch(/rate of change/);
  });
  it("does not project from three noisy readings", async () => {
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5.6, 5.3]))).status).toBe("Normal");
  });
  it("does not read alternating readings as a trend", async () => {
    expect((await analyzeAsset(rig([VIB]), one("Vibration", [5, 5.6, 5, 5.6, 5, 5.6, 5.3]))).status).toBe("Normal");
  });
});

describe("analysis: changes are judged against the operating band, not the value", () => {
  it("a 1% move on a narrow-band supply is a deviation", async () => {
    const a = await analyzeAsset(rig([sig("Voltage", 380, 420, "V")]), one("Voltage", [400, 400, 400, 404]));
    expect(a.status).toBe("Monitor");
  });
  it("a move that is large as a percentage but small against the band is not", async () => {
    const a = await analyzeAsset(rig([sig("Temperature", 10, 75, "°C")]), one("Temperature", [40, 40, 40, 43.5]));
    expect(a.status).toBe("Normal");
  });
});

describe("analysis: criticality", () => {
  it("escalates Monitor to Investigation for High and Critical assets only", async () => {
    const readings = one("Vibration", [5, 5, 5, 5.6]);
    expect((await analyzeAsset(rig([VIB], "Medium"), readings)).status).toBe("Monitor");
    expect((await analyzeAsset(rig([VIB], "Low"), readings)).status).toBe("Monitor");
    expect((await analyzeAsset(rig([VIB], "High"), readings)).status).toBe("Investigation recommended");
  });
  it("never adds a persistence claim: one severe reading on a Critical asset is High risk, not Critical", async () => {
    expect((await analyzeAsset(rig([VIB], "Critical"), one("Vibration", [5, 5, 5, 12]))).status).toBe("High risk");
  });
  it("does not escalate a Normal asset", async () => {
    expect((await analyzeAsset(rig([VIB], "Critical"), one("Vibration", [5, 5, 5, 5]))).status).toBe("Normal");
  });
});

