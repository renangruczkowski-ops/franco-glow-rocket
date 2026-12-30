import { describe, expect, it } from "vitest";
import {
  activationCsv,
  csvCell,
  deadline,
  historyInput,
  searchPattern,
  smsReport,
} from "./presentation";
const row = {
  id: "qa-1",
  user_id: "qa-owner",
  service_code: "qa",
  service_name: "Serviço fictício",
  status: "received",
  price_cents: 100,
  created_at: "2026-10-11T12:00:00Z",
};
describe("SMS presentation and reports, isolated fixtures", () => {
  it("validates pages, real dates, statuses and ordered periods", () => {
    expect(historyInput.parse({})).toMatchObject({ page: 0, status: "all" });
    for (const data of [
      { page: -1 },
      { status: "forged" },
      { from: "2026-02-30" },
      { from: "2026-10-12", to: "2026-10-11" },
      { user_id: "other" },
    ])
      expect(historyInput.safeParse(data).success).toBe(false);
  });
  it("search cannot inject PostgREST operators or wildcards", () => {
    expect(searchPattern("QA,(user_id.eq.other)%_")).toBe("QAuserideqother");
    expect(searchPattern("São Paulo +55")).toBe("São Paulo +55");
  });
  it("counts only ledger-linked sales, buyers and service/month/day groups", () => {
    const report = smsReport(
      [row, { ...row, id: "qa-2", status: "failed" }],
      [{ activation_id: "qa-1", ledger_id: "qa-ledger", cost_cents: 30 }],
    );
    expect(report).toMatchObject({ revenue: 100, cost: 30, margin: 70, buyers: 1 });
    expect(report.monthly).toEqual([{ label: "2026-10", count: 1, revenueCents: 100 }]);
    expect(report.daily[0]?.count).toBe(1);
    expect(report.services[0]?.count).toBe(1);
  });
  it("unknown/duplicate/invalid cost never presents a fictitious margin", () => {
    for (const cost of [null, -1, 1.5])
      expect(
        smsReport([row], [{ activation_id: row.id, ledger_id: "qa-ledger", cost_cents: cost }])
          .margin,
      ).toBeNull();
    expect(
      smsReport(
        [row],
        [
          { activation_id: row.id, ledger_id: "1", cost_cents: 10 },
          { activation_id: row.id, ledger_id: "2", cost_cents: 10 },
        ],
      ).cost,
    ).toBeNull();
  });
  it("CSV escapes formulas, leading whitespace, quotes and line breaks", () => {
    for (const value of ["=1+1", " +SUM(1)", "\t@SUM(1)", "-2"])
      expect(csvCell(value).startsWith("\"'")).toBe(true);
    expect(csvCell('QA;"x"\nline')).toBe('"QA;""x""\nline"');
    expect(activationCsv([row])).toContain("Código recebido");
    expect(activationCsv([row])).not.toContain("qa-owner");
  });
  it("deadline only uses stored valid timestamps and never changes status", () => {
    const time = Date.parse(row.created_at);
    expect(deadline(null, row.created_at, time, "awaiting")).toBeNull();
    expect(deadline("invalid", row.created_at, time, "awaiting")).toBeNull();
    expect(
      deadline("2026-10-11T12:02:00Z", row.created_at, time + 61000, "awaiting"),
    ).toMatchObject({ seconds: 59, label: "0:59", near: true });
    expect(
      deadline("2026-10-11T12:02:00Z", row.created_at, time + 130000, "awaiting")?.seconds,
    ).toBe(0);
    expect(deadline("2026-10-11T12:02:00Z", row.created_at, time, "received")).toBeNull();
  });
});
