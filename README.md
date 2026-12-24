# Takyk Metal: dolandyryş paneli (admin panel)

Excel faýllaryň (Merkezi jemleme) web görnüşi: **NestJS (Express)** API + **Next.js** UI + SQLite.

## Gurmak (Node.js 22 LTS ýa-da 20 LTS; Node 26 ýaly iň täze "Current" wersiýany ulanmaň)
```bash
# 1) API
cd backend
cp .env.example .env        # JWT_SECRET we parol üýtgediň
npm install
npm run start:dev           # http://localhost:4000

# 2) UI (başga terminal)
cd frontend
cp .env.example .env.local  # NEXT_PUBLIC_API_URL=http://localhost:4000
npm install
npm run dev                 # http://localhost:3000
```
Ilkinji giriş: `admin` we backend penjiresinde görkezilen bir gezeklik parol (ýa-da .env-däki ADMIN_PASSWORD); girende çalyşmaly. Ilkinji gezek 6 seh awtomatik döreýär.

## Rollar
- **admin** — ählisi, ulanyjylar we sehler.
- **boss** — satyn alyş we pul soraglaryny tassyklaýar (✔), pozup bilýär.
- **buyer** — sorag ýazýar, satyn alýar, tölegleri ýazýar; pozup bilmeýär.

## Esasy logika (Excel bilen birmeňzeş)
- Satyn alyş: sorag → boss ✔ → "Satyn alyndy" (tassyksyz satyn alyp bolmaýar).
- Artykmaç mukdar "Ammara mukdar" bilen sehiň ammaryna girýär; haryt kody (H-0001) awtomatik döreýär.
- "Ammar (jemi)": ähli sehler; "Almak" düwmesi başga sehden haryty alýar (orta alyş bahasy, ammardan aýrylýar, hasaplaşyk ýazylýar).
- "Ammardan çykarmak": proýekte ýa-da başga sehe bermek.
- "Hasabatlar": adamlaryň hasaplary, sehler arasy bergi tablisasy. "Dolandyryş paneli": aýlyk hasabat (kassa, satyn alyş, girdeji).
- Manat we USD aýry hasaplanýar.

## Bellik
Kod ýazyldy, emma awtor tarapyndan işledilip synalmady (gurmak üçin internet gerek). Ilkinji `npm install`-dan soň ýalňyşlyk çyksa habar beriň.

## Demo maglumat (2025-2026)
API işläp duranda (başga terminalda):
```bash
node demo/seed-demo.mjs http://localhost:4000 admin PAROLYŇYZ
```
Bu buýruk **ähli iş maglumatlaryny pozýar** (ulanyjylar we sehler galýar) we 2025-2026 üçin toslama maglumat ýükleýär (~700 satyn alyş, ammar hereketleri, pul soraglary, tölegler, proýektler). Täze demo ulanyjylaryň wagtlaýyn paroly skriptiň ahyrynda görkezilýär. Öňünden `backend/.env`-de `ALLOW_RESET=on` gerek (soňra aýryň).
Diňe pozmak üçin: admin hökmünde `POST /admin/reset`.

## Täze mümkinçilikler (Takyk Metal)
- **Logo we at:** `frontend/public/takykmetal.png` (giriş sahypasy, ýan menýu, brauzer nyşany).
- **Ähli tablisalarda:** sahypalamak (10/25/50/100), sütun sözlegiň aşagyndaky filtrler, **Seh** filtri, **Gün / Hepde / Aý / Aralyk** döwür filtri we **PDF** düwmesi.
  PDF: düwma basylanda täze penjire açylýar; çap penjiresinde printer hökmünde **"Save as PDF"** saýlaň. Filtrlenen ýazgylar PDF-e girýär.
- **Işgärler** (`/employees`): ady, wezipesi, seh, töleg usuly (Aýlyk / Günlük / Sagatlyk), haky, norma gün/sagat, goşmaça sagat koeffisiýenti. Aýlyk **diňe Manat**.
  Hasap: Aýlyk → günlük = aýlyk ÷ norma gün; Sagatlyk → günlük = sagat haky × norma sagat; goşmaça sagat haky = günlük ÷ norma sagat × koeffisiýent.
  Bellenmedik gün = işledi (Excel-däki "Hawa" sazlamasy ýaly), bugünki güne çenli.
