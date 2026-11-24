import { useGetOfficialInternalQueueStatus, usePauseOfficialInternalQueue,
  useResumeOfficialInternalQueue, getGetOfficialInternalQueueStatusQueryKey } from "@workspace/api-client-react";

/** Mounted only inside the existing founder control centre; server rechecks auth. */
export function OfficialQueueControls() {
  const status = useGetOfficialInternalQueueStatus({
    query: { queryKey: getGetOfficialInternalQueueStatusQueryKey(),
      retry: false, refetchInterval: 30_000, refetchOnWindowFocus: true },
  });
  const options = {
    request: { headers: { "Content-Type": "application/json", "X-MMT-Queue-Control": "1" }, body: "{}" },
    mutation: { onSuccess: () => { void status.refetch(); } },
  };
  const pause = usePauseOfficialInternalQueue(options);
  const resume = useResumeOfficialInternalQueue(options);
  const busy = pause.isPending || resume.isPending;
  return <div className="mt-3 border border-[var(--line)] p-3 text-sm" data-testid="official-queue-controls">
    <p className="font-semibold">Kurum içi inceleme worker’ı · dış işlem yok</p>
    <p role="status">
      {status.isLoading ? "İç kuyruk durumu kontrol ediliyor." : !status.data || status.isError
        ? "İç kuyruk durumu doğrulanamadı. Çalışıyor kabul edilmez."
        : !status.data.available
          ? "Kuyruk izinleri kapalı veya geliştirme hedefi/şema doğrulanamadı."
          : status.data.paused ? "CIO tarafından durdurulmuş durumda."
            : status.data.enabled ? "İç worker etkin; bu, görev tamamlanma kanıtı değildir."
              : "Worker izni kapalı."}
    </p>
    {status.data?.available && <p>
      Bekleyen: {status.data.queued ?? "Doğrulanamadı"} · İç incelemeye hazır: {status.data.reviewReady ?? "Doğrulanamadı"}
      {" · "}Belirsiz sonuç: {status.data.unknown ?? "Doğrulanamadı"}
      <br />Son tur: {status.data.lastRun ?? "Henüz yok"} · En eski bekleyen: {status.data.oldestPendingAt ?? "Yok"}
      {status.data.lastError && " · Son turda kuyruk hatası; kontrol gerekli."}
    </p>}
    <div className="mt-2 flex flex-wrap gap-3">
      <button type="button" className="mmt-action-link" disabled={busy || !status.data}
        onClick={() => pause.mutate()}>İç worker’ı durdur</button>
      <button type="button" className="mmt-action-link"
        disabled={busy || !status.data?.available || !status.data.enabled || !status.data.paused}
        onClick={() => resume.mutate()}>İç worker’ı başlat</button>
    </div>
    {(pause.isError || resume.isError) && <p role="alert">Kontrol işlemi doğrulanamadı; worker çalışıyor kabul edilmez.</p>}
    <p>Yalnız mevcut geliştirme API sürecini kontrol eder. Yeniden başlatmada kapalıdır.
      CIO onayı, imza, hukuki süre doğrulaması veya resmî gönderim yapmaz.</p>
  </div>;
}
