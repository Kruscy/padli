/* ── Visual novel párbeszédek ──
   Minden szereplőnek egy fája van: start → csomópontok. Csomópont:
     { text, mood?, next? | choices?: [{ label, next }] }   — next: null → vége
   mood: a portré hangulata; ha van hozzá saját kép (/assets/game/portraits/<szereplő>-<mood>.png), azt mutatja,
   különben a csomag arcképét. IDEIGLENES szövegek, amíg a valódi karakterek elkészülnek.
   A házak gazdáinál indulnak majd a munkák; addig elmondják, mi lesz ott. */

const soon = "Még pakolok, de hamarosan kezdhetsz! Nézz vissza pár nap múlva.";

export const DIALOGS = {
  padli: {
    start: "a",
    nodes: {
      a: { text: "Szia, {nev}! Üdv Padlizsán-városban! Én vagyok Padli, a város... hát, mindenese.", mood: "vidam", next: "b" },
      b: { text: "Mit szeretnél tudni?", choices: [
        { label: "Mit lehet itt csinálni?", next: "mit" },
        { label: "Kik laknak itt?", next: "kik" },
        { label: "Semmi, csak köszöntem.", next: "pa" },
      ] },
      mit: { text: "Minden házba be tudsz menni: csak koppints rá, vagy állj az ajtó elé, és lépj be. Minden házban van munka: sütés, fordítás, kovácsolás, felszolgálás... és a Céhházban küldetések!", next: "b" },
      kik: { text: "A Könyvtáros, a Pék néni, a Fordítómester, a Fogadós, a Kovács és a Céhmester. Mindenki a saját házában dolgozik, menj be hozzájuk nyugodtan!", next: "b" },
      pa: { text: "Akkor jó szaladgálást! Itt leszek a szökőkútnál.", mood: "vidam", next: null },
    },
  },
  konyvtaros: {
    start: "a",
    nodes: {
      a: { text: "Csitt! ...Ó, bocsánat, azt hittem, megint a fordítók zajonganak. Üdv a Könyvtárban, {nev}!", next: "b" },
      b: { text: "Itt őrzöm a város összes történetét. Segítenél rendet tenni?", choices: [
        { label: "Milyen munka van itt?", next: "munka" },
        { label: "Majd visszajövök.", next: "vissza" },
      ] },
      munka: { text: "Manga-kvíz! Mutatok egy borítót vagy egy idézetet, te pedig kitalálod, melyik műből van. Minél többet olvastál az oldalon, annál könnyebb.", next: "hamar" },
      hamar: { text: soon, next: null },
      vissza: { text: "Várlak. A könyvek nem szaladnak el. Általában.", next: null },
    },
  },
  pek: {
    start: "a",
    nodes: {
      a: { text: "Jaj, kedveském, de jó, hogy jössz! Friss kenyér illata van, érzed?", next: "b" },
      b: { text: "Segítenél a sütésben?", choices: [
        { label: "Mit kéne csinálni?", next: "munka" },
        { label: "Csak szétnéztem.", next: "pa" },
      ] },
      munka: { text: "Dagasztasz, aztán figyeled a kemencét: pont jókor kell kivenni a kenyeret. Ha korán, nyers; ha későn, megég. Az ügyes pékek jutalmat kapnak!", next: "hamar" },
      hamar: { text: soon, next: null },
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
      a: { text: "Gyere csak, vándor! Ülj le, a kakaó már forr!", next: "b" },
      b: { text: "Mi járatban?", choices: [
        { label: "Munkát keresek.", next: "munka" },
        { label: "Kérek egy kakaót!", next: "kakao" },
      ] },
      munka: { text: "Felszolgáló kellene! A vendégek rendelnek, te megjegyzed, ki mit kért, és kiviszed nekik. Ha mindenki jól jár, a borravaló a tiéd.", next: "hamar" },
      hamar: { text: soon, next: null },
      kakao: { text: "Tessék! ...Ja, hogy ez még csak helykitöltő kakaó. Majd ha kész a fogadó, igazit kapsz.", next: null },
    },
  },
  kovacs: {
    start: "a",
    nodes: {
      a: { text: "*kling-klang* ...Hé! Vigyázz, forró a vas!", next: "b" },
      b: { text: "Kovácsműhely. Itt készülnek a kardok, a patkók, meg minden, ami kemény.", choices: [
        { label: "Segíthetek?", next: "munka" },
        { label: "Csak bekukkantottam.", next: "pa" },
      ] },
      munka: { text: "Kalapálás! Ütemre kell ütni, ahogy a vas izzik. Ha eltalálod a ritmust, jó penge lesz belőle. Később a kazamatában hasznát is veszed!", next: "hamar" },
      hamar: { text: soon, next: null },
      pa: { text: "Kukkants csak! De a tűzhöz ne nyúlj.", next: null },
    },
  },
  cehmester: {
    start: "a",
    nodes: {
      a: { text: "Üdv a Céhházban, {nev}. Itt gyűlnek a város kalandorai.", next: "b" },
      b: { text: "Küldetést keresel?", choices: [
        { label: "Milyen küldetések lesznek?", next: "munka" },
        { label: "Mi van a Céhház mögött?", next: "titok" },
        { label: "Majd visszajövök.", next: "pa" },
      ] },
      munka: { text: "Napi feladatok a városban: segíts a Péknek, vigyél üzenetet a Könyvtárosnak, gyűjts valamit a tónál. Aki teljesíti, a céh jutalmat ad.", next: "hamar" },
      titok: { text: "...Egy lejárat. A kazamatába. De még le van zárva. Ha eljön az ideje, innen indulnak az expedíciók.", mood: "titokzatos", next: "b" },
      hamar: { text: soon, next: null },
      pa: { text: "A céh ajtaja nyitva áll.", next: null },
    },
  },
};
