# MMT Global | MMT Connect — görev panosu

**Güncelleme:** 2026-11-15  
**Program durumu:** Devam ediyor; yalnızca dokümantasyon aşaması bu oturumda işlendi.  
**Kimlik notu:** Aşağıdaki `TASK-00x` değerleri bu belgenin planlama kimlikleridir; Replit görev takip numarası oldukları iddia edilmez.

## TASK-001 — Kurumsal yönetişim ve güvenli pilot çerçevesi

- **Sorumlu:** CIO (karar); ChatGPT (koordinasyon/rapor); Replit (dokümantasyon hazırlığı).
- **Kapsam:** Organizasyon modeli, sistem envanteri, rol matrisi, audit ilkeleri ve kontrollü ortak çalışma sırası.
- **Teslim kanıtı:** Bu belge; `AI_COLLABORATION.md`, `PROJECT_STATE.md`, `DECISION_LOG.md`, `ORGANIZATION_CHART.md`, `SYSTEM_REGISTRY.md`, `ROLE_PERMISSION_MATRIX.md`, `AUDIT_POLICY.md`.
- **Kabul ölçütü:** Her hedef ile kod/bağlantı/canlı çalışma kanıtı ayrılır; bilinmeyenler açıkça işaretlenir; üretim ve dış işlem kapıları korunur.
- **Bağımlılıklar:** Yok.
- **Durum:** IN_PROGRESS — dokümantasyon alt aşaması hazırlandı; pilot altyapısı ve bağımsız inceleme tamamlanmadı.
- **CIO onay kapısı:** Bu belge uygulama yetkisi değildir; dış işlem, production, migration veya yayın için ayrıca onay gerekir.

## TASK-002 — Kanonik GitHub kaynağını doğrulama

- **Sorumlu:** CIO (kanonik depo kararı); Replit (yerel/remote ilişki raporu).
- **Kapsam:** `origin`, Git LFS hedefi ve `pilot/ai-collaboration` upstream ilişkisinin hangi depoya ait olduğunu belirlemek.
- **Teslim kanıtı:** Credential içermeyen depo/branch karşılaştırması ve CIO tarafından onaylanmış kaynak tanımı.
- **Kabul ölçütü:** Kanonik depo açıkça teyit edilir; pilot branch’in upstream hedefi kararlaştırılır; hiçbir credential belgeye girmez.
- **Bağımlılıklar:** TASK-001.
- **Durum:** BLOCKED — önceki yerel yapılandırma gözleminde origin/LFS hedefleri farklı ve pilot upstream’i yok; GitHub’a bağlanıp teyit edilmedi.
- **CIO onay kapısı:** Remote/upstream değiştirme, push, pull veya merge ayrıca açık onay olmadan yapılmaz.

## TASK-003 — Gemini bağımsız TASK-001 incelemesi

- **Sorumlu:** Gemini (bağımsız teknik inceleme); CIO (erişim ve sonuç kararı).
- **Kapsam:** Yalnızca CIO’nun onayladığı doküman/kod kapsamını salt okunur incelemek; ChatGPT koordinasyonundan ayrı bulgular üretmek.
- **Teslim kanıtı:** İncelenen kapsam, dosya/kanıt referansları, bulgular, bilinmeyenler ve açık riskleri içeren bağımsız rapor.
- **Kabul ölçütü:** Gerçek repo erişimi kanıtlanmış olmalı; rapor elde edilmeden “Gemini kontrol etti” denmemeli; Gemini CIO adına karar vermemeli.
- **Bağımlılıklar:** TASK-001; repo kapsamına erişim gerekiyorsa TASK-002.
- **Durum:** BLOCKED — Gemini’nin bu Replit deposuna yetkili, salt okunur erişimi doğrulanmadı; mevcut Gemini API kodu repo ajanı erişimi değildir.
- **CIO onay kapısı:** Yeni erişim, model çağrısı veya ücret doğurabilecek işlem için önceden açık onay gerekir.

## TASK-004 — Pilot DB, sahiplik ve kuyruk için salt okunur doğrulama

