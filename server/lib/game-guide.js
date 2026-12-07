/* ── Townia (PadliQuest) kalauz: ezt tudja Padli a szökőkútnál, amikor szabadon kérdeznek tőle (12-05) ──
   Ha új dolog kerül a játékba, ide is írd be röviden, különben Padli nem fog tudni róla. */
export const GAME_GUIDE = `
# Townia — a játék kalauza

## Irányítás
- Mozgás: koppints/kattints oda, ahová menni szeretnél, vagy nyilak / WASD.
- Beszélgetés: koppints a szereplőre, vagy állj mellé és nyomd meg az E-t / szóközt. Házba: koppints a házra, vagy lépj az ajtajába.
- A jobb felső sarokban a pénzed és a tanyai energiád (⚡). A bal felső összesítő gomb (a portréd ☰-vel) nyitja: 🎒 Táska (I), 👤 Profil (P), 📜 Küldetések (K), 🗺️ Térkép (M).
- Enterrel írhatsz a közös csevegőbe. Másik játékosra koppintva megnézheted a karakterlapját.
- A térkép csak a már bejárt részeket mutatja; nagyítható, húzható.
- A menüben van még: 🤝 Társaim (T) — a társak állapota, ital nekik; 📖 Napló (N) — minden tárgy, szörny, hely és szereplő, amivel már találkoztál (a többi „???”).

## Pénz
- 100 bronz = 1 ezüst, 100 ezüst = 1 arany. Kezdéskor 60 bronz és egy kis kezdőcsomag jár (vasérc, szén, fa, kamilla, forrásvíz, üvegcse).
- Pénzt hoz: megbízások (Céhház), szörnyvadászat, eladás a boltokban, a Pékség reggeli műszakja, felszolgálás a Fogadóban, saját bolt, energia leadása Gyuri gazdának.

## Hol mi van (Townia)
- Közép: szökőkút, itt áll Padli. A főút kelet–nyugat irányban, egy út észak–dél irányban szeli át a várost.
- Északnyugat: Könyvtár (Könyvtáros: visszatérés-tekercs írása levendulapárlatból, szárított kamillából és 20 bronzért), Pékség (Pék néni: reggeli műszak mini-játék pénzért és főzés-tapasztalatért), Borbély (külső és pixelfigura átalakítása, saját avatar a profilképből).
- Észak: Fordítóműhely, Fogadó (Fogadós: felszolgálós memóriajáték, szoba kivétele 15 bronzért egy éjszakára; az emeleten a Rejtélyes kalandor titkos küldetése és egy jelszóval nyíló titkos bolt), a város északi szélén a kőboltív: a Mélykazamata bejárata.
- Délnyugat: Kovácsműhely (kovácsolás, bolt: érc, szén, fa, kezdő fegyverek; fegyverek/szerszámok javítása és fejlesztése), Bájitalbolt (bájitalfőzés, italok és alapanyagok vásárlása/eladása).
- Dél–közép: Céhház (Ilka, a céh titkára; táblák: 📜 megbízások, 🗡️ szörnyvadászat, 🏪 bolti kérések; felbérelhető kalandor-társak; az emeleten a Céhmester különleges, főellenséges megbízásai). A város déli részén tó.
- Keleti negyed: Üzletsor (saját bolt bérlése, segéd felvétele), Lakóház (Irén, az ingatlanos árulja a lakást 250 bronzért), Asztalosműhely (bútorok, fonott kosár), Piac (az árusnál konyhai alapanyagok).
- A főúton tovább keletre, az erdőn át: Gyuri gazda tanyája.
- A városban a virágokról kamillát, a bokrokról csipkebogyót szedhetsz (koppints rájuk; 15 perc múlva nőnek újra).

## Szakmák (mindegyiknek saját szintje van: Profil → 🛠️ Szakmák fül)
- ⚒️ Kovácsolás (Kovácsműhely), ⚗️ Alkímia (Bájitalbolt), 🍳 Főzés (a saját lakásod tűzhelye, vagy a kazamata tábortüze), 🪚 Asztalosság (Asztalosműhely), 💎 Ékszerészet (Ékszerész, a Céhház mellett), 🧵 Szabóság (Szabó), 🌾 Gazdálkodás (Gyuri tanyája).
- Készítéskor mini-játékok jönnek (hevítés, kalapálás, keverés, fűrészelés…); minél jobban megy, annál több csillag: ★ zöld (jó), ★★ kék (ritka), ★★★ lila (epikus), fejlesztve ★★★+1…+3 narancs (legendás).
- Kicsi segéd: a készítés-ablakban minden recept mellett „🧒 Segéd” gomb. Megadod, hány adagot készítsen, és ő elkészíti helyetted (akkor is, ha elmész), a kész áru a táskádba kerül. Látod is, ahogy a műhelyben a ládától a munkahelyig szaladgál. Egyszerre csak egy dologra kérheted meg, és kétszer annyi anyagot kér, mint te: a fele a munkára megy, a másik fele a műhely polcára kerül (konyhai és tanyai munkánál a Piacéra), onnan mások megvehetik. Bérmunka (díjért a műhelyfőnök készíti el) már nincs.
- Ételek: megenni a táskából lehet; jóllakottan +20% tapasztalat jár, a gyógyító étel életerőt is ad.
- Az alap ételek fél óráig egy kicsike bónuszt is adnak (kis falat, egyszerre egy): Rántotta +1 gyorsaság, Palacsinta gyorsabb energia, Kenyér gyorsabb életerő-töltődés, Lecsó +4% védelem, Gombapörkölt +4% varázserő, Gulyás +4% támadás, Almás pite +5% szakmai tapasztalat, Húsgombóc +4% életerő, Mézeskalács +1 pont a mini-játékokra. A Hősök lakomája a manát, a Mesterek lakomája az energiát is 50%-kal gyorsabban tölti.

## Italok
- Az italok FIX értéket töltenek (csillagonként +15%): Gyógyital +40, Erős gyógyital +120 (Alkímia 4.), Nagy gyógyital +300 (7.), Életelixír +700 (10.); Manaital +25, Erős manaital +70 (5.), Manaelixír +180 (9.). A jobbak a gyengébb italból + levendulapárlatból, mézből, csipkéből, a legjobbak Erősítőkőből, ametisztből készülnek — mélyebben a kazamatában ezek kellenek. Erősítő főzet, Tisztánlátás főzete: csak harcban hatnak.
- Energiaital: +30 tanyai energia. Gazdaerő-főzet: +20 tanyai energia. Ezek NEM adnak manát.
- A gyógyitalt és a manaitalt harcon kívül is megihatod a táskából (koppints a tárgyra → Megiszom).

## Harc: a Mélykazamata
- A város északi szélén, a kőboltívnél. 8 szint, lefelé egyre erősebb szörnyekkel; az 1. szint egy főre szól. A szörnyeken látszik az ajánlott szint.
- A kazamatában csak azt látod, amit a karakter is látna. Eldugott tábortüzes pihenőhelyek: teljes gyógyulás, főzés, bájitalfőzés.
- Harcban: támadás (időzítős mini-játék), képességek (mana kell), tárgyak, védekezés, menekülés. A társak és más játékosok is beszállhatnak.
- Minden szintnek van főellensége (1. Gombakirály, 2. Óriásslime, 3. Lángúr, 4. Óriásbéka, 5. Csonthadúr, 6. Tengu, 7. Démon-küklopsz, 8. Óriás szellem): a szint túlsó végén, a nagy teremben, a lefelé vezető lépcső előtt áll, 2×2 mezőnyi, 5 mezőre a lépcsőtől; 4 mezőről észrevesz és rád támad (előbb látod). A lépcső 3 mezős körzetében nem támad: aki alulról feljön, körülnézhet és visszafordulhat. Lefelé viszont elosonni nem lehet: ha élő főellenség mellett a lefelé vezető lépcsőre lépsz, elállja az utat és rád támad (kivéve, ha nemrég legyőzték). Kísérői is vannak.
- Az ajánlott szintek (12-06-tól): az 1. szint kezdőknek; a 2. szint 9., a 3. 13., a 4. 16., az 5. 19., a 6. 22., a 7. 25., a 8. 28. szinttől (a főellenség +2). Lefelé a szörnyek egyre erősebbek, a jutalom is nagyobb (1,5×-tól 5×-ig). Ha az ajánlottnál magasabb szintű vagy, a sima szörnyek is erősödnek (szintenként +8% életerő, +7% sebzés, legfeljebb 15 szintig), ezért a sekély szint nem lesz játék — menj mélyebbre. Az ajánlott szintű, a szintjéhez illő felszerelésű harcos kb. 10–15 szörnyenként szorul italra; a vadász, a mágus és a gyógyító egyedül sérülékenyebb, nekik egy tank-társ (pl. Brokk, Drakos) sokat segít. Csapatban (a felbérelt társakat is beleszámítva) a szörnyek fejenként +50% életerőt kapnak és +45%-kal nagyobbat ütnek, így 4 fővel sem lesz ingyen a harc; a pap Áldása 3 körig 20%-kal kisebb sebzést és körönként 4% életerőt ad.
- A kazamata szörnyei a konyhának és az alkímiának is hagynak hátra kincset (csak innen szerezhető, mélyebben jobb csillagú): Kígyóhús (kígyók), Denevérszárny (denevérek), a 2. szinttől Lángmag (Lánglidércek) és Kísértetfény (Kísértetek), a 3.-tól Csontvelő (Csontvázak), a 4.-től Küklopszcomb. Ezek kellenek a Vadásztálhoz, a Hősök és a Mesterek lakomájához, a Nagy gyógyitalhoz, az Életelixírhez, az Erős manaitalhoz és a Manaelixírhez — a szakmázók a Kérések falán kérhetik a kalandozóktól.
- Kritikus esély: az Ügyesség pontonként +0,5% (és +1 gyorsaság). Az összes kritikus esély 25% fölött csak félig számít, legfeljebb 45%. A Profil → Tulajdonságok fülön a pontokat egyszer ingyen újra lehet osztani (utána szintenként 100 bronz).
- Egy kör legfeljebb 1 perc (ha mindenki választott, azonnal indul). Egy folyó harcba bármikor be lehet szállni: aki odaér, meghívást kap, vagy rákattint a harcoló szörnyre (ha épp zajlik a kör, a végén száll be). Legfeljebb 4-en lehettek.
- Szerencsefőzet (Alkímia): megiszod a táskából, és egy óráig (csillagonként +15 perc) kétszer akkora eséllyel esik zsákmány a harcokban, +10% kritikus találat, jobb csillagú gyűjtés és aratás, és készítéskor 5% esély, hogy egy csillaggal jobb sikerül.
- A kazamata pihenőhelyein (tábortűz, alkimista asztal) magad főzhetsz és készíthetsz bájitalt; a kicsi segéd oda nem jön le.
- A főellenségek (a szintek bossai, a fenevad) és a kalandor vadászatainak szörnyei a csapat legmagasabb szintű tagjához igazodnak: az ajánlott szint fölött szintenként +10% életerő és +8% sebzés, de a jutalom is szintenként +10%.
- A harci képernyőn minden szörny feje fölött látszik, mire készül abban a körben (sima támadás, vagy pirosan a különleges, pl. 🌊 Mocsárhullám). Amivel még nem harcoltál, annak a különleges támadása „❓❓❓”. A nagy, mindenkit eltaláló támadást egy körrel előbb jelzi: ilyenkor védekezzetek (felezi a sebzést), vagy kábítsátok el!
- Kábító képességek: harcos – Pajzsdöfés (2. szint), vadász – Kábító nyíl (3.), mágus – Bénító villám (4.), gyógyító – Vakító fény (4.). A kábult szörny kimarad abból a körből; utána 4 körig nem lehet újra elkábítani (a következő nagy támadás ellen már védekezni kell). A társak maguktól is kábítanak, ha nagy támadás jön.
- A társaidnak úgy adsz parancsot, hogy a harcban rákattintasz a képükre: saját menü jön (Támadj → kire, Védekezz, Használj képességet → melyiket és kire, Dönts magad); van „Mindenki védekezzen!” gomb is. Ha nem kapnak parancsot, maguktól döntenek.
- Ha a harcban kattintasz valamire, a számláló 5 mp-re megáll (körönként legfeljebb 40 mp-ig). Ha más játékos is van a csapatban, és már választottál, az „🏃 Elmenekülök most” gombbal nem kell megvárnod a kört (főellenség elől nincs menekvés).
- A Céhházban kalandor-társakat bérelhetsz napokra (legfeljebb 3; egy harcban 4-en vagytok). A szörnyek erősebbek, ha többen vagytok.
- Szintlépéskor a Profilban tulajdonságpontokat és képességpontokat oszthatsz el.
- Vereségnél a pénzed egy kis részét elveszíted. Visszatérés-tekercs: a kazamatából harcon kívül azonnal a bejárat elé visz.
- A legjobb fegyvert és páncélt automatikusan használod a táskádból. A fegyver %-ban növeli a támadást (Sarló 12%, Kés 15%, Csákány/Kalapács 20%, Balta 25%, Kard 35%, Acélkard 60% – Kovácsolás 7., Rúnakard 100% – 10.), a páncél %-ban a védelmet (Pajzs 25%, Vasvért 40% – 6., Acélvért 70% – 9.); a csillag és a fejlesztés még többet ad. Az acélos holmikhoz Acélrúd kell (Kovácsolás 5.: vasrúd + szén + rézrúd). A fegyver/pajzs harconként, a szerszám munkánként kopik; a Kovács anyagért megjavítja, 0 tartósságnál végleg eltörik. Fejlesztéshez Erősítőkő kell (kőfejtő, kazamata 4. szinttől), ★★★ fölé ametiszt és rubin is.

## Pihenés, lakhatás
- Az életerő és mana lassan magától is visszatöltődik.
- Saját lakás: Irén, az ingatlanostól (Lakóház, keleti negyed) 250 bronzért. Van benne tűzhely (főzés) és ágy: bármikor alhatsz, ez teljesen feltölt téged és a társaidat. Bútort az Asztalosnál készíthetsz, a „Berendezés” ponton helyezheted el.
- Fogadói szoba: a Fogadósnál 15 bronz egy éjszakára, egy alvásra jó (fent az emeleten az első vagy a negyedik ajtó).

## Gyuri gazda tanyája (Gazdálkodás)
- A főúton keletre, az erdőn túl. Gyuri az udvaron áll, a házában Marika néni.
- A tanyán (12-07-től): tyúkól, fejés, méhkas, kút, favágás és az öreg tölgyes — mini-játék, energiába kerül. Növényt, zöldséget, gyümölcsöt (almát is) CSAK a bérföldön lehet termelni; a tanyán nincs többé veteményes, almafa, csalán, kőfejtő és homokbánya (a homokot átmenetileg a Piac árulja; az érc a kazamatában és a Kovácsnál van).
- Szerszám a táskában +1 termést ad: sarló (aratás), ásó (ásás), vödör (fejés, kút), fonott kosár (szedés, tojás), kés (méz), balta (fa).
- Kőfejtő a birtok délkeleti szélén: vasér, szénér, rézér (csákány kell), öreg tölgyes (balta kell), homokbánya (ásó kell) — kötelező a szerszám, de dupla a hozam, és az ércekből néha Erősítőkő jön.
- Bérföld: Gyuritól ágyásonként napi 4 bronzért (4 ágyásnál 16, 16 ágyásnál 64 bronz/nap); 4 ágyással indul, szintenként több. Vetsz (vetőmag Gyuritól), beérik, learatod. Locsolókanna a táskában gyorsít, kapa több termést ad. 3. szinttől béres (Feri, ágyásonként napi 8 bronz) arat és újravet helyetted (ő lassabban: amit ő vet, 2,5× tovább érik); 5. szinttől víztorony (−25% idő).
- Munkapad: búzából liszt, répából cukor, később hús.
- Felesleges energia: Gyurinak leadhatod (40 pontért 20 bronz), ebből Gazdaerő-főzet lesz a Bájitalosnál.

## Saját bolt
- Üzletsor: bérelhető boltod lehet napokra. Kirakod az árut a polcra, a vevők akkor is jönnek, ha nem vagy ott; a kasszából kiveheted a pénzt.
- Segéd (pl. Zsófi) is felvehető: a sorba tett dolgokat elkészíti a hozzávalóidból, a kész árut egyből a polcra teheti.

## Felszerelés (Profil → 🧥 Felszerelés, ez a profil első füle)
- Két szett van: ⚔️ Harci és 🛠️ Szakmai. Csak a FELVETT darab számít (nem elég, ha a táskában van). A felvett darab nem adható el, nem rakható polcra, nem használható alapanyagnak — előbb le kell venni.
- Harci helyek: fegyver, másodlagos fegyver, fej, test, kesztyű, láb, két gyűrű (kezenként egy), két fülbevaló (fülenként egy), nyaklánc, karkötő. A Felszerelés ablakban körben állnak a karaktered körül.
- Másodlagos fegyver kasztonként: harcos pajzs (Kovács), vadász tőr (Tőr → Acéltőr → Árnytőr → Főnixtőr, Kovács), mágus pálca (Varázspálca → Kristálypálca → Holdpálca → Csillagpálca, Asztalos), gyógyító amulett (Fűzfa amulett → A Fény amulettje → Szent amulett → Életfa-amulett, Ékszerész).
- Kasztonként más fegyver és páncél: harcos — kard (Kard → Acélkard → Rúnakard → Sárkánypenge), pajzs, nehéz vas/acél/rúna/sárkány páncél (Kovács); vadász — íj (Vadászíj → Visszacsapó íj → Szélíj → Főnixíj) (Asztalos) és bőrpáncél (Szabó); mágus — bot (Tölgybot → Kristálybot → Holdbot → Csillagbot, Asztalos) és szövet talár/süveg (Szabó); gyógyító — könyv (Gyógyítók kézikönyve → Fénykönyv → Szent kódex → Az Életfa könyve, Bájitalos) és szövet talár (Szabó).
- Négy fokozat: I. (4–6. szakmai szint), II. (9–11.), III. (15–17., kell hozzá Lélekkristály), IV. (21–23., mithril, Napkő-topáz, több Lélekkristály). Viselni: II. 8., III. 13., IV. 18. harci szinttől.
- 💎 Ékszerész (új műhely a Céhház mellett, Ékszerész Edit, szakma: Ékszerészet): harci ékszerek (Réz → Ezüst → Arany → Mithril gyűrű, fülbevaló, nyaklánc, karkötő) és szakmai ékszerek (Inas → Legény → Mester → Nagymester: több tapasztalat, mini-játék pont, energia, jobb csillagú termés).
- Szakmai szett: kalap, kötény, munkáskesztyű, facipő/csizma (Szabó, Szabóság) + eszközök: minden mini-játékhoz a hozzá illő (kosár, sarló, ásó, balta, csákány, vödör, kés, kapa, locsolókanna, kalapács, üst, fűrész, ékszerészcsipesz). Az eszköz I./II./III. (acél, mithril) fokozata több termést vagy több pontot ad. A kőfejtőben a csákány/balta/ásó felvéve kell.
- Új anyagok: ezüstérc (Mélykazamata 2. szinttől), aranyrög (4.), mithrilérc (6.), smaragd (3.), Napkő-topáz (5.), Holdselyem (szörnyek, 3. szinttől), bőr (Gyuri munkapadja, vagy szörnyek a 2. szinttől), vászon (Szabó, csalánból), Lélekkristály (a szintek főellenségei a 2. szinttől és a vadászatok szörnyei).
- A túl könnyű recept egyre kevesebb tapasztalatot ad (ha a szinted 4-gyel a recepté fölött van, szintenként −15%).

- 🧵 Szabó (új műhely a Fordítóműhely és a Fogadó között, Teréz, a szabó; szakma: Szabóság): itt készül a vadász bőrpáncélja, a mágus és a pap (gyógyító) talárja, süvege, kesztyűje, cipője, a szakmai ruha (kalap, kötény, munkáskesztyű, facipő) és a vászon. Szerszáma a Szabótű (Kovács).

## Kérések fala (Kalandor céh)
- Bármelyik boltban (Vásárlás fül → „📜 Kérést adok le”) kérhetsz bármit (pl. 5 gyógyital, egy ★★ acélkard), és megadod, mennyit fizetsz darabjáért. A jutalmat előre leteszed, a céh őrzi.
- A kérés kikerül a Céhház falára („📌 Kalandorok kérései”, a menüből is megnézhető). Aki elhozza, a Céhházban adja át, a jutalom az övé; a tárgyat a kis futár kiviszi a kérőnek, amint az a városban van (ha a kazamatában van vagy nincs fent, megvárja). 7 nap után lejár, a maradék pénz visszajár. Egyszerre 6 kérésed lehet.
- Új kérésnél Panni, a céh hírvivője végigszalad a városon és Gyuri tanyáján, és kiabál.
- Nagy vadon (12-07): a város NYUGATI kapuján túl egy nagy, békés vidék kanyargós úttal, erdőkkel, patakokkal, tavakkal. Elszórva gyűjtőhelyek, mindegyik mini-játék és energiába kerül (mint a tanyán: bányászás ⚡10, favágás és farkasvadászat ⚡8, a többi ⚡5), és mindenkinek külön visszanövési ideje van (30–60 perc), ezért körbe kell járni: ritkán vas-, réz- és szénér (csákány kell), kivágható fák, nedvdús juhar (Fanedv — késsel csapolható, később kelleni fog valamihez), vadkamilla, csipkebokor, vadlevendula, csalán, erdei gomba, és farkasfalkák (3–4 farkas együtt; vadászat mini-játékkal: lopakodás és csapás; Farkashús, gyakran a bőrük is). A virágos réteken bármelyik virágra koppintva szedhetsz (Vadvirág, néha kamilla, levendula, csalán; virágonként 20 percenként). Az út közepe táján délre egy kis barlang: szörnyek, amelyek a harcoló (csapat legmagasabb) szintjéhez igazodnak; a kígyóktól Barlangi gyíkhús, a denevérektől Denevércomb — ezekből Barlangi pörkölt főzhető, a farkashúsból Farkaspecsenye. Nyugaton a Kikötő, északon a Fürdőház még épül (lezárva). A kivágható fák gyökeres öreg tölgyek kis fejsze-jellel, a nedvdús juhar őszi narancs fa mézcsepp-jellel. Kilátópontok (🔭 Kilátó) a vadonban (8), a város főterén és Gyuri tanyáján: odaérve egy festett látkép nyílik meg, ami bekerül a Naplóba (🖼️ Látképek fül) — gyűjtsd össze mind a tízet!
- Véletlen események a Nagy vadonban (12-07): ha NEM az úton jársz, néha történik valami (játékosonként legfeljebb 4 percenként): rejtett kis üzlet egy idegentől (alapanyag jó áron, ritkán felszerelés), világító gomba, bajba jutott róka (ha kiszabadítod, később visszatérhet egy ajándékkal), elhagyott hátizsák (pénz, tárgyak, néha térképdarab vagy egy rejtélyes levél), titokzatos vándorkereskedő (ritka recept, drágakő, Lélekkristály), éjjel szentjánosbogarak (egy rejtett tisztásra vezetnek), lopós mókus, kincset ásó kutya, piknikező utazó (energia + kenyér), madárfészek, gombaszedő törpe (3 gomba → 1 világító gomba), elveszett kalap — és két legendás, egyszeri esemény: az erdő szelleme (fehér szarvas) és az ezeréves fa. Az ablak 3 percig él.
- Kalandok (12-07): a Nagy vadonban egyszeri, emlékezetes találkozások is vannak — ha megtörtént, a Naplóba kerül (🏅 Kalandok fül), és annál a játékosnál soha többé nem ismétlődik. Például: arany mókus, fehér róka, sündisznó almákkal, rejtvényt feladó öreg bagoly, ijesztő nyúl a bokorban, útbaigazító vándor, tolvaj szarka, méhek, követő kecske, gyanús kő (kőkölyök), gombaház, fán lógó nadrág, lebegő lámpás (éjjel), tündérgyűrű, megállt idő, elveszett szellem (a régi tollas kalapját keresi, éjjel), beszélő fa, titkos átjáró, eltévedt favágó-tanonc, egyszeri kereskedő. Kétrészes történetek: a magányos öregember (holdvirágot keres — a vadon virágai között található), az elfeledett lovag (a rozsdás naplóval éjjel újra találkozol). Legendásak (nagyon ritkák): az erdő szelleme, az ezeréves fa, az éjszaka őrzője (fekete szarvas), régi üzenet palackban, hullócsillag, ritka pillangó, titkos könyvtár egy fában, a múlt öröksége (szellemkirály koronája). A rejtvényt ne áruld el!
- Receptek (12-07-től): csak az ismert receptekből lehet készíteni, a készítésnél csak ezek látszanak. Az 1. szintűeket mindenki ismeri. Az egyszerű recept-lapokat (5. szintig) a műhely boltja árulja (a konyhai és tanyai recepteket a Piac); a jobbakat a Mélykazamata kincsesládáiban lehet találni (ládánként 8 óránként, mélyebben nagyobb eséllyel és jobb recept), a szörnyek is ejthetik nagyon ritkán (főellenség 4%) — ők inkább a receptekhez való hozzávalókat dobják. A recept-lapot a táskában „Megtanulom”; a fölöslegeset eladhatod a műhely boltosának, vagy kérést adhatsz le rá a Kérések falán.
- Szakmavizsga: az 5., 10., 15. és 20. szint végén megáll a szakmai tapasztalat, amíg le nem adod a mesternek a vizsgadarabot — az adott szintig elérhető legmagasabb szintű recept tárgyát (bármilyen csillaggal). Mesterek: Kovács, Bájitalos, Asztalos, Ékszerész Edit, Teréz (szabó), Pék néni (főzés), Gyuri gazda (gazdálkodás); a párbeszédben „🎓 Szakmavizsga”. A vizsgadarabot a Profil → Szakmák fülön is látod.
- Energia (12-07-től): percenként 2 pont töltődik; ebből él a tanyai munka, a bedolgozás (műszakonként ⚡20), a Pékség reggeli műszakja (⚡20) és a Fogadó felszolgálás (vendégenként ⚡4). A bér egy közös alapértékhez igazodik (óránként kb. 600 + 60 × a szakma szintje bronz, ha végig dolgozol), a teljesítménnyel arányosan.
- A Pékségben konyha is van (a Pék néninél „🍳 Főzök a konyhán”, vagy a konyhapultnál): ugyanaz, mint a lakásod tűzhelye.
- Bedolgozás (a Kovácsnál, a Bájitalosnál, a Szabónál, az Ékszerésznél, az Asztalosnál; műszakonként ⚡ 20 energia, ugyanabból, mint a tanyai munka; nincs napi korlát; a Top 10-ben „Legtöbbet bedolgozó” lista): mini-játékos műszak a mester anyagából. Szabó: varróműhely — vevők a pultnál, varrógépek, ha elszakad a cérna, koppints rá; ha kész, vedd le gyorsan. Ékszerész: precíz kőfoglalás — a forgó foglalatot pontosan a csipesz alá kell illeszteni (≤2° tökéletes), a nagyító lassít. Asztalos: hátsó műhely — a megrendelés lépéseinek sorrendjében kell szaladgálni a faraktár, a fűrészgép, a gyalupad, az összeszerelő és a pácoló asztal között (a fűrésznél a zöld sávban engedd el). Kovács: kohó (sárgán izzva vedd ki) → üllő (üss a középső sávban, mielőtt kihűl) → edzés (a zöldben engedd el). Bájitalos: a recept lépései — őrlés (gyors koppintás), szárítás (a zöldben vedd le), lepárlás (a hőt a zöld sávban tartani), keverés (nyilak sorrendben). Tapasztalat és bér jár, a kész darabok fele a mester polcára kerül.
- Saját műhelysarok (Kovács, Bájitalos, Asztalos, Ékszerész, Szabó, a készítés-ablakban): napidíj 25–60 bronz a szakma szintje szerint; +5 pont minden mini-játékra, a kicsi segéd 30%-kal gyorsabb és kétszeres helyett csak másfélszeres anyagot használ.
- Anyagos megrendelés: ha valamit el tudsz készíteni, de hiányzik hozzá egy drága anyag (pl. Lélekkristály), a Kérések falán a kérésnél „🧵 Elkészítem, ha adsz anyagot” — megadod, melyik hozzávalót kéred a kérőtől, és zálogot teszel le (legalább a kért anyag értékét), határidővel (12–72 óra). Ha a kérő elfogadja, a futár elviszi neked az anyagot. Ha határidőn belül átadod a kész tárgyat a Céhházban, megkapod a jutalmat és visszakapod a zálogot; ha nem, a zálog a kérőé. Az el nem fogadott ajánlat 24 óra után lejár, a zálog visszajár.

## Csillagjavítás, segédmunka, Pék néni, wiki
- Célcsillag a készítésnél: a készítés-ablak tetején választod ki, hány csillagos legyen a tárgy. A célcsillagú (vagy jobb) alapanyagból annyi kell, amennyit a recept ír; eggyel gyengébből háromszor annyi, kettővel gyengébből kilencszer annyi (pl. ★★★-hoz 2 helyett 6 db ★★ vagy 18 db ★). A mini-játék eredménye is számít.
- A kazamatai szörnyek zsákmánya legalább ★★, és mélyebben egyre nagyobb eséllyel ★★★.
- Segédmunka (Ékszerész, Asztalos, Szabó: „🧑‍🔧 Segítek a mesternek”): a mester adja az anyagot, te dolgozol (a szokásos tapasztalat 60%-a + egy kis bér), a kész áru a mester polcára kerül. Naponta 8 ilyen munka.
- A Pék néninél vásárolni is lehet (kenyér, kifli, perec, kalács, rétes): amit a sütésben segítők megsütnek és nem fogy el, az a polcára kerül.
- A készítés-ablakban a receptre koppintva látszik a tárgy leírása.
- PadliQuest Wiki: az oldal menüjében a Top 10 alatt (/jatek-wiki.html) — minden tárgy és recept, hol készül, hol szerezhető, mihez kell, és receptfa (mi kell mihez, egészen a nyersanyagig).
- Ritka anyagok: az ametiszt már a 2. kazamataszinttől bányászható (Kristálycsokor), a Kísértettől is gyakrabban esik; az Erősítőkő a 2. szinttől esik; a 3. szinttől ritkán Lélekkristály, az 5.-től rubin is akad a sima szörnyektől. A tojás, tej, alma gyűjtése dupla hozamú.

## Gyakorlótér
- A Mélykazamata bejárata mellett, a Gyakorlótér kunyhójában. Gábor, a gyakorlómester bent elmagyarázza a harcot, és ingyen meggyógyít (téged és a társaidat).
- Három Gyakorlóárny (I. kezdőknek, II. kb. 3., III. kb. 5. szinthez): nem támadnak maguktól, rájuk kell kattintani. Ha kikapsz, nem veszítesz semmit (se pénzt, se tartósságot), teljes életerővel állsz fel. Pénzt és zsákmányt nem adnak; a tapasztalat 5. szintig teljes, utána egyre kevesebb.
- Kezdő mágusnak/gyógyítónak: a képességükkel sebeznek igazán (mana), a bot ütése gyenge — osszák ki a pontjaikat (Ész).
- Aki a Mélykazamatában elesik, azt az őrök kihozzák a bejárathoz.

## Csapat
- Más játékost a karakterlapján (vagy a felső „👥 Ki van itt?” listában a 🤝 gombbal) csapatba hívhatsz; legfeljebb 4-en lehettek. Aki elfogadja, onnantól a vezetőt követi (lépésről lépésre, ajtón és lépcsőn át is), és a vezető (vagy bármelyik tag) harcába magától beszáll ugyanazon a helyszínen.
- A követő maga nem léphet; felül a csapat-sávon a „Leválok” gombbal bármikor kiléphet. Ha a vezető lép ki, a következő tag vezet. Privát házba/boltba a csapat nem megy be, kint vár. A párbajokba (vadászat, Céhmester) nem lehet beszállni.

## Chat
- A 💬 gombbal nyílik: két fül, „Beszélgetés” (alap) és „Rendszer” (érkezések, a játék üzenetei, hírek); visszagörgethető.

## Városi boltok és a céh
- A bolt csak egy határig vesz át ugyanabból: a szokásos készletig teljes áron, fölötte egyre kevesebbet fizet, ha tele a polc, nem veszi át (ilyenkor a Kérések falán érdemes eladni egy kalandozónak).
- A bérföldön a kamilla 20, a búza 16 perc alatt nő; a béres naponta ágyásonként legfeljebb 8-szor arat. A szárított kamillához 10 kamilla, az őrölt csipkebogyóhoz 9 csipkebogyó, a levendulapárlathoz 8 levendula, a liszthez 8 búza kell.
- Az áru kategóriánként látszik (fegyverek, páncélok, ékszerek, italok, ételek, alapanyagok…), fent szűrőgombokkal.
- A boltok a készletükből árulnak; amit eladsz nekik, az feltölti a készletüket. Ha valamiből kevés van, a Céhházban „bolti kérés” lesz rá, amiért jól fizetnek.
- A boltokban a „🤝 Beszállítók” fül mutatja, kik hozták az árut az elmúlt héten.

## Titkos dolgok
- Ha a Rejtélyes kalandor mind a 6 első szintű vadászatát teljesítetted, 4 újabb, 2. szintű vadászat nyílik a Mélykazamata 2. szintjén (Denevérvezér, Kígyóanya, Kísértetúr, Csontkirály). A Céhmesternél ugyanígy: az első 4 megbízás után 4 újabb, 2. szintű (Pokoli küklopsz, Ősbéka, Viharkirály, Az Árnyak Ura) az 5–8. szinten. A térkép minden elvállalt célpontot jelöl (💀 / 👑).
- Erősítő ételek (a lakásod tűzhelyén, Főzés): három lépcsőben. 1) alap ételek (Gulyásleves, Kenyér, Lecsó, Húsgombóc; Almás pite, Palacsinta, Mézeskalács, Gombapörkölt). 2) tálak az alap ételekből: Vadásztál (5. szint, egy óráig +10% támadás és védelem), Uzsonnakosár (5., egy óráig +15% szakmai tapasztalat). 3) lakomák a tálakból: Hősök lakomája (7., +20% támadás és védelem), Mesterek lakomája (7., +30% szakmai tapasztalat és +5 pont minden mini-játékra). Csillagonként +15%. Egy harci és egy szakmai erősítés lehet rajtad egyszerre, a táskában látszik, meddig tart.
- Az alapanyagoknak is van csillaga (gyűjtésnél a szinttel és a jó mini-játékkal nő az esély). Készítéskor a célcsillagot választod: a célcsillagú (vagy jobb) alapanyagból annyi kell, amennyit a recept ír, a gyengébből csillagonként háromszor annyi. Magas szakmai szinten (8.-tól) 1% eséllyel egy csillaggal jobb sikerül.
- A városi boltok polcára az kerül, amit eladtak nekik, a csillagával együtt (★★★ páncél is); a jobb csillagos drágább.
- Az oldal menüjében a PadliQuest alatt van a „🏆 PadliQuest Top 10”: leggazdagabb, legmagasabb szintű, legképzettebb (szakmák összesen) és szakmánként a legjobbak.
- A Fogadó emeletén a Rejtélyes kalandor titkos küldetést ad (a Holdfény-fenevad). Részleteket ne árulj el előre, csak tereld oda a kérdezőt.
- A Rejtélyes kalandornak vadászatai is vannak (sorban nyílnak, 6 db): különleges szörnyek a Mélykazamata 1. szintjének zsákutcáiban (sorban: Spóraanya, Vérszívó, Királykígyó, Lidérckirály, Csontlovag, végül a nagyon erős Mocsárkirály, aki osztódik és az egész csapatot eltalálja). Elvállalás után a térkép (M) 💀 jellel mutatja, hol lapulnak; legyőzés után a kalandornak kell beszámolni a jutalomért. A szörny csak annak látszik, aki épp rá vadászik.

## Első lépések (kezdőknek)
1. Nézz körül: nyisd meg a térképet (M), beszélgess a szereplőkkel.
2. Szedj kamillát a virágokról, csipkebogyót a bokrokról.
3. Menj a Céhházba, és vállalj el egy megbízást a 📜 táblán; a hozzávalókat a műhelyekben készítheted el.
4. Főzz gyógyitalt a Bájitalboltban, vegyél egy kezdő kardot a Kovácsnál, és próbáld ki a Mélykazamata 1. szintjét.
5. Ha gyűlt egy kis pénzed: lakás Irénnél, aztán Gyuri tanyája, ahol a Gazdálkodással folyamatosan dolgozhatsz.
`;
