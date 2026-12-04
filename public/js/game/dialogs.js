/* ── Visual novel párbeszédek ──
   Minden szereplőnek egy fája van: start → csomópontok. Csomópont:
     { text, mood?, next? | choices?: [{ label, next }] }   — next: null → vége
   mood: a portré hangulata (pl. "vidam", "meglepett", "mergesz"); ha van hozzá kép
   (/assets/game/portraits/<szereplő>-<mood>.png), azt mutatja, különben a helykitöltőt.
   IDEIGLENES szövegek, amíg a valódi karakterek elkészülnek. */

export const DIALOGS = {
  padli: {
    start: "a",
    nodes: {
      a: { text: "Szia, {nev}! Üdv Padlizsán-városban! Én vagyok Padli, a város... hát, mindenese.", mood: "vidam", next: "b" },
      b: { text: "A város még épül, de már lehet szaladgálni, és a többiekkel is beszélgethetsz. Mit szeretnél tudni?", choices: [
        { label: "Mi ez a hely?", next: "hely" },
        { label: "Kikkel találkozhatok?", next: "kik" },
        { label: "Semmi, csak köszöntem.", next: "pa" },
      ] },
      hely: { text: "Ez a PadlizsanFanSub közösségének városa. Később lesz itt kazamata is, a Céhház mögött... de psszt, ez még titok.", mood: "titokzatos", next: "b" },
      kik: { text: "A Könyvtárost a könyvtár előtt találod, a Fogadóst a fogadónál. Hamarosan többen is beköltöznek!", next: "b" },
      pa: { text: "Akkor jó szaladgálást! Ha bármi kell, itt leszek a szökőkútnál.", mood: "vidam", next: null },
    },
  },
  konyvtaros: {
    start: "a",
    nodes: {
      a: { text: "Csitt! ...Ó, bocsánat, azt hittem, megint a fordítók zajonganak.", mood: "meglepett", next: "b" },
      b: { text: "Itt őrzöm a város összes történetét. Egyszer majd neked is mesélek belőlük.", choices: [
        { label: "Mesélj most!", next: "most" },
        { label: "Majd visszajövök.", next: "vissza" },
      ] },
      most: { text: "Türelem! A könyveim még dobozokban vannak. A költözés, tudod...", mood: "faradt", next: null },
      vissza: { text: "Várlak. A könyvek nem szaladnak el. Általában.", next: null },
    },
  },
  fogados: {
    start: "a",
    nodes: {
      a: { text: "Gyere csak, vándor! A fogadó még nem nyitott ki, de a kakaó már forr.", mood: "vidam", next: "b" },
      b: { text: "Mit szólnál egy bögrével?", choices: [
        { label: "Kérek!", next: "igen" },
        { label: "Köszi, most nem.", next: "nem" },
      ] },
      igen: { text: "Tessék! ...Ja, hogy ez még csak helykitöltő kakaó. Majd ha kész a fogadó, igazit kapsz.", mood: "nevet", next: null },
      nem: { text: "Ahogy gondolod. Az ajtóm nyitva áll... amint lesz ajtóm.", next: null },
    },
  },
};
