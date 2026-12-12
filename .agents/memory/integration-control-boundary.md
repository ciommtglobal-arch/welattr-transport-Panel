---
name: Entegrasyon kontrolü
description: MMT Global entegrasyon kontrolü ve ticari sırların paylaşılmasına ilişkin sınırlar.
---

MMT Nexus ve Shopify kontrolleri bağlamında kullanıcı: “Kontrol bizde kalacak şekilde olsun.”

**Why:** Kullanıcı kontrolün kendilerinde kalmasını istedi.

**How to apply:** Entegrasyonların otomatik dış işlem yetkisini varsayma; mevcut onay sınırlarını doğrula ve uygulanmamış kontrolleri uygulanmış gibi sunma.

Kullanıcı MMT Connect çalışmalarının ChatGPT koordinasyonuyla mevcut proje üzerinden yürütülmesini; Render, GitHub, Gemini ve diğer entegrasyon adımlarında kendisine sorulmasını istedi.

**Why:** Kullanıcı çalışmaları ChatGPT’nin koordinasyonunda ilerletmek, ancak karar ve erişim kontrolünü korumak istedi.

**How to apply:** Önce mevcut bağlantıları ve açık işleri doğrula. Hesap erişimi, provider çağrısı, dış mesaj/veri aktarımı, GitHub push/PR, Render yayını veya üretim ayarı, secret değişikliği ya da ücret doğurabilecek bir işlemden önce kapsamı ve etkisini kullanıcıya açıkla ve o adım için onay al. Parola, OTP veya token’ı sohbetten isteme; bağlantı yoksa varmış gibi davranma.

Kullanıcı MMT Global için ilk aşama önceliğini “ilk etapta gizlilik ve kurumsal” olarak belirtti.

**Why:** Kullanıcı bu önceliği belirtti.

**How to apply:** Sonraki entegrasyon hazırlıklarında gizlilik ve kurumsal hazırlığı öne al; bu önceliği tamamlanmış bir gizlilik veya hukuki uygunluk denetimi gibi sunma.

Kullanıcı şimdilik kimseyi istemiyor: “herşey sistemsel olarak olacak diye yol çizdik”; görevlendirmelere sistem başarılı olduktan sonra bakacak.

**Why:** Kullanıcı şimdilik sistemsel ilerlemek istediğini belirtti.

**How to apply:** Bu aşamada kişi daveti veya görevlendirme başlatma; gerçek kişi davet doğrulamasını yapılmış sayma. Kullanıcı görevlendirme aşamasını açana kadar mevcut hesapları ve rolleri koru.

Kullanıcı proje kodlarını ticari sır olarak korumamızı, önemli kodları kopyalayıp paylaşmaya yönlendirmememizi istedi. Projesiyle Türkiye, Avrupa ve ABD pazarlarında liderliği hedeflediğini belirtti.

Kullanıcı detay öğrenmek amacıyla bazen kendiliğinden paylaşım yaptığını belirtti ve proje bilgilerinin dışarıya gitmemesi konusunda uyarılmak istedi.

**Why:** Kullanıcı “sonuçta ticaret sırdır” diyerek gizlilik sınırını açıkça koydu.

**How to apply:** Hassas proje kodlarını veya erişim bilgilerini sohbetlere ve üçüncü taraflara kopyalamasını isteme. İnceleme için mümkünse mevcut çalışma alanını kullan; kullanıcıdan içerik gerektiğinde hassas alanları çıkarılmış asgari örneği iste ve paylaşım öncesi uyar. Kullanıcı kendiliğinden kod veya ekran paylaştığında hassas bilgi fark edersen dış paylaşım riski konusunda uyar; hassas değerleri yanıtta tekrar etme. Cihazındaki panoyu veya kopyalamayı teknik olarak engelleyebildiğini ya da sohbet bilgilerinin hiçbir koşulda dışarı çıkmayacağını iddia etme. Bu kuralı mevcut entegrasyonların kapatılması veya kullanıcı cihazında yeni bir engelleme özelliği oluşturma izni sayma.