- **Işgärler tabeli** (`/attendance`): seh we aý saýlaň; öýjüge basyp 1 → 0 → ½ → boş (adaty) üýtgediň; "Goşmaça sagat" režiminde sagat ýazyň.
- **Işgäriň şahsy sahypasy** (`/employees/ID`): aýlyk statistika, ýyl boýunça aýlyk hasap, alnan awanslar (kim, haçan, näçe), gün-gün gatnaşyk, proýekt boýunça işlän günleri, PDF hasabat.
- **Sehiň şahsy sahypasy** (`/workshops/ID`): gün / hepde / aý / ýyl / aralyk saýlaň; gündelik ýa-da aýlyk hasabat (satyn alyş, sarp, girdeji, kassa, ammar, aýlyk, awans), işgärler, PDF.
- Rol sazlamalarynda täze **"Işgärler we aýlyklar"** sahypasy bar. Köne rollara şol sahypanyň ýaly rugsatlary awtomatik goşulýar.
- Demo skripti indi işgärleri (≈30), gatnaşygy we awanslary hem ýükleýär.

## Talaplar (sargyt) ulgamy
- **Talap ýaz** (Dolandyryş paneli ýa-da Talaplar sahypasy): bir adam bir talapda köp haryt ýazýar (Excel-den ýapyşdyryp hem bolýar). Talap nomeri awtomatik: `T-0001`.
  Her adam diňe öz talaplaryny görýär; **boss / administrator** (Talaplar sahypasynda "tassyklamak" hukugy bar rol) hemmesini görýär.
- **Boss**: talabyň içine girmän **"Hemmesini tassykla"** ýa-da **"Ret et"** basyp biler, ýa-da talaba girip her harydy aýry **tassyklap / ret edip** biler (haýsy harydy almajakdygyny).
- Talabyň ýagdaýy: Garaşylýar → Tassyklandy → Satyn alynýar → Satyn alyndy (ýa-da Ret edildi). Haryt ýagdaýlary: Garaşylýar, Tassyklandy, Bölekleýin, Satyn alyndy, Ret edildi.
- **Satyn alyş goş** (talabyň içinde): her üpjünçi (dükan) üçin aýry satyn alyş: faktura №, sene, nagt / ýazgy, alnan harytlar (mukdar, baha) we **faktura suratlary**. Bir talapda köp satyn alyş bolup biler (mysal üçin A125-den 4 haryt, A190-dan 15 haryt). Mukdar kem alnan bolsa, galanyny soň alyp bolýar.
- Suratlar brauzerde kiçeldilip ýüklenýär we diňe giriş edilen ulanyjylara görünýär (`backend/uploads` papkasynda saklanýar; ony ätiýaçlyk nusga alyň).
- **Satyn alyşlar** sahypasy indi alnan ähli harytlaryň ERP görnüşidir (talap nomerine baglanyşykly); ammar, bergi we hasabatlar şol ýazgylardan hasaplanýar.
- Rol sazlamalarynda täze **"Talaplar"** sahypasy bar; köne rollara awtomatik goşulýar.
- Demo skripti indi satyn alyşlary hepdelik talaplar we üpjünçi boýunça satyn alyşlar hökmünde ýükleýär.


## Täze: hasaplar, satyn alyjylar, harytlar, proýekt dolandyryşy

- **Hasaplar (Iş / Şahsy):** "Alnan pullar"-da her pul Iş ýa-da Şahsy hasaba ýazylýar. Satyn alyş (faktura) we üpjünçi tölegi haýsy hasapdan tölenenini görkezýär. Galan = alnan − sarp edilen. Şahsy hasap minus bolsa kompaniýa adama bergili.
- **Awans:** "Kim berdi" diýip ulanyjy saýlanda awans şol adamyň saýlanan hasabyndan awtomatik aýrylýar (başga adam ýazylsa hasapdan aýrylmaýar).
- **Satyn alyjylar** (`/buyers`): kimde näçe galdy, näçe sarp edildi, döwür/seh filtrleri, PDF. Her adamyň öz sahypasy: iki hasap, alan harytlary (haryda geçmek düwmesi), pul hereketi.
- **Harytlar** (`/products`): ady boýunça toparlanan statistika, filtrler; her harydyň sahypasy: üpjünçi/adam/seh/proýekt boýunça, baha üýtgemegi, ammar we iň az mukdar.
- **Proýekt sahypasy** (`/projects/<id>`): statistika we maliýe, tapgyrlar (Gantt + tablisa: gyzyl = gijikýär, açyk gyzyl = ýeňil yza galdy, ýaşyl = gowy, çal = başlanmady), alnan harytlar, azalan/almaly harytlar, tölegler.
- Rol sahypasynda täze rugsatlar: "Satyn alyjylar" (Tassyklamak = hemmeleriň hasabyny görmek) we "Harytlar".
- Demo maglumat üçin ýene: `node demo\seed-demo.mjs http://localhost:4000 admin PAROLYŇYZ`


