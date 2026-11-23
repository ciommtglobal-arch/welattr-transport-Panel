import { useRef, useState } from "react";
import { runManualGeminiReview, type ManualGeminiReviewAction, type ManualGeminiReviewResult } from "@workspace/api-client-react";

const topics = { completeness: "Eksik adımlar", risk: "Risk ve kontroller", sequencing: "İş sırası" } as const;
const sources = { gmail: "Gmail kuyruk kaydı", case: "Takip dosyası", task: "Firma görevi" } as const;
const decisions = { approved: "Onaylandı", rejected: "Reddedildi", revision_requested: "Düzeltme istendi" } as const;
const when = (at: string) => new Date(at).toLocaleString("tr-TR");
type Target = ManualGeminiReviewAction["target"];

export function ManualGeminiReview({ target }: { target: Target }) {
  if (!import.meta.env.DEV) return null;
  return <ReviewPane key={`${target.kind}:${target.id}:${target.caseId ?? ""}`} target={target} />;
}

function ReviewPane({ target }: { target: Target }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const draftRequest = useRef<{ topic: ManualGeminiReviewAction["topic"]; id: string } | undefined>(undefined);
  const [reviews, setReviews] = useState<ManualGeminiReviewResult["reviews"]>([]);
  const [topic, setTopic] = useState<keyof typeof topics>("completeness");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState("");
  const [response, setResponse] = useState("");
  const current = reviews.find(review => review.id === selected);

  async function act(action: Omit<ManualGeminiReviewAction, "target">) {
    if (working.current) return false;
    working.current = true;
    setBusy(true); setError(""); setNotice("");
    try {
      const result = await runManualGeminiReview({ ...action, target });
      setReviews(result.reviews); setLoaded(true);
      if (action.reviewId) setSelected(action.reviewId);
      else if (!result.reviews.some(review => review.id === selected)) setSelected(result.reviews[0]?.id ?? "");
      if (action.action === "reply") setResponse("");
      return true;
    } catch {
      setError("İnceleme doğrulanamadı. Kurucu erişimini, dosya bağlantısını veya mevcut inceleme durumunu kontrol edin.");
      return false;
    } finally {
      working.current = false; setBusy(false);
    }
  }

  async function prepare() {
    if (!draftRequest.current || draftRequest.current.topic !== topic) draftRequest.current = { topic, id: crypto.randomUUID() };
    if (await act({ action: "prepare", topic, reviewId: draftRequest.current.id })) draftRequest.current = undefined;
  }

  return <section className="ph-no-capture my-3 space-y-3 rounded border border-border p-3" aria-label="Gemini ikinci inceleme">
    <button type="button" className="mmt-action-link" aria-expanded={open} disabled={busy} onClick={() => {
      setOpen(!open);
      if (!open) void act({ action: "list" });
      else { setSelected(""); setResponse(""); setNotice(""); }
    }}>{open ? "Gemini incelemesini kapat" : "Gemini · Bağımsız incelemeyi aç"}</button>
    {open && <>
      <p className="text-sm">Yalnız geliştirme · Otomatik gönderim yok. Paylaşılabilir paket yalnız genel işlem türü ve seçilen soruyu içerir; bu kaydın adı, metni, kimliği, bağlantısı veya belgeleri eklenmez.</p>
      {error && <p role="alert">{error} <button type="button" className="mmt-action-link" onClick={() => void act({ action: "list" })}>Yenile</button></p>}
      {notice && <p role="status">{notice}</p>}
      {busy && <p role="status">İşleniyor…</p>}
      {loaded && <>
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">İnceleme konusu
            <select className="rounded border border-border bg-background p-2" value={topic} disabled={busy} onChange={e => setTopic(e.target.value as keyof typeof topics)}>
              {Object.entries(topics).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <button type="button" className="mmt-action-link" disabled={busy} onClick={() => void prepare()}>Redakte paketi hazırla</button>
        </div>
        {reviews.length === 0 ? <p className="text-sm">Bu kayıt için inceleme yok.</p> : <label className="grid gap-1 text-sm">Kayıtlı inceleme
          <select className="rounded border border-border bg-background p-2" disabled={busy} value={selected} onChange={e => { setSelected(e.target.value); setResponse(""); setNotice(""); }}>
            {reviews.map(r => <option key={r.id} value={r.id}>{sources[r.source]} · {when(r.createdAt)} · {r.decision ? decisions[r.decision] : r.response ? "CIO kararı bekliyor" : "Yanıt bekliyor"}</option>)}
          </select>
        </label>}
        {current && <div className="space-y-2">
          <p className="text-sm"><strong>İncelemeci:</strong> Gemini (manuel, kaynağı doğrulanmadı) · {when(current.createdAt)}</p>
          <p className="text-sm">Kopyalanacak metnin tamamı:</p>
          <pre className="whitespace-pre-wrap break-words rounded bg-muted/30 p-2 text-sm">{current.packet}</pre>
          {!current.response && <button type="button" className="mmt-action-link" onClick={async () => {
            try { await navigator.clipboard.writeText(current.packet); setNotice("Paket kopyalandı. MMT Connect hiçbir yere göndermedi."); }
            catch { setNotice("Kopyalama izni yok. Yalnız yukarıdaki paket metnini elle seçip kopyalayın."); }
          }}>Yalnız bu metni kopyala</button>}
          {current.response ? <>
            <p className="text-sm">Elle girilen yanıt · {current.respondedAt && when(current.respondedAt)} · Bağımsız değerlendirme, talimat veya onay değil</p>
            <pre className="whitespace-pre-wrap break-words rounded bg-muted/30 p-2 text-sm">{current.response}</pre>
            {current.decision ? <p>CIO: {decisions[current.decision]} · {current.decidedAt && when(current.decidedAt)}</p> :
              <div className="flex flex-wrap gap-2" aria-label="CIO kararı">
                {Object.entries(decisions).map(([id, label]) => <button key={id} type="button" className="mmt-action-link" disabled={busy}
                  onClick={() => void act({ action: "decide", reviewId: current.id, decision: id as keyof typeof decisions })}>{label === "Onaylandı" ? "İncelemeyi onayla" : label === "Reddedildi" ? "İncelemeyi reddet" : "Düzeltme iste"}</button>)}
              </div>}
          </> : <>
            <label className="grid gap-1 text-sm">Gemini yanıtını elle ekle (kimlik, dosya içeriği veya gizli bilgi yapıştırma)
              <textarea className="rounded border border-border bg-background p-2" rows={4} maxLength={6000} value={response} onChange={e => setResponse(e.target.value)} />
            </label>
            <button type="button" className="mmt-action-link" disabled={busy || !response.trim()} onClick={() => void act({ action: "reply", reviewId: current.id, response })}>Yanıtı CIO incelemesine kaydet</button>
          </>}
          <p className="text-xs">CIO kararı bu incelemeye aittir; gönderim, imza, ödeme, resmî başvuru veya yayın başlatmaz.</p>
        </div>}
      </>}
    </>}
  </section>;
}
