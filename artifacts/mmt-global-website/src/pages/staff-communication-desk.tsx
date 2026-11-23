import { ManualGeminiReview } from "@/components/manual-gemini-review";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { UserButton, useAuth } from "@clerk/react";
import { Link, Redirect } from "wouter";
import { getGetCommunicationDeskQueryKey, useGetCommunicationDesk, type DeskSection } from "@workspace/api-client-react";
import { AlertTriangle, ChevronLeft, Lock, RefreshCw, ShieldAlert, WifiOff } from "lucide-react";
import { btnGhost, btnPrimary, classifyError, errorStatus } from "@/components/logistics-ops/shared";
import { AiConversationPanel } from "@/components/communication-desk/desk-ai-panel";
import { ItemDetail, RecordForm, SectionList, sectionMeta } from "@/components/communication-desk/desk-parts";

const ORDER: DeskSection["key"][] = ["tasks", "approvals", "reports", "messages", "notifications", "ai", "memory", "history"];
const POLL_MS = 30_000;
const MAX_POLLS = 20;

function Shell({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-[100dvh] overflow-x-hidden bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/90 backdrop-blur">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-3 px-4 py-3 md:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <Link href="/staff/yonlendir" className="flex shrink-0 items-center gap-1 text-xs text-foreground/55 hover:text-primary"><ChevronLeft size={14} />Çalışma alanı</Link>
            <span className="truncate text-sm font-bold tracking-[0.18em]">MMT <span className="font-normal text-foreground/50">CONNECT</span></span>
            <span className="hidden font-mono text-[10px] uppercase tracking-[0.2em] text-primary sm:inline">İletişim ve çalışma masası</span>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <Link href="/staff/kisisel-asistan" className="text-xs text-foreground/55 hover:text-primary" data-testid="link-personal-assistant">Kişisel asistan</Link>
            <UserButton />
          </div>
        </div>
      </header>
      {children}
    </main>
  );
}

function Centered({ title, text, action, icon: Icon }: { title: string; text: string; action?: ReactNode; icon: typeof Lock }) {
  return (
    <section className="mx-auto flex min-h-[60dvh] max-w-lg flex-col items-center justify-center px-5 text-center" role="alert">
      <Icon className="h-10 w-10 text-primary" strokeWidth={1.5} />
      <h1 className="mt-5 text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="mt-3 text-sm leading-7 text-foreground/60">{text}</p>
      {action ? <div className="mt-6 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </section>
  );
}

function Skeleton() {
  return (
    <div className="mx-auto grid max-w-[1280px] gap-4 px-4 py-8 md:px-8 lg:grid-cols-[220px_1fr_380px]" role="status" aria-label="Yükleniyor">
      <div className="h-64 animate-pulse bg-card" /><div className="space-y-3">{[0, 1, 2, 3].map((i) => <div key={i} className="h-20 animate-pulse bg-card" />)}</div><div className="h-80 animate-pulse bg-card" />
    </div>
  );
}

export default function StaffCommunicationDesk() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  useEffect(() => { document.title = "İletişim Masası | MMT Connect"; }, []);
  if (!import.meta.env.DEV) return <Redirect to="/staff/yonlendir" />;
  if (!isLoaded) return <Shell><Skeleton /></Shell>;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  return <Shell><Desk key={userId ?? "anon"} userId={userId ?? ""} /></Shell>;
}

