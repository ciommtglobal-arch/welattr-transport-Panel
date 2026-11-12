# MMT GLOBAL — AI HANDOFF

## Çalışma ilkesi
ChatGPT ve Gemini aynı GitHub deposunu ve bu ortak notları referans alır.
Kullanıcı nihai karar merciidir.

## Son bilinen çalışma noktası
- Aktif dal: feature/memory-core
- GitHub main dalı ile yerel çalışma arasında fark var.
- lib/memory.ts ve artifacts/api-server/src/lib/memoryService.ts yerelde yeni dosyalar.
- DB bağlantı ve şema giriş dosyalarında yerel değişiklikler var.

## Sıradaki işler
1. Yerel değişiklikleri koru.
2. Memory dosyalarını ve import yollarını denetle.
3. Drizzle yapılandırmasını ve mevcut migration durumunu incele.
4. Yerel değişiklikleri GitHub'daki feature/memory-core dalına güvenli biçimde aktar.
5. Render'ın takip ettiği branch'i doğrula.
6. Canlı ortama geçişi ayrıca onayla.

## Asistanlar için talimat
- Dosyayı görmeden kodun içeriği hakkında varsayım yapma.
- Değişiklikleri ve doğrulama sonuçlarını bu dosyada güncelle.
- Her işlemde değişen dosyaları, testleri ve kalan riskleri belirt.
- Kullanıcı onayı olmadan commit, push, merge, migration veya deploy yapma.
