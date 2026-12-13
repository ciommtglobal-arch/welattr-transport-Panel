import { useState } from "react";
import { useAuth, UserButton } from "@clerk/react";
import {
  getGetStaffAccessQueryKey,
  getGetStaffFounderMatchQueryKey,
  getGetStaffB2BCompanyTaskReportsQueryKey,
  getGetStaffTrialTasksQueryKey,
  getGetCioTaskBoardQueryKey,
  useGetStaffAccess,
  useGetStaffFounderMatch,
  useGetStaffB2BCompanyTaskReports,
  useGetStaffTrialTasks,
  useGetCioTaskBoard,
} from "@workspace/api-client-react";
import { ArrowUpRight, Bot, BriefcaseBusiness, Building2, ChevronLeft, ChevronRight, CircleHelp, FileSignature, FileText, Globe, Layers, MessagesSquare, Radio, RefreshCw, ShieldCheck, Truck, Wallet } from "lucide-react";
import { Link, Redirect } from "wouter";
import "@/styles/mmt-corporate.css";
import { useI18n } from "@/lib/i18n";
import { getFleetCopy } from "@/lib/fleet-copy";
import { maskSensitiveText } from "@/lib/cio-integration-monitoring";
import { FounderTrialCandidates } from "@/pages/staff-trial";
import { CorporateFollowUp } from "@/components/corporate-follow-up";
import { GmailIntake } from "@/components/gmail-intake";
import { OfficialNotices } from "@/components/official-notices";
import { ManagementFlow } from "@/components/mmt-management-flow";
import { ManualGeminiReview } from "@/components/manual-gemini-review";
import { CioControlCenter } from "@/components/cio-control-center";
import { CioIntegrationMonitoring } from "@/components/cio-control-center";
import { projectCioTaskBoard } from "@/lib/cio-task-board";

function AccessLoading() {
  return <main className="mmt-management-page"><p className="mmt-note">Yetki kontrol ediliyor…</p></main>;
}

export function FounderMatchCheck() {
  const { sessionId } = useAuth();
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
      <button type="button" className="mmt-action-link min-h-11" data-testid="button-founder-check"
        disabled={!sessionId || result.isFetching} onClick={() => void result.refetch()}>
        {result.isFetching ? "Kontrol ediliyor…" : "Kurucu eşlemesini kontrol et"}
      </button>
      {result.isError && !result.isFetching && <p role="alert" data-testid="error-founder-check">Kontrol tamamlanamadı. Oturumunuzu doğrulayıp yeniden deneyin.</p>}
      {status && <p role="status" data-testid="status-founder-check">
        <strong>{status === "not_configured" ? "Ayar yok" : status === "match" ? "Eşleşiyor" : "Eşleşmiyor"}</strong>
      </p>}
    </section>
  );
}

