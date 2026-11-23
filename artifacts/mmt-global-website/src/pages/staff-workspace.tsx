import { useState } from "react";
import { useAuth, useClerk, UserButton } from "@clerk/react";
import {
  getGetStaffAccessQueryKey,
  getGetStaffFounderMatchQueryKey,
  getGetStaffB2BCompanyTaskReportsQueryKey,
  getGetStaffTrialTasksQueryKey,
  useGetStaffAccess,
  useGetStaffFounderMatch,
  useGetStaffB2BCompanyTaskReports,
  useGetStaffTrialTasks,
} from "@workspace/api-client-react";
import { ChevronLeft, ChevronRight, ClipboardCheck, FileText, MapPinned, RefreshCw, Truck, UsersRound } from "lucide-react";
import { Link, Redirect } from "wouter";
import "@/styles/mmt-corporate.css";
import { FounderTrialCandidates } from "@/pages/staff-trial";
import { CorporateFollowUp } from "@/components/corporate-follow-up";
import { GmailIntake } from "@/components/gmail-intake";
import { ManualGeminiReview } from "@/components/manual-gemini-review";

function AccessLoading() {
  return <main className="mmt-management-page"><p className="mmt-note">Yetki kontrol ediliyor…</p></main>;
}

function FounderMatchCheck() {
  const { sessionId } = useAuth();
  const { signOut } = useClerk();
  const [signOutError, setSignOutError] = useState(false);
  const result = useGetStaffFounderMatch({
    query: {
      queryKey: [...getGetStaffFounderMatchQueryKey(), sessionId],
      enabled: false,
      gcTime: 0,
      retry: false,
    },
  });
  const status = result.isSuccess && !result.isFetching ? result.data.status : undefined;
  return (
    <section className="ph-no-capture mt-4 space-y-2" aria-label="Kurucu eşleme kontrolü">
      <button type="button" className="mmt-action-link" data-testid="button-founder-check"
        disabled={!sessionId || result.isFetching} onClick={() => void result.refetch()}>
        {result.isFetching ? "Kontrol ediliyor…" : "Kurucu eşlemesini kontrol et"}
      </button>
      {result.isError && !result.isFetching && <p role="alert" data-testid="error-founder-check">Kontrol tamamlanamadı. Oturumunuzu doğrulayıp yeniden deneyin.</p>}
      {status && <div role="status" data-testid="status-founder-check">
        <strong>{status === "not_configured" ? "Ayar yok" : status === "match" ? "Eşleşiyor" : "Eşleşmiyor"}</strong>
        <p>{status === "not_configured" ? "Bu geliştirme ortamında kurucu hesabı yapılandırılmamış. Yeni hesap açmayın; farklı hesapla giriş yapmak bu ayarı tamamlamaz."
          : status === "match" ? "Bu oturum, yapılandırılmış kurucu hesabıyla eşleşiyor. Panel hâlâ açılmıyorsa sayfayı yenileyin."
          : "Bu oturum, yapılandırılmış kurucu hesabıyla eşleşmiyor. Çıkış yapıp daha önce yetkilendirilmiş kurucu hesabıyla personel girişini açın."}</p>
      </div>}
      {status === "mismatch" && <button type="button" className="mmt-action-link" data-testid="button-founder-switch-account"
        onClick={() => {
          setSignOutError(false);
          void signOut({ redirectUrl: `${import.meta.env.BASE_URL.replace(/\/$/, "")}/staff/giris` })
            .catch(() => setSignOutError(true));
        }}>Çıkış yap ve personel girişini aç</button>}
      {status === "mismatch" && signOutError && <p role="alert">Çıkış tamamlanamadı. Yeniden deneyin.</p>}
    </section>
  );
}

function AccessDenied({ founderCheck = false }: { founderCheck?: boolean }) {
  return (
    <main className="mmt-management-page">
      <section className="mmt-panel">
        <h1 className="mmt-management-title">Bu çalışma alanına erişim yetkiniz yok.</h1>
        <p className="mmt-management-sub">{founderCheck ? "Bu panel kurucu yetkisi gerektirir. Firma üyeliği veya personel rolü tek başına yeterli değildir." : "Mevcut hesabınıza personel veya kurucu yetkisi tanımlı değil. Yeni hesap oluşturmak yerine yetkili hesabınızla oturum açın."}</p>
        {founderCheck && import.meta.env.DEV && <FounderMatchCheck />}
        <Link href="/b2b-agi/panel" className="mmt-action-link">Şirket paneline dön</Link>
        <UserButton />
      </section>
    </main>
  );
}

export function isStaffAccessDenied(error: unknown) {
  return typeof error === "object" && error !== null &&
    "status" in error && error.status === 403;
}

export function StaffAccessUnavailable({ retry }: { retry: () => void }) {
  return (
    <main className="mmt-management-page">
      <section className="mmt-panel">
        <h1 className="mmt-management-title">Erişim kontrolü tamamlanamadı</h1>
        <p className="mmt-management-sub">Oturum veya bağlantı şu anda doğrulanamadı. Bu durum tek başına yetkiniz olmadığı anlamına gelmez.</p>
        <button type="button" onClick={retry} className="mmt-action-link">Yeniden dene</button>
      </section>
    </main>
  );
}

