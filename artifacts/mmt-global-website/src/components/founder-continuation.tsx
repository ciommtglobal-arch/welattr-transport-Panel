import { useState } from "react";
import { getGetCorporateFollowUpContinuationQueryKey, useGetCorporateFollowUpContinuation, requestCorporateFollowUpInternalReview,
  type CorporateFollowUpContinuation } from "@workspace/api-client-react";
import { approvals, statuses } from "@/lib/corporate-follow-up";

const phases = { new: "Yeni", document_pending: "Asıl belge bekleniyor", reviewing: "İnceleniyor",
  action_pending: "Süre / işlem bekliyor", completed: "Tamamlandı" };
const evidence = { missing: "Kanıt kaydı yok", reference_only: "Yalnız bildirim veya referans var; belge doğrulanmadı",
  document_recorded: "Belge bilgisi kayıtlı; aslı ve hukuki geçerliliği doğrulanmadı" };

function handoff(row: CorporateFollowUpContinuation) {
  const action = row.noticePhase === "document_pending" ? "Yetkili kanaldan asıl belgenin durumunu kontrol et."
    : row.binding ? "Geçerli dijital imza doğrulanana kadar bağlayıcı işlemi durdur."
    : row.approval === "pending_review" ? "Kararı CIO incelemesine bırak."
    : "Ek kontrol gerekip gerekmediğini değerlendir.";
  return [
    "Bağımsız inceleme: Yalnız bu maskelenmiş durum üzerinden eksik kanıtı ve en güvenli sonraki iç takip adımını öner.",
    `Kaynak: MMT Connect kurumsal takip${row.isTest ? " · TEST" : ""} · Sürüm ${row.version}`,
    `Durum: ${row.noticePhase ? phases[row.noticePhase] : statuses[row.status]}`,
    `Kanıt: ${evidence[row.evidenceState]}`,
    `İç karar: ${approvals[row.approval]}`,
    `Kontrol önerisi: ${action}`,
    "Kesin hukuki süre, imza onayı veya dış işlem yetkisi çıkarma.",
  ].join("\n");
}

