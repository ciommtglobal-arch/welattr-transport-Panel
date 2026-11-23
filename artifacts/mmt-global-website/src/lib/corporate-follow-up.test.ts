import { describe, expect, it } from "vitest";
import { followUpSchema, istanbulDate, reportedAmount } from "./corporate-follow-up";

const testRecord = {
  category: "enforcement", title: "TEST dosyası", reference: "TEST-1",
  status: "pending", nextStep: "Belgeyi kontrol et", assignee: "TEST kişi",
  dueDate: "", evidence: "", approvalPending: true, risk: "medium",
  amount: "", verifiedOn: "", task: "", isTest: true,
};

describe("kurumsal takip önizlemesi", () => {
  it("kurumsal, icra ve bloke kategorilerini ayrı değerler olarak kabul eder", () => {
    for (const category of ["corporate", "enforcement", "block"]) {
      expect(followUpSchema.parse({ ...testRecord, category }).category).toBe(category);
    }
    expect(followUpSchema.safeParse({ ...testRecord, reference: " " }).success).toBe(false);
  });
  it("tutar ile kontrol tarihini birlikte ister ve gelecekteki kontrolü reddeder", () => {
    expect(followUpSchema.safeParse({ ...testRecord, amount: "10" }).success).toBe(false);
    expect(followUpSchema.safeParse({ ...testRecord, verifiedOn: "2020-01-02" }).success).toBe(false);
    expect(followUpSchema.safeParse({ ...testRecord, amount: "10", verifiedOn: "9999-01-01" }).success).toBe(false);
    expect(followUpSchema.safeParse({ ...testRecord, amount: "10,25", verifiedOn: "2020-01-02" }).success).toBe(true);
    expect(reportedAmount("10,25", "2020-01-02")).toContain("2020-01-02 tarihli kullanıcı kaydı; güncel bakiye değildir.");
    expect(istanbulDate(new Date("2020-01-01T22:00:00Z"))).toBe("2020-01-02");
  });
  it("kimlik bilgisi, gizli sorgu veya betik taşıyabilecek bağlantıları reddeder", () => {
    for (const evidence of ["javascript:void(0)", "http://example.test/a", "https://test@example.test/a", "https://example.test/a?token=test", "https://example.test/a#test"]) {
      expect(followUpSchema.safeParse({ ...testRecord, evidence }).success).toBe(false);
    }
    expect(followUpSchema.safeParse({ ...testRecord, evidence: "https://example.test/belge" }).success).toBe(true);
  });
});