function AccessDenied({ founderCheck = false }: { founderCheck?: boolean }) {
  return (
    <main className="mmt-management-page">
      <section className="mmt-panel">
        <h1 className="mmt-management-title">Bu çalışma alanına erişim yetkiniz yok.</h1>
        <p className="mmt-management-sub">{founderCheck ? "Bu panel kurucu yetkisi gerektirir. Firma üyeliği veya personel rolü tek başına yeterli değildir." : "Mevcut hesabınıza personel veya kurucu yetkisi tanımlı değil. Yeni hesap oluşturmak yerine yetkili hesabınızla oturum açın."}</p>
        {import.meta.env.DEV && <FounderMatchCheck />}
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

export function FounderDashboard() {
  const { isLoaded, isSignedIn, userId } = useAuth();
  const { t, locale } = useI18n();
  const access = useGetStaffAccess({ query: { queryKey: [...getGetStaffAccessQueryKey(), userId], enabled: isLoaded && Boolean(isSignedIn && userId), refetchOnMount: "always" } });
  if (!isLoaded) return <AccessLoading />;
  if (!isSignedIn) return <Redirect to="/staff/giris" />;
  if (access.isPending) return <AccessLoading />;
  // The server's founder allowlist is the source of founder access.
  if (access.isError && isStaffAccessDenied(access.error)) return <AccessDenied founderCheck />;
  if (access.isError || !access.data) return <StaffAccessUnavailable retry={() => void access.refetch()} />;
  if (access.data.role !== "founder") return <AccessDenied founderCheck />;

  const fleetCopy = getFleetCopy(locale);
  const routes = [
    { title: t("founder_logistics"), description: t("founder_logistics_desc"), href: "/staff/lojistik-operasyon", icon: Truck },
    { title: t("founder_fleet"), description: fleetCopy.dashboardDescription, href: "/staff/lojistik-filo", icon: Truck },
    { title: t("founder_pool"), description: t("founder_pool_desc"), href: "/staff/lojistik-havuzu", icon: Layers },
    { title: t("founder_listings"), description: t("founder_listings_desc"), href: "/staff/lojistik-ilanlari", icon: BriefcaseBusiness },
    { title: t("founder_customer_portal"), description: t("founder_customer_portal_desc"), href: "/lojistik", icon: Globe },
    { title: t("founder_network"), description: t("founder_network_desc"), href: "/b2b-agi", icon: Globe },
    { title: t("founder_nexus"), description: t("founder_nexus_desc"), href: "/staff/nexus-denetim", icon: ShieldCheck },
    { title: t("founder_approvals"), description: t("founder_approvals_desc"), href: "/staff/b2b-dogrulamalar", icon: Building2 },
    { title: t("founder_construction"), description: t("founder_construction_desc"), href: "/staff/insaat-teklifleri", icon: FileText },
    { title: t("founder_media"), description: t("founder_media_desc"), href: "/staff/medya-merkezi", icon: Radio },
    { title: t("founder_ai"), description: t("founder_ai_desc"), href: "/staff/gemini", icon: Bot },
  ];
  const unavailable = [
    { key: "company", title: t("founder_company"), description: t("founder_company_desc"), icon: Building2 },
    { key: "global-structure", title: t("founder_global_structure"), description: t("founder_global_structure_desc"), icon: BriefcaseBusiness },
    { key: "trade", title: t("founder_trade"), description: t("founder_trade_desc"), icon: Building2 },
    { key: "finance", title: t("founder_finance"), description: t("founder_finance_desc"), icon: Wallet },
    { key: "contracts", title: t("founder_contracts"), description: t("founder_contracts_desc"), icon: FileSignature },
    { key: "investments", title: t("founder_investments"), description: t("founder_investments_desc"), icon: Wallet },
    { key: "store", title: t("founder_store"), description: t("founder_store_desc"), icon: BriefcaseBusiness },
    { key: "technology", title: t("founder_technology"), description: t("founder_technology_desc"), icon: CircleHelp },
    { key: "legal", title: t("founder_legal"), description: t("founder_legal_desc"), icon: FileSignature },
    { key: "people", title: t("founder_people"), description: t("founder_people_desc"), icon: Building2 },
    { key: "sustainability", title: t("founder_sustainability"), description: t("founder_sustainability_desc"), icon: CircleHelp },
    { key: "communications", title: t("founder_communications"), description: t("founder_communications_desc"), icon: MessagesSquare },
    { key: "channels", title: t("founder_channels"), description: t("founder_channels_desc"), icon: Radio },
    { key: "approval-queue", title: t("founder_board"), description: t("founder_board_dev"), icon: CircleHelp },
  ];
  const welattrAreas = [
    { key: "search", title: t("founder_welattr_search"), description: t("founder_welattr_search_desc") },
    { key: "store", title: t("founder_welattr_store"), description: t("founder_unverified") },
    { key: "workspace", title: t("founder_welattr_workspace"), description: t("founder_unverified") },
    { key: "academy", title: t("founder_welattr_academy"), description: t("founder_unverified") },
    { key: "ai", title: t("founder_welattr_ai"), description: t("founder_unverified") },
    { key: "social", title: t("founder_welattr_social"), description: t("founder_welattr_social_desc") },
  ];

  return (
    <main className="mmt-management-page mmt-founder" data-testid="founder-workspace">
      <div className="mmt-management-shell">
        <header className="mmt-management-topbar">
          <Link href="/" className="mmt-brand">MMT <span>GLOBAL</span></Link>
          <nav className="mmt-management-nav" aria-label={t("founder_nav")} data-testid="founder-navigation">
            <Link href="/staff/yonetim-paneli" aria-current="page" data-testid="link-founder-overview">{t("founder_overview")}</Link>
            <Link href="/staff/lojistik-operasyon" data-testid="link-founder-logistics">{t("founder_logistics")}</Link>
            <Link href="/staff/lojistik-havuzu" data-testid="link-founder-logistics-pool">{t("founder_pool")}</Link>
            <Link href="/staff/b2b-dogrulamalar" data-testid="link-founder-verifications">{t("founder_approvals")}</Link>
            <Link href="/staff/medya-merkezi" data-testid="link-founder-media">{t("founder_media")}</Link>
            <Link href="/staff/gemini" data-testid="link-founder-gemini">{t("founder_ai")}</Link>
          </nav>
          <UserButton />
        </header>
        <section className="founder-intro" aria-labelledby="founder-title">
          <div>
            <p className="mmt-kicker">{t("founder_access")}</p>
            <h1 id="founder-title" className="mmt-management-title">{t("founder_title")}</h1>
            <p className="mmt-management-sub">{t("founder_subtitle")}</p>
            <div className="founder-brandline">
              <p dir="auto" data-testid="text-founder-slogan">{t("founder_slogan")}</p>
              <span dir="auto" data-testid="text-founder-cio">{t("founder_cio")}</span>
            </div>
          </div>
          <div className="founder-ledger" data-testid="text-founder-cockpit-scope">
            <strong>{t("founder_context")}</strong>
            <span>{t("founder_scope_desc")}</span>
          </div>
        </section>
        {import.meta.env.DEV && <FounderTaskReports key={userId} userId={userId} />}
        <section className="founder-section" id="operations" aria-labelledby="founder-operations-title">
          <div className="founder-section-heading">
            <div>
              <h2 id="founder-operations-title">{t("founder_operations")}</h2>
              <p>{t("founder_operations_desc")}</p>
            </div>
            <span className="mmt-user">{t("founder_access")}</span>
          </div>
          <div className="founder-route-grid">
            {routes.map(({ title, description, href, icon: Icon }) => (
              <Link href={href} className="founder-route-card" key={href} data-testid={`link-founder-operation-${href.split("/").pop()}`}>
                <Icon size={17} aria-hidden="true" />
                <span><strong>{title}</strong><small>{description}</small></span>
                <ArrowUpRight size={15} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
        <section className="founder-section" aria-labelledby="founder-unavailable-title">
          <div className="founder-section-heading">
            <div>
              <h2 id="founder-unavailable-title">{t("founder_modules")}</h2>
              <p>{t("founder_modules_desc")}</p>
            </div>
          </div>
          <p className="founder-group-label">{t("founder_unverified")}</p>
          <div className="founder-route-grid">
            {unavailable.map(({ key, title, description, icon: Icon }) => (
              <article className="founder-route-card founder-unavailable" key={key} data-testid={`status-founder-module-${key}`}>
                <Icon size={17} aria-hidden="true" />
                <span><strong>{title}</strong><small>{description}</small><span className="founder-status">{t("founder_unverified")}</span></span>
                <CircleHelp size={15} aria-hidden="true" />
              </article>
            ))}
          </div>
          <section className="founder-separation" data-testid="status-welattr-separate">
            <h3>{t("founder_welattr")}</h3>
            <p>{t("founder_welattr_desc")} <strong>{t("founder_unverified")}</strong></p>
            <h4>{t("founder_welattr_nav")}</h4>
            <div className="founder-welattr-grid" role="list">
              {welattrAreas.map((area) => (
                <article className="founder-welattr-item" role="listitem" key={area.key} data-testid={`status-welattr-area-${area.key}`}>
                  <strong>{area.title}</strong>
                  <small>{area.description}</small>
                  <span>{t("founder_unverified")}</span>
                </article>
              ))}
            </div>
          </section>
        </section>
        {!import.meta.env.DEV && <FounderTaskReports key={userId} userId={userId} />}
        {import.meta.env.DEV && <FounderMatchCheck />}
        {import.meta.env.DEV ? <FounderTrialCandidates /> : null}
        <p className="mmt-note" data-testid="text-founder-scope-note">{t("founder_scope_desc")}</p>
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
        refetchOnMount: "always",
        retry: false,
      },
    },
  );

  return (
    <>
    {!import.meta.env.DEV && <CioIntegrationMonitoring reportConnection={reports.isPending ? "loading" : reports.isSuccess ? "verified" : "unverified"} />}
    {import.meta.env.DEV && <>
      <FounderProjectBoard userId={userId} reportConnection={reports.isPending ? "loading" : reports.isSuccess ? "verified" : "unverified"} />
      <ManagementFlow />
      <OfficialNotices key={userId} userId={userId} />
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
                    <p className="mmt-kicker">{maskSensitiveText(report.taskArea)}</p>
                    <h3 className="mt-2 break-words font-semibold">{maskSensitiveText(report.taskTitle)}</h3>
                  </div>
                </div>
                <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--ink)]">{maskSensitiveText(report.content)}</p>
                <p className="mt-3 text-xs text-[var(--muted)]">{new Date(report.createdAt).toLocaleString()}</p>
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

function FounderProjectBoard({ userId, reportConnection }: {
  userId: string | null | undefined;
  reportConnection: "loading" | "verified" | "unverified";
}) {
  const board = useGetCioTaskBoard({
    query: {
      queryKey: [...getGetCioTaskBoardQueryKey(), userId],
      enabled: Boolean(userId),
      refetchOnMount: "always",
      gcTime: 0,
      retry: false,
      select: ({ source, markdown, internalReview }) => ({ ...projectCioTaskBoard(source, markdown), internalReview }),
    },
  });
  return (
    <div id="cio-kontrol-merkezi">
      <CioControlCenter
        board={board.isSuccess ? { state: "ready", ...board.data } : { state: board.isError ? "error" : "loading" }}
        retry={() => void board.refetch()}
        reportConnection={reportConnection}
      />
    </div>
  );
}