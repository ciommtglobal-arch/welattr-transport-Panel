# MMT AI Collaboration — karar günlüğü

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
