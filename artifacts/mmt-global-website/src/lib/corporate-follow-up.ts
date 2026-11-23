import { z } from "zod";

export const categories = { corporate: "Kurumsal iş", enforcement: "İcra dosyası", block: "Haciz / bloke", compliance: "Şirket uyumu" } as const;
export const statuses = { pending: "Bekliyor", active: "Takipte", blocked: "Engellendi", closed: "Tamamlandı" } as const;
export const risks = { low: "Düşük", medium: "Orta", high: "Yüksek" } as const;
export const scopes = { company: "Şirket", personal: "Kişisel" } as const;
export const attachments = { vehicle: "Araç haczi", bank: "Banka haczi", both: "Araç ve banka haczi" } as const;
export const complianceTypes = { mersis: "MERSİS / Ticaret Sicili", gib: "GİB / Vergi / E-haciz", sgk: "SGK (işyeri veya çalışan varsa)", tio: "TİO / Yetki belgesi (faaliyete göre)" } as const;
export const complianceStatuses = { pending: "Kontrol bekliyor", missing: "Eksik", evidence_recorded: "Kanıt kaydedildi", not_applicable: "Uygulanmıyor" } as const;
export const approvals = { pending_review: "CIO onayı bekliyor", approved: "CIO onayladı", rejected: "CIO reddetti", revision_requested: "CIO düzeltme istedi" } as const;

function isEvidenceLink(value: string) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && !url.search && !url.hash;
  } catch { return false; }
}

export const followUpSchema = z.object({
  category: z.enum(["corporate", "enforcement", "block"]),
  title: z.string().trim().min(1).max(120),
  reference: z.string().trim().min(1).max(80),
  status: z.enum(["pending", "active", "blocked", "closed"]),
  nextStep: z.string().trim().min(1).max(500),
  assignee: z.string().trim().min(1).max(120),
  dueDate: z.union([z.iso.date(), z.literal("")]),
  evidence: z.string().trim().max(500).refine(isEvidenceLink, "Kimlik bilgisi veya sorgu parametresi içermeyen bir HTTPS bağlantısı girin."),
  approvalPending: z.boolean(),
  risk: z.enum(["low", "medium", "high"]),
  amount: z.string().trim().refine(value => !value || /^\d{1,12}([.,]\d{1,2})?$/.test(value), "Geçerli bir TL tutarı girin."),
  verifiedOn: z.union([z.iso.date(), z.literal("")]),
  task: z.string().max(60),
  isTest: z.boolean(),
}).superRefine((value, ctx) => {
  if (value.amount && !value.verifiedOn) {
    ctx.addIssue({ code: "custom", path: ["verifiedOn"], message: "Tutarın hangi tarihte kontrol edildiğini girin." });
  } else if (!value.amount && value.verifiedOn) {
    ctx.addIssue({ code: "custom", path: ["amount"], message: "Kontrol edilen tutarı girin." });
  }
  if (value.verifiedOn && value.verifiedOn > istanbulDate()) {
    ctx.addIssue({ code: "custom", path: ["verifiedOn"], message: "Kontrol tarihi gelecekte olamaz." });
  }
});

export type FollowUpInput = z.infer<typeof followUpSchema>;

export function istanbulDate(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Europe/Istanbul", year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(now);
  return ["year", "month", "day"].map(type => parts.find(part => part.type === type)?.value).join("-");
}

export function reportedAmount(amount: string, verifiedOn: string) {
  if (!amount || !verifiedOn) return "Tutar girilmedi.";
  const lira = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "TRY" })
    .format(Number(amount.replace(",", ".")));
  return `${lira} · ${verifiedOn} tarihli kullanıcı kaydı; güncel bakiye değildir.`;
}
