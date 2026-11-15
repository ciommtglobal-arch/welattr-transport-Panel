# MMT Connect — Current Working Handoff

Updated: 2026-11-15

> This is the current handoff section. The historical snapshot below is retained
> unchanged and must not be treated as today's project state.

## Verified local repository state
- Branch: `pilot/ai-collaboration`.
- Base HEAD: `fb93b31146a632fbfa3898e05d535798b8e83d9d`; this task did not create
  a commit. The working tree was clean before this task.
- This task leaves local, uncommitted changes in the UI and this handoff only.
- Prior commit `0569f654` contains
  `artifacts/api-server/src/lib/threeAgentCoordination.test.ts`, the provider
  adapter-level in-memory mock coordination test.

## AI collaboration and validation
- Before this UI task, 6 focused API mock test files passed (53 tests) and
  `pnpm run typecheck` passed on base HEAD `fb93b31`.
- After this task, the same 6 API mock test files passed (53 tests), the new
  local simulation test passed (3 tests), and `pnpm run typecheck` passed.
- Validation after the UI task was run against the uncommitted working tree;
  the test runs made no external provider or database calls.
- `artifacts/api-server/src/lib/threeAgentCoordination.test.ts` remains a
  test-only provider adapter simulation. OpenAI/Meta fetch and Gemini transport
  are mocked; its test-only write-gate stub does not change the real gate.
- The direct provider-adapter gate fix was recorded on prior HEAD
  `ce56bdc3b030e0bf92e5ff9031dcf600e1860ab3`. Do not infer that a live provider
  integration is enabled from code or mock tests.
- The last reported production write policy remained closed:
  `DESK_WRITES_ENABLED=false` and `writesAvailable=false`. This was not
  independently re-verified while writing this handoff; do not open or bypass
  the gate.

## Local three-agent simulator
- Development-only route: `/staff/iletisim-masasi/simulasyon`, registered in
  `artifacts/mmt-global-website/src/App.tsx`; the founder workspace links to it.
- `artifacts/mmt-global-website/src/pages/staff-communication-simulation.tsx`
  keeps the existing Clerk session check. The simulation itself does not use
  Communication Desk query/mutation hooks, provider adapters, `fetch`,
  localStorage, sessionStorage, or database access.
- `artifacts/mmt-global-website/src/lib/threeAgentLocalSimulation.ts` creates
  deterministic ChatGPT/Gemini/Meta-mock answers, cross-reviews, score summary,
  dissent, and pending-CIO status. Data is held only in React page memory and is
  cleared on refresh. Meta is explicitly mock-only, not a live API.
- `artifacts/mmt-global-website/src/components/communication-desk/local-simulation-panel.tsx`
  shows the required `YEREL SİMÜLASYON — GERÇEK API DEĞİL` label. The existing
  production write gate and provider/API routes were not changed.
- `artifacts/mmt-global-website/src/lib/threeAgentLocalSimulation.test.ts`
  validates the local fixture and static UI output, including no `fetch`.
  Browser-level click/phone-preview verification was not performed; the existing
  Clerk session flow remains in place.

## Integrations and credentials — status limits
- A prior status check reported the variable names `OPENAI_API_KEY` and
  `AI_INTEGRATIONS_GEMINI_API_KEY` as present. Their values were not displayed;
  validity, provider access, quota, and billing balance were not verified.
- A prior status check reported no Meta API secret or enable flag. This was not
  rechecked for this handoff. Meta remains mock-only in the tested scenario.
- WhatsApp was reported as closed/disabled; no live WhatsApp or Graph operation
  was performed or verified here.
- No real PostgreSQL/Neon connection or write was made for this work.

## Safe next steps
1. On the current HEAD, rerun the focused mock tests and `pnpm run typecheck`;
   record the actual post-commit results.
2. Have the CIO review the mock-only test and its pending-review boundary.
3. Treat any real provider call, database connection/write, migration, or
   external messaging as a separate decision requiring explicit CIO approval
   and a stated cost/risk limit.

## Approval and no-action boundaries
- AI outputs stay pending CIO review; no AI may approve its own output.
- No fees, paid calls, secret changes, real external API/database activity, gate
  opening, external messaging, commit, push, merge, deployment, or publication
  are authorized by this handoff. Do not perform them without a separate,
  explicit CIO decision; this record itself authorizes none of them.

# MMT GLOBAL — STATE

> **TARİHSEL ANLIK GÖRÜNTÜ — güncel durum değildir.** Bu dosyanın son güncelleme
> tarihi 11.11.2026'dır. İçindeki `feature/memory-core`, eski commit ve yerel
> değişiklik kayıtları o tarihteki durumu anlatır. Güncel yerel durum için
> `PROJECT_STATE.md`, yönetişim ve açık işler için `TASK_BOARD.md` kullanın.
> Bu uyarı eski içeriği silmez veya eski kayıtları bugünkü gerçek olarak
> doğrulamaz.

Son güncelleme: 11.11.2026

## 1. Proje
- Depo: ciommtglobal-arch/welattr-transport-Panel
- Aktif çalışma dalı: feature/memory-core
- Ana dal: main
- Mimari: Node.js / TypeScript / PostgreSQL / Drizzle
- Paket yöneticisi: pnpm

## 2. Doğrulanmış teknik bilgiler
- Veritabanı bağlantı katmanı: lib/db/src/index.ts
- Şema giriş noktası: lib/db/src/schema/index.ts
- Drizzle yapılandırması: lib/db/drizzle.config.ts
- Şema modülleri birden fazla dosyaya ayrılmıştır.
- GitHub main dalında son incelenen commit: a2474fdaf8675d2a8b1dbcff58c0a8889c72e1ca (05.11.2026)

## 3. Yerel çalışma durumu
- lib/db/src/index.ts: değiştirilmiş
- lib/db/src/schema/index.ts: değiştirilmiş
- lib/memory.ts: yeni, takip edilmeyen dosya
- artifacts/api-server/src/lib/memoryService.ts: yeni, takip edilmeyen dosya
- Yerel çalışma ile origin/main arasında farklar mevcut.
- Yerel değişiklikler korunmalıdır.

## 4. Bekleyen denetimler
- Memory modülünün gerçek dosya ve import uyumu
- Drizzle şema ve migration denetimi
- Veritabanı tabloları ve constraint kontrolleri
- Yerel branch ile GitHub branch karşılaştırması
- Render deploy branch doğrulaması

## 5. Güvenlik kuralları
- Onaysız commit, push, merge veya deploy yapılmaz.
- Onaysız migration veya veri silme işlemi yapılmaz.
- Mevcut çalışan kodlar korunur.
- Gizli anahtarlar ve DATABASE_URL paylaşılmaz.
- Paket yöneticisi olarak pnpm kullanılır.
