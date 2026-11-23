# MMT Connect — Yönetim Akışı

Referans: CIO’nun paylaştığı Meta AI şeması. Aşağıdaki roller çalışma düzenini, durum ifadeleri ise doğrulanabilen uygulama parçalarını gösterir.

## Roller ve ortak kayıt

- **Mehmet / CIO:** Nihai karar ve onay. Bağlayıcı dış işlem için geçerli dijital imza gerekir; takip ve hazırlık için imza gerekmez.
- **ChatGPT:** Koordinasyon, mimari ve denetim. Bu sohbetin uygulamaya canlı bağlantısı doğrulanmadı.
- **Gemini:** Bağımsız teknik ve güvenlik incelemesi. Çalışma alanı ve kısıtlı manuel inceleme kodu mevcut; bu şemanın bağımsız incelemesi yapılmadı.
- **MMT Connect:** Görev, kanıt, risk ve karar merkezi. Kurucu paneli, şirket görev raporları ve sürümlü tebligat takibi mevcut.
- **WelatTR:** Üye çalışma alanı ve dijital asistan; eğitim, üyelik ve çalışma alanı akışları referans kapsamındadır. Ayrı panellerin bu kopyayla birebir eşleşmesi doğrulanmadı.
- **Neon / PostgreSQL:** Ortak kayıt ve hafıza mimarisi. Tebligat geliştirme ortamında mevcut kurucu takip tablosunu kullanır; bu, Neon canlı bağlantısı kanıtı değildir.
- **Linear / Slack:** Sırasıyla görev takibi ve ekip içi iletişim. MMT Connect ile eşitleme bu çalışmada doğrulanmadı veya etkinleştirilmedi.

## Geliştirmeden dağıtıma

Replit geliştirme → GitHub kod ve sürüm kaydı → ChatGPT koordinasyon ve Gemini bağımsız inceleme → CIO nihai onayı → Render test / dağıtım.

Bu sıra bir yetki sınırıdır; GitHub ve Render’ın aynı sürümü izlediği veya otomatik dağıtımın kurulu olduğu anlamına gelmez.

## Operasyon ve uyarı kanalları

- **Meta:** Sosyal medya ve reklam çalışma alanı; mevcut kanal kodu, canlı sosyal medya/reklam bağlantısını kanıtlamaz.
- **Shopify:** Mağaza ve sipariş akışları; Nexus/Shopify kodu mevcut, canlı sipariş akışı bu adımda sınanmadı.
- **Telegram:** Bot ve bildirim kanalı; mevcut kaynaklar korunur. Resmî evrak veya hukuki işlem bu kanala otomatik gönderilmez.
- **Gmail / PTT UETS:** E-posta bildirimi ile asıl tebligat ayrıdır. Gmail olay alımı ve PTT’den asıl belge alımı erişim bekler; PDF OCR ve otomatik görev, atama, hatırlatma bağlı değildir. Tebligat paneli gerçek Gmail bağlantı durumunu ayrıca gösterir.
- **Noter:** Mevcut tebligat ekranında manuel takip kaynağıdır; canlı entegrasyon değildir.
