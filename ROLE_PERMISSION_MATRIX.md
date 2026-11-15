# MMT Connect — rol ve yetki matrisi

**Belge tarihi:** 2026-11-15  
**Kural:** Bu matris yeni erişim vermez. Mevcut route’larda uygulanan kurallar
ile organizasyon için hedeflenen sınırları ayrı gösterir.

| Aktör/rol | Kodda görülen kapsam | Hedef izin | Yasak / ek kapı |
|---|---|---|---|
| **CIO / kurucu** | `isLogisticsFounder`, `requireLogisticsFounder`, workflow sahibi ve `communicationDesk` karar kontrolleri mevcut | Kurum çapında nihai karar; yalnız incelenen kayıt sürümü/hash için onay | Kendi oturumu ve version/hash doğrulaması dışında karar yok; CIO onayı tek başına yayın/ödeme yetkisi değildir |
| **Şirket sahibi (owner)** | `requireMyCompany` ve workflow approval içinde son sahip kararı kullanılıyor | Kendi şirket kayıtlarında rolüne göre onay | Başka şirket veya global CIO yetkisi yok |
| **Şirket admin/manager** | Bazı company route’ları `owner/admin/manager` kabul ediyor | Şirket işlerini izin verilen kapsamda yönetme ve ilk inceleme | Son sahip onayını atlayamaz; rol metnini istemciden kendisi belirleyemez |
| **Şirket üyesi/staff** | Company membership ve `requireStaff` kontrolleri görülüyor | Atanmış görev/ekranla sınırlı erişim | Üye olmak global kurucu/ödeme/yayın yetkisi vermez |
| **Lojistik operatörü** | `requireLogisticsOperator` ve kurucuya özel route kontrolleri var | İzinli havuz/işlemleri rol ve kayıt kapsamıyla yürütme | Kurucuya ayrılmış taslak/karar adımlarını aşamaz |
| **ChatGPT** | OpenAI sağlayıcı kodu ve koordinasyon UI’si mevcut; ortak provider route’u pilot kapısında | Açık kullanıcı talimatıyla taslak/koordinasyon; raporlamada kaynak etiketi | CIO onayı veremez; AI veya başka AI adına karar veremez; otomatik dış mesaj, ödeme, lojistik, commit veya deploy yok |
| **Gemini** | Gemini API çalışma alanı ve sağlayıcı kodu mevcut; repo erişimi doğrulanmadı | Bağımsız, salt okunur teknik inceleme ve ayrı rapor | Kendi sonucunu onaylayamaz; repo erişimi veya ortak DB erişimi varmış gibi davranamaz |
| **Meta / Meta AI** | Bu incelemede Meta AI model modülü doğrulanmadı | Saha rehberliği/gözlük pilotu ancak ayrıca yetkilendirilirse | Şu an proje veya müşteri verisine erişim yetkisi yok |
| **Replit Agent** | Yerel geliştirme ve preview kodu mevcut | Onaylı kapsamda geliştirme ve kanıt üretme | Production DB, secrets, remote, merge, push veya deploy için ayrı CIO onayı |
| **Telegram / WhatsApp / e-posta / Shopify webhook** | İmza, kaynak ve route kontrolleri çeşitli modüllerde mevcut | Kendi kanalının doğrulanmış payload’ını ilgili kayıt akışına iletme | Bir kanala izin başka kanal/marka için izin değildir; route’un varlığı webhook’un bağlı olduğunu kanıtlamaz |

## Var olan kod kontrolleri ve sınırlar

- Şirket alanında `requireMyCompany` ve üyelik rolleri; lojistikte founder/
  operator kontrolleri; staff akışlarında kimlik doğrulama kullanılıyor.
- `workflow.ts` risk sınıflandırması ve reviewer/owner karar durumları içeriyor.
- İletişim Masası AI ve kayıt/karar yazmaları pilot doğrulama kapısında
  engelleniyor. Bu nedenle yazma yetkisi varmış gibi sunulamaz.
- Meta AI/ChatGPT/Gemini için rol tanımı, API anahtarı veya kurum politikası
  otomatik olarak uygulama içi repo/veri erişimine dönüşmez.

## Yetki karar ilkesi

Least privilege uygulanır. Her yeni endpoint için actor, owner/company scope,
role, record version/hash, source consent ve dış etki ayrı kontrol edilir.
İstemciden gelen role/source etiketi kimlik veya onay kanıtı sayılmaz.
