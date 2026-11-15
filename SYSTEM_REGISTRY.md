# MMT Global | MMT Connect — sistem ve entegrasyon envanteri

**Belge tarihi:** 2026-11-15  
**Denetim kapsamı:** Yerel dosya ağacı, route/şema kayıtları, bu çalışma
alanında görünen entegrasyon envanteri ve workflow paneli. Bu belge canlı
servislere bağlanılarak doğrulanmamıştır.

## Durum anahtarı

- **Kod:** Kaynak dosya/route/schema görülmüş mü?
- **Bağlantı:** Platform connector veya gerçek hedef bağlantısı kanıtlanmış mı?
- **Canlı:** İstek/worker/servis şu anda çalışıyor mu?
- **Hedef:** Organizasyon planında öngörülüyor mu?

“Kod mevcut” bağlantı veya canlı çalışma anlamına gelmez. Workflow panelinde
bu belge hazırlanırken API server, web, Kasa ve Telegram workflow’ları
başlatılmamıştı.

| Sistem / ürün | Kod kanıtı | Bağlantı durumu | Canlı durumu | Hedef / not |
|---|---|---|---|---|
| **MMT Global web** | `artifacts/mmt-global-website/`; `App.tsx`, kurumsal ana sayfa ve bölümler | Yerel Replit projesi mevcut; dış domain bağlantısı bu denetimde sınanmadı | Web workflow başlatılmamıştı | MMT Global kurumsal çatı |
| **MMT Connect** | Staff ekranları, `artifacts/api-server/src/app.ts`, `src/routes/index.ts`, şirket/iş akışı şemaları | Uygulama içi auth ve DB katmanı kodda; dış/production bağlantı doğrulanmadı | API ve web workflow başlatılmamıştı | Kurumsal operasyon, yönetim ve denetim merkezi |
| **WelatTR platformu** | Kod ve dokümanlarda kaynak/marka referansları var; ayrı tam platform modülü bu envanterde kanıtlanmadı | Doğrulanmadı | Doğrulanmadı | Ana dijital platform hedefi |
| **MMT Lojistik** | `routes/logistics-pool.ts`, `logistics-operations.ts`, `logistics-automation.ts`, `logistics-listing-workspace.ts`; pool/automation worker ve Drizzle şemaları | Harici piyasa kaynaklarının uçtan uca akışı doğrulanmadı | Workflow/worker çalışması doğrulanmadı | İlk ticari öncelik |
| **WelatTR Eğitim** | Ayrı eğitim ürün modülü doğrulanmadı | Doğrulanmadı | Doğrulanmadı | Planlanan eğitim alanı; ücretli ticari işten ayrılmalı |
| **MMT Trailer Solutions (MMT Treyler Çözümleri)** | `scripts/audits/dorse_audit.py` ve test betiği gibi audit yardımcıları | Ürün bağlantısı doğrulanmadı | Ürün olarak canlı çalışma kanıtı yok | Ağır vasıta iş alanı hedefi; audit betiği tam ürün değildir |
| **MK Vitrin** | Adlandırılmış bağımsız uygulama/route doğrulanmadı | Doğrulanmadı | Doğrulanmadı | Hedef; uygulama kodu varmış gibi sunulmaz |
| **İnşaat/teklif alanı** | `construction-store.tsx`, `construction-shop.tsx`, `staff-construction-quotes.tsx`, construction quote şeması | Mağaza/ödeme bağlantısı canlı olarak doğrulanmadı | Doğrulanmadı | Repo içindeki mevcut ayrı iş alanı; MK Vitrin ile eşitlenmez |
| **ChatGPT/OpenAI** | `artifacts/api-server/src/lib/deskAiProviders.ts` Responses API kodu; `deskAi.ts` ortak masa akışı | Provider hesabı ve bağlantı doğrulanmadı | Ortak masa `requireVerifiedPilot()` kapısında; çağrı yapılmadı | Koordinasyon ve raporlama rolü |
| **Gemini** | `geminiWorkspace.ts`, `routes/gemini-workspace.ts`, `deskAiProviders.ts`, lojistik AI taslak servisi | API kodu var; repo erişimi ve gerçek çağrı doğrulanmadı | Ortak AI akışı pilot kapısında; workflow başlatılmamıştı | Bağımsız teknik denetçi hedefi; inceleme tamamlanmış değil |
| **Meta AI** | Meta AI model/ajan entegrasyonu doğrulanmadı | Doğrulanmadı | Doğrulanmadı | Saha rehberliği ve gözlük pilotu hedefi |
| **Meta Business** | Genel Facebook/Instagram Business API yönetim modülü doğrulanmadı. WhatsApp route’u Meta imza/challenge doğruluyor | Ayrı Meta Business bağlantısı doğrulanmadı | Doğrulanmadı | WhatsApp, Facebook ve Instagram’dan ayrı tutulmalı |
| **WhatsApp Business** | `routes/whatsapp-logistics-webhook.ts`, `whatsappLogisticsIntake.ts`; Replit connector üzerinden otomatik yanıt kodu | Workspace entegrasyon listesinde connector kurulu görünüyordu; gerçek webhook round-trip sınanmadı | İlgili workflow’lar başlatılmamıştı; mesaj gönderimi bu denetimde yapılmadı | Ayrı mesaj kanalı; izin ve imza kontrolleri korunmalı |
| **Facebook** | Ayrı Facebook Graph/lead API akışı doğrulanmadı | Doğrulanmadı | Doğrulanmadı | Ayrı kanal hedefi |
| **Instagram** | Ayrı Instagram Graph/DM API akışı doğrulanmadı | Doğrulanmadı | Doğrulanmadı | Ayrı kanal hedefi |
| **Telegram** | `telegram-bot/bot.py`, `vip_bot.py`; `routes/telegram-market-webhook.ts`, `telegramMarketListener.ts` | Workspace entegrasyon listesinde kurulu görünüyordu; Telegram’a istek yapılmadı | MMT Global Telegram Bot ve VIP Bot workflow’ları başlatılmamıştı | Ayrı bot/webhook kanalı |
| **E-posta / AgentMail** | `routes/email-market-webhook.ts`; Svix imzalı inbound event işleme | Workspace entegrasyon listesinde AgentMail kurulu görünüyordu; gerçek event teslimi doğrulanmadı | Başlatılmış workflow/teslimat doğrulanmadı | Kod inbound mail alır; outbound e-posta kanıtı değildir |
| **Shopify / Nexus** | `routes/nexus-shopify.ts`, `shopify-logistics.ts`, Nexus snapshot/review modülleri ve şema | Workspace entegrasyon listesinde Shopify kurulu görünüyordu; mağaza/webhook bağlantısı sınanmadı | Canlı webhook doğrulanmadı | Ayrı ürün ve sipariş/lojistik bağlantısı |
| **Replit** | Workspace, artifacts, API/web uygulamaları ve workflow tanımları | Mevcut ana geliştirme/önizleme ortamı | Bu denetimde listelenen workflow’lar başlatılmamıştı | Ana geliştirme ortamı; production onayı değildir |
| **GitHub** | Önceki yerel config incelemesinde origin ve LFS hedefi görülmüştü | Kanonik depo ve upstream doğrulanmadı; önceki inceleme origin/LFS uyuşmazlığı bildirdi | Uzak dal/son senkron bu çalışmada kontrol edilmedi | Kod/sürüm kayıt merkezi hedefi; push kapalı |
| **Render** | Bu envanterde Render servis yapılandırması/management kodu bulunmadı | Canlı bağlantı doğrulanmadı | Doğrulanmadı | Dağıtım hedefi; bu Replit projesinden canlı bağlantı kanıtı yok |
| **PostgreSQL / Neon** | Drizzle bağlantı ve şema kodu `lib/db`; şema exportları `lib/db/src/schema/index.ts`; pilot hazırlığı ham SQL içeriyor | Uygulama DB’sinin Neon pilot/production olduğu doğrulanmadı | DB sorgusu yapılmadı | Ortak veri hedefi; pilot ve production ayrımı doğrulanana kadar yazma kapalı |
| **Ortak AI hafızası** | Eski `memory_store`/`memory_counters` şeması ve `ai_*` için hazırlık repository’si var | Pilot DB’ye bağlılık doğrulanmadı | `requireVerifiedPilot()` kapısı kapalı | `ai_tasks`, `ai_messages`, event ve memory kayıtları hedef; taslak kod canlı sistem değildir |
| **Kasa / Tami / Stripe** | `artifacts/kasa`, Kasa/Tami ödeme route’ları ve Stripe/Tami UI bileşenleri | Bağlantı veya merchant durumu bu belgede doğrulanmadı | Kasa workflow başlatılmamıştı; ödeme yapılmadı | Ayrı finansal kanallar; işlem bazlı açık CIO/müşteri onayı gerekir |
| **Medya** | `routes/media.ts`, media delivery/publisher modülleri ve staff medya ekranı | Harici sosyal kanal bağlantısı doğrulanmadı | Yayın durumu doğrulanmadı | Onaylı yayın kanalları ayrı izin gerektirir |
| **Cloudflare** | Bu denetimde uygulama modülü incelenmedi | Platform bildirimi connector’ın henüz mount edilmediğini/attention gerektiğini söylüyordu | Doğrulanmadı | DNS/CDN bağlantısı canlı kabul edilmez |