function ContinuationContent({ id, userId, hash, version }: { id: string; userId: string; hash?: string; version?: number }) {
  const [showPacket, setShowPacket] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [queueMessage, setQueueMessage] = useState("");
  const result = useGetCorporateFollowUpContinuation(id, { query: {
    queryKey: [...getGetCorporateFollowUpContinuationQueryKey(id), userId],
    gcTime: 0, retry: false, refetchOnMount: "always",
  } });

  if (result.isPending) return <p role="status">Güncel kayıt yükleniyor…</p>;
  if (result.isError) return <p role="alert">Güncel kayıt doğrulanamadı.{" "}
    <button type="button" className="mmt-action-link" data-testid={`button-retry-continuation-${id}`}
      onClick={() => void result.refetch()}>Yeniden dene</button></p>;
  const row = result.data;
  async function requestReview() {
    if (!hash || version !== row.version || requesting) return;
    setRequesting(true); setQueueMessage("");
    try {
      await requestCorporateFollowUpInternalReview(id, { version, hash });
      setQueueMessage("Aynı sürüm için iç görev isteği kaydedildi; ikinci görev oluşturulmaz. Güncel durum aşağıda doğrulanır.");
    } catch {
      setQueueMessage("Görev isteği doğrulanamadı. Kuyruk/pilot izni kapalı, şema doğrulanmamış veya kayıt değişmiş olabilir. Görev oluştuğu varsayılmıyor.");
    } finally {
      await result.refetch();
      setRequesting(false);
    }
  }
  return <div className="grid gap-2 text-sm" data-testid={`content-continuation-${id}`}>
    <p>{row.isTest ? "TEST · " : ""}Kurumsal takip · Sürüm {row.version} · {new Date(row.at).toLocaleString("tr-TR", { timeZone: "Europe/Istanbul" })}</p>
    <dl className="grid gap-1 break-words">
      <div><dt className="inline font-semibold">Son durum: </dt><dd className="inline">{row.noticePhase ? phases[row.noticePhase] : statuses[row.status]}</dd></div>
      <div><dt className="inline font-semibold">Kanıt: </dt><dd className="inline">{evidence[row.evidenceState]}</dd></div>
      <div><dt className="inline font-semibold">Senin sıradaki adımın: </dt><dd className="inline">{row.nextStep}</dd></div>
      <div><dt className="inline font-semibold">İç karar: </dt><dd className="inline">{approvals[row.approval]}</dd></div>
    </dl>
    {row.binding && <p className="font-semibold">Dijital imza bekliyor. İç karar resmî işlem yetkisi vermez.</p>}
    {row.internalReview && <div data-testid={`internal-review-intent-${id}`} className="border-t border-[var(--line)] pt-2">
      <p className="font-semibold">İç inceleme görevi · senin incelemen gerekli</p>
      <p role="status">{row.internalReview.queueState === "NOT_CONNECTED"
        ? "Görev kuyruğunda doğrulanmadı. Kuyruk izinleri kapalı, görev henüz yok veya DB/şema doğrulanamadı. Bekleyen görev varmış gibi gösterilmez."
        : row.internalReview.queueState === "COMPLETED"
          ? "İç inceleme hatırlatması hazır. Senin kararın bekleniyor; resmî işlem yapılmadı."
          : row.internalReview.queueState === "QUEUED" ? "Tek iç görev kayıtlı · bekliyor. Zamanlayıcı başlatılmadı; bu durum onay değildir."
          : `İç kuyruk durumu: ${row.internalReview.queueState}. Bu durum onayın değildir.`}</p>
      <p className="break-all">Görev referansı: {row.internalReview.key} · kaynak sürüm {row.internalReview.version}</p>
      <p>{row.internalReview.document === "pending" && "Asıl belge bekleniyor. "}
        {row.internalReview.deadline === "candidate_unverified"
          ? "Kayıttaki tarih yalnız doğrulanmamış bir süre adayıdır."
          : "Süre bilgisi bekliyor."}</p>
      {hash && version === row.version && <button type="button" className="mmt-action-link" disabled={requesting}
        data-testid={`button-internal-review-${id}`} onClick={() => void requestReview()}>
        {requesting ? "İç görev doğrulanıyor…" : "Aynı sürümün iç görevini iste / doğrula"}
      </button>}
      {queueMessage && <p role="status">{queueMessage}</p>}
      <p>Zamanlayıcı, ödeme ve dış gönderim başlatılmaz. İç karar e-imza değildir.</p>
    </div>}
    <button type="button" className="mmt-action-link justify-self-start" aria-expanded={showPacket}
      data-testid={`button-manual-handoff-${id}`} onClick={() => setShowPacket(value => !value)}>
      {showPacket ? "İnceleme metnini gizle" : "Maskelenmiş inceleme metnini göster"}
    </button>
    {showPacket && <label className="grid gap-1">
      <span>Gemini veya ChatGPT için manuel inceleme metni. Hiçbir şey otomatik gönderilmez.</span>
      <textarea readOnly rows={8} value={handoff(row)} data-testid={`text-manual-handoff-${id}`}
        className="w-full min-w-0 rounded border border-[var(--line)] bg-[var(--paper)] p-2 text-base text-[var(--ink)]" />
    </label>}
  </div>;
}

export function FounderContinuation({ id, userId, initiallyOpen = false, hash, version }: {
  id: string; userId?: string | null; initiallyOpen?: boolean; hash?: string; version?: number;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  if (!import.meta.env.DEV || !userId) return null;
  return <section className="my-3 grid gap-2 rounded border border-[var(--line)] p-3">
    <button type="button" className="mmt-action-link justify-self-start" aria-expanded={open}
      data-testid={`button-continuation-${id}`} onClick={() => setOpen(value => !value)}>
      {open ? "Devam özetini kapat" : "Devam özetini aç"}
    </button>
    {open && <ContinuationContent id={id} userId={userId} hash={hash} version={version} />}
  </section>;
}
