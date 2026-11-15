import { useEffect } from "react";
import { UserButton, useAuth } from "@clerk/react";
import { Link, Redirect } from "wouter";
import { LocalSimulationPanel } from "@/components/communication-desk/local-simulation-panel";

export default function StaffCommunicationSimulation() {
  const { isLoaded, isSignedIn } = useAuth();
  useEffect(() => { document.title = "Yerel üç ajan simülasyonu | MMT Connect"; }, []);

  if (!import.meta.env.DEV) return <Redirect to="/staff/yonlendir" />;
  if (!isLoaded) {
    return <main className="min-h-[100dvh] bg-background p-6 text-foreground" role="status">Oturum denetleniyor…</main>;
  }
  if (!isSignedIn) return <Redirect to="/staff/giris" />;

  return (
    <main className="min-h-[100dvh] bg-background text-foreground">
      <header className="border-b border-border">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <Link href="/staff/yonetim-paneli" className="text-xs text-foreground/55 hover:text-primary">Çalışma alanı</Link>
            <p className="mt-1 text-sm font-bold tracking-[0.15em]">MMT <span className="font-normal text-foreground/50">CONNECT</span></p>
          </div>
          <UserButton />
        </div>
      </header>
      <div className="mx-auto max-w-5xl space-y-5 px-4 py-6 md:py-10">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-primary">Communication Desk · geliştirme</p>
          <h1 className="mt-2 text-2xl font-semibold md:text-3xl">Üç ajanlı kapalı test alanı</h1>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-foreground/60">
            Bu bağımsız ekran Communication Desk API’sini, gerçek yazma kapısını veya sağlayıcı adaptörlerini çağırmaz.
            Sonuçlar yalnızca bu açık sayfanın React belleğinde yaşar.
          </p>
        </div>
        <LocalSimulationPanel />
      </div>
    </main>
  );
}