## Marka geçişi ve tarihsel raporlar

Önceki “Dorse Dünyası” markası emekliye ayrılmıştır; halefi **MMT Trailer
Solutions** (Türkçe tanım: **MMT Treyler Çözümleri**) olarak belirlenmiştir.
Bu bir marka/metin değişikliğidir; ilgili taşıt, lojistik, ürün, Shopify,
mağaza, audit veya işlev modülleri kaldırılmamıştır. `generated-artifacts/
dorse-audit/` altındaki mevcut JSON/TXT çıktıları tarihsel audit kayıtlarıdır;
orijinal rapor başlıkları ve içerikleri değiştirilmemiştir. Yeni audit
çalıştırmaları güncel marka adını üretir.

## Şema ve veri sınırları

`lib/db/src/schema/index.ts` mevcut şirket, workflow, logistics, WhatsApp,
Nexus-Shopify, Gemini-workspace ve eski memory şemalarını export eder. Pilot
hazırlık belgesindeki `ai_*` tablolarının uygulama tarafından kullanılan Neon
branch’te bulunduğu bu belgeyle kanıtlanmaz. `PILOT_TARGET` veya kullanıcı
tarafından verilmiş şema dökümü bağlantı doğrulaması yerine geçmez.

## Kanıt güncelleme kuralı

Bir satırı “bağlantı doğrulandı” veya “canlı” yapmak için tarihli, hedefi belli
ve izinsiz yazma/harcama yapmayan kanıt gerekir. Dosya, secret adı, logo,
webhook route’u veya connector’ın kurulu görünmesi tek başına canlılık kanıtı
değildir.
