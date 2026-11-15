# MMT Global | MMT Connect — denetim ve değişiklik yönetimi politikası

**Belge tarihi:** 2026-11-15  
**Durum:** Kurumsal hedef politika. Bu belgedeki hedefler mevcut uygulamada
tamamlanmış kontrol veya yasal sertifikasyon iddiası değildir.

## 1. Temel ilkeler

- **Least privilege:** Her kullanıcı, AI ve entegrasyon yalnız ihtiyacı olan en
  dar görev/şirket/kanal kapsamına erişir.
- **CIO karar kapısı:** Production, migration, dış yayın, ödeme, yetki
  değişikliği ve bağlayıcı taahhüt açık CIO onayı ister. AI kendi çıktısını
  onaylayamaz.
- **Kanıt:** “Tamamlandı”, “bağlandı” veya “canlı” iddiası tarih, kapsam ve
  gözlenebilir kanıta bağlanır. Kodun bulunması canlı çalışma kanıtı değildir.
- **Bağımsız kontrol:** Kritik değişikliklerde uygulayan kişiden ayrı teknik
  inceleme gerekir. Gemini erişimi ve incelemesi kanıtlanmadıkça ikinci kontrol
  yapılmış sayılmaz.
- **Eğitim/ticaret ayrımı:** Eğitim, deneme ve örnek verileri ücretli ticari
  işlerden ve gerçek müşteri kayıtlarından ayrı tutulur.

## 2. Veri sınıfları

1. **PUBLIC:** Halka açık ve yayımlanması onaylanmış içerik.
2. **INTERNAL:** Genel iç çalışma planı ve görev metni.
3. **CONFIDENTIAL:** Şirket, müşteri, çalışan, fiyat, yük, taşıyıcı, sipariş,
   anlaşma ve ticari kayıtlar.
4. **RESTRICTED:** Secret/credential, kişisel kimlik ve banka verisi, imza
   anahtarı/PIN/OTP, hassas hukuki veya finansal evrak.

RESTRICTED veri normal log, prompt, Git, rapor veya görev açıklamasına yazılmaz.
AI’ye yalnız görev için gerekli, en az miktardaki ve onaylı veri aktarılır.

## 3. Audit kaydı hedefi

Kritik kayıtlar için hedef audit olayı en az şu alanları taşımalıdır:

- actor kimliği ve doğrulanmış rol/çalışma alanı;
- olay türü, hedef kayıt ve kapsam;
- UTC zaman damgası, correlation/task kimliği;
- önceki/yeni sürüm, içerik özeti/hash ve karar;
- kanıt referansı, kaynak/izin durumu ve ortam;
- dış etki veya model maliyeti oluşup oluşmadığı.

Hedef, append-only ve değiştirmeye karşı korumalı audit trail’dir. Mevcut
`memoryStore` sürüm geçmişi veya workflow tabloları otomatik olarak immutable,
bağımsız ya da hukuken imzalı audit log sayılmaz. Bu özelliğin üretimde var
olduğu doğrulanmamıştır.

Secret, Authorization header, ham webhook anahtarı, kart/banka verisi ve
gereksiz kişisel veri loglanmaz. Hata logları güvenli hata kodu ve correlation
bilgisiyle sınırlı tutulur.

## 4. Değişiklik ve onay akışı

1. Talep, amaç, veri sınıfı, kapsam ve geri dönüş planı kaydedilir.
2. Yetkili uygulayıcı değişikliği izole dal/ortamda hazırlar.
3. Gerekli unit/typecheck/integration kontrolleri çalıştırılır; komut ve sonuç
   kaydedilir. Çalıştırılmayan test başarı olarak sunulmaz.
4. Kritik değişiklik bağımsız ikinci kontrol alır.
5. CIO tam incelenen sürüm/hash ve risk bilgisini görerek karar verir.
6. Production DB, migration, Render, dış ileti, ödeme, push/merge ve deploy
   ayrı eylem bazında ayrıca yetkilendirilir.

CIO onayı eski/başka sürüme taşınamaz. Karar ile yayın/ödeme/gönderim ayrı
işlemlerdir.

## 5. AI, maliyet ve dış sistemler

- Her model çağrısı açık kullanıcı eylemine bağlı olmalı; otomatik karşılıklı
  ajan çağrısı veya sayfa açılışında çağrı yapılmamalıdır.
- Çıktı kaynağı, sağlayıcı ve model açıkça ayrılmalı; AI çıktısı CIO onayına
  kadar taslaktır.
- Rate/token sınırlaması maliyet üst sınırı değildir; parasal limit ayrı
  sağlayıcı hesabı ve onayı gerektirir.
- Otomatik retry, bilinmeyen teslimat sonrası tekrar gönderim veya sessiz model
  yükseltme yapılmaz.
- Webhook imzası, izinli kaynak ve idempotency kontrolü doğrulanmadan payload
  kabul edilmez.

## 6. Mevcut durum açıklaması

İletişim Masası tarihçesi uygulama seviyesinde olay/sürüm bilgisi tutabilir,
ancak bütün proje için immutable audit sistemi olduğu kanıtlanmamıştır. Neon
pilot bağlantısı, kuyruk tüketicileri ve production audit saklama kontrolleri
doğrulanmamıştır. `SYSTEM_REGISTRY.md` ve `PROJECT_STATE.md` güncel kanıt
durumunu takip eder.
