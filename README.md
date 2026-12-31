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

## Katalog

Bamcle, GreatDrama, MuseDrama, MyDrama, NetShort ve FullDrama raflarında 66 dizi ve 1.425 bölüm kaydı var. Katalog bir anlık görüntüdür. Oynatma sırasında bölüm kaynağı tekrar sorgulanır. Yayıncılar bölgeye ve tarihe göre erişimi değiştirebilir. Başka kataloglardaki aynı adlı diziler otomatik eşleştirilmez.

## Geliştirme

Node.js 22 veya üstü ile `node tools/build.mjs` kataloğu hazırlar. `node --test tests/*.cjs` bağlantıları, bölüm kimliklerini ve erişim filtrelerini denetler. Yayından sonra `node tools/verify.mjs --playback` GitHub dosyalarını karşılaştırır ve her raftan ilk bölümün MP4 veya HLS yanıtını kontrol eder. Cihazda görüntü ve süre ilerlemesi ayrıca doğrulanır.

Kaynak eşlemeleri [ArcanaDrama sağlayıcılarından](https://github.com/banadabi/arcanadrama-addons) uyarlanmıştır. Kod [GPL-3.0](LICENSE) kapsamındadır. Dizi ve görsellerin hakları yayıncılarına aittir.