## Täze (2026-12-19): goşmaçalar, kassalar, daşary ýurt, aýlyk

- **Goşmaçalar we hyzmatlar** (`/expenses`): her seh üçin arenda, goşmaça arenda, gaz, tok, suw, barlag we ş.m. (Goşmaça = aýlyk çykdajy; "Aý boýunça" tablisasy bar). **Hyzmat** (enjama bejergi, abatlaýyş...) göni proýekte çykarylýar we proýektiň çykdajysyna goşulýar. Ählisi seh kassasyndan aýrylýar (ýa-da "Kim töledi" saýlansa şol adamyň kassasyndan).
- **Kassalar** (`/cashboxes`): Satyn alyjylar bölümi çalşyldy. Dolandyryş paneli: adamlaryň (Iş we Şahsy hasap), sehleriň we daşary ýurduň kassasy. Her kassany açyp alnan harytlary we pul hereketini filtrläp görüp bolýar.
- **Daşary ýurt** (`/foreign`): zawodlar (iberijiler), sargytlar (jogapkär, harytlar, öňünden/soňky töleg, ýol/kargo, gümrük, içerki gatnaw, ýagdaýy, gelmeli/gelen sene, näçe günde geldi, jemi bahasy), daşary ýurt kassasy. Harytlar "Geldi" bolandan soň sehiň ammaryna ýa-da proýekte paýlanýar (paýlananda goşmaça çykdajylar harydyň bahasyna paýlanyp goşulýar). Aýratyn rol: **Daşary ýurt jogapkäri** (Rol we rugsatlar sahypasynda "Daşary ýurt").
- **Işgärler**: "Aýdaky norma gün" boş bolsa aýlyk şol aýyň hakyky gün sanyna (28–31) bölünýär. Gerek bolsa san ýazyp üýtgedip bolýar. Öňki işgärlerde 30 ýazylan bolsa, şol meýdany arassalaň.


## Täzelikler (12-19, 2-nji bölek)

- **Tertipleme**: ähli tablisalaryň sütün başlygyna basyň (▲ ösýän → ▼ kemelýän → öçürmek).
- **Daşary ýurt kassasyna pul goşmak**: birnäçe berijini saýlap bolýar (satyn alyjy, seh, Merkezi ofis ýa-da ýazylýan başga). Pul berijiniň kassasyndan awtomatik aýrylýar we "Alnan pullar" bölüminde (awtomatik) görünýär.
  Manat → USD: kurs (1 USD = ? Manat) ýazylýar; berijiden Manat azalýar, daşary ýurt kassasyna USD goşulýar.
- **Manat / USD düwmeleri** (Dashboard, seh sahypalary): "Diňe Manat görkez", "Diňe USD görkez" + kurs (başlangyç 18,5). Aýratyn görkezmek hem bar.
- **Proýekt tapgyrlary günlere bölünýär**: Proýekt → Tapgyrlar → "Günler" → "Günlere böl". Her gün öýjügine basyp "edildi" bellenýär; gijikýän günler gyzyl, şu gün sary.
- **Proýekt saýlananda** "Seh - Proýekt" görünýär; tamamlanan proýektler gizlin, "Tamamlanan proýektleri hem görkez" belgi bilen görkezilýär.
- **Işgärler**: "Işden çykar" (soňky iş güni, hasaplaşyk), "Aýlygy töle" (kim, haýsy hasapdan, haçan), "Goşmaça töle / Tutum al".
  Galan = hasaplanan + goşmaça − tutum − berlen (awans + aýlyk). Berlen pul beriji adamyň/sehiň kassasyndan aýrylýar.
- Täze tablisa meýdanlary bar: `ProjectTask`, `EmployeeAdjust`, `EmployeeAdvance.kind`, `Employee.exitReason` — `synchronize` özi goşýar; köne `data.sqlite` galyp biler, ýöne `/admin/reset` we `seed` has arassa.