- **Sorumlu:** Replit (teknik kanıt); CIO (hedef/izin kararı); Gemini (bağımsız inceleme, erişimi doğrulanırsa).
- **Kapsam:** Yalnızca hedef pilot DB kimliği, gerekli `ai_*` şeması, sahiplik sözleşmesi ve mevcut kuyruk tüketicilerinin davranışını doğrulamak.
- **Teslim kanıtı:** DB adı/branch kimliğini sır göstermeden belirten bağlantı kanıtı, tablo/constraint eşlemesi ve consumer inceleme raporu.
- **Kabul ölçütü:** Production olmadığı kanıtlanmalı; hiçbir yazma/migration yapılmamalı; `QUEUED` kayıtlarının işlenme yolu ve sahibi açık olmalı.
- **Bağımlılıklar:** TASK-001; kanonik kaynak için TASK-002; inceleme gerekiyorsa TASK-003.
- **Durum:** BLOCKED — pilot bağlantısı bu uygulama tarafından doğrulanmadı; `requireVerifiedPilot()` kapalı.
- **CIO onay kapısı:** Salt okunur bağlantı denetimi dahi ayrı izin gerektirir; üretim DB değişikliği bu kapsamda değildir.

## TASK-005 — Ortak görev ve rapor akışını hazırlama

- **Sorumlu:** Replit (uygulama); ChatGPT (sözleşme/koordinasyon); Gemini (bağımsız kontrol, erişimi doğrulanırsa).
- **Kapsam:** Mevcut desk ve doğrulanmış pilot veri modeli üzerinden ortak görev, sağlayıcı çıktısı, olay geçmişi ve CIO kararı; otomatik AI-to-AI çağrı yok.
- **Teslim kanıtı:** İncelenebilir API/UI tasarımı, sağlayıcı/model kaynağı, task/conversation bağı, version/hash ve PENDING karar akışı.
- **Kabul ölçütü:** İnsan onayı son kapı olur; mock testler dış bağlantısız çalışır; gerçek yazma yalnızca onaylanmış non-production pilotla sınırlandırılır.
- **Bağımlılıklar:** TASK-002, TASK-003 ve TASK-004.
- **Durum:** BLOCKED — ortak provider çağrısı ve kalıcı yazma mevcut pilot kapısında duruyor.
- **CIO onay kapısı:** Yeni ücretli çağrı, DB yazımı, migration veya canlı davranış ayrı ayrı onaylanır.

## TASK-006 — Kanıt, bağımsız kontrol ve CIO kabulü

- **Sorumlu:** Replit (test kanıtı); Gemini (bağımsız inceleme, erişimi doğrulanırsa); CIO (nihai kabul/yayın kararı).
- **Kapsam:** TASK-005’in mock, non-production doğrulama, erişim kontrolü, hata ve audit davranışını incelemek.
- **Teslim kanıtı:** Çalıştırılan komut ve sonuçları, kapsam dışı bırakılan kontroller, bağımsız inceleme raporu ve CIO kararı.
- **Kabul ölçütü:** Hiçbir başarı iddiası çalıştırılmamış teste veya doğrulanmamış bağlantıya dayanmaz; onay incelenen sürüme bağlıdır.
- **Bağımlılıklar:** TASK-005.
- **Durum:** NOT STARTED.
- **CIO onay kapısı:** Production migration, Render deploy, push/merge ve canlıya geçiş için ayrı açık CIO kararı gerekir.

## Önceki TASK-001 checkpoint — tarihsel kayıt

Aşağıdaki özet önceki dokümantasyon checkpoint’ini yansıtır; branch/temizlik bilgisi o andaki yerel gözlemdir ve güncel GitHub/production kanıtı değildir:

