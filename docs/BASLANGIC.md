# Veribind 1.0 sürüm adayı

Ana pakette **dist/home.html → Compare releases** yolunu izle. İlk örnekte fark 2,7 puandan 2,4 puana düşüp 2,5 puana dönüyor. “En az 2,5 puan” ifadesi haziranda desteğini kaybedip eylülde tekrar kazanıyor. **Türkçe örnek** seçeneği aynı cümledeki 139 bin ve 130.000 ifadelerini ayrı ayrı gösteriyor.

Kendi metninde **Scan text** ile ilk paneli aç. En az bir sayının anlamını ve formülünü onayla. **Compare update** ile sonraki paneli seç. Yeni panelin tarihi ilerlemeli, eski açıklamalar ve tanımlar korunmalı. **Export changes** inceleme raporunu indirir. **Save updated record** sonraki turda yeni panel ile açılacak kaydı indirir. Önceki dosyaların üzerine yazma. [Komutlar ve karşılaştırma kuralları](COMPARE.md)

## Serbest metni yorumlama

**Scan text → Edit input → Mixed formats → Scan numbers** ile aynı paragraftaki Türkçe ve İngilizce sayı biçimlerini incele. **0.2%** ifadesini seç, **EN** sayı biçimini ve **Signed change** seçeneğini işaretle. **Use gdp** önerisini incele, eşitliği seç ve **Confirm & replay** ile yeniden hesapla. Paneldeki değişim işaretli olduğu için ilk eşik −0,2 olur. Düşüşün büyüklüğünü veren bir formülde pozitif değer gerekebilir.

**Needs attention** tarihleri, yaklaşık değerleri ve diğer belirsizlikleri gösterir. Öneri, cümledeki sözcüklerle paneldeki konu adının örtüşmesine dayanır. Karşılaştırma işlemini, dönemi ve formülü kontrol et. **Text benchmark → Run locally** tarayıcıda 72 geliştirme örneğini sınar. Özel metnini bu teste katmaz.

Kayıt motor sürümüne bağlıdır. 0.9 ve 0.10 kayıtlarını sakla ve önceki uygulamayla incele. Yeni sürümde özgün metni ve paneli açarak kararları yeniden doğrula.

## Serbest metinde sayıları bul

Ana sayfada **Scan text** düğmesini seç. Türkçe örnek bir paragraftaki iki ifadeyi işaretler.

1. **139 bin** için **payroll** formülünü ve **=** işlemini seç. **Confirm & replay** ile kaynak sürümlerini karşılaştır. İlk çelişki temmuzda görülür.
2. **130.000** için aynı formülü ve **>** işlemini onayla. Beklentinin aşıldığı sonucunun ağustosta değiştiğini görebilirsin.
3. **Download flagged lines** ile kaynak satırları ve hesapları içeren bir metin indir. Aynı satırdaki diğer cümleler de dosyaya girebilir. **Export record** kaynak paragrafını dışarıda bırakır ve yeniden hesaplanabilen bir JSON kaydı oluşturur. İki dosyayı da gizli tut.
4. **Edit input** ile metin yapıştır veya UTF-8 TXT ya da Markdown dosyası aç. Sayı biçimini seç, gerekirse **Open v2 JSON** ile kendi panelini yükle. **Scan numbers** yeni bir inceleme başlatır. Her taramada en fazla 128 KiB metin ve 100 sayı kullan. Eski kaydı açmak için aynı girdileri tarayıp **Restore** ile JSON dosyasını seç.

Biçim seçimi önemlidir. Türkçede 1.234 bin iki yüz otuz dört, İngilizcede bir tam binde iki yüz otuz dört olarak okunur. Biçimler karışıksa metni böl. Tarihleri, para tutarlarını ve aralıkları ayrıca kontrol et. Konu, dönem, formül, birim ve karşılaştırmayı editör doğrular. Tarama tüm iddiaları bulmayı garanti etmez. [Tarama kılavuzu](SCAN.md) komut satırı kullanımını da açıklar.

## Kayıtlı cümlelerin denetimi