function Desk({ userId }: { userId: string }) {
  const key = useMemo(() => [...getGetCommunicationDeskQueryKey(), userId] as const, [userId]);
  const desk = useGetCommunicationDesk({
    query: {
      queryKey: key,
      staleTime: 15_000,
      refetchOnWindowFocus: true,
      retry: (n, e) => { const s = errorStatus(e); return s !== 401 && s !== 403 && s !== 404 && s !== 503 && n < 2; },
      refetchInterval: (q) => (q.state.dataUpdateCount < MAX_POLLS && !q.state.error ? POLL_MS : false),
    },
  });
  const [active, setActive] = useState<DeskSection["key"]>("tasks");
  const [taskFilter, setTaskFilter] = useState<"all" | "mine" | "team">("all");
  const [selected, setSelected] = useState<string | null>(null);

  if (desk.isPending) return <Skeleton />;
  if (desk.isError && !desk.data) {
    const s = errorStatus(desk.error);
    const retry = <button type="button" className={btnPrimary} onClick={() => void desk.refetch()}><RefreshCw size={14} />Yeniden dene</button>;
    if (s === 401) return <Centered icon={Lock} title="Oturum doğrulanamadı (401)" text="Yeniden giriş yapın." action={<Link href="/staff/giris" className={btnPrimary}>Girişe git</Link>} />;
    if (s === 403) return <Centered icon={ShieldAlert} title="Erişim yok (403)" text="Bu masa kurucuya ve aktif şirket üyelerine açıktır. Sunucu bu hesabı tanımadı." action={<Link href="/staff/yonlendir" className={btnGhost}>Geri dön</Link>} />;
    if (s === 404) return <Centered icon={ShieldAlert} title="Bu ortamda kapalı" text="İletişim masası yalnız önizleme ortamında etkindir." />;
    if (classifyError(desk.error) === "schema") return <Centered icon={AlertTriangle} title="Beklenmeyen sunucu yanıtı" text="Yanıt beklenen biçimde değil." action={retry} />;
    return <Centered icon={WifiOff} title="Masa yüklenemedi" text="Bağlantı veya sunucu hatası. Bu, kayıt olmadığı anlamına gelmez." action={retry} />;
  }

  const data = desk.data!;
  const sections = ORDER.map((k) => data.sections.find((s) => s.key === k)).filter((s): s is DeskSection => Boolean(s));
  const current = sections.find((s) => s.key === active) ?? sections[0];
  const selItem = current?.items.find((i) => i.id === selected);
  const openItem = (id: string) => { const s = sections.find((x) => x.items.some((i) => i.id === id)); if (s) { setActive(s.key); setSelected(id); } };
  const polling = desk.dataUpdatedAt && desk.data ? new Date(desk.dataUpdatedAt).toLocaleTimeString("tr-TR") : "";

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 md:px-8">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.2em] text-primary">{data.isFounder ? "Kurucu" : "Şirket üyesi"} · önizleme</p>
          <h1 className="mt-1 text-3xl font-semibold tracking-tight md:text-4xl">Merkezi iletişim ve çalışma masası</h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-foreground/60">Burada yalnız gerçekten kayıtlı işler ve açıkça kaydedilmiş kararlar görünür. Kendi kendine çalışan yapay zekâ ajanı yoktur; ChatGPT veya Gemini yalnız kurucu açıkça istediğinde çağrılır ve her yanıt CIO kararını bekler.</p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.12em] text-foreground/45">
          <span>{desk.isFetching ? "yenileniyor" : `son: ${polling}`}</span>
          <button type="button" onClick={() => void desk.refetch()} className={btnGhost} data-testid="button-refresh"><RefreshCw size={13} className={desk.isFetching ? "animate-spin" : ""} />Yenile</button>
        </div>
      </div>

      {desk.isError ? <p className="mt-3 flex items-start gap-2 border-l-2 border-red-400 bg-red-400/10 px-3 py-2 text-xs text-red-200" role="alert"><WifiOff size={14} className="mt-0.5 shrink-0" />Son yenileme başarısız; gösterilen veriler eskimiş olabilir. Otomatik yenileme durdu.</p> : null}

      <AiConversationPanel sections={sections} isFounder={data.isFounder} writesAvailable={data.writesAvailable} writeBlockReason={data.writeBlockReason} models={data.aiModels} onOpenItem={openItem} />
      {data.isFounder && selItem?.taskId && <ManualGeminiReview target={{ kind: "task", id: selItem.taskId }} />}

      <div className="mt-6 grid gap-5 lg:grid-cols-[220px_minmax(0,1fr)_380px]">
        <nav aria-label="Bölümler" className="-mx-4 flex gap-px overflow-x-auto border-y border-border bg-border px-4 lg:mx-0 lg:flex-col lg:self-start lg:border lg:px-0">
          {sections.map((s) => {
            const pending = s.items.filter((i) => i.status === "pending_review").length;
            return (
              <button key={s.key} type="button" onClick={() => { setActive(s.key); setSelected(null); }} aria-current={active === s.key}
                className={`flex shrink-0 items-center justify-between gap-3 px-3 py-2.5 text-left text-xs font-semibold transition-colors ${active === s.key ? "bg-primary text-primary-foreground" : "bg-card text-foreground/70 hover:text-foreground"}`} data-testid={`tab-${s.key}`}>
                <span>{sectionMeta[s.key].label}</span>
                <span className="font-mono text-[10px]">{s.state === "unavailable" ? "!" : pending ? `${pending}*` : s.items.length}</span>
              </button>
            );
          })}
        </nav>

        <section className="min-w-0" aria-label={current ? sectionMeta[current.key].label : "Bölüm"}>
          {current ? (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs text-foreground/55">{sectionMeta[current.key].hint}</p>
                {current.key === "tasks" ? (
                  <div className="flex gap-px border border-border bg-border text-[11px]">
                    {(["all", "mine", "team"] as const).map((f) => (
                      <button key={f} type="button" onClick={() => setTaskFilter(f)} className={`px-3 py-1 ${taskFilter === f ? "bg-primary text-primary-foreground" : "bg-card text-foreground/65"}`} data-testid={`filter-${f}`}>{f === "all" ? "Tümü" : f === "mine" ? "Benim" : "Ekip"}</button>
                    ))}
                  </div>
                ) : null}
              </div>
              <SectionList section={current} isFounder={data.isFounder} selectedId={selected} onSelect={setSelected} filter={current.key === "tasks" ? taskFilter : "all"} />
            </>
          ) : <p className="text-sm text-foreground/55">Sunucu bölüm döndürmedi.</p>}
        </section>

        <aside className="min-w-0 space-y-5">
          {selItem && current ? <ItemDetail key={`${selItem.id}:${selItem.version ?? 0}`} item={selItem} sectionKey={current.key} isFounder={data.isFounder} writesAvailable={data.writesAvailable} /> : (
            <p className="border border-dashed border-border px-4 py-6 text-center text-xs text-foreground/50">Ayrıntı ve karar için listeden bir kayıt seçin.</p>
          )}
          <RecordForm isFounder={data.isFounder} writesAvailable={data.writesAvailable} writeBlockReason={data.writeBlockReason} />
        </aside>
      </div>
    </div>
  );
}
