# MMT Global | MMT Connect — kapalı pilot hazırlığı

**Durum:** Kaynak kodu ve yerel/mock test hazırlığı. Canlı hesap, dış servis veya
üretim doğrulaması değildir.

## Değişmez sınırlar

- Yeni ekranlar kurucu erişimini sunucu tarafında doğrular; pilot allowlist veya
  yetki kaydı oluşturmaz.
- `requireVerifiedPilot()` ancak iki açık pilot işareti, development/test
  çalışma zamanı ve deployment bulunmaması birlikte sağlanırsa geçer.
- Ortak AI çıktıları taslak olarak kalır. CIO onayı model çağrısı, para, mesaj,
  migration veya production değişikliği için tek başına işlem izni değildir.
- `ai_*` pilot repository'si uygulama rotalarına bağlanmamıştır; ortak görev
  deposu veya Neon bağlantısı çalışır kabul edilmez.
- WhatsApp Business ve kurumsal e-posta webhook'ları bu kapalı pilotta
  kaynaktan kapalıdır. Dış mesaj gönderimi için de işlem bazlı onay akışı yoktur;
  çağrı yapılmaz.
- Telegram, Shopify, ödeme ve diğer dış kanallar bu güncellemede yeniden
  yapılandırılmamış veya canlı olarak doğrulanmamıştır.
- Public Clerk/üyelik ayarları değiştirilmedi. Staff kayıt ekranı ve herkese açık
  B2B akışları gibi mevcut rotalar bu kod değişikliğiyle kapatılmış değildir;
  pilot ekranları ise mevcut sunucu tarafı kurucu rolüne bağlıdır.

## Sağlayıcı ve ajan ayrımı

| Kimlik | Kod durumu | Yetki |
|---|---|---|
| ChatGPT | Kullanıcı seçerse mevcut Responses API adaptörü | Taslak; onay ve dış işlem yok |
| Gemini | Kullanıcı seçerse mevcut GoogleGenAI adaptörü | Taslak; onay ve dış işlem yok |
| Meta AI | Bu projede doğrulanmış model/API entegrasyonu yok | Devre dışı; Meta Business/WhatsApp ile aynı şey değildir |
| WelatTR | Ayrı, kural tabanlı kişisel hazırlık kimliği | Taslak üretir; kalıcı kayıt, onay ve yürütme yok |

Gemini ve ChatGPT çağrı kodlarının bulunması, gerçek hesap/anahtar bağlantısını
veya başarılı canlı isteği kanıtlamaz. Bu hazırlık sırasında gerçek model çağrısı
yapılmaz.

## WhatsApp Business tek-numara hazırlık listesi

Gerçek numara veya hesap burada tutulmaz. Bağlantı açılmadan önce CIO tarafından
ayrı ayrı doğrulanması gerekir:

1. Kurumsal Meta Business/WABA sahipliği ve yetkili yöneticiler.
2. Kullanılacak tek kurumsal telefon numarasının sahipliği ve WhatsApp
   Business kaydı; başka numara bağlanmadığına dair hesap kontrolü.
3. İlgili `WHATSAPP_PHONE_NUMBER_ID` ile hesabın gerçek numara eşleşmesi.
4. Webhook URL'i, abonelik alanları ve imza doğrulaması; ham gövde imzası için
   secret'ın secret yönetiminde tutulması.
5. Gelen mesajın taslağa alınması ve dış yanıtın yalnızca belirli mesaj sürümü
   için CIO onayından sonra gönderilmesi.
6. Ret, yeniden deneme, idempotency ve audit kanıtları; test ortamında sahte
   imzalı payload ile sınama.

Bu kontrol listesi numaranın, hesabın veya webhook'un hazır/aktif olduğunu
kanıtlamaz.

## Kurumsal e-posta hazırlık listesi

Mevcut AgentMail route'u yalnız imzalı `message.received` webhook'u için inbound
lojistik metni işler; e-posta göndermez. `welattr.com` alan adı sahipliği ve
gerçek kutu doğrulaması ayrıca yapılmalıdır. Giden e-posta adaptörü bu pilotta
uygulanmış veya bağlanmış değildir.

Bağlantıdan önce:

1. Kurumsal alan adı ve tek mailbox sahipliğini doğrula.
2. MX, SPF, DKIM ve DMARC yapılandırmasını doğrula.
3. Sağlayıcı webhook imzası ve tam olarak izin verilen mailbox eşleşmesini
   doğrula.
4. Alıcı listesi, gönderim içeriği ve iliştirilen belge için işlem bazlı CIO
   onayı tanımla.
5. Gönderim anahtarını yalnız secret yönetiminde sakla; loglara veya görevlere
   yazma.
6. Inbound ve outbound akışları ayrı test et; bu kaynakta outbound kapalıdır.

## Çevrimdışı finans analiz alanı

`/staff/finance-analysis` yalnız development sayfasıdır ve sunucudan doğrulanan
`founder` rolü olmadan analizi göstermez. CSV verisi tarayıcı belleğinde
çözümlenir; kaydedilmez ve dışarı gönderilmez. Bağlı canlı piyasa sağlayıcısı
yoktur.

- BTC, US100, S&P 500, altın, gümüş ve döviz için kullanıcı tarafından verilen
  OHLCV CSV'si kullanılabilir.
- VWAP, aralık düşük/yüksek ve Fibonacci değerleri yalnız verilen barlardan
  hesaplanır.
- POC değeri OHLCV barlarından yaklaşık bir seviye olup footprint POC değildir.
- Open interest, CVD, footprint, likidite ve likidasyon verisi yoksa ekranda
  “veri yok” gösterilir.
- Paper-trade senaryosu yalnızca varsayımsal giriş/stop/hedef seviyelerini
  geçmiş OHLCV satırları üzerinde inceler. Emir, kaldıraç, yatırım tavsiyesi,
  bakiye hareketi veya gerçek getiri iddiası yoktur; ücret ve slippage hesaba
  katılmaz.
- CSV ve sonuçlar sayfa kapandığında kaybolur; günlük/haftalık özet yalnızca
  geçici senaryo sonuçlarından hesaplanır.

## Açık doğrulama ihtiyaçları

- Neon pilot bağlantısı, `ai_*` tabloları, gerçek Gemini/OpenAI erişimi ve
  sağlayıcı maliyeti.
- Clerk tarafındaki kayıt/üyelik ayarları; bu çalışma yalnız mevcut kodu
  sınırlar, hesap seviyesindeki public registration ayarını değiştirmez.
- Meta Business sahipliği, tek numara, AgentMail mailbox/domain ve webhook
  teslimatı.
- Telegram, Shopify ve diğer harici webhook'ların canlı durumu.
- Kullanıcı verili finans modülünün tarayıcı önizlemesi; bu görev sırasında
  workflow başlatılmadı ve gerçek piyasa verisi kullanılmadı.