## Täze (2026-12-21)
- **Proýekt tapgyrlary: gijikmäniň sebäbi.** Gijikýän (gyzyl) ýa-da meýilnamadan gijä tamamlanan tapgyrda "⚠ Sebäp" düwmesi çykýar. Sebäp tapgyrlar tablisasynda, "Umumy statistika"-daky "Gijikmeler we sebäpleri" kartynda, Gantt-da (syçanjygy saklasaň) we PDF-de görünýär. Sebäbi ýazylmadyk gijikme bar bolsa, proýektiň başynda gyzyl duýduryş çykýar.
- **Üpjünçiler: "Töle" düwmesi.** Bergisi bar üpjünçiniň setirinde we öz sahypasynda "Töle" düwmesi bar: seh we walýuta boýunça bergi görkezilýär, mukdar doly bergi bilen dolýar ("Hemmesi" / "Ýarysy"), töleg "Üpjünçi tölegleri"-ne ýazylýar.

## Nahar (2026-12-21) — «Işgärler → Nahar»
- **Aýlyk menýu:** «Menýuny awtomatik düz» her gün bir suwuk we bir gurak nahar goýýar (günortan bilen agşam her gün çalyşýar), bir nahar hepdede (Duş–Ýek) 3 gezekden köp däl, yzly-yzyna gaýtalanmaýar. Her öýjükde nahary el bilen üýtgedip bolýar. PDF / çap.
- **Adam sany:** her gün we her seh üçin günortan / agşam adam sany we «Daşarda» (Aşgabatdan daşarda, nahar puly berilýänler). Standart = sehiň işgärleri (tabelde «0» goýlanlar aýrylýar), Gurluşyk = 0; ýokarky setirde sehiň standartyny el bilen goýup bolýar. «Nahar ýok» = şol gün bişirilmeýär; Sazlamalarda dynç günleri.
- **Gerekli önümler:** saýlanan gün(ler) üçin menýu × adam sany boýunça her önümiň mukdary we bahasy; «Çap et / PDF».
- **Naharlar we önümler:** her nahara 1 adam üçin önümler; önümleriň bahasy. «Standart türkmen naharlaryny ýükle» 15 nahar we 20 önüm goşýar (bahalar çaklama — üýtgediň).
- **Çykdajylar:** azyk çykdajysy (görnüşi «Nahar») Merkezi ofisiň ýa-da adamyň kassasyndan aýrylýar. «Ýoldaky nahar puly» portsiýa bahasyna goşulmaýar.
- **Portsiýa bahasy (awtomatik):** aýyň azyk çykdajysy ÷ portsiýa (çykdajy ýok bolsa menýudan çaklama); «Aýlyk statistika»-da el bilen üýtgedip bolýar. Islege görä aşpeziň aýlygy hem goşulýar.
- **Bergi:** her seh Merkezi ofise = portsiýa × baha + daşarda adam-gün × nahar puly. «Ýyllyk bergi»-de aý boýunça we ýyl jemi; «Hasabatlar → sehler arasy hasaplaşyk»-a awtomatik goşulýar, «Seh tölegleri» bilen tölenýär.

## Nahar täzelenmesi (2026-12-21, 2)
- **Naharlar:** 35 suwuk nahar (31-si towukly / gök önümli, 4-si et ýa-da süňk), 16 gurak nahar — diňe gazanda bişirilýänler (towukly palaw, türk palawy, wirmişel palaw, greçka, bulgur palaw...). Hamyrly naharlar (manty, börek, gutap, işlekli) ýok. «Standart naharlary täzele» düwmesi köne naharlary öçürýär we täzelerini goşýar.
- **Esasy önüm:** her naharda «Towuk / Et / Süňk / Gök önüm». Menýu: naharlaryň ~90%-i towuk budyndan; et ýa-da süňk nahary hepdede 1 gezek (bir hepde et, indiki hepde süňk).
- **Çap we Excel:** her sahypada «PDF / çap» we «Excel» (.xlsx). Her naharyň önümlerini aýratyn çap etmek (saýlanan adam sany üçin) we «Ähli naharlar».
- **Aşpez üçin:** «Gerekli önümler» → «Aşpez üçin PDF / Excel» — bahasyz, diňe mukdarlar.
- **Ammar (nahar harytlary):** satyn alnan + giriş − gündelik sarp = galyndy, orta baha, gymmaty, iň az mukdar.
- **Sargyt:** «Ýetmeýänlere talap döret» / «Talap döret» → «Talaplar»-da täze talap (Nirä: 🍲 Nahar ammary). Talaplar → Talap ýaz sahypasynda hem «🍲 Nahar ammary» saýlap bolýar. Satyn alnanda «Satyn alyşlar»-a goşulýar, ýöne «Harytlar»-a we seh ammaryna däl — «Nahar → Ammar»-a.
- **Gündelik sarp:** gün saýlaň, «Hasaplanany goý» (menýu × adam sany), düzediň we ýatda saklaň: ammardan aýrylýar.
- **Portsiýa bahasy:** sarp edilen azyk (ýazylmadyk günler menýu boýunça hasaplanýar) + beýleki çykdajylar (gaz, gap-gaç...) [+ aşpez] ÷ portsiýa. Azyk «Beýleki çykdajylar»-a ýazylmaýar.