export function StaffWorkspaceRedirect() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const access = useGetStaffAccess({ query: { queryKey: [...getGetStaffAccessQueryKey(), userId], enabled: isLoaded && Boolean(isSignedIn), refetchOnMount: "always" } });
  const trial = useGetStaffTrialTasks({ page: 1, pageSize: 1 }, {
    query: {
      queryKey: getGetStaffTrialTasksQueryKey({ page: 1, pageSize: 1 }),
      enabled: import.meta.env.DEV && access.isError && isStaffAccessDenied(access.error),
      retry: false,
    },
  });
  if (!isLoaded) return <AccessLoading />;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  if (access.isPending) return <AccessLoading />;
  if (access.isError && isStaffAccessDenied(access.error)) {
    if (!import.meta.env.DEV) return <AccessDenied />;
    if (trial.isPending) return <AccessLoading />;
    if (trial.isSuccess) return <Redirect to="/staff/operasyon-masasi" />;
    if (trial.isError && isStaffAccessDenied(trial.error)) return <AccessDenied />;
    return <StaffAccessUnavailable retry={() => void trial.refetch()} />;
  }
  if (access.isError || !access.data) return <StaffAccessUnavailable retry={() => void access.refetch()} />;
  return <Redirect to={access.data.workspace} />;
}

const founderPanels = [
  {
    title: "Lojistik operasyon",
    icon: Truck,
    text: "Yük talepleri, taşıyıcı değerlendirmesi, teklifler ve sevkiyat takibi. Kayıtlar manueldir; mesaj, sözleşme veya ödeme işlemi yapılmaz.",
    href: "/staff/lojistik-operasyon",
    link: "Operasyon masasını aç",
  },
  {
    title: "Çelik Kubbe / MMT Nexus",
    icon: ClipboardCheck,
    text: "Shopify rezervasyon ve finansman ilgi kayıtları; otomatik onay veya para aktarımı yoktur.",
    href: "/staff/nexus-denetim",
    link: "Denetim masasını aç",
  },
  {
    title: "Bekleyen kararlar ve onaylar",
    icon: ClipboardCheck,
    text: "Bu görünümde canlı onay verisi sunulmuyor. Kurucu kapsamındaki gerçek doğrulama araçlarını açın.",
    href: "/staff/b2b-dogrulamalar",
    link: "Firma doğrulamalarını aç",
  },
  {
    title: "Devam eden ve geciken işler",
    icon: FileText,
    text: "Görev ilerleme raporları, kurucuya özel salt okunur uç noktadan sayfalanarak sunulur.",
    href: "/staff/yonetim-paneli",
    link: "Bu görünümde kal",
  },
  {
    title: "Ekip ve bölgeler",
    icon: UsersRound,
    text: "Şirket paneli ve ekip atama verileri kurucu allowlist erişimiyle doğrulanmış değildir; burada canlı ekip veya bölge bilgisi bulunmaz.",
    href: "/staff/yonetim-paneli",
    link: "Bu görünümde kal",
  },
  {
    title: "Son etkinlikler ve bildirimler",
    icon: MapPinned,
    text: "Bu bölüm henüz canlı etkinlik verisi göstermiyor; bildirim veya global kuyruk sunmuyor.",
    href: "/staff/medya-merkezi",
    link: "Medya Merkezi'ni aç",
  },
];

