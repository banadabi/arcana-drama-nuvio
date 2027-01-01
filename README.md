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

**9 raf · 92 dizi · 2.853 bölüm kaydı.** Katalog bir anlık görüntüdür. Oynatma sırasında bölüm kaynağı tekrar sorgulanır. Yayıncılar bölgeye ve tarihe göre erişimi değiştirebilir. Başka kataloglardaki aynı adlı diziler otomatik eşleştirilmez.

## Android oynatma kontrolü

1 Ocak 2027'de resmî Nuvio 1.1.0 (172) Android sürümünde hesapsız profille GitHub bağlantıları kuruldu. 1.3.0 sürümünün yeni rafları aynı JavaScript dosyasıyla cihazda hazırlık aşamasında sınandı. Aşağıdaki örneklerin ilk bölümünde görüntü ve oynatma süresi ilerledi. Her bölüm, dil ve cihaz sınanmadı.

| Raf | Dizi | Bölüm kaydı | Denenen dizi |
|---|---:|---:|---|
| Bamcle | 12 | 635 | Devler Kabilesinde Kurtarıcı |
| GreatDrama | 12 | 95 | Blood and Bones of the Disowned Daughter |
| MuseDrama | 12 | 207 | He's a Beast, But So Is She |
| MyDrama | 12 | 104 | My Hockey Rivals Secret Baby |
| NetShort | 12 | 94 | Düğünde Rezalet |
| FullDrama | 6 | 290 | (Dublajlı) Mafyanın İçine Sızan Dövüşçü |
| DramaVakti | 12 | 699 | Sistemle Yeniden Doğdum |
| MiniDiziİzle | 12 | 631 | Tasarımlarımı Çaldın, Hayatını Mahvettin |
| AnyShort | 2 | 98 | Zorbasın, Ama Şeytan Benim |

Yeni raf görünmüyorsa **Pluginler** bölümünden depoyu, ardından **Eklentiler** bölümünden kataloğu yenileyin. İki sürümün de 1.3.1 olduğunu kontrol edin.

## Geliştirme

Node.js 22 veya üstü ile `node tools/build.mjs` kataloğu hazırlar. `node --test tests/*.cjs` bağlantıları, bölüm kimliklerini ve erişim filtrelerini denetler. Yayından sonra `node tools/verify.mjs --playback` GitHub dosyalarını karşılaştırır ve her raftan ilk bölümün MP4 veya HLS yanıtını kontrol eder. Cihazda görüntü ve süre ilerlemesi ayrıca doğrulanır.

Kaynak eşlemeleri [ArcanaDrama sağlayıcılarından](https://github.com/banadabi/arcanadrama-addons) uyarlanmıştır. Kod [GPL-3.0](LICENSE) kapsamındadır. Dizi ve görsellerin hakları yayıncılarına aittir.
