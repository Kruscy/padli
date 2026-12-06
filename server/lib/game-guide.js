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
- Délnyugat: Kovácsműhely (kovácsolás, bolt: érc, szén, fa, kezdő fegyverek; bérmunka; fegyverek/szerszámok javítása és fejlesztése), Bájitalbolt (bájitalfőzés, italok és alapanyagok vásárlása/eladása).
- Dél–közép: Céhház (Ilka, a céh titkára; táblák: 📜 megbízások, 🗡️ szörnyvadászat, 🏪 bolti kérések; felbérelhető kalandor-társak; az emeleten a Céhmester különleges, főellenséges megbízásai). A város déli részén tó.
- Keleti negyed: Üzletsor (saját bolt bérlése, segéd felvétele), Lakóház (Irén, az ingatlanos árulja a lakást 250 bronzért), Asztalosműhely (bútorok, fonott kosár), Piac (az árusnál konyhai alapanyagok).
- A főúton tovább keletre, az erdőn át: Gyuri gazda tanyája.
- A városban a virágokról kamillát, a bokrokról csipkebogyót szedhetsz (koppints rájuk; 15 perc múlva nőnek újra).

## Szakmák (mindegyiknek saját szintje van, a táskában látszik)
- ⚒️ Kovácsolás (Kovácsműhely), ⚗️ Alkímia (Bájitalbolt), 🍳 Főzés (a saját lakásod tűzhelye, vagy a kazamata tábortüze), 🪚 Asztalosság (Asztalosműhely), 🌾 Gazdálkodás (Gyuri tanyája).
- Készítéskor mini-játékok jönnek (hevítés, kalapálás, keverés, fűrészelés…); minél jobban megy, annál több csillag: ★ zöld (jó), ★★ kék (ritka), ★★★ lila (epikus), fejlesztve ★★★+1…+3 narancs (legendás).
- Ha nincs anyagod, a Kovács, a Bájitalos és az Asztalos bérmunkában elkészíti díjért (★1).
- Kicsi segéd: a készítés-ablakban minden recept mellett „🧒 Segéd” gomb. Megadod, hány adagot készítsen, és ő elkészíti helyetted (akkor is, ha elmész), a kész áru a táskádba kerül. Látod is, ahogy a műhelyben a ládától a munkahelyig szaladgál. Egyszerre csak egy dologra kérheted meg, és ügyetlenke: kétszer annyi anyagot használ el, mint te.
- Ételek: megenni a táskából lehet; jóllakottan +20% tapasztalat jár, a gyógyító étel életerőt is ad.

## Italok
- Az italok FIX értéket töltenek (csillagonként +15%): Gyógyital +40, Erős gyógyital +120 (Alkímia 4.), Nagy gyógyital +300 (7.), Életelixír +700 (10.); Manaital +25, Erős manaital +70 (5.), Manaelixír +180 (9.). A jobbak a gyengébb italból + levendulapárlatból, mézből, csipkéből, a legjobbak Erősítőkőből, ametisztből készülnek — mélyebben a kazamatában ezek kellenek. Erősítő főzet, Tisztánlátás főzete: csak harcban hatnak.
- Energiaital: +30 tanyai energia. Gazdaerő-főzet: +20 tanyai energia. Ezek NEM adnak manát.
- A gyógyitalt és a manaitalt harcon kívül is megihatod a táskából (koppints a tárgyra → Megiszom).