## Birnäçe rol we seh rollary (2026-12-22)
- **Bir ulanyja birnäçe rol:** «Ulanyjylar» sahypasynda «Rollary» — birnäçesini belläp bolýar. Rugsatlar goşulýar (rollaryň haýsysynda bar bolsa, şol rugsat bar).
- **Seh rollary** (awtomatik döredilýär): Mebel seh, Metal seh, Gapy seh, Alýumin seh, Merkezi ofis, Gurluşyk, Nahar. «Rol we rugsatlar» sahypasynda her roluň «Seh» meýdany bar.
- **Görünýän maglumatlar:** adamyň seh roly bar bolsa, ol diňe şol sehleriň işgärlerini, tabelini, aýlyklaryny, satyn alyşlaryny, talaplaryny, alnan pullaryny, tölegleri, proýektlerini, ammaryny, kassasyny, esbaplaryny, goşmaçalaryny we dolandyryş panelindäki / hasabatlardaky statistikasyny görýär. Başga sehiň ýazgysyny açyp, üýtgedip ýa-da şol seh üçin täze ýazgy goşup bilmeýär. Sehler arasy hasaplaşykda öz sehleriniň setirleri (ähli sehler bilen) görünýär.
- Seh roly ýok adam (Boss, Buhgalter...) ähli sehleri görýär. Administrator hemişe hemme zady görýär.
- «Nahar» roly: Nahar sahypasy + nahar üçin talaplar; Merkezi ofisiň maglumatlaryny görýär (azyk talaplary Merkezi ofisiňki).
- Mysal (demo): Vepa Gurbanov = Satyn alyjy + Gapy seh + Merkezi ofis.

## Ylalaşyk bahalary we Buhgalter (2026-12-22)
- Täze rugsat **«Ylalaşyk bahalary»** (Rol we rugsatlar → «Görmek»): proýektiň ylalaşyk bahasy, müşderiden alnan töleg, müşderiden almaly, peýda (çaklama) we müşderi girdejisi. Bu rugsat ýok bolsa, bu maglumatlar serwerden hiç bir sahypa iberilmeýär (proýektler, proýekt sahypasy, seh sahypasy, hasabatlar, PDF/Excel).
- **Buhgalter** roly: ylalaşyk bahalary, Müşderiler, Müşderi tölegleri, Kassalar, Daşary ýurt we Dolandyryş paneli ýapyk (bar bolan Buhgalter roly bir gezek awtomatik täzelendi; soňra admin üýtgedip biler).
- Dolandyryş paneli rugsady ýok ulanyjy girende ilkinji rugsatly sahypasy açylýar.

