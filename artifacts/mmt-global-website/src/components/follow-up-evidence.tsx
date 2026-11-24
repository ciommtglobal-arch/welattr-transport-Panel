import { useEffect, useRef, useState } from "react";
import type { CorporateFollowUpData } from "@workspace/api-client-react";
import { summarizeNoticeFile } from "@/lib/official-notice-file";

type Evidence = Pick<CorporateFollowUpData, "evidenceName" | "evidenceReference" | "evidenceSha256">;

/** Browser-only fingerprinting. File bytes are never uploaded or retained. */
export function FollowUpEvidence({ value, disabled, onChange, onBusy }: {
  value: Evidence; disabled: boolean; onChange: (value: Evidence) => void; onBusy: (busy: boolean) => void;
}) {
  const [error, setError] = useState("");
  const sequence = useRef(0);
  useEffect(() => () => { sequence.current++; }, []);
  async function select(file?: File) {
    const token = ++sequence.current;
    setError("");
    if (!file) return;
    onBusy(true);
    try {
      const proof = await summarizeNoticeFile(file);
      if (sequence.current !== token) return;
      onChange({ evidenceName: proof.name, evidenceSha256: proof.sha256, evidenceReference: "" });
    } catch {
      if (sequence.current === token) setError("Parmak izi hesaplanamadı. En fazla 5 MB PDF veya TXT seçin; dosya gönderilmedi.");
    } finally {
      if (sequence.current === token) onBusy(false);
    }
  }
  const control = "w-full min-w-0 border border-[var(--line)] bg-[var(--paper)] px-3 py-2 text-base text-[var(--ink)]";
  return <fieldset className="grid min-w-0 gap-2 border border-[var(--line)] p-3 sm:col-span-2" disabled={disabled}>
    <legend>Kaynak belge kanıtı — dosya yüklenmez</legend>
    <p className="text-sm">Yalnız belge adı, özel arşiv referansı ve SHA-256 kaydedilir. Dosyanın kendisini kendi güvenli arşivinde koru. Bu parmak izi belgenin doğruluğunu veya hukuki geçerliliğini kanıtlamaz.</p>
    <label className="grid gap-1 text-sm">Cihazda parmak izi hesapla (PDF/TXT, en fazla 5 MB)
      <input type="file" accept=".pdf,.txt" className={control} onChange={e => void select(e.target.files?.[0])} />
    </label>
    <label className="grid gap-1 text-sm">Özel arşiv / kaynak referansı
      <input className={control} maxLength={150} value={value.evidenceReference ?? ""}
        onChange={e => onChange({ evidenceReference: e.target.value })} />
    </label>
    <label className="grid gap-1 text-sm">SHA-256 (64 küçük harfli onaltılık karakter)
      <input className={`${control} break-all font-mono`} autoCapitalize="none" spellCheck={false} maxLength={64}
        pattern="[0-9a-f]{64}" value={value.evidenceSha256 ?? ""}
        onChange={e => onChange({ evidenceSha256: e.target.value || undefined })} />
    </label>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
