# MMT Connect — Current Working Handoff

Updated: 2026-11-15

> This is the current handoff section. The historical snapshot below is retained
> unchanged and must not be treated as today's project state.

## Verified local repository state
- Branch: `pilot/ai-collaboration`.
- HEAD: `7f50b2f26b35ae7cbfb73d3065543fe7fd07f6eb`. This task did not create a
  commit; source, generated contract files, tests, and this handoff are uncommitted.
- The working tree was clean before this task. No push, merge, deployment, or
  publication was performed.

## Gemini provider separation
- The existing `gemini` provider remains the Replit integration path:
  `AI_INTEGRATIONS_GEMINI_API_KEY` + `AI_INTEGRATIONS_GEMINI_BASE_URL`, model
  `gemini-3.8-flash`, through `geminiWorkspace.ts`.
- New provider selection `google_ai_studio_gemini` uses only `GEMINI_API_KEY`
  for authentication and calls the Google REST `generateContent` route through
  a separate adapter. Its model defaults to configurable `gemini-2.5-flash`;
  `GOOGLE_AI_STUDIO_GEMINI_MODEL` can override it.
- The new route is fail-closed by default and also requires
  `GOOGLE_AI_STUDIO_GEMINI_ENABLED=true`. No environment setting was changed.
  The common Communication Desk gate remains `DESK_WRITES_ENABLED=false`;
  `requireVerifiedPilot()` and existing CIO review behavior remain in place.
- The Gemini API key name was confirmed present without reading its value.
  Key validity, endpoint reachability, account quota, and billing were not tested.
- No external documentation request was made because network/API access was
  prohibited. The exact current Google model availability and endpoint contract
  therefore still require read-only official-document verification before any
  live call.

## Validation and boundaries
- OpenAPI code generation completed; its library typecheck passed.
- Focused local/mock tests passed: 5 files, 51 tests. These mock the Google
  request and do not call OpenAI, either Gemini path, Meta, or the network.
- `pnpm run typecheck` passed after the final source/test fixes.
- No provider API call, database connection/query/write, migration, secret or
  environment change, billing action, commit, push, merge, deploy, or publish
  was performed.
- The Google AI Studio provider has not been verified by a real API call. A
  separate explicit user/CIO authorization and cost limit are required before
  any one-time live test; no such call is implied by this handoff.

## Safe next steps
1. Verify the endpoint and selected Flash model against current official Google
   documentation without sending a model request.
2. Keep the provider disabled until the CIO explicitly authorizes a one-time
   live test and its cost boundary.
3. Keep all provider output pending CIO review; no provider can approve, publish,
   or perform an external action.

## Approval and no-action boundaries
- AI outputs stay pending CIO review; no AI may approve its own output.
- No fees, live model calls, secret changes, real external API/database activity,
  gate opening, external messaging, commit, push, merge, deployment, or
  publication are authorized by this handoff.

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
