/* ── Visual novel párbeszédek ──
   Minden szereplőnek egy fája van: start → csomópontok. Csomópont:
     { text, mood?, next? | choices?: [{ label, next }] }   — next: null → vége
   mood: a portré hangulata; ha van hozzá saját kép (/assets/game/portraits/<szereplő>-<mood>.png), azt mutatja,
   különben a csomag arcképét. IDEIGLENES szövegek, amíg a valódi karakterek elkészülnek.
   A házak gazdáinál indulnak majd a munkák; addig elmondják, mi lesz ott. */

const soon = "Még pakolok, de hamarosan kezdhetsz! Nézz vissza pár nap múlva.";

export const DIALOGS = {
  /* 12-06: a Gyakorlótér mestere */
  gyakorlomester: {
    start: "a",
    nodes: {
      a: { text: "Üdv a Gyakorlótéren! Gábor vagyok. Itt kockázat nélkül tanulhatod a harcot: az árnyaim nem támadnak, csak ha te hívod ki őket.", next: "b" },
      b: { text: "Mit szeretnél?", choices: [
        { label: "Hogy megy a harc?", next: "h1" },
        { label: "❤️ Gyógyíts meg!", action: "arena:heal" },
        { label: "Mit nyerek itt?", next: "n1" },
        { label: "Köszönöm, megyek.", next: "pa" },
      ] },
      h1: { text: "Kattints egy árnyra. Minden körben választasz: Csapás (üss, amikor a jel középen van), Képesség (manába kerül), Tárgy (gyógyital), Védekezés (felét kapod), vagy Menekülés.", next: "h2" },
      h2: { text: "A mágus és a gyógyító a képességével sebez igazán, nem a botjával! A Profil → Tulajdonságok fülön oszd ki a pontjaidat: mágusnak Ész, harcosnak Erő és Kitartás, vadásznak Erő és Ügyesség.", next: "h3" },
      h3: { text: "A fejük fölött látod, mire készülnek. A nagy támadás előtt védekezz! Az I. árny kezdőknek való, a II. a 3., a III. az 5. szint körül.", next: "b" },
      n1: { text: "Tapasztalatot — az 5. szintig teljeset, utána egyre kevesebbet. Pénzt és zsákmányt nem adnak, de ha kikapsz, nem veszítesz semmit: felállsz, és újra próbálhatod.", next: "n2" },
      n2: { text: "Ha már megy, a szomszédban, a Mélykazamata 1. szintjén vár a valódi harc — a kapuőröknél kérhetsz alap felszerelést is.", next: "b" },
      pa: { text: "Sok sikert! Gyere vissza bátran.", next: null },
    },
  },
  /* 12-06: a Mélykazamata őrei */
  kazamataor: {
    start: "a",
    nodes: {
      a: { text: "Állj, kalandor! Lent a Mélykazamatában nem sétálni járnak. Fegyver, páncél és társ nélkül a szörnyek percek alatt kiterítenek.", next: "b" },
      b: { text: "Mielőtt lemész, hallgass meg. Vagy kérsz tőlünk valamit?", choices: [
        { label: "Mit kell tudnom odalentről?", next: "i1" },
        { label: "🗡️ Kérek alap fegyvert és páncélt", action: "guard:kit" },
        { label: "⚔️ Értem, vállalom — lemegyek", action: "guard:ok" },
        { label: "Inkább visszafordulok.", next: "pa" },
      ] },
      i1: { text: "Nyolc szint van, lefelé egyre erősebb szörnyekkel. Az első szint kezdőknek való, a második a 9. szinttől, a harmadik a 13.-tól ajánlott — a szörnyek fölött látod, hányas szintre valók.", next: "i2" },
      i2: { text: "Csak a felvett fegyver és páncél számít, nem az, ami a táskádban lapul: a Profil → Felszerelés fülön veheted fel. Minden kasztnak más való: harcosnak kard és pajzs, vadásznak íj és tőr, mágusnak bot és pálca, gyógyítónak könyv és amulett.", next: "i3" },
      i3: { text: "Egyedül ne menj! A Céhházban társakat bérelhetsz — egy erős harcos elveszi rólad a csapásokat —, vagy hívj magad mellé más kalandozót a csapatodba.", next: "i4" },
      i4: { text: "Vigyél gyógyitalt, azt a Bájitalbolt árulja. Lent eldugott tábortüzeknél pihenhetsz, és a Könyvtáros Visszatérés-tekercse egy pillanat alatt hazahoz.", next: "i5" },
      i5: { text: "A főellenség elől nincs menekvés, és ha elesel, a pénzed egy részét ott hagyod. Na, mit mondasz?", next: "b" },
      pa: { text: "Bölcs döntés. Szerelkezz fel, aztán gyere vissza!", next: null },
    },
  },
  padli: {
    start: "a",
    nodes: {
      a: { text: "Szia, {nev}! Üdv Towniában! Én vagyok Padli, a város... hát, mindenese. Bármit kérdezhetsz, szívesen segítek!", mood: "vidam", next: "b" },
      b: { text: "Miben segíthetek?", choices: [
        { label: "💬 Kérdezek valamit (bármit!)", action: "padli:ask" },
        { label: "🐣 Új vagyok, mivel kezdjem?", next: "kezd1" },
        { label: "🗺️ Mi merre van?", next: "hol" },
        { label: "🎮 Hogyan irányítok?", next: "ir1" },
        { label: "💰 Hogyan keressek pénzt?", next: "penz1" },
        { label: "⚒️ Mik azok a szakmák?", next: "szak1" },
        { label: "⚔️ Harc és kazamata", next: "harc1" },
        { label: "Semmi, csak köszöntem.", next: "pa" },
      ] },
      // első lépések
      kezd1: { text: "Semmi pánik, mindenki így kezdte! Először nyisd meg a térképet (az M gombbal, vagy a bal felső gombban 🗺️), és sétálj egyet: minden házba be lehet menni.", next: "kezd2" },
      kezd2: { text: "Utána szedj egy kis kamillát a virágokról és csipkebogyót a bokrokról: csak koppints rájuk! Ezekből bájitalt lehet főzni.", next: "kezd3" },
      kezd3: { text: "Aztán menj le délre a Céhházba: Ilka a pultnál, a falon a táblák. A 📜 Megbízások táblán vállalj el valamit — a hozzávalót a műhelyekben elkészítheted, és szépen fizetnek érte.", next: "kezd4" },
      kezd4: { text: "Ha kalandra vágysz: főzz gyógyitalt a Bájitalboltban, vegyél kezdő kardot a Kovácsnál, és nézz be a Mélykazamata 1. szintjére, fent északon a kőboltívnél. Az első szint pont egy főre van szabva!", next: "kezd5" },
      kezd5: { text: "Ha már van egy kis pénzed, Irén a keleti negyedben lakást árul — ott főzhetsz és alhatsz. A főúton keletre pedig Gyuri gazda tanyája vár, ott mindig van munka. És ha bármi kérdésed van, gyere vissza hozzám!", mood: "vidam", next: "b" },
      // hol mi van
      hol: { text: "Itt vagyunk a város közepén, a szökőkútnál. Melyik részt mutassam?", choices: [
        { label: "⬆️ Észak és északnyugat", next: "eszak" },
        { label: "⬇️ Dél és délnyugat", next: "del" },
        { label: "➡️ A keleti negyed", next: "kelet" },
        { label: "🌾 Gyuri gazda tanyája", next: "tanya" },
        { label: "Köszi, ennyi elég.", next: "b" },
      ] },
      eszak: { text: "Északnyugaton a Könyvtár (visszatérés-tekercs a kazamatához), a Pékség (reggeli műszak pénzért) és a Borbély (új külső). Északon a Fordítóműhely és a nagy Fogadó: felszolgálhatsz, és szobát is kivehetsz éjszakára.", next: "eszak2" },
      eszak2: { text: "A város északi szélén, a kőboltív alatt nyílik a Mélykazamata: 8 szint szörnyekkel, kincsekkel és ércekkel. Lefelé egyre veszélyesebb!", next: "hol" },
      del: { text: "Délnyugaton a Kovácsműhely (kovácsolás, fegyverek, javítás és fejlesztés) és a Bájitalbolt (bájitalok főzése és vásárlása). Délen, a tó felé a Céhház: megbízások, szörnyvadászat, és ott bérelhetsz kalandor-társakat is.", next: "del2" },
      del2: { text: "A Céhház emeletén a Céhmester ül: ha már erős vagy, ő ad különleges, főellenséges megbízásokat, nagy jutalommal.", next: "hol" },
      kelet: { text: "Keleten az Üzletsor: ott saját boltot bérelhetsz, és segédet is felvehetsz. Mellette a Lakóház — Irén, az ingatlanos áll előtte, tőle veheted meg a lakásodat.", next: "kelet2" },
      kelet2: { text: "Lejjebb az Asztalosműhely (bútorok, kosár) és a Piac, ahol az árusnál konyhai alapanyagokat veszel. A főúton tovább keletre, az erdőn át jutsz Gyuri tanyájára.", next: "hol" },
      tanya: { text: "Gyuri tanyáján mindig van mit csinálni! Fejhetsz, tojást szedhetsz, arathatsz, fát vághatsz — minden munka egy kis mini-játék, és energiába kerül, ami lassan visszatöltődik.", next: "tanya2" },
      tanya2: { text: "Gyuritól földet is bérelhetsz, ott magad vetsz és aratsz. A birtok délkeleti szélén van a kőfejtő: csákánnyal, baltával, ásóval dupla annyit hozol. Ha a táskádban van a jó szerszám, mindenhol többet gyűjtesz.", next: "hol" },
      // irányítás
      ir1: { text: "Koppints oda, ahová menni szeretnél — vagy használd a nyilakat, illetve a WASD-t. Ha valakivel beszélni akarsz, koppints rá, vagy állj mellé, és nyomd meg az E-t.", next: "ir2" },
      ir2: { text: "Bal fent van a portréd egy kis ☰ jellel: abból nyílik a Táska (I), a Profil (P), a Küldetések (K) és a Térkép (M). Jobb fent látod a pénzedet és a tanyai energiádat (⚡). Enterrel írhatsz a közös csevegőbe.", next: "ir3" },
      ir3: { text: "A táskában koppints egy tárgyra: megmutatja, mire jó, és ha ital vagy étel, ott meg is ihatod vagy eheted. A csillagok színe a minőséget mutatja: zöld, kék, lila, és a legjobb a narancs!", next: "b" },
      // pénz
      penz1: { text: "100 bronz egy ezüst, 100 ezüst egy arany. Pénzt sokféleképpen kereshetsz: a Céhházban megbízásokkal és szörnyvadászattal, vagy ha eladod, amit készítettél vagy gyűjtöttél.", next: "penz2" },
      penz2: { text: "A Pékségben reggeli műszakot vállalhatsz, a Fogadóban felszolgálhatsz — mindkettő egy gyors kis játék. Később saját boltot is nyithatsz az Üzletsoron, ahol a vevők akkor is vásárolnak, ha nem vagy ott.", next: "penz3" },
      penz3: { text: "Tipp: ha a Céhházban „bolti kérést” látsz, az azt jelenti, hogy valamelyik boltban elfogyott valami — ilyenkor a céh jól megfizeti, ha hozol belőle!", next: "b" },
      // szakmák
      szak1: { text: "Öt szakma van: Kovácsolás, Alkímia (bájitalok), Főzés, Asztalosság és Gazdálkodás. Mindegyiknek saját szintje van, a táskádban látod őket.", next: "szak2" },
      szak2: { text: "Készítéskor mini-játékokat játszol: hevítés, kalapálás, keverés, fűrészelés... Minél jobban megy, annál több csillagot ér a tárgy, és annál többet fizetnek érte.", next: "szak3" },
      szak3: { text: "Főzni a saját lakásod tűzhelyén vagy a kazamata tábortüzénél lehet. És ha sok kell valamiből, a recept melletti „Segéd” gombbal megkérheted a kicsi segédet: elkészíti helyetted, csak kétszer annyi anyagot szór el!", next: "b" },
      // harc
      harc1: { text: "A Mélykazamata a város északi szélén van. A szörnyek felett látod, hányas szinttől ajánlott megküzdeni velük. Az első szint egyedül is jól megy, lejjebb már társak kellenek!", next: "harc2" },
      harc2: { text: "Harcban támadhatsz (jókor nyomd a gombot!), varázsolhatsz (manába kerül), ihatsz gyógyitalt vagy manaitalt, védekezhetsz vagy elfuthatsz. A Céhházban kalandor-társakat bérelhetsz, és más játékosok is beszállhatnak melléd.", next: "harc3" },
      harc3: { text: "Eldugott tábortüzeknél pihenhetsz, és a Könyvtárostól kért visszatérés-tekercs egy pillanat alatt kihoz. A fegyvered kopik: időnként vidd el a Kovácshoz javítani! Szintlépéskor a Profilban oszthatsz el pontokat.", next: "b" },
      pa: { text: "Akkor jó szaladgálást! Itt leszek a szökőkútnál, ha kellek.", mood: "vidam", next: null },
    },
  },
  gazda: {
    start: "a",
    nodes: {
      a: { text: "Na, egy új arc! Gyuri vagyok, ez itt a tanyám. Innen jön a városba a liszt, a tojás, a tej, a zöldség meg a hús — ha van, aki megtermeli.", next: "b" },
      b: { text: "Mostanában kevés a kéz, és a piacon meg a bájitalboltban kongnak a polcok. Beállsz segíteni?", choices: [
        { label: "🧑‍🌾 Földet bérelnék / a bérföldem", action: "farmmgr" },
        { label: "⚡ Leadnám a felesleges energiámat", action: "energy:give" },
        { label: "Mit lehet itt csinálni?", next: "munka" },
        { label: "Hogyan megy a bérföld?", next: "berfold" },
        { label: "🌾 Mutasd a munkapadot!", action: "craft:tanya" },
        { label: "🎓 Szakmavizsga (Gazdálkodás)", action: "exam:farm" },
        { label: "Majd máskor.", next: "vissza" },
      ] },
      munka: { text: "Az udvaron mindent begyűjthetsz: a közös veteményesben krumplit, hagymát, paprikát, paradicsomot, búzát, répát; az almafáról almát, a tyúkólban tojást, a legelőn tejet, a méhkasból mézet, a kútból vizet, a gödörből homokot, az erdőszélen fát, a sövény mellett csalánt. Nem kell várnod, amíg újranő: az erőddel kell beosztanod. Minden munka energiába kerül, ami lassan visszajön, és minél jobb gazda vagy, annál több van belőle.", next: "munka1b" },
      munka1b: { text: "Lent, a birtok délkeleti szélén van a kőfejtő, az öreg tölgyes meg a homokbánya: ott csak csákánnyal, baltával, ásóval mész valamire, de kétszer annyit hozol, és a sziklák közt néha Erősítőkő is akad. A jó szerszám sokat számít: sarlóval aratni, ásóval ásni, vödörrel fejni, kosárba szedni, késsel lépet vágni, baltával fát vágni. Ha nálad van, többet hozol! Ha meg marad erőd, és nincs rá szükséged, add ide: Marika főzetet csinál belőle.", next: "munka2" },
      munka2: { text: "A munkapadnál a búzából lisztet őrölsz, a répából cukrot főzöl, és ha már jól megy, a marhát is felhizlalod húsnak. A homokot vidd a kovácsnak: üvegcsét fúj belőle. A piac és a bájitalbolt jól fizet érte, a céh meg még jobban, ha fogy a készlet!", next: "b" },
      berfold: { text: "A sövényen belül kiadok neked pár ágyást. Vetőmagot tőlem kapsz, olcsón: búzát, krumplit, kamillát, később levendulát, csipkebogyót, gombát is. Amit elvetsz, az pár perc alatt beérik — csak koppints rá, és learatod.", next: "berfold2" },
      berfold2: { text: "Ha már jól megy, felfogadhatod Ferit, a béresemet: ő magától arat és újravet, akkor is, ha a városban jársz. Aztán, ha nagyon belejössz, víztornyot is építhetünk, attól minden gyorsabban nő!", next: "b" },
      vissza: { text: "Jó, jó. A krumpli nem szalad el.", next: null },
    },
  },
  marika: {
    start: "a",
    nodes: {
      a: { text: "Jaj, vendég! Gyere beljebb, csak a sárt verd le a csizmádról. Marika vagyok, Gyuri felesége. Kérsz egy kis friss kalácsot?", mood: "vidam", next: "b" },
      b: { text: "Miben segíthetek, aranyom?", choices: [
        { label: "Mire figyeljek a bérföldön?", next: "tipp" },
        { label: "🧑‍🌾 A bérföldem", action: "farmmgr" },
        { label: "Kösz a kalácsot!", next: "pa" },
      ] },
      tipp: { text: "Vigyél magadnál locsolókannát, attól gyorsabban nő minden, a kapától meg több terem. A levendula lassú, de a Bájitalos jól fizet érte. Ha meg sok a dolgod a városban, fogadd fel Ferit, ő majd learat helyetted.", next: "b" },
      pa: { text: "Egészségedre! Gyere máskor is, mindig sütök valamit.", mood: "nevet", next: null },
    },
  },
  ingatlanos: {
    start: "a",
    nodes: {
      a: { text: "Üdvözletem, {nev}! Irén vagyok, az ingatlanos. A Lakóházban van még egy kiadó... akarom mondani, ELADÓ lakás. Saját konyha, saját ágy, saját bútorok!", mood: "vidam", next: "b" },
      b: { text: "Nos? Meg is nézhetjük, ha megveszi. Ára 2 ezüst 50 bronz — ennél jobb ajánlatot nem kap Towniában!", choices: [
        { label: "🔑 Megveszem a lakást!", action: "home:buy" },
        { label: "Mi van benne?", next: "mi" },
        { label: "Még gondolkodom.", next: "pa" },
      ] },
      mi: { text: "Tűzhely, hogy főzhessen; egy kényelmes ágy, ahol bármikor kialhatja magát — és a társai is kipihenik magukat. A bútorokat az Asztalosnál csináltathatja, és úgy rendezi be, ahogy kedve tartja.", next: "b" },
      pa: { text: "Gondolkodjon csak! De siessen, mert... na jó, nem kapkodják. De akkor is!", next: null },
    },
  },
  konyvtaros: {
    start: "a",
    nodes: {
      a: { text: "Csitt! ...Ó, bocsánat, azt hittem, megint a fordítók zajonganak. Üdv a Könyvtárban, {nev}!", next: "b" },
      b: { text: "Itt őrzöm a város összes történetét. Segítenél rendet tenni?", choices: [
        { label: "Milyen munka van itt?", next: "munka" },
        { label: "📜 Írnál nekem visszatérés-tekercset?", next: "tekercs" },
        { label: "Majd visszajövök.", next: "vissza" },
      ] },
      munka: { text: "Manga-kvíz! Mutatok egy borítót vagy egy idézetet, te pedig kitalálod, melyik műből van. Minél többet olvastál az oldalon, annál könnyebb.", next: "hamar" },
      hamar: { text: soon, next: null },
      tekercs: { text: "A régi kazamata-térképekből kimásoltam egy igét: aki felolvassa, egy szempillantás alatt a bejárat előtt találja magát. Hozz levendulapárlatot a tintához és szárított kamillát a pecséthez, és egy kis díjért megírom.", choices: [
        { label: "📜 Mutasd!", action: "scroll" },
        { label: "Majd később.", next: "vissza" },
      ] },
      vissza: { text: "Várlak. A könyvek nem szaladnak el. Általában.", next: null },
    },
  },
  pek: {
    start: "a",
    nodes: {
      a: { text: "Jaj, kedveském, de jó, hogy jössz! Friss kenyér illata van, érzed?", next: "b" },
      b: { text: "Hajnal óta talpon vagyok, segítenél egy kicsit?", choices: [
        { label: "🥖 Segítek a sütésben! (⚡20)", action: "bakery:start" },
        { label: "🍳 Főzök a konyhán", action: "craft:konyha" },
        { label: "🛒 Vennék valamit", action: "shop:pekseg" },
        { label: "🎓 Szakmavizsga (Főzés)", action: "exam:cook" },
        { label: "Hogyan menjen?", next: "munka" },
        { label: "Csak szétnéztem.", next: "pa" },
      ] },
      munka: { text: "Válaszd ki a tésztát, és told be a kemencébe! Figyeld a színét: ha aranybarna, gyorsan vedd ki. Ha korán, nyers; ha későn, odaég.", next: "munka2" },
      munka2: { text: "Közben a pultnál sorban állnak a vevők. Ha a polcon van, amit kérnek, koppints rájuk! Sokáig ám nem várnak. Ha ügyes vagy, nagyobb kemencét is kapsz.", next: "b" },
      pa: { text: "Gyere vissza, ha megéheztél!", next: null },
    },
  },
  forditomester: {
    start: "a",
    nodes: {
      a: { text: "Hm? Új tanonc? Jó, jó... tudsz angolul? Vagy japánul? Vagy legalább magyarul?", next: "b" },
      b: { text: "A Fordítóműhelyben a buborékok szövegét öntjük szép magyarba.", choices: [
        { label: "Mi lenne a munkám?", next: "munka" },
        { label: "Inkább majd később.", next: "pa" },
      ] },
      munka: { text: "Kapsz egy mondatot egy szövegbuborékból, és kiválasztod a legjobb magyar fordítást. A jó fordító nem szó szerint fordít, hanem úgy, ahogy egy magyar mondaná!", next: "hamar" },
      hamar: { text: soon, next: null },
      pa: { text: "A határidő nem vár ám! ...Na jó, most még vár.", next: null },
    },
  },
  fogados: {
    start: "a",
    nodes: {
      a: { text: "Gyere csak, vándor! Ülj le, a kakaó már forr! Na, mi járatban?", next: "b" },
      b: { text: "Pörög a fogadó, kellene egy ügyes felszolgáló...", choices: [
        { label: "🍺 Felszolgálok! (⚡4/vendég)", action: "inn:start" },
        { label: "🛏️ Kivennék egy szobát éjszakára (15 bronz)", next: "szoba" },
        { label: "Hogyan megy a felszolgálás?", next: "munka" },
        { label: "Kérek egy kakaót!", next: "kakao" },
      ] },
      munka: { text: "Odamész egy vendéghez, és ő elmondja, mit kér: figyelj, mert a tételek sorban felvillannak! Aztán gyere vissza ide a pulthoz, és mondd el nekem ugyanabban a sorrendben.", next: "munka2" },
      munka2: { text: "Ha stimmel, kapsz egy tálcát: vidd ki annak, aki rendelte! Minden jó felszolgálás után többet rendelnek. Fent az emeleten is vannak vendégek, a lépcsőn érsz fel.", next: "munka3" },
      munka3: { text: "A borravaló az erszénybe megy. Ha kilépsz az ajtón, utánad dobom, ne félj!", next: "b" },
      kakao: { text: "Tessék! Forró, édes, és ma ingyen van. Holnap már nem!", mood: "nevet", next: null },
      szoba: { text: "Fent az emeleten van két szép vendégszobám, puha ágyakkal. 15 bronz egy éjszaka: kipihened magad, és a társaid is. A kulcs egy alvásra szól, és ha kiadod, zárom az ajtót!", choices: [
        { label: "🗝️ Kérem a kulcsot!", action: "inn:room" },
        { label: "Majd máskor.", next: "b" },
      ] },
    },
  },
  kovacs: {
    start: "a",
    nodes: {
      a: { text: "*kling-klang* ...Hé! Vigyázz, forró a vas!", next: "b" },
      b: { text: "Kovácsműhely. Itt készülnek a vödrök, a patkók, a szerszámok, meg minden, ami kemény. Na, mi lesz?", choices: [
        { label: "⚒️ Kovácsolok", action: "craft:kovacsmuhely" },
        { label: "🔥 Bedolgozom a kohónál és az üllőnél (XP, ⚡20)", action: "appr:kovacsmuhely" },
        { label: "🎓 Szakmavizsga", action: "exam:smith" },
        { label: "🛒 Vásárolok / eladok", action: "shop:kovacsmuhely" },
        { label: "🔧 Javítás és fejlesztés", action: "forge" },
        { label: "Hogyan kell?", next: "munka" },
        { label: "Csak bekukkantottam.", next: "pa" },
      ] },
      munka: { text: "Ércet és szenet veszel tőlem, az olvasztóban rudat csinálsz belőle. Ha kalandra indulsz, kezdő kardot, kést, baltát és pajzsot is vehetsz nálam. A rúdból kovácsolsz: hevíted a fújtatóval, kalapálod ütemre, aztán jókor vízbe mártod. Minél ügyesebb vagy, annál több csillagot ér a darab!", next: "munka2" },
      munka2: { text: "Hogy mit csinálj? Nézz be a Céhházba: ott a megbízási tábla, a népek mindenfélét kérnek. Vödröt, patkót, szöget, kardot...", next: "b" },
      pa: { text: "Kukkants csak! De a tűzhöz ne nyúlj.", next: null },
    },
  },
  titkos_kalandor: {
    start: "a",
    nodes: {
      a: { text: "...Csukd be az ajtót. Halkabban. Nem akarom, hogy a fél fogadó hallja.", mood: "titokzatos", next: "b" },
      b: { text: "Egy fenevad ólálkodik a keleti erdő szélén. Holdfényes éjszakákon jön elő. Kell valaki, aki nem fél tőle.", choices: [
        { label: "🗡️ Mesélj a küldetésről", action: "quest:fenevad" },
        { label: "💀 Van más munkád is? (vadászatok a kazamatában)", action: "quest:hunts" },
        { label: "Ki vagy te egyáltalán?", next: "ki" },
        { label: "Majd máskor.", next: "pa" },
      ] },
      ki: { text: "Valaki, aki sok szörnyet látott már. A nevem nem számít. A fogadós tudja, hol talál, ha baj van.", mood: "titokzatos", next: "b" },
      pa: { text: "Ne beszélj rólam senkinek.", next: null },
    },
  },
  arnyarus: {
    start: "a",
    nodes: {
      a: { text: "Holdfény... jól mondtad. Lépj be, és ne nyúlj semmihez, amíg nem mondom.", mood: "titokzatos", next: "b" },
      b: { text: "Nálam olyat találsz, amit máshol nem. És megveszem, amit mások nem mernek.", choices: [
        { label: "🕯️ Mutasd az árudat", action: "shop:titkosbolt" },
        { label: "Honnan vannak ezek?", next: "honnan" },
        { label: "Megyek is.", next: "pa" },
      ] },
      honnan: { text: "Kérdezz kevesebbet, és vásárolj többet. A fenevadak trófeáiért jól fizetek.", next: "b" },
      pa: { text: "Az ajtót halkan csukd be magad után.", next: null },
    },
  },
  arus: {
    start: "a",
    nodes: {
      a: { text: "Friss áru, friss áru! Paprika, paradicsom, tojás, liszt! Mit adhatok, {nev}?", mood: "vidam", next: "b" },
      b: { text: "Na?", choices: [
        { label: "🧺 Vásárolok / eladok", action: "shop:piac" },
        { label: "Mit főzhetek ebből?", next: "fozes" },
        { label: "Csak nézelődöm.", next: "pa" },
      ] },
      fozes: { text: "A saját házadban van tűzhely! Lecsó, gulyás, palacsinta, almás pite... Ha eszel valami finomat, jobban megy a munka is: jóllakottan többet tanulsz.", next: "b" },
      pa: { text: "Nézelődj csak, de a paradicsomot ne nyomkodd!", next: null },
    },
  },
  asztalos: {
    start: "a",
    nodes: {
      a: { text: "Fűrészpor mindenhol, bocs a rendetlenségért. Mi járatban?", next: "b" },
      b: { text: "Bútort csinálnál, vagy vennél valamit?", choices: [
        { label: "🪚 Dolgozom", action: "craft:asztalos" },
        { label: "🪚 Bedolgozom hátul a műhelyben (XP, ⚡20)", action: "appr:asztalos" },
        { label: "🎓 Szakmavizsga", action: "exam:wood" },
        { label: "🛒 Vásárolok / eladok", action: "shop:asztalos" },
        { label: "Hogyan kell?", next: "munka" },
        { label: "Csak néztem.", next: "pa" },
      ] },
      munka: { text: "A fát előbb deszkára fűrészeled, aztán gyalulod, csiszolod, és már kész is a szék, az asztal vagy a polc. Szöget a Kovácstól szerezz!", next: "munka2" },
      munka2: { text: "A bútort hazaviheted, és berendezheted vele a házadat. Vagy bérelj egy boltot az Üzletsorban, és add el!", next: "b" },
      pa: { text: "Ne lépj a szögekre!", next: null },
    },
  },
  szabo: {
    start: "a",
    nodes: {
      a: { text: "Gyere csak beljebb, csak vigyázz, mindenhol tű és cérna! Teréz vagyok, a szabó.", next: "b" },
      b: { text: "Bőrvértet, talárt, munkaruhát varrnál? Vagy vennél valamit?", choices: [
        { label: "🧵 Dolgozom", action: "craft:szabo" },
        { label: "🧵 Bedolgozom a varrógépeknél (XP, ⚡20)", action: "appr:szabo" },
        { label: "🎓 Szakmavizsga", action: "exam:tailor" },
        { label: "🛒 Vásárolok / eladok", action: "shop:szabo" },
        { label: "Mit készítesz?", next: "mit" },
        { label: "Csak nézelődöm.", next: "pa" },
      ] },
      mit: { text: "Nálam készül a vadászok bőrpáncélja, a mágusok és a papok talárja, süvege, kesztyűje, cipője, meg a munkaruha: szalmakalap, kötény, munkáskesztyű, facipő. A vásznat is én szövöm csalánból.", next: "mit2" },
      mit2: { text: "A bőrt Gyuri gazda cserzi, vagy a kazamatai szörnyektől akad; a Holdselymet a mélyebb szintekről hozzák a kalandozók. Egy jó szabótűvel a kezedben ügyesebben megy a varrás!", next: "b" },
      pa: { text: "Nézelődj nyugodtan — de a gombokat ne vidd el!", next: null },
    },
  },
  ekszeresz: {
    start: "a",
    nodes: {
      a: { text: "Üdv a műhelyemben! Vigyázz, a pulton gyémántpor van. Ékszerész Edit vagyok.", next: "b" },
      b: { text: "Gyűrűt, fülbevalót, nyakláncot vagy karkötőt készítenél? Vagy vennél valamit?", choices: [
        { label: "💎 Dolgozom", action: "craft:ekszeresz" },
        { label: "💎 Bedolgozom: kőfoglalás (XP, ⚡20)", action: "appr:ekszeresz" },
        { label: "🎓 Szakmavizsga", action: "exam:jewel" },
        { label: "🛒 Vásárolok / eladok", action: "shop:ekszeresz" },
        { label: "Mire jók az ékszerek?", next: "mire" },
        { label: "Honnan szerzek anyagot?", next: "anyag" },
        { label: "Csak nézelődöm.", next: "pa" },
      ] },
      mire: { text: "A harci ékszer erősebbé tesz a harcban: a gyűrű támadást és varázserőt, a fülbevaló manát, a nyaklánc életerőt, a karkötő védelmet ad. Két gyűrűt hordhatsz, kezenként egyet.", next: "mire2" },
      mire2: { text: "A szakmai ékszer — az Inastól a Nagymesterig — a munkában segít: több tapasztalat, jobb mini-játék, több és gyorsabban töltődő energia, jobb csillagú termés. A Profil → Felszerelés fülön veheted fel.", next: "b" },
      anyag: { text: "Rézrudat a Kovácstól. Az ezüstér a Mélykazamata 2. szintjétől, az arany a 4.-től, a mithril a 6.-tól található. A drágakövek mélyen vannak, a Lélekkristályt pedig csak a nagy szörnyek hagyják hátra.", next: "anyag2" },
      anyag2: { text: "Ha valami hiányzik, adj le kérést a boltban: kikerül a Kalandor céh falára, és egy kalandozó elhozza neked.", next: "b" },
      pa: { text: "Nézelődj nyugodtan — csak a nagyítót ne vidd el!", next: null },
    },
  },
  borbely: {
    start: "a",
    nodes: {
      a: { text: "Á, {nev}! Ülj csak le! Ezekkel az ollókkal még a sárkányok is szépek lettek. Na jó, egy sárkány.", mood: "vidam", next: "b" },
      b: { text: "Mit csináljunk ma?", choices: [
        { label: "💇 Új külsőt szeretnék", action: "look" },
        { label: "🧍 A pixeles figurámat alakítanám", action: "pixel" },
        { label: "✨ Rajzolj meg a profilképem alapján!", action: "photo" },
        { label: "Hogyan működik?", next: "munka" },
        { label: "Csak néztem a tükröt.", next: "pa" },
      ] },
      munka: { text: "Nálam bármikor új külsőt választhatsz: más hajat, arcot, akár más népet vagy kasztot is. Egy alakítás 25 bronz. A kis pixeles figurádat is kifesthetem: más frizura, szín, akár szarv vagy fül, az 10 bronz.", next: "munka2" },
      munka2: { text: "A város festője a honlapi profilképed alapján is megrajzol — a te jellegzetességeiddel, a választott népben és kasztban. Idő kell neki, de amint kész, szólunk!", next: "b" },
      pa: { text: "A tükör szerint jól nézel ki. A tükör sosem hazudik. Szinte sosem.", next: null },
    },
  },
  bajitalos: {
    start: "a",
    nodes: {
      a: { text: "Óóó, egy vásárló! Vagy... egy tanonc? Mindkettőnek örülök. Vigyázz, a lila üveg harap.", mood: "vidam", next: "b" },
      b: { text: "Mit szeretnél?", choices: [
        { label: "⚗️ Főzök", action: "craft:bajitalbolt" },
        { label: "🧪 Bedolgozom a főzőasztalnál (XP, ⚡20)", action: "appr:bajitalbolt" },
        { label: "🎓 Szakmavizsga", action: "exam:alch" },
        { label: "🛒 Vásárolok / eladok", action: "shop:bajitalbolt" },
        { label: "Hogyan kell?", next: "munka" },
        { label: "Csak nézelődöm.", next: "pa" },
      ] },
      munka: { text: "Először előkészíted a hozzávalókat: a kamillát szárítod, a csipkebogyót mozsárban őrlöd, a levendulát lepárlod. A kamillát a város virágairól, a csipkebogyót a bokrokról szedheted.", next: "munka2" },
      munka2: { text: "Aztán jön a főzet: a recept arányában kell adagolni, és szépen elkeverni. Ha elrontod az arányt, az ital is gyengébb lesz.", next: "b" },
      pa: { text: "Nézelődj csak! A lila üveget ne simogasd.", next: null },
    },
  },
  cehmester: {
    start: "a",
    nodes: {
      a: { text: "Hm. {nev}, ugye? Ilka szólt, hogy feljössz. Nem sokan jutnak el idáig.", next: "b" },
      b: { text: "A Mélykazamata mélyén négy szörnyeteg tartja rettegésben a céhet. Akinek van mersze, az kap tőlem megbízást. De csak bizonyított kalandornak.", choices: [
        { label: "⚔️ Különleges megbízások", action: "special" },
        { label: "Mit kell bizonyítanom?", next: "felt" },
        { label: "Majd ha erősebb leszek.", next: "pa" },
      ] },
      felt: { text: "Harci tapasztalatot, sok teljesített szörnyvadász-megbízást, a város népének tett szolgálatokat, és egy kis előleget a céh kasszájába. Ingyen senkit nem küldök a halálba.", next: "b" },
      pa: { text: "Edzés, kalandor. A kazamata nem vár, de nem is szalad el.", next: null },
    },
  },
  cehasszisztens: {
    start: "a",
    nodes: {
      a: { text: "Üdv a Céhházban, {nev}! Ilka vagyok, a Céhmester titkára. Miben segíthetek?", next: "b" },
      b: { text: "Küldetést keresel?", choices: [
        { label: "📜 Megbízási tábla", action: "orders" },
        { label: "🗡️ Szörnyvadász-tábla", action: "bounties" },
        { label: "🤝 Kalandorokat bérelnék", action: "merc:brokk" },
        { label: "🏪 Bolti kérések", action: "guildreq" },
        { label: "Hogyan működik?", next: "munka" },
        { label: "Mi van a Céhház mögött?", next: "titok" },
        { label: "Majd visszajövök.", next: "pa" },
      ] },
      munka: { text: "A város népe ide hozza a kéréseit: vödör a Pék néninek, patkó Gyuri gazdának, gyógyital a városőrnek. Elvállalod, elkészíted a Kovácsműhelyben vagy a Bájitalboltban, és itt leadod. A jutalom pénz és tapasztalat: bronz, ezüst, sőt arany is!", next: "b" },
      titok: { text: "A Céhmester? Fent van az irodájában, a lépcső tetején. Csak a legkeményebb kalandoroknak ad munkát… A Mélykazamata kőkapuja pedig a város északi szélén van.", mood: "titokzatos", next: "b" },
      hamar: { text: soon, next: null },
      pa: { text: "A céh ajtaja nyitva áll.", next: null },
    },
  },
};
