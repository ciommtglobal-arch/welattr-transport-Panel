---
name: Ortak AI masası yetkisi
description: Ortak iletişim masasında kullanıcı iradesi, maliyet ve CIO karar sınırı.
---

Kullanıcı ortak masa için ChatGPT ve Gemini çağrılarını ayrı açık kullanıcı seçimlerine bağladı. İki modeli karşılaştırma da ayrı bir açık eylemdir. AI'lar otomatik birbirini çağıramaz veya birbirlerinin adına onay veremez. Çıktı CIO incelemesine sunulan taslaktır, operasyon izni değildir.

MMT AI Collaboration belgelerinde CIO nihai karar merciidir; ChatGPT koordinasyon yapar, Gemini bağımsız teknik inceleme sağlar ve Replit ana geliştirme ortamıdır. Gemini'nin API ile metin üretmesi, repo dosyalarına kodlama ajanı erişimi olduğu anlamına gelmez. Kritik değişiklikler bağımsız ikinci kontrol ve CIO kararı gerektirir; production Render/Neon değişikliği veya canlıya geçiş CIO onayı olmadan yapılmaz.

**Why:** Kullanıcı bütçesini ve son karar yetkisini korumak istiyor; ortak iletişim talebi sınırsız otonom ajan çalıştırma izni değildir.

**How to apply:** Yeni masa özellikleri ve arka plan davranışlarında bu sınırı koru. Model kullanımını yayınlama, ödeme veya dış mesaj yetkisiyle birleştirme. Kullanıcı farklı bir politika istemedikçe sessiz model yükseltmesi veya otomatik ücretli tekrar ekleme.
