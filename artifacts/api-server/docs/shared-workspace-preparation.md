# Shared pilot and WelatTR personal mode — source preparation, not activation

> **Güncel durum notu — 2026-11-15:** Aşağıdaki hazırlık notu tarihli anlık
> kanıt sayılmalıdır. İçindeki “local API workflow was failed” ifadesi o
> hazırlık sırasındaki gözlemdir; bugünkü platform paneli workflow’ları
> başlatılmamış gösteriyordu. Bu belgede anlatılan pilot DB bağlantısı,
> tüketiciler, actual DDL uyumu ve bağımsız Gemini incelemesi bugün
> doğrulanmış değildir. Aşağıdaki hazırlık kodu canlı özellik veya DB bağlantı
> kanıtı değildir; CIO kapısı kapalı kalır.

## Evidence and blockers
The user supplied the pilot schema for morning-scene-30979390 /
br-winter-shape-baantsdq / neondb. This application's pilot identity is not verified.
The local API workflow was failed. No connection, schema, worker, environment or
deployment setting is changed by this preparation.

## What changed
- `sharedWorkspace/pilotRepository.ts` prepares access to the five existing ai_* tables.
  It does not create a parallel memory schema. Its constructor fails closed.
- Workspace ownership is proposed as an exact JSON object in ai_tasks.context,
  creation-event details and ai_memory_entries.metadata. Existing rows without this
  server-assigned contract are inaccessible, never automatically assigned to a user.
- Personal mode must have actorId === ownerId. Company scope continues to require the
  existing session/company/founder authorization, not a request-supplied identity.
- Task UUID and company task integer remain distinct. Existing API integer taskId
  contracts are unchanged. No UUID is coerced into the legacy field.
- Messages map to tasks via MESSAGE_CREATED.details.aiTaskId, with task ownership
  checked in the same transaction. correlation_id remains a conversation UUID,
  not an FK. A physical task FK can be reviewed later if necessary.
- Prepared provider insert preserves distinct chatgpt/gemini source, model/usage
  metadata, depth <= 10, and PENDING approval. ACKNOWLEDGED is not an approval.
- The QUEUED insert is unreachable until queue consumers and target identity are
  independently reviewed. No task is queued automatically.
- Legacy memory_* history remains read-only. Legacy manual/AI/decision mutations
  now fail closed at the pilot gate; old provider transports remain intact.
- Personal endpoints only return capability status and an unpersisted deterministic
  plan. They neither call models nor read company memory or contact integrations.

## Not completed (must not be presented as working)
- End-to-end replacement of communicationDesk.ts / deskAi.ts persistence and its
  CIO decision/version adapter is pending. Old implementation remains behind the gate.
- Caller-side idempotent reservation and rate policy must be ported before invoking
  the prepared append primitives. A unique constraint failure is not a successful replay.
- No verified pilot client has been wired into the app. Merely changing DATABASE_URL
  or removing the gate is unsafe.
- The pilot actor/event constraints must be compared with actual DDL before approving
  a decision-event write contract. No invented approval event enum is inserted.
- Personal durable tracking and integration execution are not implemented. Company
  connector credentials are not proof of personal authorization.
- Old lib/memory.ts executeDigitalHumanCommand is NOT imported: its token-length
  check is not a cryptographic e-signature verification.
- No approve/sign/pay/execute endpoint exists for personal plans. PIN, signing device
  and private keys remain with the user; external binding transactions need distinct
  transaction-level authorization and a genuinely verified signature provider.

## Verification
Tests were prepared as source but not run. No test/build/codegen/model call or DB
operation was performed. API-spec additions are source only; generated clients
must be regenerated later with permission (the existing codegen runs a type build).
No migration was created or applied. The previous memory prerequisites SQL is
superseded for this target and must not be applied to solve the pilot adaptation.
