# Communication Desk provider integration

> **Tarihsel tasarım kaydı — 2026-11-15 durum notu:** Bu belgenin
> `memory_store`/`memory_counters` tabanlı provider akışı etkinleşme yolu
> değildir. Mevcut `requireVerifiedPilot()` release gate'i ortak masa
> sağlayıcı çağrısı, manuel kayıt ve CIO karar yazmasını 503 ile durdurur.
> Gate'in bu oturumda değiştirilmesi, API çağrısı veya DB doğrulaması
> yapılmamıştır. `shared-workspace-preparation.md` yeni `ai_*` pilot hedefini
> anlatır; o hedefin uygulama DB'sine bağlı olduğu kanıtlanmamıştır.
>
> Historical implementation note. The newer shared pilot preparation has closed
> legacy desk writes/model dispatch until target identity and consumers are verified.
> See shared-workspace-preparation.md. The earlier memory migration is not the
> activation path for the Neon ai_* schema.

## Boundaries
- Development/test only, never `REPLIT_DEPLOYMENT`. No startup/model jobs.
- Founder in their own company workspace may explicitly select OpenAI, Gemini, or compare.
- Compare reserves two requests and sends the same frozen context independently to both.
- No tool execution, external messaging, payments, logistics actions or deployments.
- OpenAI uses official Responses API via Node fetch and existing `OPENAI_API_KEY`.
- Default OpenAI model: `gpt-6.1-sol`. Optional non-secret `MMT_DESK_OPENAI_MODEL` is read server-side; no value was set. No fallback model.
- Gemini reuses the existing GoogleGenAI transport/model and existing integration configuration.
- Maximum 2048 output tokens per new desk provider request, 3 calls/minute and 20/hour/user (compare counts two). These are NOT a monetary spending cap.
- Network/model/DB failures are explicit. Provider errors are reduced to safe codes, not raw logged messages.

## Persistence and migration
No new AI task database is introduced. Existing `memory_store.state_data` holds additive
conversation ID, optional integer company task ID, prompt, provider/model, context hash,
usage metadata, response reference, status and event metadata. `memory_counters` versions
the records. The existing company task access check is authoritative; task links are
validated by the application, not a new JSONB foreign key.

The server first commits a `processing` version under a per-user advisory lock.
Only that new reservation may call a model. A retry with the same request ID returns
the existing versions (or rejects different content); it never calls the model again.
A network crash between reservation and invocation can leave an unexecuted reservation.
A crash after invocation but before final persistence can lose the response despite a
provider charge. Both remain visibly unconfirmed and are NEVER automatically retried.
This is deliberately at-most-once dispatch, not a claim of exactly-once delivery.

Successful provider responses append `pending_review` versions. Failed responses cannot
be approved. CIO decisions verify owner, founder, latest ID/version and SHA-256 of the
record plus provider metadata. Decisions append versions and trigger no external action.
History is an application event history, not an immutable or signed legal audit trail.

The prepared `lib/db/migrations/20261114_communication_desk_memory_prerequisites.sql`
creates only the two existing canonical memory tables if missing. It was NOT executed.
There is no automatic migration runner/build hook. Verify the target and compare the
canonical schema first: IF NOT EXISTS does not reconcile existing schema drift.
Until both tables exist, desk calls fail before any provider request.

## Legacy and cost
Existing `gemini_workspace_turns` rows remain unchanged. The user can explicitly select
one owned completed legacy turn as context; its ID is stored optionally, without rewriting
old history. New provider outputs belong to the shared company desk and can be read by
authorized team members. ChatGPT/Gemini website accounts are not connected by this feature.
Manual source labels are not provider-authenticated results.

No provider calls were made during implementation/tests. Provider credentials, account
quota and actual model availability must be validated only with separately approved,
potentially billable calls. Missing credentials never trigger requests for new secrets.

## Verification limits
Automated tests use fake repositories and mocked transports; they cannot prove PostgreSQL
locking under real multi-process concurrency. No schema application, live provider call,
production write, restart or deployment is part of this change.
