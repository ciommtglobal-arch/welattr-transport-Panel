# MMT AI Collaboration — mevcut proje durumu

## Güncel kayıt — 2026-11-15

- Bu güncelleme yalnızca Markdown yönetişim belgelerini kapsar.
- Yerel dal `pilot/ai-collaboration`; bu kontrol sırasında yerel HEAD `5442a30`
  ve çalışma ağacı temizdi. GitHub remote’a bağlanılmadı.
- Önceki yerel yapılandırma gözlemi origin ile Git LFS hedeflerinin farklı
  depoları gösterdiğini ve pilot dalında upstream olmadığını kaydetmişti.
  Kanonik depo ve tracking ilişkisi bu güncellemede yeniden doğrulanmadı.
- Mevcut platform durumunda API server, web, Kasa ve Telegram workflow’ları
  başlatılmamıştı. Bu nedenle kod tanımı canlı çalışma kanıtı değildir.
- Neon pilot/production bağlantısı, Gemini/OpenAI çağrısı, Meta bağlantısı ve
  Render deployment bağlantısı bu güncellemede doğrulanmadı.
- Organizasyon modeli kullanıcı/CIO talimatıdır; resmi tüzel kişilik kaydı
  değildir. Ayrıntılı durumlar `SYSTEM_REGISTRY.md` içinde kod/bağlantı/canlı/
  hedef sütunlarıyla ayrılır.

## Önceki yerel Git gözlemi — yeniden teyit gerektirir

- Aktif yerel dal önceki gözlemde `pilot/ai-collaboration` idi; mevcut yerel HEAD yukarıda ayrıca kaydedildi.
- Önceki commit kaydı `63f519f` idi; bu, bugünkü commit değildir.
- Önceki salt-okunur kontrolde çalışma ağacı temizdi.
- Pilot dalı için upstream/tracking ayarı olmadığı kaydedilmişti; bu güncellemede remote sorgusu yapılmadı.
- Yerel GitHub `origin` remote'u `ciommtglobal-arch/welattr-transport-Panel`
  deposunu gösteriyor. Git LFS yapılandırmasındaki depo ise
  `ciommtglobal-arch/Mmtconnet-` olarak görünüyor. Bu uyuşmazlık çözülmüş
  değildir; beklenen kanonik depo doğrulanmadan remote değiştirilmemeli veya
  push yapılmamalıdır.
- Remote yapılandırmasındaki credential içeriği bu belgede tutulmaz veya
  gösterilmez.

## AI entegrasyonu ve pilot kapısı

- `artifacts/api-server/src/lib/geminiWorkspace.ts` mevcut Gemini API
  çağrısı/kayıt akışını içerir. Bu bir repo-düzenleyen Gemini kodlama ajanı
  değildir.
- `artifacts/api-server/src/lib/deskAiProviders.ts` ChatGPT ve Gemini sağlayıcı
  adaptörlerini içerir; bu dosyanın varlığı gerçek çağrı yapıldığını kanıtlamaz.
- `artifacts/api-server/src/lib/deskAi.ts`, sağlayıcı işleminden önce
  `requireVerifiedPilot()` çağırır.
- `artifacts/api-server/src/lib/sharedWorkspace/pilotRepository.ts` pilot
  bağlantısı, sahiplik eşlemesi ve kuyruk tüketicileri doğrulanmadığı için
  doğrulamayı reddeder. Bu nedenle ortak kalıcı kayıt ve ortak sağlayıcı akışı
  kapalıdır.
- Gemini'nin bağımsız repo incelemesi için yetkili repo erişimi ve ayrı
  inceleme kanıtı mevcut durumda doğrulanmamıştır.

## Handoff belgesi

`AI_HANDOFF.md` korunmuştur ve değiştirilmemiştir. İçindeki eski dal/çalışma
noktası bilgileri mevcut doğrulanmış `pilot/ai-collaboration` durumuyla
çelişebileceğinden güncel durum için bu dosya değil, bu belge esas alınmalıdır.

## Doğrulama sınırları

Test/typecheck sonucu bu dokümantasyon adımında üretilmedi. GitHub'daki remote
dalının varlığı, Neon pilot bağlantısı ve gerçek Gemini/OpenAI çağrılarının
çalışması doğrulanmamıştır.

> Tarih ve kanıt kuralı: Bu belgedeki Git ve workflow bilgileri gözlem anına
> bağlıdır. Daha yeni yerel durum kaydı eskisinin yerine geçer; uzak repo,
> servis veya DB durumu salt yerel Git kaydından çıkarılamaz.