## Harc: a Mélykazamata
- A város északi szélén, a kőboltívnél. 8 szint, lefelé egyre erősebb szörnyekkel; az 1. szint egy főre szól. A szörnyeken látszik az ajánlott szint.
- A kazamatában csak azt látod, amit a karakter is látna. Eldugott tábortüzes pihenőhelyek: teljes gyógyulás, főzés, bájitalfőzés.
- Harcban: támadás (időzítős mini-játék), képességek (mana kell), tárgyak, védekezés, menekülés. A társak és más játékosok is beszállhatnak.
- Minden szintnek van főellensége (1. Gombakirály, 2. Óriásslime, 3. Lángúr, 4. Óriásbéka, 5. Csonthadúr, 6. Tengu, 7. Démon-küklopsz, 8. Óriás szellem): a szint túlsó végén, a nagy teremben, a lefelé vezető lépcső előtt áll, 2×2 mezőnyi, és aki belép a termébe, arra rögtön rátámad. Kísérői is vannak.
- Az ajánlott szintek: az 1. szint kezdőknek; a 2. szint 10., a 3. 11., a 4. 13., az 5. 14., a 6. 16., a 7. 17., a 8. 19. szinttől (a főellenség +2). A 2. szinttől a szörnyek sokkal erősebbek, de másfélszeres a jutalom; ha az ajánlottnál magasabb szintű vagy, a sima szörnyek is erősödnek kicsit (szintenként +6% életerő, +5% sebzés).
- Egy kör legfeljebb 1 perc (ha mindenki választott, azonnal indul). Egy folyó harcba bármikor be lehet szállni: aki odaér, meghívást kap, vagy rákattint a harcoló szörnyre (ha épp zajlik a kör, a végén száll be). Legfeljebb 4-en lehettek.
- Szerencsefőzet (Alkímia): megiszod a táskából, és egy óráig (csillagonként +15 perc) kétszer akkora eséllyel esik zsákmány a harcokban, +10% kritikus találat, jobb csillagú gyűjtés és aratás, és készítéskor 5% esély, hogy egy csillaggal jobb sikerül.
- A kazamata pihenőhelyein (tábortűz, alkimista asztal) magad főzhetsz és készíthetsz bájitalt; a kicsi segéd oda nem jön le.
- A főellenségek (a szintek bossai, a fenevad) és a kalandor vadászatainak szörnyei a csapat legmagasabb szintű tagjához igazodnak: az ajánlott szint fölött szintenként +10% életerő és +8% sebzés, de a jutalom is szintenként +10%.
- A harci képernyőn minden szörny feje fölött látszik, mire készül abban a körben (sima támadás, vagy pirosan a különleges, pl. 🌊 Mocsárhullám). Amivel még nem harcoltál, annak a különleges támadása „❓❓❓”. A nagy, mindenkit eltaláló támadást egy körrel előbb jelzi: ilyenkor védekezzetek (felezi a sebzést), vagy kábítsátok el!
- Kábító képességek: harcos – Pajzsdöfés (2. szint), vadász – Kábító nyíl (3.), mágus – Bénító villám (4.), gyógyító – Vakító fény (4.). A kábult szörny kimarad abból a körből; utána 4 körig nem lehet újra elkábítani (a következő nagy támadás ellen már védekezni kell). A társak maguktól is kábítanak, ha nagy támadás jön.
- A kör elején a társaidnak parancsot adhatsz (védekezzen, támadjon, vagy melyik képességét használja), van „Mindenki védekezzen!” gomb is; különben maguktól döntenek.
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
- Közös gyűjtőhelyek: veteményes (krumpli, hagyma, paprika, paradicsom, búza, cukorrépa), almafa, tyúkól, fejés, méhkas, kút, homokgödör, favágás, csalán. Itt minden gyűjtés mini-játék, és energiába kerül (nincs várakozás). Az energia percenként 1 ponttal töltődik, a maximuma a Gazdálkodás szintjével nő.
- Szerszám a táskában +1 termést ad: sarló (aratás), ásó (ásás), vödör (fejés, kút), fonott kosár (szedés, tojás), kés (méz), balta (fa).
- Kőfejtő a birtok délkeleti szélén: vasér, szénér, rézér (csákány kell), öreg tölgyes (balta kell), homokbánya (ásó kell) — kötelező a szerszám, de dupla a hozam, és az ércekből néha Erősítőkő jön.
- Bérföld: Gyuritól napi 15 bronzért; 4 ágyással indul, szintenként több. Vetsz (vetőmag Gyuritól), beérik, learatod. Locsolókanna a táskában gyorsít, kapa több termést ad. 3. szinttől béres (Feri) arat és újravet helyetted (ő lassabban: amit ő vet, 2,5× tovább érik); 5. szinttől víztorony (−25% idő).
- Munkapad: búzából liszt, répából cukor, később hús.
- Felesleges energia: Gyurinak leadhatod (40 pontért 20 bronz), ebből Gazdaerő-főzet lesz a Bájitalosnál.

## Saját bolt
- Üzletsor: bérelhető boltod lehet napokra. Kirakod az árut a polcra, a vevők akkor is jönnek, ha nem vagy ott; a kasszából kiveheted a pénzt.
- Segéd (pl. Zsófi) is felvehető: a sorba tett dolgokat elkészíti a hozzávalóidból, a kész árut egyből a polcra teheti.

## Városi boltok és a céh
- A boltok a készletükből árulnak; amit eladsz nekik, az feltölti a készletüket. Ha valamiből kevés van, a Céhházban „bolti kérés” lesz rá, amiért jól fizetnek.
- A boltokban a „🤝 Beszállítók” fül mutatja, kik hozták az árut az elmúlt héten.

## Titkos dolgok
- Ha a Rejtélyes kalandor mind a 6 első szintű vadászatát teljesítetted, 4 újabb, 2. szintű vadászat nyílik a Mélykazamata 2. szintjén (Denevérvezér, Kígyóanya, Kísértetúr, Csontkirály). A Céhmesternél ugyanígy: az első 4 megbízás után 4 újabb, 2. szintű (Pokoli küklopsz, Ősbéka, Viharkirály, Az Árnyak Ura) az 5–8. szinten. A térkép minden elvállalt célpontot jelöl (💀 / 👑).
- Erősítő ételek (a lakásod tűzhelyén, Főzés): három lépcsőben. 1) alap ételek (Gulyásleves, Kenyér, Lecsó, Húsgombóc; Almás pite, Palacsinta, Mézeskalács, Gombapörkölt). 2) tálak az alap ételekből: Vadásztál (5. szint, egy óráig +10% támadás és védelem), Uzsonnakosár (5., egy óráig +15% szakmai tapasztalat). 3) lakomák a tálakból: Hősök lakomája (7., +20% támadás és védelem), Mesterek lakomája (7., +30% szakmai tapasztalat és +5 pont minden mini-játékra). Csillagonként +15%. Egy harci és egy szakmai erősítés lehet rajtad egyszerre, a táskában látszik, meddig tart.
- Az alapanyagoknak is van csillaga (gyűjtésnél a szinttel és a jó mini-játékkal nő az esély). A kész tárgy legfeljebb olyan csillagos lehet, mint a leggyengébb csillagos hozzávalója; készítéskor kiválaszthatod, milyen csillagú alapanyagot használj. A szög, az üvegcse, a drágakövek és az Erősítőkő nem számítanak. Szakmában 8. szinttől 1% eséllyel egy csillaggal jobb sikerül.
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
