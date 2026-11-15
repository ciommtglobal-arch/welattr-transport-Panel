# MMT AI Collaboration — çalışma ilkeleri

Bu belge MMT Connect içindeki CIO, ChatGPT, Gemini, Replit ve GitHub rollerini
ve değişikliklerde uygulanacak karar sınırlarını tanımlar.

## Roller ve yetki

- **CIO:** Nihai karar ve onay merciidir. Hiçbir AI kendi çıktısını veya başka
  bir AI'nın çıktısını CIO adına onaylayamaz.
- **ChatGPT:** İstenen çalışmayı koordine eder; kanıtları ve açık işleri
  düzenler. CIO'nun yetkisini devralmaz.
- **Gemini:** Ayrı ve bağımsız teknik inceleme yapması hedeflenen danışmandır.
  İnceleme ancak gerçek bir inceleme yapıldığında tamamlandı sayılır; bu
  belgedeki rol tanımı tamamlanmış inceleme kanıtı değildir.
- **Replit:** Bu uygulamanın ana geliştirme ve önizleme ortamıdır.
- **GitHub:** Kaynak kodu ve sürüm geçmişinin kayıt merkezi olarak
  kullanılmalıdır. Mevcut remote uyuşmazlığı ve pilot dalının upstream eksikliği
  çözülene kadar push veya başka bir sürüm aktarımı yapılmaz.

## Karar ve güvenlik kapıları

1. Model çağrısı yalnız kullanıcının açıkça seçtiği sağlayıcı için yapılır.
   ChatGPT ve Gemini birbirini otomatik çağırmaz veya birbirinin adına karar
   vermez.
2. AI çıktıları CIO incelemesine sunulan taslaklardır. Onay, incelenen tam
   kayıt sürümüne ve içeriğine bağlı olmalıdır.
3. Kritik değişiklikler bağımsız ikinci kontrol ve CIO kararı gerektirir.
   İncelemeyi yapan kişi/ajan, aynı değişiklik için tek onay kanıtı sayılamaz.
4. CIO'nun açık onayı olmadan production Render/Neon değişikliği, migration,
   canlıya geçiş veya dışarıya bağlayıcı işlem yapılmaz. Bu belge böyle bir
   işlemi başlatma yetkisi vermez.
5. Taslak, test veya yerel mock akışı; gerçek veritabanı, gerçek model çağrısı
   ya da production doğrulaması gibi sunulmaz.

## Gemini API ile repo ajanı arasındaki fark

Uygulamanın Gemini API çağrısı yalnızca uygulamanın açıkça gönderdiği metni ve
bağlamı işler. Bu, Gemini'ye Replit dosyalarını, GitHub deposunu veya terminali
okuma/düzenleme yetkisi vermez. Gemini'nin bağımsız kod incelemesi için ayrıca
gerçek ve yetkili repo erişimi gerekir; böyle bir erişim varmış gibi kabul
edilmez.

## Mevcut kod durumu

- Gemini çalışma alanı: `artifacts/api-server/src/lib/geminiWorkspace.ts`
- Ortak masa sağlayıcıları: `artifacts/api-server/src/lib/deskAiProviders.ts`
- Ortak AI akışı: `artifacts/api-server/src/lib/deskAi.ts`
- Pilot yayın/kalıcı kayıt kapısı:
  `artifacts/api-server/src/lib/sharedWorkspace/pilotRepository.ts`

Ortak AI akışı, pilot bağlantısı ve kuyruk/sahiplik doğrulaması sunucu tarafında
tamamlanana kadar kapalı kalır. Gemini bağımsız incelemesi henüz tamamlanmış
olarak kaydedilmemiştir. Güncel dal ve GitHub remote bilgisi için
`PROJECT_STATE.md` dosyasına bakın; `AI_HANDOFF.md` silinmemiştir ve tarihsel
bağlam olarak korunur.
