# Yayıncı pilotu ve Türkçe prova

## Geçmiş verilerle prova

Home → **Review bulletin → Türkçe örnek** ile aç. [9 Haziran 2025 tarihli FXStreet analizi](https://www.fxstreet.com.tr/analysis/eur-usd-fiyat-analizi-alicilar-ticaret-gorusmeleri-yeniden-baslarken-kenara-cekildi-202506091247) 130.000 beklentisiyle 139.000 kişilik artışı birlikte veriyor. [Örnek bültende](../examples/tr-bulten/bulten.md) bu iki bilgiyi sınamak için iki ayrı cümle yazdık. İkinci cümlenin eşiği aynı yazıdaki beklentidir. Başka anketlerde farklı beklentiler olabilir.

| Mayıs verisini açıklayan yayın | Aylık artış | 139.000 oldu | 130.000 eşiğini aştı |
| --- | ---: | --- | --- |
| [BLS, 6 Haziran](https://www.bls.gov/news.release/archives/empsit_06062025.htm) | 139.000 | Evet | Evet |
| [BLS, 3 Temmuz](https://www.bls.gov/news.release/archives/empsit_07032025.htm) | 144.000 | Hayır | Evet |
| [BLS, 1 Ağustos](https://www.bls.gov/news.release/archives/empsit_08012025.htm) | 19.000 | Hayır | Hayır |

Paneldeki ilk değerlendirme tarihi 9 Haziran. O gün bilinen değer 6 Haziran açıklamasından gelir. İlk tahminin o tarihte açıklandığı bilgisi geçerliliğini korur. Burada ölçülen, güncel verilerle aynı sayının ya da sonucun yeniden kullanılıp kullanılamayacağıdır. Yayıncı iş birliği, kullanıcı ölçümü veya ticari sonuç iddiası yoktur.

## Gerçek pilot

Yayıncının izniyle bir bülten ve sonraki veri açıklamasını seç. Özel dosyaları yayıncının ortamında tut. Ad, parola, e-posta ve müşteri verisi yerine kodlar kullan. Aynı beyanlara ve aynı kesim tarihine bağlı iki çalışma kopyası hazırla. Denetlenen iddiaları önceden kaydet. Panel dışında kalan önemli cümleleri ayrıca say.

1. Bir editör bülteni kendi yöntemiyle incelesin. İkinci editör aynı bülteni Veribind ile incelesin. Birbirlerinin seçimlerini görmesinler. Her birinde dosya hazırlığını ve incelemeyi saniye olarak ayrı ölç. Panel hazırlama süresini araçlı yönteme dahil et.
2. Üçüncü değerlendirici tüm tanımlı cümleleri birincil kaynaklardan kontrol etsin. Gerçekten müdahale gerektirenlerin kimliklerini kaydetsin. Hangi tanımın maddi değişiklik sayılacağı ölçüm başlamadan kararlaştırılsın.
3. Koordinatör iki editörün sonuçlarını ve hakem listesini tek kayıtta birleştirsin. Yeni açıklamada kullanma talebini ve ücret durumunu ayrı sor. Cevap alınmadıysa tekrar kullanma alanı `null` kalsın. Sonraki sayıda editörlerin kullandığı yöntemi değiştir.

Proje dizininde Python 3.10+ ve Node 24 kullan. Özel kayıt dosyasını Git çalışma alanı dışında tut. Komutlar dosyayı otomatik yüklemez.

~~~sh
python scripts/pilot.py examples/tr-bulten/panel.json --new ../pilot.json
python scripts/pilot.py examples/tr-bulten/panel.json --score ../pilot.json
~~~

`manual` ve `assisted` için `selected_ids` alanına editörün seçtiği iddia kimliklerini yaz. Hakemin kararı `adjudication.material_ids` alanına girilir. Gerçek onay ve değerlendirme olmadan `consent_confirmed` ve `complete` alanlarını etkinleştirme. Boş kayıt puanlanamaz.

Özet, iki yöntemin ve motorun işaretlediği cümlelerin yanlış alarm ve kaçırma sayılarını, kesinliği ve duyarlılığı verir. Payda sıfırsa ölçüm `null` kalır. Toplam zaman farkı manuel süreden araçlı süre çıkarılarak hesaplanır. Negatif değer araçlı yöntemin daha uzun sürdüğünü gösterir. Sonuçlar sadece tanımlı iddiaları kapsar. Tek bültenden genelleme yapma.
