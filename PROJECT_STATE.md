# MMT AI Collaboration — mevcut proje durumu

## Doğrulanmış çalışma alanı

- Aktif yerel dal: `pilot/ai-collaboration`
- Mevcut dal commit'i: `63f519f`
- Son salt-okunur kontrolde çalışma ağacı temizdi.
- Pilot dalı için upstream/tracking ayarı yok.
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
çalışması doğrulanmış değildir.
