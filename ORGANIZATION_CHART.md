# MMT Global — organizasyon ve dijital işletim modeli

**Belge tarihi:** 2026-11-15  
**Kaynak:** CIO/kullanıcı tarafından bu çalışmada verilen organizasyon yönü.  
**Önemli sınır:** Bu, operasyonel/ürün organizasyon modelidir; yasal şirket,
ortaklık veya marka sahipliği kaydı değildir.

## Ana organizasyon

```text
MMT Global — kurumsal çatı
├── WelatTR — ana dijital platform hedefi
│   ├── MMT Connect — kurumsal operasyon, yönetim, görev ve denetim merkezi
│   ├── MMT Lojistik — ilk öncelikli ticari iş alanı
│   ├── WelatTR Eğitim — eğitim/öğrenme iş alanı; ticari operasyonlardan ayrı
│   ├── MMT Trailer Solutions (MMT Treyler Çözümleri) — ağır vasıta iş alanı
│   ├── MK Vitrin — ürün/iş alanı hedefi
│   └── Shopify/Nexus — mağaza bağlantılı sipariş ve lojistik iş akışı
└── Kanal ve saha katmanı — ayrı ürün/bağlantı kayıtları
    ├── Meta / Meta AI — saha rehberliği ve gözlük pilotu hedefi
    ├── Meta Business
    ├── WhatsApp Business
    ├── Facebook
    ├── Instagram
    ├── Telegram
    └── E-posta
```

**Marka geçişi:** “Dorse Dünyası” adı emekliye ayrılmıştır; onaylı halefi
**MMT Trailer Solutions** (Türkçe tanım: **MMT Treyler Çözümleri**) adıdır.
İş kapsamı değişmez; bu ad değişikliği modül veya işlev silinmesi anlamına
gelmez.

## Yönetim ve çalışma sorumlulukları

- **CIO/kurucu:** Nihai iş ve teknik risk kararı, sürüm bazlı onay ve production
  değişikliği/yayın izni.
- **ChatGPT:** Görev kapsamını koordine etme, mevcut kanıtları toparlama ve
  yönetim raporu hazırlama. Başka ajan adına karar vermez.
- **Gemini:** Ayrı teknik denetçi/ikinci göz. Gerçek repo erişimi ve bağımsız
  rapor kanıtı olmadan inceleme tamamlandı sayılmaz.
- **Replit:** Uygulamanın ana geliştirme ve önizleme ortamı. Production
  yetkisi, CIO onayının yerine geçmez.
- **GitHub:** Kaynak ve sürüm geçmişinin hedef kayıt merkezi. Kanonik repo ve
  pilot upstream doğrulanana kadar senkronizasyon yapılmaz.
- **Meta/Meta AI:** Saha rehberliği ve giyilebilir cihaz pilotu için hedef rol;
  mevcut ürün entegrasyonu olarak doğrulanmamıştır.
- **İnsan aracı:** ChatGPT ve Gemini hesapları arasında doğrulanmış otomatik
  bağlantı bulunmadığı sürece kullanıcı/CIO görev ve raporları manuel taşır.
  Ortak masa bu emeği azaltma hedefidir, mevcut bağlantı kanıtı değildir.

## Ürün ve kanal ayrımı

Meta Business, WhatsApp Business, Facebook, Instagram ve Telegram ayrı ürün/
kanallardır. WhatsApp webhook kodu Meta AI, Facebook veya Instagram
entegrasyonu olarak değerlendirilmez. E-posta da ayrı bir alım/gönderim
kanalıdır.

Ürün ve servislerin **kod**, **bağlantı**, **canlı çalışma** ve **hedef** durumu
`SYSTEM_REGISTRY.md` içinde ayrı ayrı tutulur. Bu diyagramdaki bir dalın
bulunması o dal için uygulama, çalışan ekip, canlı servis veya yasal kuruluş
kanıtı değildir.
