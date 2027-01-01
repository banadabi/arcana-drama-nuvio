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

**On üç kaynak, yeni eklenen diziler, dil ve tür rafları.** [Güncel dizi ve bölüm sayıları](catalog/summary.json) · [Yenileme geçmişi](https://github.com/banadabi/arcana-drama-nuvio/actions/workflows/catalog-refresh.yml)

Resmî Nuvio 1.1.0 (172) Android uygulamasında ana sayfadaki yatay önizleme en fazla 18 kart gösteriyor. Rafın sağındaki **Tümünü gör** düğmesine dokunun ve aşağı kaydırın. Sonraki sayfa, sonuna yaklaşınca yüklenir. Sayfalar 24 kartlık gruplar halinde gelir. MiniDiziİzle ana rafında grup boyutu 12 karttır. Toplam kart sayısına sınır uygulanmaz.

**Yeni Eklenenler** kataloğa yeni giren dizileri öne alır. Yayın tarihi farklı olabilir. **Türkçe Dublaj**, **Türkçe Altyazı** ve tür rafları başlık, yayıncı etiketi veya dil izi bulunan dizilerle oluşturulur. Bir kaynakta doğrulanmış kayıt yoksa o dilin rafı görünmez. Bir dizinin her bölümünde aynı dil seçeneği bulunmayabilir. Farklı raflarda yer alan aynı kayıt toplamda bir kez sayılır.

GitHub Actions her saat yenileme çalıştırmak üzere ayarlandı. Önce güncel diziler incelenir. Eski dizilerin bölüm listeleri sırayla yeniden kontrol edilir, arşiv taraması önceki çalışmadan devam eder. Yayıncı bekleme istediğinde mevcut raf korunur. İlk indeksleme sürerken katalog kademeli büyür. Yeni bölümün görünmesi kaynak sırasına, işin ne zaman çalıştığına ve uygulamanın önbelleğine bağlıdır.

Oynatma sırasında bölüm kaynağı tekrar sorgulanır. Başka kataloglardaki aynı adlı diziler otomatik eşleştirilmez. Erişim yayıncıya ve bölgeye göre değişebilir.

### Dil ve önizleme etiketleri

- **Turkish Dub** ve **Turkish Sub** Türkçe dublajı ve Türkçe altyazıyı gösterir.
- **Multi Lang** birden fazla altyazı dilini gösterir. Oynatıcıdaki altyazı menüsünden seçim yapabilirsiniz.
- **Eng Lang** İngilizce sürüm veya İngilizce altyazı bulunduğunu belirtir. **Eng Sub** ayrı İngilizce altyazı izidir.
- **Original** ayrı altyazı seçeneğiyle sunulan, dublaj etiketi bulunmayan yayıncı sesini gösterir. Yapımın ilk çekildiği dil her kayıtta doğrulanamıyor.

[HiDrama](https://m.hishort.tv/) için Free rafında doğrulanan 15 dizi ve 150 bölüm bulunuyor. Her kartta yalnızca yayıncının erişime açık sunduğu ve kontrol edilen bölümler yer alır. Bölüm numaraları korunur. Dizinin yayıncıdaki toplam bölüm sayısı daha yüksek olabilir. HLS oynatma listesi her bölüm açıldığında yeniden kontrol edilir.

MicroDrama rafında yayıncının [web sitesindeki](https://www.janzhoutec.com/index.html) üç İngilizce tanıtımın her biri için bir bölüm önizlemesi bulunur. Diğer başlıkların bağlantıları yayıncının uygulama indirme sayfasına gider. Aynı tanıtım alanına başka bir video geldiğinde eklenti eski dizi için o videoyu açmaz.

MinuteDrama'da 93 dizinin ilk bölümü **Önizleme** olarak sunuluyor. İlerleyen bölümler yayıncının kendi oynatıcısında. 73 önizlemede birden fazla altyazı seçeneği var.

DramaBox kataloğunda yalnız yayıncının ücretsiz ve açık olarak işaretlediği, doğrudan oynatılabilir bölümler yer alır. Bölüm numaraları korunur. Yayıncıda bulunan toplam bölüm sayısı daha yüksek olabilir.

## Adres değişiklikleri

1.6.1 sürümünde DramaBox, GreatDrama ve NetShort herkese açık sayfalarında aynı yolu koruyan kalıcı www yönlendirmelerini izler. Başarılı hedef on dakika hatırlanır. Bilinmeyen alan adları, girişler, medya bağlantıları ve erişim hataları için adres değiştirilmez. Sağlayıcı kodunu güncellemek için Pluginler bölümünden depoyu yenileyin.

## Android oynatma kontrolü

1.6.0 adayı Android Nuvio Debug üzerinde test edildi. DramaBox rafında **Aşka Yenik Düşen Ejderha Kralı** ve **(Dublajlı) Düşmanımın İkizi Beni Sahiplendi!** dizilerinin ilk bölümünde dikey görüntü ve ilerleyen süre doğrulandı.

1 Ocak 2027'de resmî Nuvio 1.1.0 (172) Android sürümünde hesapsız profille GitHub bağlantıları kuruldu. 1.3.0 sürümünün yeni rafları aynı JavaScript dosyasıyla cihazda hazırlık aşamasında sınandı. Seçilen örneklerin ilk bölümünde görüntü ve oynatma süresi ilerledi. Test bu örneklerle sınırlıdır.

1.4.0 sayfalama kontrolünde Android Nuvio, Bamcle rafında kaydırma ile 24, 48, 72 ve 96 numaralı başlangıçlardan kartları aldı. 108 karttan sonra boş sayfayı okuyup durdu. Son sayfadaki bir dizinin bölüm listesi açıldı.

Eski sürümden geçişte **Pluginler** bölümünden depoyu, ardından **Eklentiler** bölümünden kataloğu bir kez yenileyin. HiDrama bölüm listeleri için her iki sürüm de en az 1.10.0 olmalı. Kurulum adresleri değişmedi.

Yayıncı 1. bölümü sunmasa bile diğer açık bölümler gerçek sezon ve bölüm numaralarıyla aktarılır. AnyShort’un daha önce listelediği bir bölüm eksilirse dizi sonraki yenilemelerde öncelikli olarak yeniden sorgulanır. Kaynağın sunmadığı bir bölüm için sahte bağlantı oluşturulmaz.

## Arşiv durumu

[Katalog özetinde](catalog/summary.json) her sağlayıcının kapsamı ve tarama durumu ayrı tutulur.

- `indexing` taramanın sürdüğünü, `nextPage` devam edilecek yayıncı sayfasını gösterir.
- `page-end` son çalışmada erişilebilen listenin sonuna ulaşıldığı anlamına gelir. Üyelik veya kilit gerektiren bölümler dahil olmayabilir.
- `publisher-hold` yayıncıdan gelen bekleme yanıtıdır. Önceki kayıtlar korunur.
- `limited` yalnızca doğrulanmış açık bölümleri veya önizlemeleri sunan kaynaklardır.
- `awaiting-confirmation` son sayfanın henüz doğrulanmadığını gösterir.

## Geliştirme

Node.js 22 veya üstüyle çalışır. Ek paket gerekmez.

- `REFRESH_SECONDS=1200 node tools/build.mjs` her kaynak için süre ayırarak arşivi günceller. Süre verilmezse kaynak sonuna kadar tarar. Büyük arşivlerde bu uzun sürebilir.
- `catalog/progress/` sayısal tarama konumlarını, gerekirse yeniden deneme zamanını ve AnyShort için daha önce listelenip sonra eksilen bölüm numaralarını tutar. Eksilen diziler mevcut yenileme süresi içinde öncelikli kontrol edilir. Yalnızca yayıncının yeniden erişime açtığı bölümler geri gelir. Yayıncıların geçici sayfalama değerleri ve oynatma bağlantıları depoya yazılmaz.
- `node --test tests/*.cjs tests/*.mjs` bütün sayfaları, bölüm kimliklerini, erişim filtrelerini ve devam davranışını denetler.
- `node tools/verify.mjs` canlı GitHub listelerini ve örnek detay dosyalarını karşılaştırır. `--all` bütün detayları, `--playback` her kaynağın bir örnek ilk bölümünün MP4 veya HLS yanıtını da kontrol eder. Cihazda görüntü ve süre ilerlemesi ayrıca doğrulanır.

Kaynak eşlemeleri [ArcanaDrama sağlayıcılarından](https://github.com/banadabi/arcanadrama-addons) uyarlanmıştır. Kod [GPL-3.0](LICENSE) kapsamındadır. Dizi ve görsellerin hakları yayıncılarına aittir.
