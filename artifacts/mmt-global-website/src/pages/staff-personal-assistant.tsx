import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { UserButton, useAuth } from "@clerk/react";
import { Link, Redirect } from "wouter";
import { AlertTriangle, ChevronLeft, FileText, Lock, RefreshCw, ShieldAlert, WifiOff } from "lucide-react";
import { btnGhost, btnPrimary } from "@/components/logistics-ops/shared";

// Narrow local types. Generated API contract is prepared separately; codegen is not run here.
type Capability = { name: string; status: "not_verified"; executable: false; detail: string };
type Overview = { mode: "personal"; assistantId?: "welattr"; persisted: false; writesAvailable: false; blockReason: string; capabilities: Capability[] };
const DOMAINS = ["daily", "phone", "message", "email", "calendar", "bank", "legal", "finance", "mmt"] as const;
type Domain = (typeof DOMAINS)[number];
type PlanStep = { title: string; status: string; detail: string };
type Plan = {
  mode: string; assistantId?: "welattr"; domain: Domain; instruction: string; status: "draft_only"; persisted: false; executed: false;
  steps: PlanStep[]; approval: "PENDING"; signatureRequired: boolean; notice: string; hash: string;
};

const DOMAIN_LABEL: Record<Domain, string> = {
  daily: "Günlük", phone: "Telefon", message: "Mesaj", email: "E-posta", calendar: "Takvim",
  bank: "Banka", legal: "Hukuki", finance: "Finans", mmt: "MMT",
};

const API = `${import.meta.env.BASE_URL.replace(/\/$/, "")}/api/personal-assistant`;

class HttpError extends Error { constructor(public status: number) { super(`HTTP ${status}`); } }

async function call<T>(path: string, init: RequestInit, signal: AbortSignal): Promise<T> {
  const res = await fetch(`${API}${path}`, { ...init, credentials: "include", cache: "no-store", signal });
  if (!res.ok) throw new HttpError(res.status);
  return (await res.json()) as T;
}

function isOverview(v: unknown): v is Overview {
  const o = v as Overview;
  return !!o && o.mode === "personal" && o.persisted === false && o.writesAvailable === false && Array.isArray(o.capabilities);
}
function isPlan(v: unknown): v is Plan {
  const p = v as Plan;
  return !!p && p.status === "draft_only" && p.persisted === false && p.executed === false && Array.isArray(p.steps) && typeof p.hash === "string";
}

function errorText(e: unknown): { title: string; text: string; icon: typeof Lock } {
  const s = e instanceof HttpError ? e.status : undefined;
  if (s === 401) return { icon: Lock, title: "Oturum doğrulanamadı (401)", text: "Yeniden giriş yapın." };
  if (s === 403) return { icon: ShieldAlert, title: "Erişim yok (403)", text: "Sunucu bu hesaba kişisel hazırlık modunu açmadı." };
  if (s === 404) return { icon: ShieldAlert, title: "Bu ortamda kapalı (404)", text: "Kişisel asistan uç noktası bu ortamda bulunamadı." };
  if (s && s >= 500) return { icon: WifiOff, title: `Sunucu kullanılamıyor (${s})`, text: "Arka uç yanıt vermedi. Hiçbir işlem yapılmadı ve sonuç taklit edilmedi." };
  if (e instanceof SyntaxError || (e instanceof Error && e.message === "schema")) return { icon: AlertTriangle, title: "Beklenmeyen sunucu yanıtı", text: "Yanıt beklenen biçimde değil; gösterilmedi." };
  return { icon: WifiOff, title: "Bağlantı kurulamadı", text: "Arka uç erişilemiyor. Hiçbir işlem yapılmadı ve sonuç taklit edilmedi." };
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1080px] items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/staff/iletisim-masasi" className="flex shrink-0 items-center gap-1 text-xs text-foreground/55 hover:text-primary" data-testid="link-back-desk"><ChevronLeft size={14} />İletişim masası</Link>
            <span className="truncate text-sm font-bold tracking-[0.18em]">WELAT<span className="font-normal text-foreground/50">TR</span></span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-primary sm:inline">Kişisel hazırlık modu</span>
          </div>
          <UserButton />
        </div>
      </header>
      {children}
    </main>
  );
}

export default function StaffPersonalAssistant() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  useEffect(() => { document.title = "Kişisel Asistan | WelatTR"; }, []);
  if (!import.meta.env.DEV) return <Redirect to="/staff/yonlendir" />;
  if (!isLoaded) return <Shell><div className="mx-auto h-64 max-w-[1080px] animate-pulse bg-card" role="status" aria-label="Yükleniyor" /></Shell>;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  // key on userId: every account change remounts and clears all draft state.
  return <Shell><Assistant key={userId ?? "anon"} /></Shell>;
}