## Iki ädimli giriş (2026-12-22)
- **Giriş:** 1) ulanyjy ady + parol, 2) 6 sanly kod: **Google Authenticator** ýa-da **Duo Mobile** programmasyndan, ýa-da **Gmail**-e gelen kod, ýa-da bir gezeklik **ätiýaçlyk kody**. Hemme ulanyjy üçin hökmany.
- **Ilkinji giriş:** paroldan soň ulanyjy ikinji ädimi sazlaýar (QR kody skanirlemek ýa-da Gmail salgysyny kod bilen tassyklamak) we 8 sany ätiýaçlyk kodyny alýar.
- **Howpsuzlyk** sahypasy (Sazlamalar → Howpsuzlyk): programmany täzeden sazlamak (täze telefon), Gmail üýtgetmek, täze ätiýaçlyk kodlary, paroly çalyşmak.
- **Ulanyjylar:** Gmail sütüni (admin ýazan salgy tassyklanan hasaplanýar), «Ikinji ädim» ýagdaýy we 🛡 «2FA-ny täzele» (telefon ýitse: indiki girişde täzeden sazlar).
- **Gmail-den kod ibermek:** `backend/.env` faýlyna goşuň: `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=siziň@gmail.com`, `SMTP_PASS=` Google «App password» (Google hasaby → Security → 2-Step Verification → App passwords). Sazlanmasa, kod backend penjiresinde görkezilýär.
- **Gyssagly ýagdaý:** `backend/.env` içinde `TWO_FACTOR=off` ikinji ädimi hemmeler üçin öçürýär (diňe serwer eýesi üçin).
- Gorag: 8 nädogry synanyşykdan soň 15 minut garaşmaly; programma kody diňe bir gezek işleýär; e-poçta kody 10 minut işleýär.
- `backend/.env` indi hakykatdan okalýar (öň okalmaýardy): `JWT_SECRET` üýtgese hemmeler täzeden girer.
- Täze paketler: backend-de `npm install` işlediň (nodemailer, qrcode).

## Howpsuzlyk (2026-12-23)
- **Diňe şu kompýuter:** API we UI indi `127.0.0.1`-de işleýär. Tora açmak üçin `backend/.env`-de `HOST=0.0.0.0` goýuň, öňünde HTTPS (Caddy / nginx) we `TRUST_PROXY=1` ulanyň, `CORS_ORIGIN`-e `https://...` salgyny ýazyň.
- **Parollar:** azyndan 10 harp. README-däki köne parollar (`admin123`, `demo123`) we administratoryň goýan paroly girende hökman çalyşdyrylýar.
- **Sessiýa:** HttpOnly cookie. Parol ýa-da ikinji ädim üýtgese, beýleki ähli açyk sessiýalar ýapylýar.
- **`JWT_SECRET`** hökmany (azyndan 32 harp), ýogsam API açylmaýar.
- **`POST /admin/reset`** diňe `ALLOW_RESET=on` bolanda işleýär.
- Hakyky ulanyş üçin: `npm run build`, soňra backend-de `npm run start:prod`, frontend-de `npm start`.

## Myhmanlar (2026-12-23)
- Saýta giren her adam ýazylýar: wagty, IP salgysy, ulanyjy (ýa-da «Myhman»), açan sahypasy, enjamy, brauzeri, ekrany, dili, wagt guşagy, nireden geleni; şeýle hem üstünlikli we nädogry girişler. Diňe administrator görýär: **Sazlamalar → Myhmanlar**.
- Ýazgylar `backend/visits.jsonl` faýlynda, 90 günden soň özi pozulýar (`backend/.env`: `VISIT_DAYS`).
- nginx / Caddy arkasynda `TRUST_PROXY=1` hökman, ýogsam hemmäniň IP-si birmeňzeş (proksiniňki) görünýär.

## Standart bahalar (sehleriň standart bahalary)
- Seh sahypasynda täze «Standart bahalar» bölümi (`/workshops/:id?tab=prices`).
- Her haryt: 1 birligiň bahasy (meselem 100 $ / m²), 1 komplektde näçe birlik (meselem 3,78 m²), 1 komplekt üçin iş sagady, işgär sany, 1 sagat zähmet bahasy, materiallar (mukdary we bahasy, Harytlardaky ortaça alyş bahasy teklip edilýär) we beýleki çykdajy.
- Hasaplanýar: material + zähmet + beýleki = özüne düşýän gymmat, 1 m² üçin gymmat we sagat, komplekt bahasy, peýda we göterimi. PDF we Excel.
- Tassyklamak: seh adamlary ýazýar we tassyklamaga iberýär; «Standart bahalar» sahypasynda «Tassyklamak» rugsady bar ýolbaşçylar (Boss, Admin) tassyklaýar ýa-da sebäbi bilen ret edýär. Tassyklanan bahany üýtgetseňiz, täzeden tassyklanýança öňki tassyklanan baha hereket edýär. Taryhy saklanýar.
- Seh rollary diňe öz sehiniň bahalaryny görýär we üýtgedýär. «Ylalaşyk bahalary» rugsady ýok ulanyjylar (Buhgalter) satuw bahasyny we peýdany görmeýär, diňe özüne düşýän gymmaty we normalary görýär.
