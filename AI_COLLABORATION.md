# MMT AI Collaboration — çalışma ilkeleri

Bu belge MMT Connect içindeki CIO, ChatGPT, Gemini, Replit ve GitHub rollerini
ve değişikliklerde uygulanacak karar sınırlarını tanımlar.

## Kurumsal organizasyon modeli

- **MMT Global:** Kurumsal çatı.
- **WelatTR:** Ana dijital platform hedefi. Bu organizasyon tanımı tek başına
  bağımsız çalışan WelatTR yazılım modülü bulunduğunu kanıtlamaz.
- **MMT Connect:** Kurumsal operasyon, yönetim, görev koordinasyonu ve denetim
  merkezi.
- **Ürün/iş kolları:** MMT Lojistik, Shopify/Nexus, WelatTR Eğitim, MMT Trailer
  Solutions (MMT Treyler Çözümleri) ve MK Vitrin hedef organizasyonda ayrı iş alanlarıdır. Her birinin
  kodu/bağlantısı/canlı kullanımı `SYSTEM_REGISTRY.md` içinde ayrı statüyle
  gösterilir.

Bu, CIO tarafından seçilmiş işletim modelidir; yasal şirket yapısı veya
marka/servis sahipliği hakkında resmi kayıt kanıtı değildir. Meta/Meta AI saha
rehberliği ve gözlük pilotu bir hedeftir; uygulanmış entegrasyon olarak
gösterilmez.

## Roller ve yetki

- **CIO:** Nihai karar ve onay merciidir. Hiçbir AI kendi çıktısını veya başka
  bir AI'nın çıktısını CIO adına onaylayamaz.
- **ChatGPT:** İstenen çalışmayı koordine eder; kanıtları ve açık işleri
  düzenler. CIO'nun yetkisini devralmaz.
- **Gemini:** Ayrı ve bağımsız teknik inceleme yapması hedeflenen danışmandır.
  İnceleme ancak gerçek bir inceleme yapıldığında tamamlandı sayılır; bu
  belgedeki rol tanımı tamamlanmış inceleme kanıtı değildir.
- **Meta/Meta AI:** Saha rehberliği ve gözlük pilotu için hedeflenen kanal/rol.
  Bu belgede tanımlanması çalışan Meta AI bağlantısı anlamına gelmez.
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
6. En az yetki uygulanır. ChatGPT/Gemini/Meta kanalları CIO veya insan
   çalışanlarının rolünü devralmaz. Gizli değerler hiçbir loga, prompt’a veya
   belgeye yazılmaz.
7. Eğitim/öğrenme ortamı ile ücretli ticari iş akışı ayrılır. Öğrenci/deneme
   içeriği, açık izin ve yetkilendirme olmadan üretim işlerine veya ticari
   kayıtlara taşınmaz.

## Asistanlar arası görev ve rapor akışı

1. İnsan/CIO görev kapsamını, veri sınıfını, teslim kanıtını ve izin sınırını
   belirler.
2. ChatGPT görevi yapılandırır, gerekli kaynakları listeler ve rapor taslağını
   koordine eder.
3. Gemini yalnız kendisine açıkça verilen, yetkili kapsamı bağımsız inceler;
   kendi raporunu ayrı kaynak/model etiketiyle sunar. Raporu ChatGPT’nin
   hesabına veya kararına dönüştürmez.
4. Ortak çalışma masası hedefinde görev kimliği, konuşma/correlation kimliği,
   aktör, sağlayıcı/model, kaynak kanıtı, içerik sürümü/hash ve CIO kararı
   ayrı alanlardır. Uygulama içi `ai_*` pilot akışı doğrulanana kadar bu hedef
   tasarımdır; çalışan ortak kayıt akışı iddiası değildir.
5. Otomatik bağlantı doğrulanmadığı sürece insan, raporları elle taşıyan
   köprüdür. Bu köprü azaltılacak ürün hedefidir; ChatGPT ve Gemini web
   hesaplarının birbirine bağlı olduğu anlamına gelmez.
6. CIO kararı kaydı, yalnız belirli sürüm/hash için geçerlidir. Onay,
   dışarıya gönderim veya production işlemi için ayrıca eylem izni oluşturmaz.

Meta Business, WhatsApp Business, Facebook, Instagram, Telegram ve e-posta
birbirinden ayrı servis/kanallardır. Bir kanalın webhook’u diğer kanalların
bağlandığını veya Meta AI'nın erişimi olduğunu kanıtlamaz.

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

Ortak görev ve sağlayıcıların kanıt/statü ayrımı için `SYSTEM_REGISTRY.md`,
karar yetkileri için `ROLE_PERMISSION_MATRIX.md`, kayıt ve değişiklik kanıtı
politikası için `AUDIT_POLICY.md` ve organizasyon ilişkileri için
`ORGANIZATION_CHART.md` kullanılır.
