import { useState } from "react";
import { ManualGeminiReview } from "./manual-gemini-review";
import { useGetGmailIntake, runGmailIntake, useListCorporateFollowUp, type GmailIntakeAction, type GmailIntakePreview } from "@workspace/api-client-react";

export function GmailIntake({ userId }: { userId?: string | null }) {
  const query = useGetGmailIntake({ query: { queryKey: ["founder-gmail", userId], enabled: Boolean(userId), retry: false, gcTime: 0, refetchOnMount: "always" } });
  const state = query.isSuccess ? query.data : undefined;
  const cases = useListCorporateFollowUp({ query: { queryKey: ["founder-corporate-follow-up", userId], enabled: Boolean(state?.messages.length), retry: false, gcTime: 0 } });
  const [kind, setKind] = useState<"label" | "sender">("label");
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [consentUrl, setConsentUrl] = useState("");
  const [preview, setPreview] = useState<{ id: string; data: GmailIntakePreview }>();

  async function act(action: GmailIntakeAction) {
    if (busy) return;
    setBusy(true); setError(""); setNotice(""); setConsentUrl("");
    setPreview(undefined);
    try {
      const result = await runGmailIntake(action);
      if (result.consentUrl) {
        const url = new URL(result.consentUrl);
        if (url.origin !== "https://accounts.google.com" || url.pathname !== "/o/oauth2/v2/auth") throw new Error();
        setConsentUrl(url.href);
      } else {
        if (result.preview && action.messageId) setPreview({ id: action.messageId, data: result.preview });
        setNotice(action.action === "sync" ? `${result.added ?? 0} yeni metadata kaydı.${result.more ? " Bir sayfa daha var; 15 saniye sonra yeniden kontrol edin." : ""}` : "İşlem tamamlandı.");
        await query.refetch();
      }
    } catch (cause) {
      const data = cause && typeof cause === "object" && "data" in cause ? cause.data : undefined;
      setError(data && typeof data === "object" && "error" in data && typeof data.error === "string" ? data.error : "Gmail işlemi doğrulanamadı.");
      await query.refetch();
    } finally { setBusy(false); }
  }

  return <section id="gmail-intake" className="mmt-panel mt-5 ph-no-capture" aria-labelledby="gmail-intake-title">
    <h2 id="gmail-intake-title">Gmail alımı · Geliştirme</h2>
    <p className="mmt-management-sub">Gmail salt okunur. Yalnız izleme başladıktan sonra kurala uyan iletiler kuyruğa alınır. Kurucu metin önizlemesini ayrıca açabilir. Posta değiştirilmez veya yapay zekâya gönderilmez.</p>
    <p>Ekler: <strong>İndirme kapalı · Güvenli manuel yükleme bekliyor.</strong> Bu ekranda ek yükleme veya indirme seçeneği yok.</p>
    <details><summary>Ek indirmeyi engelleyen güvenlik kontrolleri</summary>
      <ul><li>Dosyanın sahibine özel erişim ve şifreli özel saklama doğrulanmadı.</li>
        <li>Dosya türü ve boyut doğrulaması, zararlı içerik taraması uygulanmadı.</li>
        <li>Ek saklama süresi, silme ve dosya erişim denetimi doğrulanmadı.</li></ul>
    </details>
    <p>Şifre, OTP veya e-imza PIN’i girmeyin. Bağlantı bu oturum için geçicidir; süre dolunca yeniden onay gerekir.</p>
    {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
    {query.isPending && <p role="status">Gmail kurulum durumu yükleniyor…</p>}
    {query.isError && <p role="alert">Kurulum durumu doğrulanamadı. <button type="button" className="mmt-action-link" onClick={() => void query.refetch()}>Yeniden dene</button></p>}
    {state && !state.configured && <p>Bağlı değil. Önce Google OAuth geliştirme ayarları eksiksiz tanımlanmalı.</p>}
    {state?.configured && !state.databaseReady && <p>Geliştirme depolaması doğrulanmadı. Bağlantı kapalı.</p>}
    {state?.configured && state.databaseReady && !state.connected && <>
      {state.awaitingConsent
        ? <button type="button" className="mmt-action-link" disabled={busy} onClick={() => void act({ action: "finish" })}>Google onayını tamamla</button>
        : <button type="button" className="mmt-action-link" disabled={busy} onClick={() => void act({ action: "connect" })}>Gmail hesabımı bağla</button>}
      {consentUrl && <p><a className="mmt-action-link" href={consentUrl} target="_top" rel="noreferrer">Google onay ekranını aç</a></p>}
    </>}
    {state?.connected && <>
      <p>Bağlı hesap: {state.email}. {state.tracking ? "Yeni ileti takibi açık." : "Kural seçilmedi; posta okunmadı."}</p>
      <p>Son kontrol: {state.lastCheck ? `${new Date(state.lastCheck.at).toLocaleString("tr-TR")} · ${state.lastCheck.status === "succeeded" ? "Başarılı" : "Başarısız"}` : "Bu oturumda henüz kontrol edilmedi."}</p>
      <p>Görüntülenen kuyruk: {state.messages.length} kayıt (son 100 kayda kadar).</p>
      <form className="my-3 grid gap-2" onSubmit={event => { event.preventDefault(); void act({ action: "activate", rule: { kind, value } }); }}>
        <label>Kural <select value={kind} onChange={event => { setKind(event.target.value as typeof kind); setValue(""); }}><option value="label">Gmail etiketi</option><option value="sender">İzinli gönderen</option></select></label>
        {kind === "label" ? <label>Gmail etiketi <select required value={value} onChange={event => setValue(event.target.value)}>
          <option value="">Seçin</option>{state.labels.map(label => <option key={label.id} value={label.id}>{label.name}</option>)}</select></label>
          : <label>İzinli e-posta adresi <input type="email" required maxLength={254} value={value} onChange={event => setValue(event.target.value)} /></label>}
        <button className="mmt-action-link" disabled={busy || !value}>Bu andan itibaren izle</button>
      </form>
      <p>Kuralı yeniden başlatmak yeni bir başlangıç noktası oluşturur; eski iletiler taranmaz. Gönderen adresi tek başına kimlik kanıtı değildir.</p>
      {state.tracking && <p>Etkin kural: {state.tracking.kind === "label" ? state.labels.find(label => label.id === state.tracking?.value)?.name ?? state.tracking.value : state.tracking.value}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="mmt-action-link" disabled={busy || !state.tracking} onClick={() => void act({ action: "sync" })}>Yeni iletileri kontrol et</button>
        <button type="button" className="mmt-action-link" disabled={busy} onClick={() => void act({ action: "disconnect" })}>Bu oturumda bağlantıyı kapat</button>
      </div>
      {!state.messages.length && <p>Alım kuyruğunda kayıt yok.</p>}
      {state.messages.map(message => <article key={message.id} className="my-3 break-words border border-[var(--line)] p-3">
        <h3>{message.subject || "(Konu yok)"}</h3>
        <p>{message.sender} · {new Date(message.receivedAt).toLocaleString("tr-TR")} · {message.id}</p>
        <p>Manuel ek incelemesi bekliyor · Ek varlığı doğrulanmadı.</p>
        <button type="button" className="mmt-action-link" disabled={busy || !state.tracking} onClick={() => void act({ action: "preview", messageId: message.id })}>Salt okunur önizlemeyi aç</button>
        {preview?.id === message.id && <section className="my-2" aria-label="Gmail metin önizlemesi">
          <p>{preview.data.kind === "plain" ? "Düz metin" : "Gmail kısa özeti"} · Harici, doğrulanmamış içerik</p>
          <pre className="whitespace-pre-wrap break-words">{preview.data.text || "(Metin yok)"}</pre>
          {preview.data.attachments.length > 0 && <><p>Gmail’in bildirdiği, doğrulanmamış ek bilgileri (dosya alınmadı):</p>
            <ul>{preview.data.attachments.map((file, index) => <li key={`${file.partId}:${index}`}>
              {file.filename || "Ad yok"} · {file.mimeType || "Tür bilinmiyor"} · {file.size === undefined ? "Boyut bilinmiyor" : `${file.size} bayt`}
            </li>)}</ul></>}
          <button type="button" className="mmt-action-link" onClick={() => setPreview(undefined)}>Önizlemeyi kapat</button>
        </section>}
        <label>Takip dosyası <select disabled={busy || !cases.isSuccess} value={message.caseId ?? ""} onChange={event => void act({
          action: "link", messageId: message.id, caseId: event.target.value || null,
        })}>
          <option value="">Dosya bağlı değil</option>
          {(cases.data ?? []).filter(file => !file.data.notice).map(file => <option key={file.id} value={file.id}>{file.data.scope === "personal" ? "Kişisel" : "Şirket"} · {file.data.title}</option>)}
        </select></label>
        {message.caseId ? <ManualGeminiReview target={{ kind: "gmail", id: message.id, caseId: message.caseId }} /> :
          <p className="text-sm">Gemini incelemesi için önce mevcut bir takip dosyası seçin.</p>}
        <details><summary>Denetim geçmişi</summary><ul>{message.audit.map((entry, index) => <li key={index}>{entry.at} · {entry.actor} · {entry.event === "received" ? `Alındı (${entry.rule?.value ?? "kural yok"})` : entry.event === "previewed" ? "Salt okunur önizleme açıldı" : `Dosya bağlantısı: ${entry.previousCase ?? "yok"} → ${entry.caseId ?? "yok"}`}</li>)}</ul></details>
      </article>)}
    </>}
  </section>;
}
