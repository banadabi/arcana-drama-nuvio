# Arcana Drama Nuvio

Nuvio için kısa dizi kataloğu ve cihazda çalışan JavaScript eklentisi. Ayrı bir uygulama veya sunucu kurulumu gerekmez. JavaScript eklentilerini destekleyen Nuvio sürümünü kullanın.

## Kurulum

1. Nuvio'da **Profil → İçerik & Keşif → Pluginler** bölümünden aşağıdaki eklenti deposunu ekleyin ve **Arcana Drama Nuvio** sağlayıcısını etkinleştirin.

```text
https://raw.githubusercontent.com/banadabi/arcana-drama-nuvio/main/manifest.json
```

2. **Profil → İçerik & Keşif → Eklentiler → Eklenti ekle** bölümüne aşağıdaki katalog adresini yapıştırın.

```text
https://raw.githubusercontent.com/banadabi/arcana-drama-nuvio/main/catalog/manifest.json
```

3. Ana sayfada **(Arcana Drama)** ile başlayan bir raftan dizi ve bölüm seçin. Video kaynağını **Arcana Drama Nuvio** adıyla bulabilirsiniz.

### “Oynatma kullanılamıyor” uyarısı

Dizi kartları ve bölümler görünüyor ama oynatma düğmesi pasifse **Profil → İçerik & Keşif → Pluginler** bölümünü açın. “0 depo, 0 sağlayıcı” yazıyorsa ilk adresteki sağlayıcıyı kurun. Sağlayıcıların genel olarak etkin olduğunu ve Arcana Drama Nuvio’nun seçili olduğunu kontrol edin. Kataloğu yeniden kurmanız gerekmez.

## Katalog

**Dokuz raf, kaydırdıkça yüklenen sayfalar.** [Güncel dizi ve bölüm sayıları](catalog/summary.json) · [Yenileme geçmişi](https://github.com/banadabi/arcana-drama-nuvio/actions/workflows/catalog-refresh.yml)

Her rafın sağındaki **Tümünü gör** düğmesine dokunun. Liste sonuna yaklaştığınızda Nuvio bir sonraki 24 kartı getirir. 24, sayfa boyutudur. Rafın toplam dizi sayısına bir sınır uygulanmaz. Son kayıt geldiğinde kaydırma yeni istek üretmeyi bırakır.

GitHub Actions her saat yenileme çalıştırmak üzere ayarlandı. Önce güncel diziler incelenir. Eski dizilerin bölüm listeleri sırayla yeniden kontrol edilir, arşiv taraması önceki çalışmadan devam eder. Yayıncı bekleme istediğinde mevcut raf korunur. İlk indeksleme sürerken katalog kademeli büyür. Yeni bölümün görünmesi kaynak sırasına, işin ne zaman çalıştığına ve uygulamanın önbelleğine bağlıdır.

Oynatma sırasında bölüm kaynağı tekrar sorgulanır. Başka kataloglardaki aynı adlı diziler otomatik eşleştirilmez. Erişim yayıncıya ve bölgeye göre değişebilir.

## Android oynatma kontrolü

1 Ocak 2027'de resmî Nuvio 1.1.0 (172) Android sürümünde hesapsız profille GitHub bağlantıları kuruldu. 1.3.0 sürümünün yeni rafları aynı JavaScript dosyasıyla cihazda hazırlık aşamasında sınandı. Aşağıdaki örneklerin ilk bölümünde görüntü ve oynatma süresi ilerledi. Her bölüm, dil ve cihaz sınanmadı.

1.4.0 sayfalama kontrolünde Android Nuvio, Bamcle rafında kaydırma ile 24, 48, 72 ve 96 numaralı başlangıçlardan kartları aldı. 108 karttan sonra boş sayfayı okuyup durdu. Son sayfadaki bir dizinin bölüm listesi açıldı.

Eski sürümden geçişte **Pluginler** bölümünden depoyu, ardından **Eklentiler** bölümünden kataloğu bir kez yenileyin. İki sürüm de 1.4.0 olmalı. Kurulum adresleri değişmedi.

## Geliştirme

Node.js 22 veya üstüyle çalışır. Ek paket gerekmez.

- `REFRESH_SECONDS=1200 node tools/build.mjs` her kaynak için süre ayırarak arşivi günceller. Süre verilmezse kaynak sonuna kadar tarar. Büyük arşivlerde bu uzun sürebilir.
- `catalog/progress/` yalnızca sayısal tarama konumları ve gerekirse yeniden deneme zamanını tutar. Yayıncıların geçici sayfalama değerleri ve oynatma bağlantıları depoya yazılmaz.
- `node --test tests/*.cjs tests/*.mjs` bütün sayfaları, bölüm kimliklerini, erişim filtrelerini ve devam davranışını denetler.
- `node tools/verify.mjs` canlı GitHub listelerini ve örnek detay dosyalarını karşılaştırır. `--all` bütün detayları, `--playback` her raftan ilk bölümün MP4 veya HLS yanıtını da kontrol eder. Cihazda görüntü ve süre ilerlemesi ayrıca doğrulanır.

Kaynak eşlemeleri [ArcanaDrama sağlayıcılarından](https://github.com/banadabi/arcanadrama-addons) uyarlanmıştır. Kod [GPL-3.0](LICENSE) kapsamındadır. Dizi ve görsellerin hakları yayıncılarına aittir.
