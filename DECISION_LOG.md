# MMT AI Collaboration — karar günlüğü

## 2026-11-15 — kurumsal dokümantasyon ve çalışma sınırları

- **Karar:** Organizasyon modeli WelatTR ana dijital platformu, MMT Connect
  kurumsal operasyon/yönetim/denetim merkezi, MMT Global kurumsal çatısı olarak
  belgelenecek. Bu, resmi tüzel kişilik kanıtı değildir.
- **Karar:** ChatGPT koordinatör/raporlayıcı; Gemini bağımsız teknik denetçi;
  Meta/Meta AI saha rehberliği ve gözlük pilotu için hedef rol olarak
  belgelenecek. Gemini’nin bağımsız incelemesi henüz kanıtlanmadı.
- **Karar:** WhatsApp Business, Meta Business, Facebook, Instagram, Telegram
  ve e-posta ayrı kanallardır; birinin kodu diğerlerinin bağlantı kanıtı
  değildir.
- **Karar:** Replit ana geliştirme ortamı; GitHub kod/sürüm merkezi hedefidir.
  Kanonik GitHub deposu/upstream, Render canlı bağlantısı ve Neon pilot/
  production bağlantısı doğrulanana kadar bilinmiyor olarak kalır.
- **Karar:** Eğitim/öğrenme ile ücretli ticari iş ayrılır; minimum yetki,
  secret redaksiyonu, bağımsız kontrol, kanıt ve CIO onayı korunur.
- **Kapsam:** Yalnız Markdown belgeleri güncellendi/oluşturuldu. Uygulama,
  workflow, DB, migration, secret, GitHub, Render, test ve yayın işlemi
  yapılmadı.
- **Kanıt durumu:** Organizasyon kararları kullanıcı talimatına dayanır.
  Bağlantı ve canlı çalışma statüleri kod dosyası varlığından çıkarılmaz.

## Önceki dokümantasyon kaydı için düzeltme

Önceki kayıt “dört belge hazırlandı” derken aynı aşamada güncellenen
`.agents/memory/shared-ai-desk-authority.md` dosyasını değişiklik listesine
almamıştı. Bu satır tarihsel kaydı silmez; değişiklik dökümündeki eksikliği
belirtir.

## Çalışma yetkisi ve onay

- CIO nihai karar merciidir; ChatGPT veya Gemini kendi adına ya da diğer AI
  adına onay veremez.
- ChatGPT koordinasyon ve çalışma kaydını düzenleme rolündedir. Gemini,
  bağımsız teknik inceleme rolündedir; inceleme yapılmadan tamamlandı olarak
  işaretlenemez.
- Kritik değişikliklerde bağımsız ikinci kontrol gerekir; CIO'nun açık kararı
  son kapıdır.

## Ortamlar ve kaynak kaydı

- Replit, geliştirme ve önizleme için ana çalışma ortamıdır.
- GitHub, doğrulanmış kanonik depo belirlendikten sonra kaynak ve sürüm kaydı
  merkezi olarak kullanılmalıdır. Mevcut `origin` ile Git LFS repo bilgisi
  uyuşmadığından ve pilot dalında upstream bulunmadığından bu konu açık risk
  olarak kalır.
- `AI_HANDOFF.md` tarihsel içeriği korunur; güncel çalışma durumu
  `PROJECT_STATE.md` içindedir.

## Production ve dış işlem sınırı

- CIO'nun ayrıca açık onayı olmadan Render/Neon production değişikliği,
  production migration veya canlıya geçiş yapılmaz.
- AI çıktıları taslak/inceleme girdisidir; otomatik karşılıklı çağrı, dış mesaj,
  ödeme veya lojistik işlemi yetkisi değildir.
- Gemini API üzerinden metin üretimi, Gemini'nin proje dosyalarına veya Git
  deposuna ajan olarak eriştiğini göstermez.

## Bu dokümantasyon adımının kaydı

- Yalnızca `AI_COLLABORATION.md`, `TASK_BOARD.md`, `PROJECT_STATE.md` ve bu
  dosya hazırlandı.
- `AI_HANDOFF.md`, kod, secret, bağımlılık, veritabanı şeması ve uygulama
  davranışı değiştirilmedi. Test, API/DB çağrısı, migration, commit, push,
  merge veya deploy yapılmadı.