| Aşama | O checkpoint’teki durum | Kaydedilen kanıt/sınır |
|---|---|---|
| İzole yerel pilot dalı | Tamamlandı | `pilot/ai-collaboration`; `63f519f`; upstream yok olarak kaydedildi. |
| İlk çalışma ilkeleri belgeleri | Tamamlandı | `AI_COLLABORATION.md`, `TASK_BOARD.md`, `PROJECT_STATE.md`, `DECISION_LOG.md`. |
| Gemini bağımsız incelemesi | Bekliyor | Bağımsız sonuç veya kanıt yoktu. |
| Neon pilotu, sahiplik ve kuyruk doğrulaması | Engelli | Sunucu tarafı doğrulama yapılmamış, `requireVerifiedPilot()` kapalıydı. |
| Gerçek ortak ChatGPT–Gemini akışı | Engelli | Pilot doğrulaması ve consumer incelemesi bekliyordu. |
| Test/typecheck ve CIO kararı | Bekliyor | Dokümantasyon checkpoint’inde çalıştırılmamıştı. |

O checkpoint’te API/model çağrısı, DB işlemi, migration, commit, push, merge veya yayın yapılmadığı kaydedilmişti.

## 2026-11-23 — Devam noktası: resmî tebligat takibi

- **Çalışma sırası ve yetki:** `AI_COLLABORATION.md` ve `DECISION_LOG.md` esas alınır. MMT Connect, MMT Global/WelatTR’ın mevcut koordinasyon merkezidir; WelatTR kullanıcı/asistan alanıdır. ChatGPT koordinasyon ve mimari denetim, Gemini bağımsız teknik/kod/güvenlik incelemesi, Replit mevcut uygulamada geliştirme, GitHub sürüm kaydı, Render dağıtım rolündedir. Bu rol ayrımı canlı bağlantı kanıtı değildir. İlk aşama kurucu ve dijital sistemdir; ekip daha sonra eğitim ve sınırlı yetkiyle dahil edilir. Nihai karar CIO’dadır. Eğitim/test sınırı korunur; ücretli model çağrısı ve canlıya geçiş ayrı açık CIO onayı gerektirir.
- **Mevcut yapıyla bağlantı:** Tebligat bölümü mevcut `/staff/yonetim-paneli#official-notices` menüsüne ekli. Clerk giriş akışı ve sunucu tarafı kurucu kontrolü korunuyor. Tebligat, mevcut kurumsal takip API’si ve `founder_follow_up_versions` sürüm/denetim kaydını yeniden kullanıyor; ayrı proje, görev kuyruğu veya hafıza tablosu yok. Şirket görevleri, ortak AI hafızası ve kapalı Communication Desk yazma kapısı ayrı kalıyor. Belge içeriği Gemini’ye veya başka sağlayıcıya gönderilmez. Bağlayıcı dış işlem için geçerli, ilgili işleme ve belge sürümüne bağlı CIO imzası gereklidir; panel kararı imza değildir. Uygulama sınırları: `artifacts/api-server/docs/official-notices.md`.
- **Yerel kanıt ve geçmişin sınırı:** Gemini çalışma alanı/ping kodu ve `artifacts/api-server/docs/manual-gemini-review.md` mevcut; yerel Git’te `4ea3bd1` ve `ee0e48f` ilgili değişikliklerin izidir. Telegram bot kaynakları mevcut; bu adımda canlı bağlantı veya uçtan uca teslimat sınanmadı. WelatTR API Test, WelatTR Panel 1 ve Panel 2 önceki çalışmalar olarak kullanıcı tarafından aktarıldı; bu taramada adlarıyla eşleştirilebilen kaynak/devir kaydı veya Gemini sohbetlerinin tam dökümü bulunmadı. Bağımsız Gemini incelemesi yapılmış varsayılmaz; `TASK-003` kabul durumu değiştirilmedi.
- **Durum ve sonraki adım:** Kapalı geliştirme bölümünün önceki doğrulamasında 35 yerel test, belge kontrolleri ve API/web tip kontrolleri geçti; oturumsuz veri erişimi reddedildi. Kurucu oturumunda uçtan uca doğrulama ve veritabanı düzeyinde değiştirilemez denetim kaydı açık. Gmail OAuth/PTT alım yetkisi ve dijital imza doğrulaması etkin değil. Önce mevcut kurucu oturumunda hassas olmayan örnekle akışı doğrula; bağımsız Gemini incelemesini ancak izinli kapsam ve dış veri paylaşımı sınırları doğrulandıktan sonra planla. Bu devir kaydı canlı bağlantı, yayın veya dış işlem izni vermez.
