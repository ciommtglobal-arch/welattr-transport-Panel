export type ReportConnectionState = "loading" | "verified" | "unverified";

export type IntegrationEvidenceState =
  | "development"
  | "response"
  | "code"
  | "reported"
  | "manual"
  | "missing";

export type CioIntegrationEvidence = {
  id: string;
  group: string;
  name: string;
  state: IntegrationEvidenceState;
  status: string;
  evidenceType: string;
  evidenceSource: string;
  permission: string;
  dataScope: string;
  costRisk: string;
  nextStep: string;
};

const reportApiStatus: Record<ReportConnectionState, Pick<CioIntegrationEvidence, "state" | "status" | "evidenceType" | "evidenceSource">> = {
  loading: {
    state: "development",
    status: "Kontrol ediliyor",
    evidenceType: "Mevcut uygulama içi GET",
    evidenceSource: "FounderTaskReports sorgusu henüz sonuçlanmadı.",
  },
  verified: {
    state: "response",
    status: "Uygulama API'si yanıt verdi",
    evidenceType: "Mevcut uygulama içi GET",
    evidenceSource: "Bu ekranın mevcut görev raporu isteği başarılı oldu; dış sağlayıcı veya Neon bağlantısı kanıtı değildir.",
  },
  unverified: {
    state: "missing",
    status: "Uygulama API'si doğrulanamadı",
    evidenceType: "Mevcut uygulama içi GET",
    evidenceSource: "Bu ekranın mevcut görev raporu isteği başarısız oldu veya erişim engellendi.",
  },
};