export function FounderDashboard() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const access = useGetStaffAccess({ query: { queryKey: [...getGetStaffAccessQueryKey(), userId], enabled: isLoaded && Boolean(isSignedIn && userId), refetchOnMount: "always" } });
  if (!isLoaded) return <AccessLoading />;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  if (access.isPending) return <AccessLoading />;
  // The server's founder allowlist is the source of founder access.
  if (access.isError && isStaffAccessDenied(access.error)) return <AccessDenied founderCheck />;
  if (access.isError || !access.data) return <StaffAccessUnavailable retry={() => void access.refetch()} />;
  if (access.data.role !== "founder") return <AccessDenied founderCheck />;

  return (
    <main className="mmt-management-page">
      <div className="mmt-management-shell">
        <header className="mmt-management-topbar">
          <Link href="/" className="mmt-brand">MMT <span>GLOBAL</span></Link>
          <nav className="mmt-management-nav" aria-label="Kurucu çalışma alanı">
            <Link href="/staff/yonetim-paneli" aria-current="page">Genel bakış</Link>
            <Link href="/staff/b2b-dogrulamalar">Firma doğrulaması</Link>
            <Link href="/staff/medya-merkezi">Medya Merkezi</Link>
            <Link href="/staff/insaat-teklifleri">İnşaat teklifleri</Link>
            <Link href="/staff/lojistik-ilanlari">Lojistik İlanları</Link>
            {import.meta.env.DEV ? <Link href="/staff/iletisim-masasi" data-testid="link-communication-desk">İletişim Masası (önizleme)</Link> : null}
            {import.meta.env.DEV ? <Link href="/staff/iletisim-masasi/simulasyon" data-testid="link-three-agent-simulation">İletişim Masası · yerel üç ajan simülasyonu</Link> : null}
            {import.meta.env.DEV ? <Link href="/staff/finance-analysis" data-testid="link-finance-analysis">Finans Analizi (kapalı pilot)</Link> : null}
          </nav>
          <UserButton />
        </header>
        <div className="mmt-management-header">
          <div>
            <p className="mmt-kicker">Kurucu çalışma alanı</p>
            <h1 className="mmt-management-title">Yönetim görünümü</h1>
            <p className="mmt-management-sub">Mevcut araçlara hızlı erişim. Bu özet canlı metrik veya küresel iş kuyruğu sunmaz.</p>
          </div>
          <span className="mmt-user">Kurucu</span>
        </div>
        <div className="mmt-dashboard-grid">
          {founderPanels.map(({ title, icon: Icon, text, href, link }) => (
            <section className="mmt-panel" key={title}>
              <h2><Icon size={18} aria-hidden="true" />{title}</h2>
              <p className="mmt-empty-state">{text}</p>
              <Link href={href} className="mmt-action-link">{link} <span aria-hidden="true">→</span></Link>
            </section>
          ))}
        </div>
        <FounderTaskReports key={userId} userId={userId} />
        {import.meta.env.DEV && <FounderMatchCheck />}
        {import.meta.env.DEV ? <FounderTrialCandidates /> : null}
        <p className="mmt-note">Erişim, mevcut personel rolü ve kapsamıyla sınırlıdır. Bu sayfa yeni yetki sağlamaz.</p>
      </div>
    </main>
  );
}

function FounderTaskReports({ userId }: { userId: string | null | undefined }) {
  const [page, setPage] = useState(1);
  const reports = useGetStaffB2BCompanyTaskReports(
    { page, pageSize: 25 },
    {
      query: {
        queryKey: [...getGetStaffB2BCompanyTaskReportsQueryKey({ page, pageSize: 25 }), userId],
        retry: false,
      },
    },
  );

  return (
    <>
    {import.meta.env.DEV && <>
      <CorporateFollowUp userId={userId} reports={reports.isSuccess ? reports.data.items : []} onOpenReports={() => document.getElementById("founder-task-reports-title")?.focus()} />
      <GmailIntake userId={userId} />
    </>}
    <section className="mmt-panel" aria-labelledby="founder-task-reports-title">
      <h2 id="founder-task-reports-title" tabIndex={-1}><FileText size={18} aria-hidden="true" />Firma görev ilerleme raporları</h2>
      <p className="mmt-management-sub">Kurucu allowlist erişimiyle sunulan salt okunur kayıtlar. Üye iletişim bilgileri gösterilmez.</p>
      {reports.isPending ? <p className="mmt-empty-state" role="status">Görev raporları yükleniyor…</p> : null}
      {reports.isError ? (
        <div className="mmt-empty-state" role="alert">
          <p>Görev raporları yüklenemedi. Erişim veya bağlantı doğrulanamadı.</p>
          <button type="button" onClick={() => void reports.refetch()} className="mmt-action-link"><RefreshCw size={15} /> Yeniden dene</button>
        </div>
      ) : null}
      {reports.isSuccess && reports.data.items.length === 0 ? (
        <p className="mmt-empty-state">Henüz görev ilerleme raporu bulunmuyor.</p>
      ) : null}
      {reports.data?.items.length ? (
        <>
          <div className="mt-5 grid gap-3">
            {reports.data.items.map((report) => (
              <article key={report.id} className="min-w-0 border border-[var(--line)] bg-[var(--paper)] p-4">
                <div className="flex flex-col justify-between gap-2 sm:flex-row">
                  <div className="min-w-0">
                    <p className="mmt-kicker">{report.taskArea} · Firma #{report.businessProfileId}</p>
                    <h3 className="mt-2 break-words font-semibold">{report.taskTitle}</h3>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--muted)]">Görev #{report.taskId}</span>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ink)]">{report.content}</p>
                <p className="mt-3 text-xs text-[var(--muted)]">Üye #{report.authorMemberId} · {new Date(report.createdAt).toLocaleString("tr-TR")}</p>
                <ManualGeminiReview target={{ kind: "task", id: report.taskId }} />
              </article>
            ))}
          </div>
          <div className="mt-5 flex items-center justify-between gap-3 text-sm">
            <button type="button" disabled={page <= 1 || reports.isFetching} onClick={() => setPage((current) => current - 1)} className="mmt-action-link disabled:opacity-40"><ChevronLeft size={16} /> Önceki</button>
            <span className="text-xs text-[var(--muted)]">{reports.data.page}. sayfa</span>
            <button type="button" disabled={!reports.data.hasMore || reports.isFetching} onClick={() => setPage((current) => current + 1)} className="mmt-action-link disabled:opacity-40">Sonraki <ChevronRight size={16} /></button>
          </div>
        </>
      ) : null}
    </section>
    </>
  );
}