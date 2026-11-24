import { z } from "zod/v4";
import { SaveCorporateFollowUpBody, DecideCorporateFollowUpBody } from "@workspace/api-zod";
import { deskDecision } from "./communicationDeskPolicy";

export function isFollowUpDevelopment(env: NodeJS.ProcessEnv) {
  return env.NODE_ENV === "development" && env.REPLIT_DEPLOYMENT === undefined;
}

/** Check the connection configured on the actual pool, not a client claim. */
export function isFollowUpDatabase(connectionString?: string) {
  try {
    const url = new URL(connectionString ?? "");
    return ["postgres:", "postgresql:"].includes(url.protocol) && url.hostname === "helium" &&
      ["", "5432"].includes(url.port) && url.pathname === "/heliumdb" && !url.hash &&
      [...url.searchParams.keys()].every(key => key === "sslmode") &&
      url.searchParams.getAll("sslmode").length <= 1 &&
      (!url.searchParams.has("sslmode") || ["disable", "prefer", "require", "verify-ca", "verify-full"].includes(url.searchParams.get("sslmode")!));
  } catch { return false; }
}

function today() {
  return new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Istanbul", dateStyle: "short" }).format(new Date());
}

export const followUpSave = SaveCorporateFollowUpBody.extend({
  data: SaveCorporateFollowUpBody.shape.data.strict(),
}).strict().superRefine(({ id, version, data }, ctx) => {
  const fail = (message: string) => ctx.addIssue({ code: "custom", message });
  if (Boolean(id) !== Boolean(version)) fail("Güncelleme için kayıt ve sürüm birlikte gerekli.");
  if (![data.title, data.reference, data.assignee, data.nextStep].every(value => value.trim())) fail("Zorunlu alanları doldurun.");
  if (Boolean(data.amount) !== Boolean(data.verifiedOn) || (data.amount && !/^\d{1,12}([.,]\d{1,2})?$/.test(data.amount))) {
    fail("Tutarı ve son kontrol tarihini birlikte, geçerli biçimde girin.");
  }
  for (const value of [data.verifiedOn, data.latestActionOn, data.dueDate, data.objectionDeadline]) {
    if (value && !z.iso.date().safeParse(value).success) fail("Tarih biçimi geçersiz.");
  }
  if ([data.verifiedOn, data.latestActionOn].some(value => value && value > today())) fail("Kontrol veya safahat tarihi gelecekte olamaz.");
  if (Boolean(data.latestAction?.trim()) !== Boolean(data.latestActionOn)) fail("Safahat işlemini ve tarihini birlikte girin.");
  if (Boolean(data.attachment) !== Boolean(data.attachmentSource?.trim())) fail("Haciz türünü ve kaynak dosyayı birlikte girin.");
  if (data.evidence) {
    try {
      const url = new URL(data.evidence);
      if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash) throw new Error();
    } catch { fail("Yalnız kimlik bilgisi, sorgu veya bölüm işareti içermeyen HTTPS bağlantısı eklenebilir."); }
  }
  if (data.task && !/^[1-9]\d{0,9}:[1-9]\d{0,9}$/.test(data.task)) fail("Görev bağlantısı geçersiz.");
  if (data.scope === "personal" && data.task) fail("Kişisel kayıt şirket görevine bağlanamaz.");
  if (data.evidenceSha256 && (!data.evidenceName?.trim() || !data.evidenceReference?.trim())) {
    fail("SHA-256 kanıtı için kaynak belge adı ve özel arşiv referansı gerekli.");
  }
  if (data.evidenceReference && /https?:|[?#]/i.test(data.evidenceReference)) {
    fail("Özel arşiv referansına URL, giriş bilgisi veya gizli bağlantı yazmayın.");
  }
  const notice = data.notice;
  if (notice) {
    if (data.category !== "corporate" || data.scope !== "company" || data.task) fail("Tebligat yalnız şirket takibinde ve görev bağlantısı olmadan kaydedilebilir.");
    if (!data.institution?.trim() || !notice.addressee.trim()) fail("Gönderen kurum ve muhatap gerekli.");
    if (notice.document) {
      const { name, archiveReference, deliveredOn, servedOn, deadlineCandidateOn, deadlineSource } = notice.document;
      if (!name.trim() || !archiveReference.trim() || /https?:|[?#]/i.test(archiveReference)) fail("Bağlantı veya giriş bilgisi yerine özel arşivdeki belge referansını girin.");
      for (const value of [deliveredOn, servedOn, deadlineCandidateOn]) {
        if (value !== undefined && !z.iso.date().safeParse(value).success) fail("Belge tarihini kontrol edin.");
      }
      if (Boolean(deadlineCandidateOn) !== Boolean(deadlineSource)) fail("Süre adayı ve belge kaynağını birlikte belirtin.");
    } else if (!["new", "document_pending"].includes(notice.phase)) fail("Asıl belge bağlanmadan kayıt belge bekliyor durumunda kalır.");
    if (notice.email && !z.iso.datetime({ offset: true }).safeParse(notice.email.receivedAt).success) fail("Bildirim alınma zamanını kontrol edin.");
    if (data.dueDate || data.objectionDeadline) fail("Tebligat için otomatik yasal süre kaydedilemez.");
  }
  if (data.category === "compliance") {
    if (data.scope !== "company" || !data.compliance || !data.complianceStatus) fail("Şirket uyumu için kontrol başlığı ve durum zorunlu.");
    if (data.complianceStatus === "evidence_recorded" && !data.evidenceName?.trim() && !data.evidence) fail("Kanıt adı veya bağlantısı ekleyin.");
  } else if (data.compliance || data.complianceStatus) fail("Uyum alanları sadece şirket uyum kayıtlarında kullanılabilir.");
});

export const followUpDecision = DecideCorporateFollowUpBody.strict().pipe(deskDecision);
export type FollowUpSave = z.infer<typeof followUpSave>;
export type FollowUpDecision = z.infer<typeof followUpDecision>;