export function getCioIntegrationInventory(reportConnection: ReportConnectionState): CioIntegrationEvidence[] {
  return [
    {
      id: "cio-panel",
      group: "MMT Connect",
      name: "CIO görev merkezi",
      state: "development",
      status: "Geliştirme önizlemesi",
      evidenceType: "Yerel route ve kaynak kodu",
      evidenceSource: "staff-workspace.tsx, staff-profiles.ts ve TASK_BOARD.md. Görev panosu route'u yalnız geliştirmede açıktır.",
      permission: "Clerk oturumu ve sunucudaki MMT_FOUNDER_REVIEWER_CLERK_USER_ID eşleşmesi gerekir; yetkisiz istekler 401/403 alır.",
      dataScope: "Görev panosu Markdown kaydı ve mevcut kurucuya ait sınırlı iç takip özeti.",
      costRisk: "Yeni dış servis çağrısı yok. Replit çalışma alanı/Agent kotası bu panelden ölçülmez.",
      nextStep: "CIO, mevcut geliştirme önizlemesinde kendi oturumuyla ekranı kontrol etsin; auth kapısı değişmesin.",
    },
    {
      id: "report-api",
      group: "MMT Connect",
      name: "Firma görev rapor API'si",
      ...reportApiStatus[reportConnection],
      permission: "Clerk oturumu ve sunucudaki kurucu kimliği eşleşmesi gerekir.",
      dataScope: "Mevcut sayfalı görev raporları; içerik ve iç üye kimlikleri ayrı ekranda gösterilebilir, iletişim bilgileri bu izleme kartına alınmaz.",
      costRisk: "Yalnız mevcut uygulama isteğinin sonucu ölçülür; sağlayıcı ve Replit kullanım maliyeti bu yanıtla doğrulanmaz.",
      nextStep: "Yanıt alınmazsa yalnız yerel erişim/hata kaydını incele; bu durumu dış entegrasyon arızası diye etiketleme.",
    },
    {
      id: "welattr",
      group: "WelatTR",
      name: "WelatTR eğitim ve ticaret alanı",
      state: "missing",
      status: "Ayrı canlı modül doğrulanmadı",
      evidenceType: "Tarihsel yerel envanter",
      evidenceSource: "SYSTEM_REGISTRY.md (2026-11-15), AI_COLLABORATION.md ve mevcut route kayıtları.",
      permission: "WelatTR için ayrı kullanıcı/rol yetki sınırı bu izleme kaydında doğrulanmadı.",
      dataScope: "Eğitim, üretim ve ticaret kapsamları hedef olarak anılıyor; bu kart canlı veri göstermiyor.",
      costRisk: "Ürün veya sağlayıcı maliyeti bilinmiyor; harici çağrı yapılmadı.",
      nextStep: "Mevcut route ve rol kodu üzerinden modül bazında envanter çıkar; ayrı uygulama açma.",
    },
    {
      id: "chatgpt",
      group: "AI",
      name: "ChatGPT / OpenAI",
      state: "code",
      status: "Kod var; bağlantı doğrulanmadı",
      evidenceType: "Yerel sağlayıcı kodu ve pilot kapısı",
      evidenceSource: "SYSTEM_REGISTRY.md ve AI_COLLABORATION.md; gerçek sağlayıcı çağrısı bu panelden yapılmaz.",
      permission: "Kullanıcı/CIO talimatı gerekir; CIO onayı yetki devri değildir.",
      dataScope: "Yalnız açıkça seçilen prompt/bağlam; bu izleme kartı hiçbir veri göndermez.",
      costRisk: "Model kullanımı ücret/kota doğurabilir; hesap kotası uygulama tarafından görülemez.",
      nextStep: "Sağlayıcı erişimi ayrı ve ücretsiz olduğu kesinleşmeden çağrı başlatma.",
    },
    {
      id: "gemini",
      group: "AI",
      name: "Gemini",
      state: "code",
      status: "Kod var; bağlantı doğrulanmadı",
      evidenceType: "Yerel sağlayıcı kodu ve kapalı pilot",
      evidenceSource: "SYSTEM_REGISTRY.md, PROJECT_STATE.md ve AI_COLLABORATION.md.",
      permission: "Açık kapsam ve kullanıcı seçimi gerekir; repo erişimi veya ChatGPT ile otomatik bağlantı kanıtı yok.",
      dataScope: "Yalnız açıkça gönderilen metin/bağlam; bu kart API çağrısı yapmaz.",
      costRisk: "API ücreti ve ücretsiz kota doğrulanmadı.",
      nextStep: "Ücretsiz ve yetkili erişim doğrulanana kadar sağlayıcıyı beklemede tut.",
    },
    {
      id: "shared-memory",
      group: "Ortak kayıt",
      name: "AI ortak hafızası ve görev köprüsü",
      state: "code",
      status: "Taslak kod; canlı köprü doğrulanmadı",
      evidenceType: "Yerel şema/repository ve kapı kaydı",
      evidenceSource: "PROJECT_STATE.md; `requireVerifiedPilot()` ve mevcut görev kayıtları.",
      permission: "Sahiplik eşleşmesi, doğrulanmış hedef ve ayrı CIO onayı gerekir; otomatik sağlayıcı tetiklemesi yok.",
      dataScope: "Görev, olay ve hafıza şemaları bulunuyor; çalışan senkronizasyon bu kayıttan çıkarılamaz.",
      costRisk: "Neon/worker ve model maliyeti doğrulanmadı.",
      nextStep: "Yalnız mevcut kanıtla şema-hedef eşleşmesini belgele; worker veya kuyruk başlatma.",
    },
    {
      id: "replit",
      group: "Geliştirme ortamı",
      name: "Replit",
      state: "development",
      status: "Mevcut proje ortamı",
      evidenceType: "Açık proje ve artifact/workflow tanımları",
      evidenceSource: "Bu Replit çalışma alanındaki mevcut MMT Connect web/API artifact'ları.",
      permission: "Bu uygulama Replit Agent Free/Power/Max seçimini veya hesabın kullanım kotasını okuyamaz.",
      dataScope: "Mevcut geliştirme kodu ve önizleme; bu panel Agent görevini başlatmaz.",
      costRisk: "Hesap kotası ve otomatik kredi davranışı uygulama içinden doğrulanamaz; sıfır maliyet garantisi verilemez.",
      nextStep: "Replit hesap ekranındaki modu kullanıcı doğrulasın; panelden Agent işi başlatma.",
    },
    {
      id: "github",
      group: "Kaynak kontrolü",
      name: "GitHub",
      state: "reported",
      status: "Önceki yerel kayıtta uyuşmazlık; bağlantı doğrulanmadı",
      evidenceType: "Tarihsel proje kaydı",
      evidenceSource: "PROJECT_STATE.md ve TASK_BOARD.md; bu görevde GitHub'a bağlanılmadı.",
      permission: "Uzak repo erişimi/kimlik bilgisi bu panelde kullanılmıyor.",
      dataScope: "Kaynak kodu ve sürüm geçmişi; remote sync veya branch eşleşmesi burada ölçülmez.",
      costRisk: "Hesap planı bilinmiyor; bu ekranda Git işlemi yok.",
      nextStep: "CIO kanonik repo/branch'i kendi oturumunda salt okunur doğrulasın; push/fetch yapma.",
    },
    {
      id: "render",
      group: "Yayın altyapısı",
      name: "Render",
      state: "reported",
      status: "CIO bildirimi var; bu uygulama doğrulamadı",
      evidenceType: "Önceki kullanıcı bildirimi ve tarihsel proje kaydı",
      evidenceSource: "CIO'nun 2026-12-12 bildirimi ve SYSTEM_REGISTRY.md; bu panel Render API'sini çağırmaz.",
      permission: "Workspace/service sahip erişimi bu uygulamaya bağlı değil.",
      dataScope: "Dağıtım kaynağı ve commit eşleşmesi; bu kart canlı servis metriklerini okumaz.",
      costRisk: "Render plan/kullanım maliyeti uygulamadan doğrulanamaz.",
      nextStep: "CIO doğru Render workspace'inde depo, dal ve commit'i salt okunur karşılaştırsın.",
    },
    {
      id: "neon",
      group: "Veritabanı",
      name: "Neon / PostgreSQL",
      state: "reported",
      status: "CIO bildirimi var; branch bu panelde doğrulanmadı",
      evidenceType: "Önceki kullanıcı bildirimi + mevcut uygulama API durumu",
      evidenceSource: "CIO'nun 2026-12-12 endpoint bildirimi; rapor API yanıtı Neon host/branch kanıtı değildir.",
      permission: "Uygulamanın mevcut DB bağlantısı sunucu tarafındadır; bu kart yeni sorgu açmaz.",
      dataScope: "Var olan rapor/iş kayıtları; bu kontrol satır verisini okumaz.",
      costRisk: "Endpoint kullanımı ve hesap kotası doğrulanmadı.",
      nextStep: "CIO uygulamanın DB host/branch eşleşmesini secret değerlerini açmadan doğrulasın.",
    },
    {
      id: "telegram",
      group: "Mesaj kanalları",
      name: "Telegram",
      state: "reported",
      status: "CIO özel bot yanıtı bildirdi; panel telemetrisi yok",
      evidenceType: "Yerel bot kodu ve CIO'nun 2026-12-13 bildirimi",
      evidenceSource: "telegram-bot kaynakları ve bildirilen özel TEST/VIP bot yanıtları; bu panel mesaj göndermez.",
      permission: "Botların izinli özel sohbet/komut kapıları ayrıdır; VIP ödeme kapsamı bu kartın dışındadır.",
      dataScope: "Komut cevabı ve pilot görev özeti; bot runtime bu web panelinden izlenmiyor.",
      costRisk: "Bot altyapı kotası bu uygulamadan okunmaz.",
      nextStep: "Yeni mesaj göndermeden mevcut bot çalışma kayıtlarını ve özel TEST sınırını ayrı doğrula.",
    },
    {
      id: "whatsapp",
      group: "Mesaj kanalları",
      name: "WhatsApp Business",
      state: "code",
      status: "Webhook kodu var; uçtan uca teslim doğrulanmadı",
      evidenceType: "Yerel webhook route'u ve intake kodu",
      evidenceSource: "SYSTEM_REGISTRY.md; `whatsapp-logistics-webhook.ts` ve `whatsappLogisticsIntake.ts`.",
      permission: "İmza ve kaynak doğrulaması gerekir; connector görünümü gerçek webhook teslimi değildir.",
      dataScope: "İzinli lojistik intake alanları; özel sohbet ve hassas veriler kapsam dışı.",
      costRisk: "Meta mesaj ücretleri/hesap koşulları doğrulanmadı.",
      nextStep: "Gerçek mesaj göndermeden yalnız mevcut imza/route test kayıtlarını incele.",
    },
    {
      id: "email",
      group: "E-posta",
      name: "Gmail / AgentMail",
      state: "code",
      status: "Alım kodu var; mailbox ve teslim doğrulanmadı",
      evidenceType: "Yerel inbound route'lar ve kullanıcı bildirimi",
      evidenceSource: "SYSTEM_REGISTRY.md, gmail-intake.md ve daha önce bildirilen AgentMail bağlantı etiketi.",
      permission: "OAuth/webhook imzası ve izinli inbox gerekir; outbound gönderim kanıtı yok.",
      dataScope: "İzinli inbound ileti/başlık önizlemesi; bu kart posta içeriğini okumaz.",
      costRisk: "AgentMail/Gmail limit ve ücretleri doğrulanmadı.",
      nextStep: "Yeni inbox veya mesaj oluşturmadan mevcut yetkili alım kapsamını doğrula.",
    },
    {
      id: "shopify",
      group: "Ticaret",
      name: "Shopify / Nexus",
      state: "code",
      status: "Uygulama kodu var; mağaza bağlantısı doğrulanmadı",
      evidenceType: "Yerel Shopify route'ları ve katalog istemcisi",
      evidenceSource: "SYSTEM_REGISTRY.md ve `shopify-logistics.ts` / Nexus modülleri.",
      permission: "Mağaza sahibi izinleri ve webhook doğrulaması gerekir; connector kurulumu mağaza erişimini kanıtlamaz.",
      dataScope: "Ürün/katalog ve izinli lojistik sipariş alanları; bu kart sipariş okumaz.",
      costRisk: "Mağaza planı/API koşulları doğrulanmadı.",
      nextStep: "Canlı ürün/sipariş almadan önce yalnız mağaza sahibinin izinli bağlantı kanıtını iste.",
    },
    {
      id: "meta-social",
      group: "Sosyal kanallar",
      name: "Meta / Facebook / Instagram",
      state: "missing",
      status: "Ayrı yönetim API'si doğrulanmadı",
      evidenceType: "Tarihsel yerel envanter",
      evidenceSource: "SYSTEM_REGISTRY.md; WhatsApp route'u Facebook/Instagram bağlantısı sayılmaz.",
      permission: "Platforma özgü hesap, sayfa ve uygulama izinleri gerektirir; burada yetki tanımlı değil.",
      dataScope: "Bu panelde sosyal profil, mesaj veya içerik okunmaz.",
      costRisk: "API erişim/kota şartları doğrulanmadı.",
      nextStep: "Ayrı CIO kapsamı olmadan sosyal hesap bağlantısı ekleme.",
    },
    {
      id: "payments",
      group: "Finans",
      name: "Kasa / Tami / Stripe",
      state: "code",
      status: "Kod var; merchant ve canlı işlem doğrulanmadı",
      evidenceType: "Yerel ödeme route/UI kaydı",
      evidenceSource: "SYSTEM_REGISTRY.md; bu izleme görevi ödeme başlatmaz.",
      permission: "Finans ve merchant yetkileri ayrı tutulur; bu panel ödeme onayı vermez.",
      dataScope: "Kasa istekleri ve sağlayıcı durumları ayrı modüllerdedir; kartta işlem verisi gösterilmez.",
      costRisk: "Merchant, işlem ücreti ve plan durumu doğrulanmadı.",
      nextStep: "Mevcut finans bağlantısını salt okunur kanıtla doğrula; işlem/ödeme yapma.",
    },
    {
      id: "uets",
      group: "Türkiye resmî kurumları",
      name: "PTT / UETS",
      state: "manual",
      status: "Elle kayıt; resmî entegrasyon bekliyor",
      evidenceType: "Resmî tebligat dokümanı ve mevcut takip UI'si",
      evidenceSource: "official-notices.md ve official-notices.tsx; belge alımı/portal otomasyonu bağlı değil.",
      permission: "PTT'nin kuruma özel entegrasyon yetkisi ve test ortamı gerekir; portal girişi yapılmaz.",
      dataScope: "Mevcut iç takipte referans, tarih adayı ve belge özeti; asıl belge alınmaz.",
      costRisk: "Başvuru, hizmet bedeli ve uygunluk koşulları doğrulanmadı.",
      nextStep: "Dış başvuru yapmadan CIO kurum yetkisi ve ücretsiz/ücretli koşullarını netleştirsin.",
    },
    {
      id: "notary-signature",
      group: "Türkiye resmî kurumları",
      name: "Noter / dijital imza",
      state: "manual",
      status: "İç takip var; doğrulama veya gönderim yok",
      evidenceType: "Resmî takip kodu ve politika belgesi",
      evidenceSource: "official-notices.md; geçerli imza doğrulayıcı ve dış gönderim kanalı bağlı değil.",
      permission: "İmza cihazı, PIN, OTP ve özel anahtar uygulamaya alınmaz.",
      dataScope: "İncelenen sürüm/hash'e bağlı iç karar ve kaynak referansı.",
      costRisk: "Noter/imza sağlayıcı ücretleri bilinmiyor.",
      nextStep: "Yalnız iç kayıtla kal; imza veya resmî gönderim yolu açma.",
    },
    {
      id: "compliance-labels",
      group: "Türkiye resmî kurumları",
      name: "MERSİS / GİB / SGK / TİO",
      state: "manual",
      status: "Form sınıfları var; kurum bağlantısı yok",
      evidenceType: "Mevcut kurumsal takip alanları",
      evidenceSource: "corporate-follow-up.ts içindeki uyum türleri; portal veya API istemcisi kanıtı değil.",
      permission: "Kurum hesaplarına giriş ve üçüncü taraf belge çekimi bu akışta yok.",
      dataScope: "Kullanıcının seçtiği iç uyum başlığı ve takip durumu.",
      costRisk: "Kurumsal erişim/işlem bedelleri bu kaynaklardan anlaşılmıyor.",
      nextStep: "Kayıt başlıklarını canlı kurum verisi gibi sunma; resmi erişim ayrıca yetkilendirilmelidir.",
    },
    {
      id: "public-portals",
      group: "Türkiye resmî kurumları",
      name: "e-Devlet / UYAP",
      state: "missing",
      status: "Yerel entegrasyon kanıtı bulunmadı",
      evidenceType: "Salt okunur kaynak araması",
      evidenceSource: "Bu yerel envanter taramasında portal route'u veya bağlantı modülü bulunmadı.",
      permission: "Kişisel/kurumsal hesap erişimi ve yasal yetki doğrulanmadı.",
      dataScope: "Herhangi bir portal verisi okunmuyor.",
      costRisk: "Erişim şartı ve maliyet bilinmiyor.",
      nextStep: "Portal otomasyonu veya kullanıcı hesabı bağlantısı başlatma.",
    },
  ];
}

const credentialAssignments = /\b([\w.-]*(?:api[_ -]?key|token|secret|password|credential|private[_ -]?key)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi;
const knownToken = /\b(?:sk-(?:live|test)-[A-Za-z0-9_-]{8,}|sk_[A-Za-z0-9_-]{12,}|gh[pousr]_[A-Za-z0-9_-]{12,}|github_pat_[A-Za-z0-9_-]{12,}|AIza[A-Za-z0-9_-]{12,}|xox[baprs]-[A-Za-z0-9_-]{10,})\b/g;

export function maskSensitiveText(value: string): string {
  return value
    .replace(/\bhttps?:\/\/[^\s/@:]+:[^\s/@]+@/gi, (match) => `${match.split("://", 1)[0]}://[kimlik gizlendi]@`)
    .replace(credentialAssignments, "$1[gizlendi]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [gizlendi]")
    .replace(knownToken, "[gizlendi]")
    .replace(/\buser_[A-Za-z0-9_-]{8,}\b/g, "[kimlik gizlendi]")
    .replace(/\b\d{9,16}\b/g, "[numara gizlendi]")
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, "[e-posta gizlendi]");
}
