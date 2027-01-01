# Arcana Drama Nuvio

## Açık

- [ ] Eksilen AnyShort bölümlerini olağan yenileme bütçesi içinde yeniden sorgula. Öncelikli sorgulama ve ilk bölümü eksik diziler için gerçek numaraya göre listeleme hazırlandı. Otomatik yenileme sonucu bekleniyor.

- [ ] 2027-01-01 · Doğrulanmış 13 kaynağın arşiv aktarımını takip et. Altı tarama sürüyor. DramaBox beklemede. MicroDrama ve MinuteDrama önizlemeleri ile HiDrama açık bölüm aralığı yayıncı kapsamına bağlı. Sayfa durumu catalog/summary.json içindedir.


- [ ] 2027-01-01 · Dokuz Nuvio rafında ikişer diziyle cihaz kabulünü tamamla. Katalog ve JavaScript sağlayıcısı ayrı kurulmalı.

- [ ] 2027-01-01 · İlk 11 adayın 3’ü tamamlanmıştı. Güncel 33 kaynak içinde eksik 20 kaynağı yayıncıların izin verdiği akışlarla Nuvio’ya ekle.
  - Shortİzle oynatma yanıtı ve WioShort örnek video sunucusu HTTP 403 verdi. Yetkili erişim doğrulanana kadar kapalı tut.
  - Narto katalog verisi geldi, ancak dizi sayfası tarayıcı doğrulaması istiyor.
  - HiDrama için ilk üç ücretsiz web örneği doğrulandı. DmaxDrama için oynatma adresini güvenle yenileyen desteklenen bir yol gerekiyor.
  - LoveDrama ve OiDrama için gizli imza anahtarı gerektirmeyen oynatma akışı bekleniyor.
  - MicroDrama için önceki açık akış eksikliği üç web önizlemesinde çözüldü. Tam arşiv aktarımı açık.

## Tamamlananlar

- [x] 2027-01-01 · HiDrama Free rafı 15 dizi ve 150 doğrulanmış açık bölüm. İki dizide Nuvio Debug ile 2, 5 ve 10. bölüm görüntüsü ve süre ilerledi. DramaBox 32 yeni dizi ve 323 bölüm eklendi. 36 test ve önceki kayıtların korunduğu doğrulandı.

- [x] 2027-01-01 · HiDrama 1.9.0 ücretsiz web önizlemeleri. Üç farklı dizi için Android Nuvio Debug oynatma süresi ve görüntü değişti. 31 test geçti. Cloudstream ile 13 ortak sağlayıcı var. Altı sağlayıcının aktarımı ve tam arşiv desteği açık.

- [x] 2027-01-01 · MicroDrama 1.8.0 web önizlemeleri. Android Nuvio Debug üç farklı ilk bölümde görüntü ve süre ilerletti. 30 test geçti. Cloudstream ile 12 ortak sağlayıcı, 7 aktarım açık.

- [x] 2027-01-01 · 1.7.1 tüm çoklu altyazı sağlayıcılarında kaynak sesini de ayrı raf olarak gösterir. Beş kaynak çifti, 61 raf ve 29 otomatik test doğrulandı.

- [x] 2027-01-01 · MinuteDrama ve dil rafları. 93 ilk bölüm önizlemesi, 73 çoklu altyazı seçeneği sunan dizi. 28 test ve iki dizi için İngilizce, Fransızca, Arapça WebVTT kontrolü geçti.

- [x] 2027-01-01 · DramaBox, GreatDrama ve NetShort için izinli kalıcı adres değişikliği. Üç canlı 301 → 200 denemesi, 26 test ve 10 kaynaktan 20 örnek medya yanıtı doğrulandı.

- [x] 2027-01-01 · Bamcle, MiniDiziİzle ve FullDrama arşivlerinin sonraki başarılı yenilemesini izle. İlk Actions çalışmasında erişim veya hız kısıtı nedeniyle önceki kayıtlar korundu. Sonraki taramada Bamcle +185, MiniDiziİzle +21 ve FullDrama +38 dizi.

- [x] 2027-01-01 · DramaBox 1.6.0 adayı, 126 dizi ve 1.152 ücretsiz bölüm. İki dizide Android Debug görüntüsü ve süre ilerledi. On kaynaktan toplam 20 ilk bölüm için HLS veya MP4 verisi alındı. 23 test geçti.

- [x] 2027-01-01 · 1.5.0 katalog üretimi. Dokuz kaynak, 38 raf, 1.704 dizi ve 37.895 bölüm doğrulandı. Yeni eklenenler, doğrulanmış dublaj ve altyazı, türler ve kaynak rafları için tüm sayfa zincirleri ve 22 test geçti. Resmî Android 1.1.0 yatay önizleme sınırı ve Tümünü gör yolu README’de açıklandı.

- [x] 2027-01-01 · 12 dizi sınırı kaldırıldı. Dokuz raf için sayfalama, bölüm güncellemesi ve saatlik tarama 8a98fe3 ile yayımlandı. Nuvio Android 1.1.0 üzerinde Bamcle 108 karta ulaştı ve son sayfadaki detay açıldı. 18 test geçti. [İlk otomatik yenileme](https://github.com/banadabi/arcana-drama-nuvio/actions/runs/53118809615) elle tetiklendi, 7ca34ce ile 1.224 diziden 1.486 diziye ve 23.292 bölümden 27.099 bölüm kaydına ulaştı. Arşiv taraması sürüyor.

- [x] 2027-01-01 · JavaScript deposu ile dört raflık statik katalog hazırlandı. 48 dizi, 1083 bölüm. Dört otomatik test geçti.

- [x] 2027-01-01 · Nuvio 1.1.0 Android hesapsız profilinde GitHub deposu ile katalog kuruldu. Bamcle, GreatDrama, MuseDrama, MyDrama örneklerinde sayaç ve görüntü ilerledi.
- [x] 2027-01-01 · NetShort v1.1.0 rafında Düğünde Rezalet bölümü Android Nuvio 1.1.0 üzerinde oynadı. Süre 4,2 saniyeden 7,5 saniyeye ilerledi.
- [x] 2027-01-01 · FullDrama rafı ve oynatma akışı 1.2.0 eklentisiyle doğrulandı. İlk bölümde süre 4,6 saniyeden 7,9 saniyeye ilerledi ve görüntü değişti. Altı raf, 66 dizi, 1.425 bölüm kaydı, altı otomatik test ve GitHub dosyalarının canlı kontrolü geçti.
- [x] 2027-01-01 · DramaVakti, MiniDiziİzle ve AnyShort eklendi. Nuvio 1.1.0 Android misafir profilinde 1.3.0 adayında üç örneğin görüntüsü değişti ve video ilerledi. DramaVakti tamponlamadan 3,4 saniyeye, MiniDiziİzle 1,2 → 4,3 saniyeye, AnyShort 4,5 → 8,0 saniyeye ulaştı. Dokuz test geçti.
- [x] 2027-01-01 · DramaVakti aynı kaynağın göreli video ve altyazı yollarını da kabul ediyor. On otomatik test ve gerçek HLS yanıtı doğrulandı.