function Assistant() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [reloadTick, setReloadTick] = useState(0);
  const [domain, setDomain] = useState<Domain>("daily");
  const [instruction, setInstruction] = useState("");
  const [plan, setPlan] = useState<Plan | null>(null);
  const [planError, setPlanError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const planAbort = useRef<AbortController | null>(null);

  // Only automatic call: read-only GET.
  useEffect(() => {
    const ac = new AbortController();
    setLoading(true); setLoadError(null);
    call<unknown>("", { method: "GET" }, ac.signal)
      .then((d) => { if (!isOverview(d)) throw new Error("schema"); setOverview(d); })
      .catch((e) => { if (!ac.signal.aborted) { setOverview(null); setLoadError(e); } })
      .finally(() => { if (!ac.signal.aborted) setLoading(false); });
    return () => ac.abort();
  }, [reloadTick]);
  useEffect(() => () => planAbort.current?.abort(), []);

  const trimmed = instruction.trim();
  const valid = trimmed.length >= 3 && trimmed.length <= 3000;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    const ac = new AbortController();
    planAbort.current = ac;
    setBusy(true); setPlan(null); setPlanError(null);
    try {
      // Single explicit POST, no retries. Body limited to instruction + domain.
      const d = await call<unknown>("/plan", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ instruction: trimmed, domain }),
      }, ac.signal);
      if (!isPlan(d)) throw new Error("schema");
      setPlan(d);
    } catch (err) {
      if (!ac.signal.aborted) setPlanError(err);
    } finally {
      if (!ac.signal.aborted) setBusy(false);
      planAbort.current = null;
    }
  }

  const clearAll = () => { planAbort.current?.abort(); setBusy(false); setInstruction(""); setPlan(null); setPlanError(null); };

  return (
    <div className="mx-auto max-w-[1080px] px-4 py-6 md:px-8">
      <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">Kişisel · önizleme · şirket verisinden ayrı</p>
      <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">Kişisel günlük hazırlık</h1>
      <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/60">
        Bu mod yalnız kural tabanlı bir taslak plan üretir. Yapay zekâ modeli çağrılmaz, kendi kendine çalışmaz, hiçbir şey kaydedilmez veya yürütülmez. Şirket kayıtlarına ve şirket bağlantılarına erişmez.
      </p>

      <ul className="mt-4 grid gap-px border border-border bg-border text-xs sm:grid-cols-2" data-testid="list-limits">
        {[
          "Taslak sayfadan ayrıldığınızda kaybolur; kalıcı hafıza henüz yok.",
          "Telefon, banka, takvim veya başka bağlantılara erişim yok.",
          "Anahtar, PIN veya imza hiçbir zaman istenmez; girmeyin.",
          "Yürütme, onay ve imza işlemi bu ekranda bulunmaz.",
        ].map((t) => <li key={t} className="bg-card px-3 py-2 text-foreground/70">{t}</li>)}
      </ul>

      <div className="mt-6 grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <section className="min-w-0 space-y-5">
          <form onSubmit={submit} className="border border-border bg-card p-4" aria-label="Taslak plan">
            <label className="font-mono text-[10px] uppercase tracking-[0.2em] text-foreground/50" htmlFor="pa-domain">Alan</label>
            <div id="pa-domain" className="mt-2 flex flex-wrap gap-px border border-border bg-border text-[11px]" role="radiogroup">
              {DOMAINS.map((d) => (
                <button key={d} type="button" role="radio" aria-checked={domain === d} onClick={() => setDomain(d)}
                  className={`px-3 py-1.5 ${domain === d ? "bg-primary text-primary-foreground" : "bg-card text-foreground/65 hover:text-foreground"}`} data-testid={`button-domain-${d}`}>{DOMAIN_LABEL[d]}</button>
              ))}
            </div>
            <label className="mt-4 block font-mono text-[10px] uppercase tracking-[0.2em] text-foreground/50" htmlFor="pa-instruction">Talimat</label>
            <textarea id="pa-instruction" value={instruction} onChange={(e) => setInstruction(e.target.value)} maxLength={3000} rows={5}
              autoComplete="off" spellCheck
              placeholder="Örn. Yarınki görüşmeler için hazırlık listesi çıkar. Şifre, PIN veya imza yazmayın."
              className="mt-2 w-full resize-y border border-border bg-background px-3 py-2 text-sm leading-6 outline-none focus:border-primary" data-testid="input-instruction" />
            <div className="mt-1 flex justify-between text-[11px] text-foreground/45">
              <span>{trimmed.length > 0 && trimmed.length < 3 ? "En az 3 karakter." : "Bu metin tarayıcıda saklanmaz."}</span>
              <span className="font-mono">{instruction.length}/3000</span>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="submit" disabled={!valid || busy || !overview} className={`${btnPrimary} disabled:opacity-50`} data-testid="button-plan">
                <FileText size={14} />{busy ? "Taslak hazırlanıyor…" : "Taslak plan oluştur"}
              </button>
              <button type="button" onClick={clearAll} className={btnGhost} data-testid="button-clear">Temizle</button>
            </div>
            {!overview && !loading ? <p className="mt-2 text-[11px] text-foreground/50">Arka uç durumu okunamadığı için plan düğmesi kapalı.</p> : null}
          </form>

          {planError ? <ErrorBox e={planError} /> : null}
          {busy ? <div className="h-48 animate-pulse bg-card" role="status" aria-label="Taslak hazırlanıyor" /> : null}
          {plan ? <PlanReport plan={plan} /> : null}
        </section>

        <aside className="min-w-0 space-y-3" aria-label="Kişisel bağlantı durumu">
          <h2 className="font-mono text-[10px] uppercase tracking-[0.2em] text-foreground/50">Kişisel bağlantılar</h2>
          {loading ? <div className="h-40 animate-pulse bg-card" role="status" aria-label="Yükleniyor" /> : loadError ? (
            <ErrorBox e={loadError} onRetry={() => setReloadTick((n) => n + 1)} />
          ) : overview ? (
            <>
              <p className="border-l-2 border-primary bg-primary/10 px-3 py-2 text-xs leading-5" data-testid="text-block-reason">
                Kalıcı kayıt kapalı: {overview.blockReason}
              </p>
              <p className="text-xs text-foreground/60">Doğrulanmış kişisel bağlantı yok. Aşağıdakilerin hiçbiri çalıştırılamaz.</p>
              <ul className="space-y-px border border-border bg-border">
                {overview.capabilities.map((c) => (
                  <li key={c.name} className="bg-card px-3 py-2" data-testid={`row-capability-${c.name}`}>
                    <div className="flex items-center justify-between gap-2 text-xs font-semibold"><span>{c.name}</span><span className="font-mono text-[10px] uppercase text-foreground/45">doğrulanmadı</span></div>
                    <p className="mt-1 text-[11px] leading-5 text-foreground/55">{c.detail}</p>
                  </li>
                ))}
                {overview.capabilities.length === 0 ? <li className="bg-card px-3 py-3 text-xs text-foreground/50">Sunucu yetenek bildirmedi.</li> : null}
              </ul>
            </>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function ErrorBox({ e, onRetry }: { e: unknown; onRetry?: () => void }) {
  const { title, text, icon: Icon } = errorText(e);
  return (
    <div className="border border-red-400/40 bg-red-400/10 px-4 py-3 text-sm" role="alert" data-testid="status-error">
      <p className="flex items-center gap-2 font-semibold"><Icon size={15} />{title}</p>
      <p className="mt-1 text-xs leading-5 text-foreground/70">{text}</p>
      {onRetry ? <button type="button" onClick={onRetry} className={`${btnGhost} mt-3`} data-testid="button-retry"><RefreshCw size={13} />Yeniden oku</button> : null}
    </div>
  );
}

function PlanReport({ plan }: { plan: Plan }) {
  return (
    <article className="border border-border bg-card" data-testid="card-plan">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold">Taslak plan · {DOMAIN_LABEL[plan.domain] ?? plan.domain}</h2>
        <span className="font-mono text-[10px] uppercase tracking-[0.15em] text-primary">yalnız taslak · onay bekliyor</span>
      </header>
      <p className="border-b border-border bg-primary/10 px-4 py-2 text-xs leading-5" data-testid="text-plan-disclaimer">
        Hiçbir işlem yapılmadı ve yapıldığına dair kanıt yok. Bu plan kaydedilmedi; sayfadan ayrılınca kaybolur. Telefon, banka, takvim veya şirket bağlantılarına erişilemez. Kural tabanlı taslaktır, otonom değildir.
      </p>
      <ol className="divide-y divide-border">
        {plan.steps.map((s, i) => (
          <li key={`${i}-${s.title}`} className="grid grid-cols-[28px_1fr] gap-2 px-4 py-3" data-testid={`row-step-${i}`}>
            <span className="font-mono text-xs text-foreground/40">{String(i + 1).padStart(2, "0")}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm font-semibold"><span>{s.title}</span><span className="font-mono text-[10px] uppercase text-foreground/45">{s.status}</span></div>
              <p className="mt-1 text-xs leading-5 text-foreground/60">{s.detail}</p>
            </div>
          </li>
        ))}
      </ol>
      <footer className="space-y-1 border-t border-border px-4 py-3 text-[11px] leading-5 text-foreground/55">
        {plan.signatureRequired ? <p>Bu konu ileride imza gerektirebilir; imza bu ekranda istenmez ve alınmaz.</p> : null}
        <p>{plan.notice}</p>
        <p className="break-all font-mono text-foreground/40">özet: {plan.hash}</p>
      </footer>
    </article>
  );
}
