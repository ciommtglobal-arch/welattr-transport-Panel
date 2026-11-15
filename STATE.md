# MMT GLOBAL — STATE

> **TARİHSEL ANLIK GÖRÜNTÜ — güncel durum değildir.** Bu dosyanın son güncelleme
> tarihi 11.11.2026'dır. İçindeki `feature/memory-core`, eski commit ve yerel
> değişiklik kayıtları o tarihteki durumu anlatır. Güncel yerel durum için
> `PROJECT_STATE.md`, yönetişim ve açık işler için `TASK_BOARD.md` kullanın.
> Bu uyarı eski içeriği silmez veya eski kayıtları bugünkü gerçek olarak
> doğrulamaz.

Son güncelleme: 11.11.2026

## 1. Proje
- Depo: ciommtglobal-arch/welattr-transport-Panel
- Aktif çalışma dalı: feature/memory-core
- Ana dal: main
- Mimari: Node.js / TypeScript / PostgreSQL / Drizzle
- Paket yöneticisi: pnpm

## 2. Doğrulanmış teknik bilgiler
- Veritabanı bağlantı katmanı: lib/db/src/index.ts
- Şema giriş noktası: lib/db/src/schema/index.ts
- Drizzle yapılandırması: lib/db/drizzle.config.ts
- Şema modülleri birden fazla dosyaya ayrılmıştır.
- GitHub main dalında son incelenen commit: a2474fdaf8675d2a8b1dbcff58c0a8889c72e1ca (05.11.2026)

## 3. Yerel çalışma durumu
- lib/db/src/index.ts: değiştirilmiş
- lib/db/src/schema/index.ts: değiştirilmiş
- lib/memory.ts: yeni, takip edilmeyen dosya
- artifacts/api-server/src/lib/memoryService.ts: yeni, takip edilmeyen dosya
- Yerel çalışma ile origin/main arasında farklar mevcut.
- Yerel değişiklikler korunmalıdır.

## 4. Bekleyen denetimler
- Memory modülünün gerçek dosya ve import uyumu
- Drizzle şema ve migration denetimi
- Veritabanı tabloları ve constraint kontrolleri
- Yerel branch ile GitHub branch karşılaştırması
- Render deploy branch doğrulaması

## 5. Güvenlik kuralları
- Onaysız commit, push, merge veya deploy yapılmaz.
- Onaysız migration veya veri silme işlemi yapılmaz.
- Mevcut çalışan kodlar korunur.
- Gizli anahtarlar ve DATABASE_URL paylaşılmaz.
- Paket yöneticisi olarak pnpm kullanılır.