**Review bulletin → Türkçe örnek** ile Mayıs 2025 ABD istihdamı provasını aç. İki cümlenin farklı tarihlerde desteğini kaybettiğini görebilirsin. [Kaynaklar ve pilot ölçümü](PILOT-TR.md) belgeyi ve onaylı yayıncı çalışmasının nasıl ölçüleceğini anlatır.

Team anahtarları varsayılan olarak 30 gün geçerli. Yükseltmeden önce veritabanını yedekle. Eski anahtarların süresi ilk geçişte başlar. [Anahtar yenileme ve kurtarma](TEAM.md#credential-expiry-and-recovery) adımlarını incele.

## Kendi bültenini incele

Home dosyasında **Review bulletin** seçeneğini aç. İki örnek Markdown belgesindeki dokuz cümleden beşi inceleme gerektiriyor. **brief.md · L6** satırını seçersen Mayıs, Haziran ve Eylül verilerindeki iki değişimi görebilirsin.

1. **Open files → Choose files** ile tek bir v2 JSON panelini ve ona bağlı Markdown dosyalarının tamamını birlikte seç. En fazla 32 belge ve dosya başına 1 MiB sınırı var. Her cümle [Türkçe veya İngilizce kalıplardan](REVIEW.md) birine uymalı. Satır, konu, eşik ve işlemi açıkça tanımla. Serbest metinden otomatik anlam çıkarımı yapılmıyor.
2. **Inspect in Studio** ile ilgili hesabı incele. **Reviewed** veya **Escalated** için kısa bir gerekçe yaz. **Save & next** kararı sekmede tutar.
3. Kalıcı kopya için **Export checklist** kullan. Tekrar açarken önce aynı dosyaları yükle, sonra **Restore** ile listeyi seç. Dosyaların tek baytı ya da motor sürümü değişirse eski kararlar uygulanmaz. Liste düzenlenebilir ve imzasızdır.

Proje ZIP’ini çıkardıktan sonra Python 3.10+ ve Node 24 ile proje kökünde paket bütünlüğünü ve 50 vakayı kontrol edebilirsin. İkinci komutta indirdiğin karar dosyasının yolunu kullan.

~~~powershell
python scripts/verify_bundle.py
python scripts/review.py examples/us-brief/panel.json --check veribind-review.json
~~~

İkinci komutta çıkış kodu 0 incelemenin tamamlandığını, 1 açık veya üst incelemeye taşınmış madde bulunduğunu, 2 ise geçersiz girdi ya da doğrulama hatasını gösterir. Bir incelemenin tamamlanması cümlenin kanıt durumunu değiştirmez.

## Faz 6 ile gelenler

**Studio → Benchmark → See these cases** ile yalnızca ilk ve son duruma bakıldığında gözden kaçan dört vakayı incele. **Predictions CSV** tüm panel sonuçlarını indirir. Araştırma ZIP’inin kök dizininde Python 3.10 veya üstüyle şu üç komutu çalıştırabilirsin.

~~~sh
python scripts/reference.py > predictions.csv
python scripts/benchmark.py --predictions predictions.csv
python scripts/study.py --results predictions.csv
~~~

50 örneğin 21’inde sonuç, 14’ünde yalnızca sayısal değer değişiyor. Sekiz örneğin ilk ve son değeri aynı. Yedi örnekte ilk değerlendirme için veri eksik. Ara tarihler dahil edildiğinde toplam 29 geçiş var. Örnekler gerçek açıklamalara dayanıyor, cümleler karşılaştırma için yazıldı. Hakem değerlendirmesi ve DOI kaydı bekliyor.

[Kurulum ve yayın kontrolleri](RELEASE.md) · [Python](../sdk/python/README.md) · [TypeScript](../sdk/typescript/README.md) · [Veri kaynakları](../benchmarks/revision-50/README.md)

## Kurulumsuz deneme

ZIP’teki `dist/home.html` dosyasını veya ayrı verilen Home dosyasını aç. **Release path** grafiğinde Mayıs, Haziran ve Eylül tarihlerini seç. Eşik 2,5 yüzde puanken cümle Mayıs’ta desteklenir, Haziran’da desteğini kaybeder ve Eylül’de yeniden desteklenir. Eşiği değiştirince Rust motoru sonucu yeniden hesaplar. **Open in Studio** seçili cümleyi denediğin eşikle açar.

Kaynak, çeyrek ve sonuç filtreleriyle 50 vakayı inceleyebilirsin. **Inspect missed claims** ara tarihteki değişimin gözden kaçabileceği dört vakayı gösterir. **Copy view** ile filtreleri ve seçili senaryoyu bağlantıya kaydedebilirsin. Yerel dosya bağlantısı aynı cihazdaki aynı dosya yolunu gerektirir. **Export CSV** filtrelenen vakaların özgün eşiklerini korur.

[Portföy uyumu ve statik web paketi](PORTFOLIO.md)

## Ekip çalışma alanı

Paylaşılan kararlar için API hizmeti gerekir. Windows’ta Docker Desktop ile Compose kullanıyorsan ZIP’i çıkarıp proje dizininde PowerShell’i aç. İlk komut veritabanı parolasını yerel `.env` dosyasına yazar. Bu dosyayı Git’e ekleme, kimseyle paylaşma. Komutu yalnızca ilk kurulumda çalıştır.

~~~powershell
python scripts/configure.py
docker compose up -d --build --wait
docker compose exec api python -m team init --workspace Research --owner Editor
~~~

Son komut her seferinde yeni bir alan ve yönetici oluşturur. Dönen `owner.token` değerini güvenli bir yerde sakla. [Ekip panelinde](http://127.0.0.1:8080/team) bu anahtarla oturum aç.

Docker kullanmadan da ZIP içindeki sürümü Python 3.12 ve Node.js 24 ile çalıştırabilirsin. Aşağıdaki Windows komutları yerel SQLite veritabanı kullanır. Aynı çalışma alanını yeniden açarken yalnızca son komut yeterlidir.

~~~powershell
python -m venv .venv
.venv\Scripts\python.exe -m pip install -r team/requirements.txt
.venv\Scripts\python.exe -m team init --workspace Research --owner Editor
.venv\Scripts\python.exe -m uvicorn team.api:app --host 127.0.0.1 --port 8080
~~~

1. **Reports → Load US example** ile dokuz cümlelik bülteni ekle. Sunucu tüm sonuçları tekrar hesaplar.
2. İlk satırda inceleme notunu gir. **reviewed** seçip **Save decision** düğmesine bas. Bekleyen sayı beşten dörde iner. Başka biri aynı kararı önce kaydettiyse eski sürüm reddedilir.
3. **Members** altında kullanıcı oluştur. **viewer** okur, **reviewer** karar verebilir, **editor** ayrıca rapor yükler. **admin** üyeleri, bildirimleri ve denetim kayıtlarını yönetir. Yeni kullanıcının anahtarı yalnızca oluşturulduğu anda gösterilir.
4. **Audit trail** işlemlerin sırasını ve kayıt zincirini doğrular. **Deliveries** bildirim kuyruğunu gösterir. E-posta, Slack ve imzalı webhook için önce sunucuda alıcıları yapılandır. Başlangıçta tüm kanallar kapalıdır.

**Import panel** bir v2 panelini, Studio oturumunu veya izleyici çıktısını alabilir. Sunucuya yalnızca panel girer. Kişisel notlar yerelde kalır. Faz 4 çıktısını otomatik aktarmak için `VERIBIND_TOKEN` ortam değişkenine bir editör anahtarı tanımla ve `python -m team push bulten.json --workspace ALAN_KIMLIGI --every 30` komutunda gerçek çalışma alanı kimliğini kullan. Ayrıntılar [ekip kılavuzunda](TEAM.md).

## Yerel izleyici ve Studio

## Yayın uyarıları

Tek dosyalık Studio’yu açıp **Alerts → Replay example** yolunu izle. İki tarihsel Eurostat açıklamasını karşılaştıran altı uyarı göreceksin. **Support lost** üç uyarıyı süzer. **Review current claim** seçilen cümlenin son durumunu açar. **Eurostat capture**, 17 Aralık 2026’da API’den alınan ayrı bir örneği gösterir. Studio bu kayıtları çevrimdışı açar.

## Canlı veri ve kalıcı arşiv

ZIP’i çıkar. Python 3.10 veya üstü ve Node.js 24 ile ana dizinde aşağıdaki komutları çalıştır. Hazır pakette Rust derlemeye veya ek paket kurmaya gerek yok.

~~~sh
python -m monitor poll examples/monitor/eu.json --db eu.sqlite --output bulten.json
python -m monitor alerts --db eu.sqlite --open
python -m monitor verify --db eu.sqlite
~~~

**Open** ile `bulten.json` dosyasını seç. **Collection history** altında her sorgunun sonucunu, alınan ham sayıyı, hesapta kullanılan değeri ve yanıtın SHA-256 özetini görebilirsin. Arşivdeki bir uyarıyı onaylamak için listeden kimliğini al. Örneğin `1/gap` için şu komutlar geçerli.

~~~sh
python -m monitor ack --db eu.sqlite 1/gap
python -m monitor export --db eu.sqlite bulten.json
~~~

JSON dosyasını yeniden açınca onaylar görünür. Studio’daki inceleme notları ayrıca **Review session** ile kaydedilir. Son 30 kontrol JSON’a aktarılır. Tüm kayıtlar SQLite dosyasında kalır.

Saatlik kontrol için aşağıdaki komutu kullan. Süreç kapandığında izleme durur. Dosyaları ayrıca yedekle. Bir bilgisayarda tek arşiv için bir izleyici çalıştır.

~~~sh
python -m monitor poll examples/monitor/eu.json --db eu.sqlite --output bulten.json --every 3600
~~~

**Türkiye örneği** için `EVDS_API_KEY` ortam değişkenini yalnızca yerel çalışma ortamında tanımla. Anahtarı Git’e, komut satırına veya JSON dosyasına yazma. Örnek 2 Ocak 2025 tarihli TCMB dolar alış kurunu izler.

~~~sh
python -m monitor probe evds
python -m monitor poll examples/monitor/evds.json --db tcmb.sqlite --output tcmb.json
~~~

BLS, Eurostat ve OECD örnekleri anahtarsız çalışır. BEA için `BEA_API_KEY`, FRED ve ALFRED için `FRED_API_KEY` gerekir. [Bağlantı ve arşiv kılavuzu](MONITOR.md) her kurumun desteklenen veri tiplerini açıklar.

Canlı kontrolde gördüğün tarih, sistemin değeri aldığı UTC günüdür. Kurumun değeri hangi gün değiştirdiği ayrı bir bilgidir. ALFRED örneği seçilen tarih itibarıyla erişilebilen değeri sorgular. Kaynaklardan biri eksik yanıt verirse o tur başarısız kaydedilir ve son geçerli panel korunur. Uyarılar yerel arşive ve terminale düşer. E-posta veya mesaj gönderilmez.

## İlk denetim

Tek dosyalık Studio’yu aç. **Benchmark** sekmesinde **Canada → Inspect panel** seçeneğine, ardından **Lineage** sekmesine git. İhracat satırındaki iki kararı incele. İhracat büyümesi %1,6’dan %1,4’e indiğinde “%1,5’in üzerinde” koşulu bozulur. İthalat da aynı ölçüde değiştiği için iki oran arasındaki fark 0,5 yüzde puanda kalır. Belge satırına tıklayarak formülü ve yayın günündeki kanıtı açabilirsin.

## Kendi dosyaların

- **Open** ile bir veya birkaç CSV, XLSX, SQLite veya Parquet dosyası aç. Her serinin ilk bilinen değeriyle eşitliği sınayan örnek koşullar üretilir. Gerçek bülten için cümleleri, tarihleri, eşikleri ve belge konumlarını içeren v2 paneli kullan.
- **Lineage → Add to panel** ile mevcut koşulları koruyarak yeni açıklamaları ekle. ZIP içindeki `examples/files` klasöründe ABD örneğinin dört eşdeğer kopyası var. Deneme için birini seç.
- Gerekli sütunlar `period,source,date,series,unit,value`. Tarih yayın günüdür. Ondalık ayırıcı nokta olmalı. Excel’de **observations** sayfasını, SQLite’ta **observations** tablosunu kullan. Veri biçimleri ve sınırlar [dosya kılavuzunda](FILES.md).
- **Her kaynak ve gün için tam tablo gönder.** Önceki açıklamada bulunan bir seriyi yeni açıklamada boş bırakırsan veya atlarsan motor onu eksik sayar. Aynı gün için çelişen değerleri reddeder.
- **Export → Revision lineage** ile hesap, kaynak sürümü, hücre ve belge bağlantılarını kaydet. **Review session** koordinatları ve notları birlikte saklar. Kaynak dosyaları ayrıca arşivle.

Node 24 ve Python 3.10+ ile ZIP’in ana dizininden yerel klasör izlemeyi başlatabilirsin.

~~~sh
mkdir incoming
python scripts/watch.py incoming --base examples/us-brief/panel.json --state review.json
~~~

İzleyici açık kaldığı sürece beş saniyede bir tarar. Tamamlanmış dosyaları klasöre taşı. İki aynı taramadan sonra geçerli değişiklikleri `review.json` dosyasına yazar. Sonucu Studio’da **Open** ile aç. Durdurmak için Ctrl+C kullan. İnternetten veri çekmez. Tek tarama için `--once` ekle.

## ABD bülteni

ZIP içindeki `dist/index.html` dosyasını veya ayrı verilen Studio dosyasını güncel bir tarayıcıda aç. Sunucu gerekmez. Örnek bültendeki cümleler kurgusal, veriler ABD’nin 2025 ilk çeyrek BEA ve BLS açıklamalarından alınmıştır.

1. **Review** ekranında iki belgedeki dokuz cümleyi görebilirsin. **Needs review** beş cümleyi süzer. **Status changes** toplam sekiz değişimi sayar. Bir cümle birden fazla kez yön değiştirebilir.
2. İlk satırdaki farkın 3 yüzde puanın altında olup olmadığını **Release trace** bölümünde incele. 5 Haziran’da tam 3 olduğu için koşul sağlanmaz. 26 Haziran’da 2,9 ile yeniden sağlanır. 7 Ağustos’ta 3,2 olur.
3. **Sources** ile kaynak sürümlerini karşılaştır. **Add a release** seçili kaynağa tam bir sürüm ekler. Boş bırakılan hücreler eksik sayılır. **Import an independent source** aynı döneme ait v1 panelindeki serileri v2 paneline ekler. Kaynaklar çevrimiçi olarak güncellenmez.
4. **Formula lab** içinde yeni bir ifade ve doğru birimi seç. Örneğin `bps(ulc - pce)` için birim `bps`, eşik 300 olsun. Yeni bir iddia eklemek için **Save as an additional claim** bölümünde benzersiz kimlik, belge ve satır belirt. İfadeyi değiştirdiğinde metni de kontrol et.
5. **Editorial note** alanına not yaz ve **Mark reviewed** ile kaydı işaretle. Bu işlem sayısal doğrulama sonucunu değiştirmez. Sekmeyi kapatmadan önce **Export → Review session** ile indir. **Open** ile yeniden açabilirsin. Her senaryonun notları kendi veri özetine bağlıdır.
6. **Export → Active panel** girdiyi, **Verification report** hesap izini, **Filtered register** ise süzülmüş tabloyu verir. İlk sürümün örneğine sayfa altındaki **BEA example** ile dönebilirsin.

Rust 1.88 veya üstü ve Python 3.10+ ile ana dizinde çalıştırılabilecek komutlar aşağıda.

~~~sh
cargo build --locked
cargo run --locked -- check examples/us-brief/panel.json --json
python scripts/check_publication.py
cargo test --workspace --locked
~~~

Belge yolu ve satırları JSON girdisinden gelir. Python betiği tanımlı Türkçe ve İngilizce cümle kalıplarını kontrol eder. Tarayıcı bilgisayarındaki Markdown dosyalarını kendiliğinden okumaz. Aynı döneme ait verilerin ekonomik açıdan anlamlı biçimde karşılaştırılabildiğini ve kaynakların özgünlüğünü editör denetlemelidir.
