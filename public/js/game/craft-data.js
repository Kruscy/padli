/* ── Padlizsán-város: tárgyak, receptek, boltok, megrendelők (a szerver és a böngésző is ezt használja) ──
   Pénz: bronz / ezüst / arany, 100-as váltással (a coins oszlop bronzban; csak a játékon belül, az oldal pontjaihoz nem kapcsolódik).
   Minőség (q): 0 = nyersanyag, 1–3 = elkészített tárgy csillagai.
   Ikonok: /assets/game/items/ (Ninja Adventure Asset Pack, CC0; a patkó és a szög saját rajz).
   A „filter” CSS-szűrő: ugyanabból a képből más színű változat (pl. rézérc, szárított kamilla). */

import { GEAR, GEAR_ITEMS, GEAR_RECIPES, MATERIALS, MATERIAL_RECIPES, TIERS, TOOL_IDS } from "./gear-data.js?v=20261210w";
export * from "./gear-data.js?v=20261210w";

export const ITEMS = {
  // ── kovács nyersanyagok
  vaserc:   { name: "Vasérc",   icon: "rock.png", value: 4 },
  rezerc:   { name: "Rézérc",   icon: "rock.png", filter: "sepia(1) saturate(4) hue-rotate(-20deg)", value: 5 },
  szen:     { name: "Szén",     icon: "rock.png", filter: "brightness(.35)", value: 2 },
  fa:       { name: "Fa",       icon: "log.png", value: 3 },
  vasrud:   { name: "Vasrúd",   icon: "bar-iron.png", value: 12 },
  rezrud:   { name: "Rézrúd",   icon: "bar-copper.png", value: 14 },
  // ── kovács termékek
  szog:     { name: "Szög",     icon: "nail.png", value: 3 },
  patko:    { name: "Patkó",    icon: "horseshoe.png", value: 18 },
  kulcs:    { name: "Kulcs",    icon: "key.png", value: 16 },
  kes:      { name: "Kés",      icon: "knife.png", value: 24 },
  vodor:    { name: "Vödör",    icon: "bucket.png", value: 30 },
  kapa:     { name: "Kapa",     icon: "hoe.png", value: 28 },
  aso:      { name: "Ásó",      icon: "shovel.png", value: 30 },
  sarlo:    { name: "Sarló",    icon: "sickle.png", value: 26 },
  balta:    { name: "Balta",    icon: "axe.png", value: 34 },
  kalapacs: { name: "Kalapács", icon: "hammer.png", value: 32 },
  csakany:  { name: "Csákány",  icon: "pickaxe.png", value: 38 },
  kard:     { name: "Kard",     icon: "sword.png", value: 55 },
  pajzs:    { name: "Pajzs",    icon: "shield.png", value: 60 },
  // 12-05: magasabb fokozatú kovácsáru
  acelrud:  { name: "Acélrúd",  icon: "bar-iron.png", filter: "saturate(0) brightness(1.35) contrast(1.2)", value: 45 },
  acelkard: { name: "Acélkard", icon: "sword.png", filter: "saturate(0) brightness(1.3) contrast(1.15)", value: 260 },
  runakard: { name: "Rúnakard", icon: "sword.png", filter: "hue-rotate(200deg) saturate(3) brightness(1.1)", value: 900 },
  vasvert:  { name: "Vasvért",  icon: "shield.png", filter: "saturate(.2) brightness(.95)", value: 220 },
  acelvert: { name: "Acélvért", icon: "shield.png", filter: "saturate(0) brightness(1.35) contrast(1.2)", value: 700 },
  ust:      { name: "Rézüst",   icon: "cauldron.png", filter: "sepia(1) saturate(3) hue-rotate(-25deg)", value: 50 },
  locsolo:  { name: "Locsolókanna", icon: "wateringcan.png", filter: "sepia(1) saturate(3) hue-rotate(-25deg)", value: 42 },
  // ── bájital-alapanyagok
  kamilla:     { name: "Kamilla",     icon: "clover.png", value: 2, gather: true },
  csipkebogyo: { name: "Csipkebogyó", icon: "berry.png", value: 2, gather: true },
  levendula:   { name: "Levendula",   icon: "grass.png", filter: "hue-rotate(160deg) saturate(1.4)", value: 4 },
  csalan:      { name: "Csalán",      icon: "leaf.png", value: 2 },
  mez:         { name: "Méz",         icon: "honey.png", value: 6 },
  forrasviz:   { name: "Forrásvíz",   icon: "pot-water.png", value: 2 },
  uvegcse:     { name: "Üvegcse",     icon: "pot-empty.png", value: 3 },
  // ── feldolgozott alapanyagok
  szaritott_kamilla: { name: "Szárított kamilla", icon: "clover.png", filter: "sepia(.9) saturate(1.6)", value: 6 },
  szaritott_csalan:  { name: "Szárított csalán",  icon: "leaf.png", filter: "sepia(.9) saturate(1.4)", value: 5 },
  orolt_csipke:      { name: "Őrölt csipkebogyó", icon: "berry.png", filter: "brightness(.75) saturate(1.5)", value: 6 },
  levendulaparlat:   { name: "Levendulapárlat",   icon: "pot-water.png", filter: "hue-rotate(60deg) saturate(2)", value: 14 },
  // ── bájitalok
  gyogyital:    { name: "Gyógyital",            icon: "pot-life.png", value: 26 },
  energiaital:  { name: "Energiaital",          icon: "pot-milk.png", filter: "sepia(1) saturate(5) hue-rotate(5deg)", value: 24, energy: 30 },   // 12-05: a tanyai munkákhoz (⚡)
  manaital:     { name: "Manaital",             icon: "pot-water.png", filter: "hue-rotate(15deg) saturate(2.4) brightness(1.1)", value: 28 },   // varázsláshoz (MP)
  // 12-05: erősebb italok — egyre több és ritkább alapanyagból
  eros_gyogyital: { name: "Erős gyógyital",   icon: "pot-life.png", filter: "saturate(1.8) brightness(.9)", value: 90 },
  nagy_gyogyital: { name: "Nagy gyógyital",   icon: "pot-life.png", filter: "hue-rotate(-25deg) saturate(2.4) brightness(.85)", value: 260 },
  eletelixir:     { name: "Életelixír",       icon: "pot-life.png", filter: "hue-rotate(40deg) saturate(3) brightness(1.15)", value: 700 },
  eros_manaital:  { name: "Erős manaital",    icon: "pot-water.png", filter: "hue-rotate(40deg) saturate(3) brightness(.9)", value: 95 },
  manaelixir:     { name: "Manaelixír",       icon: "pot-water.png", filter: "hue-rotate(90deg) saturate(3.2) brightness(1.1)", value: 420 },
  erosito:      { name: "Erősítő főzet",        icon: "pot-life.png", filter: "hue-rotate(100deg)", value: 32 },
  tisztanlatas: { name: "Tisztánlátás főzete",  icon: "pot-water.png", filter: "hue-rotate(200deg) saturate(2)", value: 45 },
  szerencse:    { name: "Szerencsefőzet",       icon: "pot-milk.png", filter: "sepia(1) saturate(6) hue-rotate(30deg)", value: 70, luck: 60 },   // 12-06: egy óra szerencse (lásd LUCK)
  // ── konyha: alapanyagok (Piac)
  liszt:      { name: "Liszt",      icon: "flour.png", filter: "saturate(0) brightness(1.5)", value: 2 },
  tojas:      { name: "Tojás",      icon: "egg.png", filter: "brightness(1.2) saturate(.3)", value: 2 },
  tej:        { name: "Tej",        icon: "pot-milk.png", value: 2 },
  hagyma:     { name: "Hagyma",     icon: "onion.png", value: 1 },
  paprika:    { name: "Paprika",    icon: "pepper.png", value: 2 },
  paradicsom: { name: "Paradicsom", icon: "tomato.png", value: 2 },
  krumpli:    { name: "Krumpli",    icon: "potato.png", filter: "sepia(.8) brightness(.85)", value: 1 },
  hus:        { name: "Marhahús",   icon: "meat.png", value: 6 },
  kolbasz:    { name: "Kolbász",    icon: "sausage.png", value: 5 },
  gomba:      { name: "Gomba",      icon: "mushroom.png", value: 3 },
  alma:       { name: "Alma",       icon: "apple.png", filter: "hue-rotate(-25deg) saturate(1.6)", value: 2 },
  cukor:      { name: "Cukor",      icon: "flour.png", filter: "brightness(1.15) saturate(0)", value: 2 },
  buza:       { name: "Búza",       icon: "leaf.png", filter: "sepia(1) saturate(2.5) brightness(1.1)", value: 1 },
  cukorrepa:  { name: "Cukorrépa",  icon: "potato.png", filter: "sepia(.3) brightness(1.35) saturate(.6)", value: 1 },
  homok:      { name: "Homok",      icon: "rock.png", filter: "sepia(1) saturate(1.4) brightness(1.45)", value: 1 },
  // ── konyha: ételek
  rantotta:     { name: "Rántotta",      icon: "pan.png", value: 9, food: 30 },
  palacsinta:   { name: "Palacsinta",    icon: "pancake.png", value: 12, food: 30 },
  kenyer:       { name: "Kenyér",        icon: "bread.png", value: 10, food: 20 },
  lecso:        { name: "Lecsó",         icon: "bowl.png", filter: "hue-rotate(-20deg) saturate(1.6)", value: 18, food: 45 },
  gombaporkolt: { name: "Gombapörkölt",  icon: "bowl.png", filter: "sepia(.8) saturate(1.3)", value: 20, food: 45 },
  gulyas:       { name: "Gulyásleves",   icon: "bowl.png", filter: "hue-rotate(-30deg) saturate(2.2)", value: 28, food: 60 },
  almaspite:    { name: "Almás pite",    icon: "pie.png", value: 26, food: 60 },
  // ── asztalos
  deszka:     { name: "Deszka",       icon: "plank.png", value: 4 },
  szek:       { name: "Szék",         icon: "f-chair.png", value: 22 },
  zsamoly:    { name: "Zsámoly",      icon: "f-stool.png", value: 16 },
  asztal:     { name: "Asztal",       icon: "f-table.png", value: 34 },
  hosszuasztal:{ name: "Hosszú asztal", icon: "f-longtable.png", value: 52 },
  lada:       { name: "Láda",         icon: "f-chest.png", value: 30 },
  polc:       { name: "Polc",         icon: "f-shelf.png", value: 38 },
  konyvespolc:{ name: "Könyvespolc",  icon: "f-bookshelf.png", value: 48 },
  szekreny:   { name: "Szekrény",     icon: "f-cabinet.png", value: 44 },
  komod:      { name: "Komód",        icon: "f-dresser.png", value: 58 },
  viragtarto: { name: "Virágtartó",   icon: "f-plant.png", value: 14 },
  szonyeg:    { name: "Szőnyeg",      icon: "f-rug.png", value: 12 },
  // ── titkos bolt és a fenevad-vadászat
  fenevadkoponya: { name: "Holdfény-fenevad koponyája", icon: "skull.png", filter: "sepia(.4) hue-rotate(60deg)", value: 400, trophy: true },
  rubin:      { name: "Sárkányvér-rubin",  icon: "gem-red.png", value: 300 },
  ametiszt:   { name: "Árnyék-ametiszt",   icon: "gem-purple.png", value: 260 },
  tuztekercs: { name: "Tűztekercs",        icon: "scroll-fire.png", value: 180 },
  erositoko:  { name: "Erősítőkő",         icon: "rock.png", filter: "hue-rotate(190deg) saturate(3) brightness(1.35)", value: 60 },
  kosar:      { name: "Fonott kosár",      icon: "bag.png", filter: "sepia(1) saturate(1.6) brightness(.95)", value: 10 },
  gazdaero:   { name: "Gazdaerő-főzet",    icon: "pot-milk.png", filter: "hue-rotate(70deg) saturate(2.2)", value: 30, energy: 20 },
  visszateres: { name: "Visszatérés-tekercs", icon: "scroll.png", filter: "hue-rotate(180deg) saturate(1.6)", value: 40, recall: true },
  aranykehely:{ name: "Aranykehely",       icon: "cup-gold.png", value: 500 },
  szobor:     { name: "Rejtélyes szobor",  icon: "f-statue.png", value: 650 },
};

/* Receptek. station: hol készül (a szoba azonosítója); stages: a mini-játékok sorrendje;
   mix: keveréskor a célarány (az összetevők sorrendjében); lvl: szükséges szakmai szint; xp: tapasztalat. */
export const RECIPES = {
  // ── Kovácsműhely
  vasrud:   { station: "kovacsmuhely", in: { vaserc: 2, szen: 1 }, out: 1, stages: ["heat"], lvl: 1, xp: 4, title: "Vas olvasztása" },
  rezrud:   { station: "kovacsmuhely", in: { rezerc: 2, szen: 1 }, out: 1, stages: ["heat"], lvl: 1, xp: 4, title: "Réz olvasztása" },
  szog:     { station: "kovacsmuhely", in: { vasrud: 1 }, out: 8, stages: ["heat", "hammer"], lvl: 1, xp: 6 },
  patko:    { station: "kovacsmuhely", in: { vasrud: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 1, xp: 8 },
  kulcs:    { station: "kovacsmuhely", in: { vasrud: 1 }, out: 1, stages: ["heat", "hammer"], lvl: 1, xp: 7 },
  kes:      { station: "kovacsmuhely", in: { vasrud: 1, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 2, xp: 10 },
  vodor:    { station: "kovacsmuhely", in: { vasrud: 2 }, out: 1, stages: ["heat", "hammer", "hammer"], lvl: 2, xp: 12 },
  kapa:     { station: "kovacsmuhely", in: { vasrud: 1, fa: 2 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 2, xp: 11 },
  sarlo:    { station: "kovacsmuhely", in: { vasrud: 1, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 2, xp: 11 },
  aso:      { station: "kovacsmuhely", in: { vasrud: 2, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 3, xp: 13 },
  kalapacs: { station: "kovacsmuhely", in: { vasrud: 2, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 3, xp: 14 },
  balta:    { station: "kovacsmuhely", in: { vasrud: 2, fa: 1 }, out: 1, stages: ["heat", "hammer", "quench"], lvl: 3, xp: 14 },
  ust:      { station: "kovacsmuhely", in: { rezrud: 3 }, out: 1, stages: ["heat", "hammer", "hammer"], lvl: 3, xp: 16 },
  locsolo:  { station: "kovacsmuhely", in: { rezrud: 2, vasrud: 1 }, out: 1, stages: ["heat", "hammer", "hammer"], lvl: 3, xp: 15 },
  csakany:  { station: "kovacsmuhely", in: { vasrud: 3, fa: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "quench"], lvl: 4, xp: 18 },
  kard:     { station: "kovacsmuhely", in: { vasrud: 4, fa: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "quench"], lvl: 5, xp: 24 },
  pajzs:    { station: "kovacsmuhely", in: { vasrud: 3, fa: 2, rezrud: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "quench"], lvl: 5, xp: 26 },
  // 12-05: hosszú lánc: érc → rúd → acél → fegyver/vért (a legjobbakhoz Erősítőkő és ritka kő is kell)
  acelrud:  { station: "kovacsmuhely", in: { vasrud: 2, szen: 2, rezrud: 1 }, out: 1, stages: ["heat", "hammer"], lvl: 5, xp: 14, title: "Acél edzése" },
  vasvert:  { station: "kovacsmuhely", in: { vasrud: 6, rezrud: 2, fa: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "hammer", "quench"], lvl: 6, xp: 34 },
  acelkard: { station: "kovacsmuhely", in: { acelrud: 4, rezrud: 1, deszka: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "hammer", "quench"], lvl: 7, xp: 45 },
  acelvert: { station: "kovacsmuhely", in: { acelrud: 6, rezrud: 2, erositoko: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "hammer", "quench"], lvl: 9, xp: 70 },
  runakard: { station: "kovacsmuhely", in: { acelrud: 6, erositoko: 2, ametiszt: 1, deszka: 1 }, out: 1, stages: ["heat", "hammer", "hammer", "hammer", "hammer", "quench"], lvl: 10, xp: 100 },
  // ── Bájitalbolt: feldolgozás
  // ── Tanya (Gazdálkodás, 12-05): a piac alapanyagai
  liszt:     { station: "tanya", in: { buza: 3 }, out: 3, stages: ["grind"], lvl: 1, xp: 4, title: "Búza őrlése" },
  cukor:     { station: "tanya", in: { cukorrepa: 3 }, out: 2, stages: ["chop", "dry"], lvl: 2, xp: 5, title: "Cukor főzése répából" },
  hus:       { station: "tanya", in: { buza: 4, forrasviz: 2 }, out: 2, stages: ["chop"], lvl: 3, xp: 8, title: "Marha hizlalása és bontása" },
  kolbasz:   { station: "konyha", in: { hus: 2, paprika: 1 }, out: 3, stages: ["chop", "knead"], lvl: 2, xp: 6, title: "Kolbásztöltés" },
  uvegcse:   { station: "kovacsmuhely", in: { homok: 2, szen: 1 }, out: 3, stages: ["heat"], lvl: 1, xp: 3, title: "Üvegfúvás" },
  szaritott_kamilla: { station: "bajitalbolt", in: { kamilla: 3 }, out: 1, stages: ["dry"], lvl: 1, xp: 3, title: "Kamilla szárítása" },
  szaritott_csalan:  { station: "bajitalbolt", in: { csalan: 3 }, out: 1, stages: ["dry"], lvl: 1, xp: 3, title: "Csalán szárítása" },
  orolt_csipke:      { station: "bajitalbolt", in: { csipkebogyo: 3 }, out: 1, stages: ["grind"], lvl: 1, xp: 3, title: "Csipkebogyó őrlése" },
  levendulaparlat:   { station: "bajitalbolt", in: { levendula: 3, forrasviz: 1 }, out: 1, stages: ["distill"], lvl: 2, xp: 7, title: "Levendula lepárlása" },
  // ── Bájitalbolt: főzetek (keverés célaránnyal)
  gyogyital:    { station: "bajitalbolt", in: { szaritott_kamilla: 2, forrasviz: 1, uvegcse: 1 }, out: 1, stages: ["mix"],
                  mix: { szaritott_kamilla: 2, forrasviz: 1 }, lvl: 1, xp: 8 },
  manaital:     { station: "bajitalbolt", in: { orolt_csipke: 2, mez: 1, uvegcse: 1 }, out: 1, stages: ["mix"],
                  mix: { orolt_csipke: 3, mez: 1 }, lvl: 2, xp: 9 },
  // 12-05: erősebb italok — egyre hosszabb lánc (a gyengébb italból + párlatból + ritka kőből)
  eros_gyogyital: { station: "bajitalbolt", in: { gyogyital: 2, levendulaparlat: 1, mez: 2, uvegcse: 1 }, out: 1, stages: ["distill", "mix"],
                    mix: { levendulaparlat: 1, mez: 2 }, lvl: 4, xp: 18 },
  nagy_gyogyital: { station: "bajitalbolt", in: { eros_gyogyital: 2, levendulaparlat: 2, orolt_csipke: 3, mez: 3, uvegcse: 1 }, out: 1, stages: ["distill", "mix", "mix"],
                    mix: { levendulaparlat: 2, orolt_csipke: 3, mez: 3 }, lvl: 7, xp: 40 },
  eletelixir:     { station: "bajitalbolt", in: { nagy_gyogyital: 2, erositoko: 1, levendulaparlat: 3, mez: 4, uvegcse: 1 }, out: 1, stages: ["distill", "distill", "mix", "mix"],
                    mix: { levendulaparlat: 3, mez: 4 }, lvl: 10, xp: 80 },
  eros_manaital:  { station: "bajitalbolt", in: { manaital: 2, levendulaparlat: 1, orolt_csipke: 2, uvegcse: 1 }, out: 1, stages: ["distill", "mix"],
                    mix: { levendulaparlat: 1, orolt_csipke: 2 }, lvl: 5, xp: 22 },
  manaelixir:     { station: "bajitalbolt", in: { eros_manaital: 2, ametiszt: 1, levendulaparlat: 2, mez: 2, uvegcse: 1 }, out: 1, stages: ["distill", "distill", "mix"],
                    mix: { levendulaparlat: 2, mez: 2 }, lvl: 9, xp: 60 },
  energiaital:  { station: "bajitalbolt", in: { szaritott_kamilla: 1, mez: 1, forrasviz: 1, uvegcse: 1 }, out: 1, stages: ["mix"],
                  mix: { szaritott_kamilla: 1, mez: 1, forrasviz: 2 }, lvl: 2, xp: 8 },
  erosito:      { station: "bajitalbolt", in: { szaritott_csalan: 2, orolt_csipke: 1, forrasviz: 1, uvegcse: 1 }, out: 1, stages: ["grind", "mix"],
                  mix: { szaritott_csalan: 2, orolt_csipke: 1, forrasviz: 2 }, lvl: 2, xp: 11 },
  tisztanlatas: { station: "bajitalbolt", in: { levendulaparlat: 1, szaritott_kamilla: 1, uvegcse: 1 }, out: 1, stages: ["mix", "distill"],
                  mix: { levendulaparlat: 3, szaritott_kamilla: 2 }, lvl: 3, xp: 15 },
  szerencse:    { station: "bajitalbolt", in: { levendulaparlat: 1, orolt_csipke: 1, mez: 1, uvegcse: 1 }, out: 1, stages: ["grind", "mix", "distill"],
                  mix: { levendulaparlat: 2, orolt_csipke: 1, mez: 1 }, lvl: 4, xp: 22 },
};

/* ── Konyha (a saját házad tűzhelye) ── */
Object.assign(RECIPES, {
  rantotta:     { station: "konyha", in: { tojas: 2, hagyma: 1 }, out: 1, stages: ["chop", "fry"], lvl: 1, xp: 5 },
  palacsinta:   { station: "konyha", in: { liszt: 1, tojas: 1, tej: 1 }, out: 2, stages: ["mix", "fry"], mix: { liszt: 2, tej: 2, tojas: 1 }, lvl: 1, xp: 6 },
  kenyer:       { station: "konyha", in: { liszt: 3 }, out: 1, stages: ["knead", "bake"], lvl: 1, xp: 5 },
  lecso:        { station: "konyha", in: { paprika: 2, paradicsom: 2, hagyma: 1, kolbasz: 1 }, out: 1, stages: ["chop", "chop", "fry"], lvl: 2, xp: 9 },
  gombaporkolt: { station: "konyha", in: { gomba: 3, hagyma: 1, paprika: 1 }, out: 1, stages: ["chop", "cook"], lvl: 2, xp: 9 },
  gulyas:       { station: "konyha", in: { hus: 2, krumpli: 2, hagyma: 1, paprika: 1 }, out: 1, stages: ["chop", "chop", "cook", "mix"],
                  mix: { hus: 2, krumpli: 2, paprika: 1 }, lvl: 3, xp: 14 },
  almaspite:    { station: "konyha", in: { alma: 2, liszt: 2, cukor: 1, tojas: 1 }, out: 1, stages: ["chop", "mix", "bake"],
                  mix: { liszt: 3, alma: 2, cukor: 1 }, lvl: 3, xp: 14 },
  // ── Asztalosműhely
  deszka:       { station: "asztalos", in: { fa: 2 }, out: 3, stages: ["saw"], lvl: 1, xp: 3, title: "Deszka fűrészelése" },
  zsamoly:      { station: "asztalos", in: { deszka: 2, szog: 4 }, out: 1, stages: ["saw", "sand"], lvl: 1, xp: 6 },
  szonyeg:      { station: "asztalos", in: { csalan: 4 }, out: 1, stages: ["knead"], lvl: 1, xp: 5, title: "Szőnyeg szövése" },
  viragtarto:   { station: "asztalos", in: { deszka: 1, kamilla: 2 }, out: 1, stages: ["saw", "sand"], lvl: 1, xp: 5 },
  szek:         { station: "asztalos", in: { deszka: 3, szog: 8 }, out: 1, stages: ["saw", "plane", "sand"], lvl: 2, xp: 9 },
  asztal:       { station: "asztalos", in: { deszka: 4, szog: 8 }, out: 1, stages: ["saw", "plane", "sand"], lvl: 2, xp: 11 },
  kosar:        { station: "asztalos", in: { fa: 2 }, out: 1, stages: ["saw", "sand"], lvl: 1, xp: 5, title: "Kosárfonás" },
  lada:         { station: "asztalos", in: { deszka: 4, szog: 8, kulcs: 1 }, out: 1, stages: ["saw", "plane", "sand"], lvl: 2, xp: 11 },
  polc:         { station: "asztalos", in: { deszka: 5, szog: 8 }, out: 1, stages: ["saw", "saw", "plane", "sand"], lvl: 3, xp: 13 },
  szekreny:     { station: "asztalos", in: { deszka: 6, szog: 16, kulcs: 1 }, out: 1, stages: ["saw", "saw", "plane", "sand"], lvl: 3, xp: 15 },
  hosszuasztal: { station: "asztalos", in: { deszka: 7, szog: 16 }, out: 1, stages: ["saw", "saw", "plane", "sand"], lvl: 4, xp: 17 },
  konyvespolc:  { station: "asztalos", in: { deszka: 7, szog: 16 }, out: 1, stages: ["saw", "saw", "plane", "sand"], lvl: 4, xp: 18 },
  komod:        { station: "asztalos", in: { deszka: 8, szog: 16, kulcs: 2 }, out: 1, stages: ["saw", "saw", "plane", "plane", "sand"], lvl: 5, xp: 22 },
});

/* 12-05: sok lett az alapanyag → minden recept ~30%-kal több hozzávalót kér (1-ből 1 marad, 2 → 3, 3 → 4, 4 → 5, 8 → 10…) */
for (const r of Object.values(RECIPES)) for (const k of Object.keys(r.in)) r.in[k] = Math.max(r.in[k], Math.round(r.in[k] * 1.3));

/* 12-06: felszerelés (gear-data.js): kasztfegyverek, páncélok, ékszerek, szakmai ruha és eszközök, új alapanyagok */
Object.assign(ITEMS, MATERIALS, GEAR_ITEMS);
Object.assign(RECIPES, MATERIAL_RECIPES, GEAR_RECIPES);
RECIPES.acelkard.lvl = 9;                                     // II. fokozat
Object.assign(RECIPES.runakard, { lvl: 15, in: { ...RECIPES.runakard.in, lelekkristaly: 1 } });   // III. fokozat
RECIPES.acelvert.lvl = 10;
/* a túl könnyű recept egyre kevesebb tapasztalatot ad (ne lehessen olcsó dolgok gyártásával egy nap alatt a csúcsra jutni):
   ha a szinted 4-gyel a recepté fölött van, szintenként −15%, legalább 10% */
export const xpFalloff = (L, rlvl) => Math.max(0.1, 1 - 0.15 * Math.max(0, L - (rlvl || 1) - 4));

/* ── 12-06: egyórás erősítő ételek, három lépcsőben (alap étel → összerakott tál → lakoma) ──
   buff.kind: "combat" (támadás és védelem +%) vagy "life" (szakmai tapasztalat +%, és pts: + pont minden mini-játékra).
   A csillag erősíti: csillagonként +15%. Egyszerre egy harci és egy szakmai erősítés lehet rajtad (az újabb felülírja). */
export const BUFF_MINUTES = 60;
Object.assign(ITEMS, {
  husgombocs:   { name: "Húsgombóc",          icon: "bowl.png", filter: "sepia(1) saturate(1.4) brightness(.95)", value: 16, food: 30 },
  mezeskalacs:  { name: "Mézeskalács",        icon: "bread.png", filter: "sepia(1) saturate(2.2) hue-rotate(-15deg) brightness(.9)", value: 12, food: 25 },
  vadasztal:    { name: "Vadásztál",          icon: "pan.png", filter: "sepia(.7) saturate(1.8) hue-rotate(-10deg)", value: 110, food: 60, buff: { kind: "combat", pct: 10 } },
  uzsonnakosar: { name: "Uzsonnakosár",       icon: "bag.png", filter: "sepia(1) saturate(2) hue-rotate(-15deg)", value: 105, food: 60, buff: { kind: "life", pct: 15, pts: 0 } },
  hoslakoma:    { name: "Hősök lakomája",     icon: "meat.png", filter: "saturate(1.8) hue-rotate(-12deg) brightness(1.05)", value: 320, food: 90, buff: { kind: "combat", pct: 20 } },
  mesterlakoma: { name: "Mesterek lakomája",  icon: "pie.png", filter: "hue-rotate(190deg) saturate(1.8)", value: 300, food: 90, buff: { kind: "life", pct: 30, pts: 5 } },
});
Object.assign(RECIPES, {
  // 1. lépcső: alap ételek pár hozzávalóból (a gulyás, a kenyér, a lecsó, az almás pite és a palacsinta is ilyen)
  husgombocs:   { station: "konyha", in: { hus: 3, hagyma: 1, tojas: 1, liszt: 1 }, out: 2, stages: ["chop", "mix", "cook"], mix: { hus: 3, liszt: 1, tojas: 1 }, lvl: 3, xp: 12 },
  mezeskalacs:  { station: "konyha", in: { liszt: 3, mez: 2, tojas: 1 }, out: 2, stages: ["knead", "bake"], lvl: 2, xp: 9 },
  // 2. lépcső: az alap ételekből összerakott tál — kisebb erősítés
  vadasztal:    { station: "konyha", in: { gulyas: 1, husgombocs: 2, kenyer: 1, lecso: 1 }, out: 1, stages: ["chop", "cook", "mix"], mix: { gulyas: 1, husgombocs: 2, lecso: 1 }, lvl: 5, xp: 28 },
  uzsonnakosar: { station: "konyha", in: { almaspite: 1, mezeskalacs: 2, palacsinta: 2 }, out: 1, stages: ["mix", "bake", "mix"], mix: { almaspite: 1, mezeskalacs: 2, palacsinta: 2 }, lvl: 5, xp: 28 },
  // 3. lépcső: a lakoma — erős, egyórás erősítés
  hoslakoma:    { station: "konyha", in: { vadasztal: 2, gulyas: 1, erosito: 1, mez: 2 }, out: 1, stages: ["chop", "cook", "bake", "mix"], mix: { vadasztal: 2, gulyas: 1, mez: 2 }, lvl: 7, xp: 55 },
  mesterlakoma: { station: "konyha", in: { uzsonnakosar: 2, gombaporkolt: 1, tisztanlatas: 1, tej: 2 }, out: 1, stages: ["mix", "cook", "bake", "mix"], mix: { uzsonnakosar: 2, gombaporkolt: 1, tej: 2 }, lvl: 7, xp: 55 },
});
/* 12-06 (b): a lakomák a töltődést is gyorsítják — Hősök lakomája: mana +50%, Mesterek lakomája: energia +50% (csillagonként +15%) */
ITEMS.hoslakoma.buff.mpRegen = 50;
/* ── 12-06 (c): a kazamata kincsei a konyhának és az alkímiának — csak a szörnyektől szerezhetők (a mélyebb szinteken jobb csillagúak).
   A lakomákhoz a 2. szintről (vagy mélyebbről) kell hozni, így a szakmázók a kalandozóktól kérik (Kérések fala). ── */
Object.assign(ITEMS, {
  kigyohus:      { name: "Kígyóhús",       icon: "meat.png", filter: "hue-rotate(60deg) saturate(1.3)", value: 8 },
  deneverszarny: { name: "Denevérszárny",  icon: "meat.png", filter: "saturate(.3) brightness(.7)", value: 7 },
  langmag:       { name: "Lángmag",        icon: "pepper.png", filter: "hue-rotate(15deg) saturate(2.5) brightness(1.2)", value: 14 },
  kisertetfeny:  { name: "Kísértetfény",   icon: "pot-empty.png", filter: "hue-rotate(160deg) saturate(3) brightness(1.4)", value: 18 },
  csontvelo:     { name: "Csontvelő",      icon: "meat.png", filter: "saturate(0) brightness(1.5)", value: 16 },
  oriascomb:     { name: "Küklopszcomb",   icon: "meat.png", filter: "saturate(1.6) brightness(.8)", value: 24 },
});
export const DUNGEON_DROPS = {
  kigyohus:      { from: ["kigyo", "kiralykigyo", "kigyoanya", "oriasbeka"], ch: 0.4, floor: 1 },
  deneverszarny: { from: ["denever", "verszivo", "denevervezer", "tengu"], ch: 0.35, floor: 1 },
  langmag:       { from: ["lang", "liderckiraly", "langur"], ch: 0.3, floor: 2 },
  kisertetfeny:  { from: ["kisertet", "kisertetur", "oriasszellem"], ch: 0.25, floor: 2 },
  csontvelo:     { from: ["csontvaz", "csontlovag", "csontkiraly", "csonthadur"], ch: 0.35, floor: 3 },
  oriascomb:     { from: ["kuklopsz", "pokolkuklopsz", "demonkuklopsz"], ch: 0.45, floor: 4 },
};
/* ── 12-07: a Nagy vadon és a barlangja — alapanyagok és két új étel ── */
Object.assign(ITEMS, {
  fanedv:      { name: "Fanedv",            icon: "honey.png", filter: "hue-rotate(-25deg) saturate(.8) brightness(1.15)", value: 4, desc: "Nedvdús juharfából csapolt sűrű nedv. Később valamihez nagyon kelleni fog…" },
  farkashus:   { name: "Farkashús",         icon: "meat.png", filter: "saturate(.7) brightness(.85)", value: 7 },
  gyikhus:     { name: "Barlangi gyíkhús",  icon: "meat.png", filter: "hue-rotate(95deg) saturate(1.4)", value: 10 },
  denevercomb: { name: "Denevércomb",       icon: "meat.png", filter: "hue-rotate(250deg) saturate(.8) brightness(.8)", value: 9 },
  vadvirag:    { name: "Vadvirág",          icon: "clover.png", filter: "hue-rotate(250deg) saturate(2.2) brightness(1.1)", value: 2, desc: "Színes vadvirágcsokor a vadon rétjeiről. A Bájitalos és a Szabó (festéknek) is szívesen látja majd." },
  fenygomba:   { name: "Világító gomba",    icon: "mushroom.png", filter: "hue-rotate(160deg) saturate(2) brightness(1.4)", value: 25, desc: "Halványan dereng a sötétben. Ritka — a Nagy vadon öreg fáinak tövében terem, néha egy törpe is cserél érte." },
  terkepdarab: { name: "Térképdarab",       icon: "paper.png", filter: "sepia(.8)", value: 15, desc: "Egy régi térkép szakadt darabja. Ha egyszer összegyűlik mind, talán elvezet valahová…" },
  toll:        { name: "Madártoll",         icon: "leaf.png", filter: "saturate(0) brightness(1.6)", value: 3, desc: "Puha, színes toll egy lehullott fészekből." },
  regi_kalap:  { name: "Régi tollas kalap", icon: "h-hatdouli.png", filter: "sepia(.6)", value: 30, desc: "Valaki elhagyta az erdőben. Kicsit kopott, de még mindig elegáns." },
  szarvasagancs: { name: "A fehér szarvas agancsa", icon: "horseshoe.png", filter: "saturate(0) brightness(1.9)", value: 0, trophy: true, desc: "Legendás emlék: a Nagy vadon szelleme, a fehér szarvas hagyta neked egy titkos tisztáson." },
  ezeres_mag:  { name: "Ezeréves mag",       icon: "berry.png", filter: "hue-rotate(80deg) saturate(2) brightness(1.3)", value: 0, trophy: true, desc: "Az ezeréves fa magja. Egyszer talán kikel egy különleges kertben…" },
  // 12-07: egyszeri kalandok emlékei és ritka kincsei
  aranydio:    { name: "Aranydió",            icon: "berry.png", filter: "sepia(1) saturate(4) hue-rotate(5deg) brightness(1.3)", value: 60, desc: "Egy aranyszínű mókus rejtette el. Fényes, kemény — és senki sem tudja, honnan van." },
  holdvirag:   { name: "Holdvirág",           icon: "clover.png", filter: "hue-rotate(190deg) saturate(.6) brightness(1.6)", value: 20, desc: "Csak holdfénynél nyílik a vadon rétjein. Egy öregember nagyon keresi…" },
  rozsdas_naplo: { name: "Rozsdás napló",     icon: "book-light.png", filter: "sepia(1) brightness(.8)", value: 0, desc: "Egy rég elfeledett lovag naplója. Az utolsó oldalon: „Ha valaki megtalálja, mondja meg nekik, hogy hazafelé tartottam.”" },
  csillagpor:  { name: "Csillagpor",          icon: "gem-yellow.png", filter: "brightness(1.6) saturate(.6)", value: 50, desc: "Egy hullócsillag pora. Az alkimisták aranyáron veszik." },
  koszonolevel:  { name: "Köszönőlevél",      icon: "paper.png", value: 0, trophy: true, desc: "Egy favágó-tanonc köszöni, hogy hazakísérted. „Sosem felejtem el!”" },
  idotlen_virag: { name: "Időtlen virág",     icon: "clover.png", filter: "hue-rotate(300deg) saturate(2.4) brightness(1.3)", value: 0, trophy: true, desc: "Ott nyílt, ahol egy pillanatra megállt az idő. Sosem hervad el." },
  fekete_szobor: { name: "Fekete szarvas szobrocska", icon: "horseshoe.png", filter: "brightness(.35)", value: 0, trophy: true, desc: "Az éjszaka őrzőjének emléke." },
  palackposta:   { name: "Palackposta",       icon: "pot-empty.png", filter: "sepia(.5)", value: 0, trophy: true, desc: "Százéves üzenet egy palackban: „Aki ezt olvassa: a vadon emlékszik ránk.”" },
  csillagdarab:  { name: "Hullócsillag-darab", icon: "gem-yellow.png", filter: "brightness(1.9) saturate(.3)", value: 0, trophy: true, desc: "Pontosan melletted ért földet. Még mindig meleg." },
  pillango_bross:{ name: "Pillangószárny-bross", icon: "j-braceletpurple.png", value: 0, trophy: true, desc: "Egy ritka pillangó a válladra szállt, és ezt hagyta emlékül." },
  apro_konyv:    { name: "Apró könyv",         icon: "book-plant.png", value: 0, trophy: true, desc: "Egy fa belsejében rejtőző, aprócska könyvtárból." },
  regi_korona:   { name: "Régi korona",        icon: "cup-gold.png", value: 0, trophy: true, desc: "Egy szellem ajándéka — valaha egy elfeledett királyé volt." },
  lovag_gyuru:   { name: "Lovagi pecsétgyűrű", icon: "j-braceletgold.png", value: 0, trophy: true, desc: "Az elfeledett lovag gyűrűje. Végre hazatért." },
  farkaspecsenye: { name: "Farkaspecsenye",  icon: "pan.png", filter: "sepia(.5) saturate(1.4) hue-rotate(-20deg)", value: 40, food: 45 },
  barlangi_porkolt: { name: "Barlangi pörkölt", icon: "bowl.png", filter: "hue-rotate(60deg) saturate(1.6)", value: 60, food: 60, buff: { kind: "combat", pct: 6 } },
});
Object.assign(RECIPES, {
  farkaspecsenye:   { station: "konyha", in: { farkashus: 2, hagyma: 1, krumpli: 2 }, out: 1, stages: ["chop", "cook"], lvl: 3, xp: 14 },
  barlangi_porkolt: { station: "konyha", in: { gyikhus: 2, denevercomb: 1, hagyma: 2, paprika: 1 }, out: 1, stages: ["chop", "cook", "mix"], mix: { gyikhus: 2, hagyma: 2, paprika: 1 }, lvl: 5, xp: 26 },
});
/* a Nagy vadon gyűjtőhelyei (a térképen elszórva, játékosonként külön visszanövési idővel, mini-játékkal; energia nem kell — oda kell sétálni) */
export const WILD_NODES = {
  vas:     { name: "Vasér",          item: "vaserc", stage: "mine", tool: "csakany", need: true, skill: "smith", cd: 60, n: 10, gem: true },
  rez:     { name: "Rézér",          item: "rezerc", stage: "mine", tool: "csakany", need: true, skill: "smith", cd: 60, n: 10, gem: true },
  szen:    { name: "Szénér",         item: "szen",   stage: "mine", tool: "csakany", need: true, skill: "smith", cd: 60, n: 9 },
  fa:      { name: "Kivágható fa",   item: "fa",     stage: "chopwood", tool: "balta", skill: "wood", cd: 30, n: 60 },
  nedv:    { name: "Nedvdús juhar",  item: "fanedv", stage: "draw", tool: "kes", skill: "wood", cd: 40, n: 26 },
  kamilla: { name: "Vadkamilla",     item: "kamilla", stage: "pick", tool: "kosar", skill: "alch", cd: 30, n: 24 },
  csipke:  { name: "Csipkebokor",    item: "csipkebogyo", stage: "pick", tool: "kosar", skill: "alch", cd: 30, n: 20 },
  levendula: { name: "Vadlevendula", item: "levendula", stage: "reap", tool: "sarlo", skill: "alch", cd: 35, n: 16 },
  csalan:  { name: "Csalános",       item: "csalan", stage: "reap", tool: "sarlo", skill: "alch", cd: 30, n: 16 },
  gomba:   { name: "Erdei gomba",    item: "gomba",  stage: "pick", tool: "kes", skill: "cook", cd: 35, n: 26 },
  farkas:  { name: "Farkasfalka nyoma", item: "farkashus", stages: ["sneak", "strike"], skill: "farm", cd: 1, n: 7,   /* 12-07: a farkas levadászva mindenkinél eltűnik 5–10 percre (szerver: WOLF_GONE) */ pack: [3, 4], bonus: { bor: 0.7 } }   // n falka, falkánként 3–4 farkas,
};
Object.assign(RECIPES.vadasztal.in, { kigyohus: 2 });
Object.assign(RECIPES.hoslakoma.in, { langmag: 2, deneverszarny: 2 });
Object.assign(RECIPES.mesterlakoma.in, { langmag: 1, kisertetfeny: 1 });
Object.assign(RECIPES.nagy_gyogyital.in, { kisertetfeny: 1 });
Object.assign(RECIPES.eletelixir.in, { kisertetfeny: 2, csontvelo: 1 });
Object.assign(RECIPES.manaelixir.in, { kisertetfeny: 2 });
Object.assign(RECIPES.eros_manaital.in, { langmag: 1 });
/* 12-06 (e): a túltermelt alapanyagokból sokkal több kell (a játékosoknál 3000 kamilla, 1300 csipkebogyó, 1200 levendula volt) */
Object.assign(RECIPES.szaritott_kamilla.in, { kamilla: 10 });
Object.assign(RECIPES.orolt_csipke.in, { csipkebogyo: 9 });
Object.assign(RECIPES.levendulaparlat.in, { levendula: 8 });
Object.assign(RECIPES.viragtarto.in, { kamilla: 8 });
Object.assign(RECIPES.liszt.in, { buza: 8 });
Object.assign(RECIPES.hus.in, { buza: 10 });
Object.assign(RECIPES.szaritott_csalan.in, { csalan: 6 });
Object.assign(RECIPES.vaszon.in, { csalan: 6 });
ITEMS.mesterlakoma.buff.eregen = 50;
export const buffOf = (item, q) => { const b = ITEMS[item]?.buff; if (!b) return null; const m = 1 + 0.15 * Math.max(0, (q || 1) - 1);
  return { kind: b.kind, pct: Math.round(b.pct * m), pts: b.pts ? Math.round(b.pts * m) : 0,
           ...(b.mpRegen ? { mpRegen: Math.round(b.mpRegen * m) } : {}), ...(b.eregen ? { eregen: Math.round(b.eregen * m) } : {}) }; };
/* 12-06 (b): az alap ételek is adnak egy kicsike, félórás bónuszt („kis falat”) — egyszerre egy, a lakomák mellé is.
   hp/atk/def/mag: %, spd: +, hpRegen/eregen: % gyorsabb töltődés, xp: % szakmai tapasztalat, pts: + pont a mini-játékokra */
export const SNACK_MINUTES = 30;
export const SNACKS = {
  rantotta:     { spd: 1 },
  palacsinta:   { eregen: 10 },
  kenyer:       { hpRegen: 25 },
  lecso:        { def: 4 },
  gombaporkolt: { mag: 4 },
  gulyas:       { atk: 4 },
  almaspite:    { xp: 5 },
  husgombocs:   { hp: 4 },
  mezeskalacs:  { pts: 1 },
};
export const snackOf = (item, q) => { const e = SNACKS[item]; if (!e) return null; const m = 1 + 0.15 * Math.max(0, (q || 1) - 1);
  return Object.fromEntries(Object.entries(e).map(([k, v]) => [k, Math.max(1, Math.round(v * m))])); };
export const SNACK_TEXT = { spd: v => `+${v} gyorsaság`, eregen: v => `${v}%-kal gyorsabban töltődő energia`, hpRegen: v => `${v}%-kal gyorsabban töltődő életerő`,
  def: v => `+${v}% védelem`, mag: v => `+${v}% varázserő`, atk: v => `+${v}% támadás`, xp: v => `+${v}% szakmai tapasztalat`, hp: v => `+${v}% életerő`,
  pts: v => `+${v} pont minden mini-játékra`, mpRegen: v => `${v}%-kal gyorsabban töltődő mana` };

/* Szakmák: melyik munkahely melyik szakma (tapasztalat, szint, segéd) */
export const SKILLS = {
  smith: { name: "Kovácsolás", icon: "⚒️", station: "kovacsmuhely" },
  alch:  { name: "Alkímia",    icon: "⚗️", station: "bajitalbolt" },
  cook:  { name: "Főzés",      icon: "🍳", station: "konyha" },
  wood:  { name: "Asztalosság",icon: "🪚", station: "asztalos" },
  farm:  { name: "Gazdálkodás",icon: "🌾", station: "tanya" },
  jewel: { name: "Ékszerészet", icon: "💎", station: "ekszeresz" },   // 12-06
  tailor:{ name: "Szabóság",    icon: "🧵", station: "szabo" },       // 12-06: bőrpáncél, talár, szakmai ruha, vászon
};
const STATION_SKILL = { kovacsmuhely: "smith", bajitalbolt: "alch", konyha: "cook", asztalos: "wood", tanya: "farm", ekszeresz: "jewel", szabo: "tailor" };

/* Bútorok: a saját házban elhelyezhetők (kép a TilesetElement.png-ben, méret mezőben) */
export const FURNITURE = {
  szek: { s: [0, 144, 16, 16] }, zsamoly: { s: [80, 112, 16, 16] }, asztal: { s: [48, 144, 16, 16] },
  hosszuasztal: { s: [32, 160, 48, 16] }, lada: { s: [16, 144, 16, 16] }, polc: { s: [160, 112, 32, 32] },
  konyvespolc: { s: [128, 112, 32, 32] }, szekreny: { s: [16, 112, 16, 32] }, komod: { s: [96, 112, 32, 32] },
  viragtarto: { s: [0, 112, 16, 32] }, szonyeg: { s: [96, 160, 16, 16], walk: true },
  // ritkaságok a titkos boltból (más képforrásból: „h” = TilesetHouse, img = tárgyikon)
  szobor: { s: [48, 240, 32, 32], src: "h" },
  aranykehely: { s: [0, 0, 16, 16], img: "items/cup-gold.png", draw: [24, 24] },       // 1 mezőt foglal, a 24 px-es ikont rajzoljuk bele
  fenevadkoponya: { s: [0, 0, 16, 16], img: "items/skull.png", draw: [24, 24] },
};

/* Bérelhető bolt típusai: mit lehet benne árulni (és a vevők mit keresnek) */
export const SHOP_TYPES = {
  kovacsaru: { name: "Kovácsáru",   skill: "smith" },
  bajital:   { name: "Bájitalbolt", skill: "alch" },
  etkezde:   { name: "Étkezde",     skill: "cook" },
  butor:     { name: "Bútorbolt",   skill: "wood" },
  ekszer:    { name: "Ékszerbolt",  skill: "jewel" },
  ruha:      { name: "Ruhabolt",    skill: "tailor" },
};
export const SHOP_RENT = 20;   // bronz / nap
export const HELPER_WAGE = 15; // bronz / nap

/* Pénz: 100 bronz = 1 ezüst, 100 ezüst = 1 arany (szövegként, pl. „1 arany 23 ezüst 45 bronz”) */
export function moneyParts(n) { n = Math.max(0, Math.round(n || 0)); return { g: Math.floor(n / 10000), s: Math.floor(n / 100) % 100, b: n % 100 }; }
export function moneyText(n) {
  const { g, s, b } = moneyParts(n), out = [];
  if (g) out.push(`${g} arany`); if (s) out.push(`${s} ezüst`); if (b || !out.length) out.push(`${b} bronz`);
  return out.join(" ");
}

/* Boltok: mit lehet venni (ár = érték × felár) és eladni (érték × 0,5–0,9 a minőségtől függően) */
export const SHOPS = {
  // kezdő felszerelés is (★-os, a boltban vett kész áru); jobbat kovácsolással lehet szerezni
  kovacsmuhely: { npc: "kovacs", buy: ["vaserc", "rezerc", "szen", "fa", "kes", "kard", "balta", "pajzs"], markup: 1.4, takes: ["smith"] },
  bajitalbolt:  { npc: "bajitalos", buy: ["levendula", "csalan", "mez", "forrasviz", "uvegcse", "kamilla", "csipkebogyo", "gyogyital", "manaital", "energiaital", "gazdaero"], markup: 1.6, takes: ["alch"] },
  piac:         { npc: "arus", buy: ["homok", "liszt", "tojas", "tej", "hagyma", "paprika", "paradicsom", "krumpli", "hus", "kolbasz", "gomba", "alma", "cukor", "kenyer", "bor"], markup: 1.5, takes: ["cook", "farm"] },
  asztalos:     { npc: "asztalos", buy: ["fa", "deszka", "szog"], markup: 1.3, takes: ["wood"] },
  szabo:        { npc: "szabo", buy: ["vaszon", "bor", "csalan", "tu"], markup: 1.4, takes: ["tailor"] },   // 12-06
  titkosbolt:   { npc: "arnyarus", buy: ["rubin", "ametiszt", "tuztekercs", "aranykehely", "szobor", "szerencse", "tisztanlatas", "selyem"], markup: 1.2, takes: ["trophy", "rare"] },
  ekszeresz:    { npc: "ekszeresz", buy: ["rezrud", "ezusterc", "ezustrud", "szen", "csipesz"], markup: 1.4, takes: ["jewel"] },   // 12-06
};
/* Tárgy-kategória (szakma): recept szerint; a nyersanyagokat a boltjuk szerint */
const RAW_CAT = { vaserc: "smith", rezerc: "smith", szen: "smith", fa: "wood", ezusterc: "jewel", aranyrog: "jewel", mithrilerc: "smith",
  buza: "farm", cukorrepa: "farm", homok: "farm",   // 12-06 (e): eddig a Kovács vette át (a Piacra valók)
  kigyohus: "cook", deneverszarny: "cook", langmag: "cook", csontvelo: "cook", oriascomb: "cook", kisertetfeny: "alch",
  levendula: "alch", csalan: "alch", mez: "alch", forrasviz: "alch", uvegcse: "alch", kamilla: "alch", csipkebogyo: "alch",
  fenygomba: "alch", vadvirag: "alch", holdvirag: "alch", csillagpor: "alch", aranydio: "jewel", fanedv: "wood", farkashus: "cook", toll: "tailor", regi_kalap: "tailor", terkepdarab: "jewel" };   // 12-07: a vadon kincsei
export const catOf = item => ITEMS[item]?.recipe ? STATION_SKILL[RECIPES[ITEMS[item].recipe]?.station] || "cook" : ITEMS[item]?.trophy ? "trophy" : ["rubin", "ametiszt", "tuztekercs", "aranykehely", "szobor", "smaragd", "topaz", "lelekkristaly", "selyem"].includes(item) ? "rare"
  : RECIPES[item] ? STATION_SKILL[RECIPES[item].station] : (RAW_CAT[item] || (SHOPS.piac.buy.includes(item) ? "cook" : "smith"));

/* ── Titkos küldetés: a Holdfény-fenevad ── */
export const QUEST_FENEVAD = {
  need: { kard: [1, 2], gyogyital: [2, 1], tisztanlatas: [1, 1] },   // tárgy: [darab, legalább ★]
  hunt: ["sneak", "trap", "strike", "strike"], win: 55, reward: 250,
};
export const buyPrice = (shopId, item) => Math.max(1, Math.round(ITEMS[item].value * (ITEMS[item].gather || RECIPES[item] ? SHOPS[shopId].markup : 1)));
/* 12-06 (e): telített bolt — a szokásos készletig teljes áron vesz, fölötte egyre kevesebbet fizet (a határnál 20%), a határtól nem veszi át.
   (A boltok bármennyit átvettek: a bérföldről 500 kamilla és csipkebogyó állt a Bájitalbolt polcán.) */
export const stockCap = item => { const w = Math.max(5, STOCK_WANT(item)); return Math.max(40, 4 * w); };
export function sellFactor(item, stock) {
  const w = Math.max(5, STOCK_WANT(item)), cap = stockCap(item);
  if (stock >= cap) return 0;
  return stock <= w ? 1 : Math.max(0.2, 1 - 0.8 * (stock - w) / (cap - w));
}
export const sellPrice = (item, q) => Math.max(1, Math.floor(ITEMS[item].value * (q ? 0.5 + 0.13 * q : 0.5)));

/* Megbízók a Céhházban: kinek mi kell */
export const GIVERS = {
  pek:           { name: "Pék néni",      sprite: "OldWoman",  wants: ["vodor", "szog", "kes", "energiaital", "gyogyital", "kenyer", "zsamoly"] },
  fogados:       { name: "Fogadós",       sprite: "Monk",      wants: ["ust", "kes", "vodor", "gyogyital", "energiaital", "gulyas", "lecso", "szek", "asztal", "hosszuasztal"] },
  konyvtaros:    { name: "Könyvtáros",    sprite: "Master",    wants: ["kulcs", "szog", "tisztanlatas", "locsolo", "konyvespolc", "polc", "almaspite", "mesterlakoma"] },
  forditomester: { name: "Fordítómester", sprite: "OldMan2",   wants: ["manaital", "kulcs", "tisztanlatas", "kes", "palacsinta", "szek"] },
  gazda:         { name: "Gyuri gazda",   sprite: "Villager",  wants: ["patko", "kapa", "vodor", "sarlo", "aso", "locsolo", "lada", "rantotta", "kenyer"] },
  orseg:         { name: "Bence, a városőr", sprite: "Villager3", wants: ["kard", "pajzs", "gyogyital", "manaital", "erosito", "gulyas", "kenyer", "eros_gyogyital", "vasvert", "acelkard", "vadasztal", "hoslakoma"] },
  banyasz:       { name: "Misi, a bányász", sprite: "Villager5", wants: ["csakany", "kalapacs", "gyogyital", "energiaital", "erosito", "gulyas", "kenyer", "lada"] },
  kertesz:       { name: "Rozi, a kertész", sprite: "Woman",   wants: ["locsolo", "kapa", "sarlo", "szaritott_kamilla", "erosito", "viragtarto", "almaspite", "uzsonnakosar", "mezeskalacs"] },
  favago:        { name: "Laci, a favágó", sprite: "Boy",      wants: ["balta", "kes", "erosito", "energiaital", "lecso", "zsamoly", "gombaporkolt"] },
  kalandor:      { name: "Vándor kalandor", sprite: "Princess", wants: ["kard", "pajzs", "szerencse", "tisztanlatas", "gyogyital", "manaital", "almaspite", "lada", "gombaporkolt", "eros_gyogyital", "eros_manaital", "nagy_gyogyital", "acelkard", "acelvert"] },
};

/* Szint a tapasztalatból: 1. szint 0 XP, 2. → 40, 3. → 120, 4. → 240, 5. → 400 … */
export const levelOf = xp => Math.floor((1 + Math.sqrt(1 + xp / 5)) / 2);
export const xpForLevel = l => 20 * (l - 1) * l;
export const skillOf = item => STATION_SKILL[RECIPES[item]?.station] || "smith";

/* Mini-játék eredmények (0–100) → minőség: 85+ → 3★, 60+ → 2★, 25+ → 1★, alatta elrontva */
export function qualityOf(scores) {
  const avg = scores.reduce((a, b) => a + b, 0) / Math.max(1, scores.length);
  return avg >= 85 ? 3 : avg >= 60 ? 2 : avg >= 25 ? 1 : 0;
}
export const STAGE_NAMES = { heat: "Hevítés", hammer: "Kalapálás", quench: "Edzés", grind: "Őrlés", dry: "Szárítás", mix: "Keverés", distill: "Lepárlás",
  chop: "Szeletelés", fry: "Sütés serpenyőben", cook: "Főzés", bake: "Sütés a kemencében", knead: "Dagasztás",
  saw: "Fűrészelés", plane: "Gyalulás", sand: "Csiszolás", sneak: "Lopakodás", trap: "Csapda", strike: "Csapás",
  dig: "Ásás", pick: "Szedés", reap: "Aratás", milk: "Fejés", eggs: "Tojásszedés", smoke: "Füstölés", draw: "Vízhúzás", chopwood: "Favágás", mine: "Bányászás" };

/* ── Városi gazdaság (12-05): a boltoknak készlete van ──
   - A boltok csak a készletükből árulnak; amit eladsz nekik, az a készletüket tölti.
   - Ha valamiből kevés van, a bolt kérést tesz ki a Céhházban; a céh jól fizet a teljesítésért.
   - A műhelyfőnökök (Kovács, Bájitalos, Asztalos) naponta minden receptjükből 1-et elkészítenek a város anyagkészletéből,
     és pénzért bérmunkát vállalnak: a nálad lévő anyagból elkészítik, amit kérsz, az anyag 15%-át adóként megtartják.
   - Amit a kalandozók a kazamatában/erdőben gyűjtenek, azt nem hozza senki más; a többi (liszt, üvegcse…) naponta érkezik. */
/* 12-06: a Pék néni boltja — amit a sütésben segítő kalandozók sütnek és nem fogy el, az a polcára kerül */
Object.assign(ITEMS, {
  kifli:  { name: "Kifli",  icon: "bread.png", filter: "sepia(.6) saturate(1.6) hue-rotate(-10deg) brightness(1.05)", value: 5, food: 15 },
  perec:  { name: "Perec",  icon: "bread.png", filter: "sepia(1) saturate(2) brightness(.8)", value: 6, food: 15 },
  kalacs: { name: "Kalács", icon: "bread.png", filter: "sepia(.4) saturate(1.3) brightness(1.15)", value: 12, food: 30 },
  retes:  { name: "Rétes",  icon: "pie.png", filter: "hue-rotate(-20deg) saturate(1.4)", value: 16, food: 40 },
});
SHOPS.pekseg = { npc: "pek", buy: ["kenyer", "kifli", "perec", "kalacs", "retes"], markup: 1.3, takes: [] };
export const BAKERY_GOODS = ["kenyer", "kifli", "perec", "kalacs", "retes"];
export const STOCKED = ["kovacsmuhely", "bajitalbolt", "piac", "asztalos", "ekszeresz", "szabo", "pekseg"];
export const WORKSHOPS = { kovacsmuhely: "Kovács", bajitalbolt: "Bájitalos", asztalos: "Asztalos", ekszeresz: "Ékszerész", szabo: "Szabó" };
export const COMMISSION_TAX = 0.15;
export const GATHERED = new Set(["vaserc", "rezerc", "szen", "fa", "gomba", "csalan", "levendula", "ametiszt", "kamilla", "csipkebogyo",
  "krumpli", "hagyma", "paprika", "paradicsom", "buza", "cukorrepa", "alma", "tojas", "tej", "mez", "forrasviz", "homok", "gazdaero",
  "ezusterc", "aranyrog", "mithrilerc", "smaragd", "topaz", "lelekkristaly", "selyem"]);
/* A Tanya (12-05: a város keleti kapuján túl, szabad ég alatt) közös gyűjtőhelyei: x, y a tanya térképén */
/* 12-07: növényt, zöldséget, gyümölcsöt csak a bérföldön lehet termelni (a közös veteményes, az almafa és a csalán megszűnt);
   a tanyán nincs többé bányászás és homok (a kőfejtő és a homokbánya máshova költözik). Marad: állatok, kút, méhkas, favágás. */
export const FARM_SPOTS = {
  tojas:      { label: "🐔 Tyúkól",   x: 10, y: 6 },
  tej:        { label: "🐄 Fejés",     x: 18, y: 6 },  mez:     { label: "🐝 Méhkas",   x: 14, y: 6 },
  forrasviz:  { label: "💧 Kút",       x: 6,  y: 10 },
  fa:         { label: "🪓 Favágás",   x: 41, y: 11 },
  q_fa:   { label: "🌲 Öreg tölgyes", x: 40, y: 18, item: "fa" },
};
/* ── Gyűjtőmunkák (12-05): minden gyűjtés egy mini-játék; a pontszám és a szint adja a hozamot, a hozzá illő szerszám a táskádban +1-et ad.
   A tanyán nincs várakozás: energiába kerül (energy), ami percenként 2 ponttal töltődik vissza; a maximuma a Gazdálkodás szintjével nő.
   A városi virágoknál/bokroknál és a kazamatában marad a visszanövési idő (ott nincs energia). */
export const WORKS = {
  krumpli: { stage: "dig", tool: "aso", energy: 6 },      cukorrepa: { stage: "dig", tool: "aso", energy: 6 },
  homok: { stage: "dig", tool: "aso", energy: 5 },        buza: { stage: "reap", tool: "sarlo", energy: 6 },
  csalan: { stage: "reap", tool: "sarlo", energy: 5 },    levendula: { stage: "reap", tool: "sarlo" },
  hagyma: { stage: "pick", tool: "kosar", energy: 5 },    paprika: { stage: "pick", tool: "kosar", energy: 5 },
  paradicsom: { stage: "pick", tool: "kosar", energy: 5 }, alma: { stage: "pick", tool: "kosar", energy: 5, mult: 2 },   // 12-06: alma, tojás, tej dupla (lassan gyűlt)
  kamilla: { stage: "pick", tool: "kosar" },              csipkebogyo: { stage: "pick", tool: "kosar" },
  gomba: { stage: "pick", tool: "kes" },                  tojas: { stage: "eggs", tool: "kosar", energy: 4, mult: 2 },
  tej: { stage: "milk", tool: "vodor", energy: 6, mult: 2 },       forrasviz: { stage: "draw", tool: "vodor", energy: 4 },
  mez: { stage: "smoke", tool: "kes", energy: 8 },        fa: { stage: "chopwood", tool: "balta", energy: 8 },
  vaserc: { stage: "mine", tool: "csakany" }, rezerc: { stage: "mine", tool: "csakany" }, szen: { stage: "mine", tool: "csakany" },
  ametiszt: { stage: "mine", tool: "csakany" },
  // kőfejtő: kötelező szerszám (need), dupla hozam, saját szakma
  q_vas: { item: "vaserc", stage: "mine", tool: "csakany", need: true, mult: 2, energy: 10, skill: "smith", rare: true },
  q_szen: { item: "szen", stage: "mine", tool: "csakany", need: true, mult: 2, energy: 10, skill: "smith", rare: true },
  q_rez: { item: "rezerc", stage: "mine", tool: "csakany", need: true, mult: 2, energy: 10, skill: "smith", rare: true },
  q_fa: { item: "fa", stage: "chopwood", tool: "balta", need: true, mult: 2, energy: 10, skill: "wood" },
  q_homok: { item: "homok", stage: "dig", tool: "aso", need: true, mult: 2, energy: 8, skill: "farm" },
};
/* ── Tartósság (12-05): a fegyver/szerszám használattal kopik (harconként, illetve munkánként 1); a Kovács anyagért megjavítja,
   0-nál végleg eltörik. A jobb (és a fejlesztett) darab tovább bírja. ── */
export const DURABILITY = { kard: 60, balta: 50, kalapacs: 50, csakany: 50, kes: 40, sarlo: 40, pajzs: 60, aso: 40, vodor: 50, kosar: 30, kapa: 40, locsolo: 50,
  acelkard: 90, runakard: 140, vasvert: 80, acelvert: 120 };
const QM = [1, 1, 1.25, 1.5, 1.75, 2, 2.25];
export const maxDur = (item, q) => DURABILITY[item] ? Math.round(DURABILITY[item] * (QM[q] || 1)) : 0;
/* javítás: a recept fő anyagából a kopással arányosan (legalább 1), plusz kopásponttonként 1 bronz */
export function repairCost(item, wear, q) {
  const r = RECIPES[item]; if (!r || !wear) return null;
  const [mat, n] = Object.entries(r.in).sort((a, b) => b[1] - a[1])[0];
  return { mat, n: Math.max(1, Math.ceil(wear / maxDur(item, q) * n)), fee: wear };
}
/* fejlesztés a Kovácsnál: ★ → ★★ → ★★★ → ★★★+1 … +3 (erősebb, tartósabb); Erősítőkő a kőfejtőből és a kazamata mélyéről */
export const UPGRADE = {
  1: { in: { erositoko: 1 }, fee: 30 }, 2: { in: { erositoko: 2 }, fee: 60 }, 3: { in: { erositoko: 3, ametiszt: 1 }, fee: 120 },
  4: { in: { erositoko: 4, rubin: 1 }, fee: 200 }, 5: { in: { erositoko: 5, rubin: 1, ametiszt: 1 }, fee: 300 },
};
export const MAX_Q = 6;
/* hozam: alap (1 + szint/3) ± a mini-játék (85+: +2, 60+: +1, 25 alatt: −1), a szerszám +1 */
export const workYield = (L, score, tool) => {
  const base = 1 + Math.floor((L - 1) / 3);
  const n = score >= 85 ? base + 2 : score >= 60 ? base + 1 : score >= 25 ? base : base - 1;
  return Math.max(0, n) + (n > 0 ? (tool === true ? 1 : (tool | 0)) : 0);   // 12-06: tool = az eszköz hozam-bónusza (I. +1, II. +2, III. +3)
};
export const energyMax = L => 100 + 20 * (L - 1);
export const ENERGY_PER_MIN = 2;   // 12-07: 1 volt — a munkák (bedolgozás, pékség, fogadó, tanya) ebből élnek
/* 12-07: közös alapérték — egy aktív, kockázatmentes munka óránként nagyjából ennyit hozzon (bronz), a szakma szintjével nő.
   A kazamata ennek 1,2–1,4-szerese, a passzív bevétel (Feri, kicsi segéd) jóval kevesebb. Kalkulátor: server/scripts/income-calc.mjs */
export const INCOME_BASE = L => 600 + 60 * Math.max(1, L);
export const SHIFT_ENERGY = 20;      // egy bedolgozós vagy pékségi műszak
export const INN_GUEST_ENERGY = 4;   // egy vendég kiszolgálása a fogadóban
/* Gyuri gazda átveszi a felesleges energiát: 40 pontból 1 Gazdaerő-főzet lesz (ez 20 pontot ad vissza), a Bájitalos árulja; érte 20 bronz jár */
export const ENERGY_GIVE = { per: 40, pay: 20, item: "gazdaero" };
/* ── Bérföld (Gazdálkodás): Gyuri gazdától bérelhető ágyások — mindenki a saját vetését látja ugyanazokon a mezőkön ──
   grow: perc, yield: termés/ágyás, lvl: Gazdálkodás-szint, seed: vetőmag ára (bronz). */
export const CROPS = {
  buza:        { grow: 16, yield: 4, lvl: 1 },   // 12-06 (e): 12 volt — túltermelés
  kamilla:     { grow: 20, yield: 4, lvl: 1 },   // 12-06 (e): 10 volt — több ezer állt a táskákban
  krumpli:     { grow: 15, yield: 4, lvl: 1 },
  hagyma:      { grow: 15, yield: 3, lvl: 1 },
  cukorrepa:   { grow: 20, yield: 3, lvl: 2 },
  paprika:     { grow: 20, yield: 3, lvl: 2 },
  paradicsom:  { grow: 20, yield: 3, lvl: 2 },
  csalan:      { grow: 15, yield: 3, lvl: 2 },
  csipkebogyo: { grow: 25, yield: 3, lvl: 3 },
  levendula:   { grow: 30, yield: 2, lvl: 3 },
  gomba:       { grow: 30, yield: 3, lvl: 4 },
  alma:        { grow: 30, yield: 3, lvl: 2 },   // 12-07: gyümölcs is csak a bérföldön (az almafa megszűnt)
};
for (const [id, c] of Object.entries(CROPS)) c.seed = Math.max(1, Math.round(ITEMS[id].value * c.yield * 0.25));
/* 16 ágyás a bérföldön (4×4, kettesével) */
export const FARM_BEDS = [];
for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) FARM_BEDS.push({ x: 8 + 2 * k, y: 18 + 2 * r });
export const FARM_RENT = 4;           // 12-06 (g): bronz / ágyás / nap (volt: 15 / nap összesen)
export const FARM_WORKER_WAGE = 8;    // 12-06 (g): béres: bronz / ágyás / nap, 3. szinttől (volt: 20 / nap — napi 400–700 termést hozott)
export const FARM_WORKER_LVL = 3;
export const WORKER_DAILY = 8;        // 12-06 (e): a béres naponta ágyásonként legfeljebb ennyiszer arat (éjjel-nappal ezreket termelt)
export const FARM_TOWER = { lvl: 5, fee: 300, in: { deszka: 6, vasrud: 4 } };   // víztorony: −25% növekedési idő
export const farmBeds = L => Math.min(FARM_BEDS.length, 4 + 2 * (L - 1));
/* növekedési idő percben: locsolókanna a táskában −20%, víztorony −25% */
export const cropMinutes = (crop, { can = false, tower = false } = {}) => CROPS[crop].grow * (1 - (can === true ? 0.2 : (+can || 0))) * (tower ? 0.75 : 1);   // 12-06: can = a kanna fokozata szerinti csökkentés
/* termés: alap + szintenként (3-asával) +1, kapa a táskában +1 */
export const cropYield = (crop, L, hoe = false) => CROPS[crop].yield + Math.floor((L - 1) / 5) + (hoe === true ? 1 : (hoe | 0));

/* ── Lakhatás: saját ház ára, fogadói szoba egy éjszakára ── */
export const HOME_PRICE = 250;
export const INN_ROOM_PRICE = 15;

/* ── Gyártási rend (12-05): a munkahelyeden beállított, időzíthető tömeggyártás (pl. „estére 30 gyógyital”) ──
   3. szinttől; egy sorban legfeljebb 10 × szint adag; adagonként (lépések × 3 perc) × (1 − 6%/szint, legalább 40%).
   Minőség: a mini-játékaid átlaga szerint (nem fele, mint a segédé); a tapasztalat a kézi készítés fele. */
export const JOB_MIN_LVL = 1;   // 12-05: a „kicsi segéd” bárkinek dolgozik, de kétszeres anyagköltséggel
export const JOB_COST_MULT = 2;
/* 12-06 (g): saját műhelysarok — napidíjas bérlés a munkahelyen: +5 pont minden mini-játékra, a kicsi segéd 30%-kal gyorsabb és csak másfélszeres anyagot használ */
export const WORKSHOP_STATIONS = ["kovacsmuhely", "bajitalbolt", "asztalos", "ekszeresz", "szabo"];
export const workshopFee = L => Math.min(60, 25 + 2 * L);
export const WORKSHOP_FX = { pts: 5, speed: 0.7, costMult: 1.5 };
export const workshopActive = (ws, station) => !!ws?.[station] && new Date(ws[station]) > new Date();
export const jobMax = L => 10 * L;
export const jobMinutes = (recipe, L) => RECIPES[recipe].stages.length * 3 * Math.max(0.4, 1 - 0.06 * (L - 1));
/* melyik városi bolt veszi át (a készletébe): ahol árulják, különben ahol a kategóriáját felvásárolják */
export const sellShopFor = item => STOCKED.find(s => shopItems(s).includes(item)) || Object.keys(SHOPS).find(s => SHOPS[s].takes.includes(catOf(item))) || null;

/* ami a tanyáról jön: a beszállító csak kis tartalékot hoz belőle, a többit a kalandozók termelik meg */
export const FARMED = new Set(["krumpli", "hagyma", "paprika", "paradicsom", "buza", "cukorrepa", "alma", "tojas", "tej", "mez", "forrasviz", "homok", "liszt", "cukor", "hus", "kolbasz", "uvegcse"]);   // 12-07: rögzített lista (a tanyai helyek megszűntével is)
export const isMade = item => !!RECIPES[item];
export const shopItems = shopId => [...new Set([...SHOPS[shopId].buy, ...(WORKSHOPS[shopId] ? Object.keys(RECIPES).filter(id => RECIPES[id].station === shopId) : [])])];
/* Készlet-szabályok tárgyanként: [kezdőkészlet, ez alatt kér a céhtől, eddig tölti fel] — ami gyorsan fogy (bájital, étel,
   alapanyag), abból sok kell; fegyverből, szerszámból, bútorból csak néhány. */
const STOCK_GROUPS = [
  [[0, 1, 2],    ["eros_gyogyital", "nagy_gyogyital", "eletelixir", "eros_manaital", "manaelixir", "acelrud", "acelkard", "runakard", "vasvert", "acelvert"]],   // csak játékos készítheti; ha nincs, a céh kéri
  [[0, 0, 0],    ["gazdaero"]],          // csak a kalandozók energiájából lesz (Gyuri gazda), céhes kérés nincs rá
  [[20, 10, 25], ["gyogyital"]],
  [[15, 8, 20],  ["manaital"]],
  [[8, 4, 12],   ["energiaital"]],
  [[5, 3, 8],    ["erosito", "tisztanlatas", "szaritott_kamilla", "szaritott_csalan", "orolt_csipke", "levendulaparlat"]],
  [[2, 1, 3],    ["szerencse"]],
  [[25, 10, 30], ["vaserc", "szen", "fa", "uvegcse", "szog"]],
  [[20, 8, 25],  ["levendula", "csalan", "kamilla", "csipkebogyo", "mez", "forrasviz", "liszt", "tojas", "tej", "hagyma", "paprika", "paradicsom", "krumpli", "gomba", "alma", "cukor"]],
  [[15, 6, 20],  ["rezerc"]],
  [[12, 5, 15],  ["hus", "kolbasz", "kenyer"]],
  [[10, 5, 15],  ["vasrud", "rezrud", "deszka"]],
  [[4, 2, 6],    ["kes", "patko"]],
  [[2, 1, 3],    ["kard", "balta", "pajzs", "kapa", "sarlo", "aso", "kalapacs", "csakany", "vodor", "kulcs", "ust", "locsolo", "zsamoly", "szek", "lada", "viragtarto"]],
  [[1, 1, 2],    ["szonyeg", "asztal", "polc", "szekreny", "hosszuasztal", "konyvespolc", "komod"]],
];
/* 12-06: felszerelés — az I. fokozatú kasztfegyverek kaphatók (kezdőknek), a többi páncél/ékszer csak akkor van, ha valaki eladta;
   a II–IV. fokozatot és a ritka anyagokat csak a kalandozók készítik / hozzák (a céh nem kéri, a Kérések falán lehet kérni) */
STOCK_GROUPS.push(
  [[2, 1, 3], ["vadaszij", "tolgybot", "gyogykonyv", "furesz", "csipesz", "tu"]],
  [[5, 2, 8], ["bor", "vaszon", "ezustrud"]],
  [[8, 3, 10], ["ezusterc"]],
  [[0, 0, 0], ["aranyrog", "mithrilerc", "aranyrud", "mithrilrud", "smaragd", "topaz", "lelekkristaly", "selyem"]],
  [[1, 0, 2], Object.keys(GEAR).filter(id => GEAR[id].tier === 1 && GEAR[id].slot !== "eszkoz" && !["kard", "pajzs", "vadaszij", "tolgybot", "gyogykonyv"].includes(id))],
  [[1, 1, 2], ["tor", "varazspalca", "fuzamulett"]],   // a másodlagos kezdőfegyverek is kaphatók
  [[0, 0, 0], Object.keys(GEAR).filter(id => GEAR[id].tier >= 2 && !["acelkard", "runakard", "acelvert"].includes(id))],
);
const STOCK_RULE = Object.fromEntries(STOCK_GROUPS.flatMap(([r, ids]) => ids.map(id => [id, r])));
const stockRule = item => ITEMS[item]?.recipe ? [10, 0, 10] : DUNGEON_DROPS[item] ? [0, 0, 0] : ["kifli", "perec", "kalacs", "retes"].includes(item) ? [3, 0, 0] : STOCK_RULE[item] || (isMade(item) ? [3, 1, 4] : [12, 4, 15]);
export const STOCK_BASE = item => stockRule(item)[0];     // kezdőkészlet
export const STOCK_LOW  = item => stockRule(item)[1];     // ez alatt kér a céhtől
export const STOCK_WANT = item => stockRule(item)[2];     // eddig kér
export const commissionFee = item => Math.max(2, Math.round(ITEMS[item].value * 0.25));   // darabonként
export const guildPay = (shopId, item) => Math.max(2, Math.round(buyPrice(shopId, item) * 0.9));
/* B adagot kapsz; ehhez B + ceil(0,15·B) adag anyag kell */
export const commissionNeed = B => B + Math.ceil(B * COMMISSION_TAX);

/* Visszatérés-tekercs: a Könyvtáros írja meg (alapanyag + díj); a kazamatából egy pillanat alatt a bejárat elé visz */
export const SCROLL_RECIPE = { item: "visszateres", in: { levendulaparlat: 1, szaritott_kamilla: 1 }, fee: 20 };

/* ── 12-06: az alapanyagoknak is van csillaga ──
   Csillagos (hasQ): ami gyűjtött, termesztett vagy készült. A szög és az üvegcse (kellék), a drágakövek,
   az Erősítőkő és a tekercsek „semlegesek”: nem korlátozzák a készítést. A kész tárgy legfeljebb olyan csillagos lehet, mint a
   leggyengébb csillagos hozzávalója; magas szakmai szinten (8.-tól) 1% eséllyel egy csillaggal jobb sikerül a vártnál. */
const NEUTRAL_Q = new Set(["szog", "uvegcse", "erositoko", "gazdaero", "visszateres", "rubin", "ametiszt", "tuztekercs", "aranykehely", "szobor", "smaragd", "topaz", "lelekkristaly", "selyem"]);
export const hasQ = it => !!ITEMS[it] && !ITEMS[it].trophy && !NEUTRAL_Q.has(it) && (!!RECIPES[it] || GATHERED.has(it) || !!CROPS[it] || !!FARM_SPOTS[it]);
/* gyűjtésnél (város, kazamata, bérföld): a szinttel nő a jobb csillag esélye */
export function gatherQ(L, rnd = Math.random()) {
  const p3 = Math.min(0.25, 0.02 * L), p2 = Math.min(0.5, 0.12 + 0.04 * L);
  return rnd < p3 ? 3 : rnd < p3 + p2 ? 2 : 1;
}
/* a tanyai mini-játékoknál a pontszám adja (85+ ★★★, 60+ ★★) */
export const workQ = score => score >= 85 ? 3 : score >= 60 ? 2 : 1;
export const LUCKY_LVL = 8, LUCKY_CHANCE = 0.01;
/* 12-06: Szerencsefőzet — egy óráig (csillagonként +15 perc): kétszer annyi zsákmány a harcokból, +10% kritikus esély,
   jobb csillagú gyűjtés/aratás, és készítéskor bármilyen szinten 5% esély, hogy egy csillaggal jobb sikerül */
export const LUCK = { drop: 2, crit: 0.10, gatherLvl: 5, craftChance: 0.05 };
export const luckMinutes = q => (ITEMS.szerencse.luck || 60) + 15 * Math.max(0, (q || 1) - 1);
/* boltban a jobb csillagos darab drágább */
export const qPriceMult = q => q > 1 ? 1 + 0.35 * (q - 1) : 1;
export const buyPriceQ = (shopId, item, q) => Math.max(1, Math.round(buyPrice(shopId, item) * qPriceMult(q)));
/* a recepthez melyik csillagig van elég anyag: have(item, minQ) → darab */
/* 12-06 (c): célcsillag a készítésnél — a célcsillagú (vagy jobb) alapanyagból annyi kell, amennyit a recept ír, a gyengébből csillagonként
   háromszor annyi (★★ helyett 3 db ★, ★★★ helyett 3 db ★★ vagy 9 db ★). byQ: { csillag: darab }. Visszaad: [[csillag, darab], …] vagy null. */
export const STAR_RATE = 3;
export function starPlan(n, byQ, T) {
  let left = n; const take = [];
  for (const q of Object.keys(byQ).map(Number).filter(q => q >= T && byQ[q] > 0).sort((a, b) => b - a)) {
    const k = Math.min(left, byQ[q]); if (k) { take.push([q, k]); left -= k; } if (!left) break;
  }
  for (let q = T - 1; q >= 1 && left > 0; q--) {
    const cost = STAR_RATE ** (T - q), u = Math.min(left, Math.floor((byQ[q] || 0) / cost));
    if (u) { take.push([q, u * cost]); left -= u; }
  }
  return left > 0 ? null : take;
}
/* ennyi „egység” van belőle a célcsillagra átszámolva */
export const starUnits = (byQ, T) => Object.entries(byQ).reduce((a, [q, k]) => a + (+q >= T ? k : Math.floor(k / STAR_RATE ** (T - q))), 0);
const sumQ = byQ => Object.values(byQ).reduce((a, b) => a + b, 0);
/* legfeljebb hány csillagos készülhet (byQFn(item) → { csillag: darab }) */
export function maxTargetQ(recipe, byQFn, mult = 1) {
  const r = RECIPES[recipe]; if (!r) return 0;
  for (let T = 3; T >= 1; T--) if (Object.entries(r.in).every(([it, n]) => hasQ(it) ? !!starPlan(n * mult, byQFn(it), T) : sumQ(byQFn(it)) >= n * mult)) return T;
  return 0;
}
export function bestInputQ(recipe, haveFn, mult = 1) {
  const r = RECIPES[recipe]; if (!r) return 0;
  for (let q = 3; q >= 1; q--) if (Object.entries(r.in).every(([it, n]) => haveFn(it, hasQ(it) ? q : 0) >= n * mult)) return q;
  return 0;
}

/* 12-06: felszerelés tartóssága és ára */
for (const [id, g] of Object.entries(GEAR)) {
  if (g.slot === "eszkoz") { if (g.tier > 1) DURABILITY[id] = Math.round((DURABILITY[TOOL_IDS[g.tool][0]] || 40) * [0, 1, 1.6, 2.4][g.tier]); continue; }
  if (g.set !== "combat" || ["gyuru", "fulbevalo", "nyaklanc", "karkoto"].includes(g.slot) || DURABILITY[id]) continue;
  DURABILITY[id] = Math.round(TIERS[g.tier].dur * (["fegyver", "pancel", "masod"].includes(g.slot) ? 1 : 0.8));
}
for (const id of Object.keys(GEAR_ITEMS)) {
  if (ITEMS[id].value) continue;
  const r = RECIPES[id];
  ITEMS[id].value = r ? Math.max(5, Math.round(Object.entries(r.in).reduce((a, [k, n]) => a + (ITEMS[k]?.value || 5) * n, 0) * 1.4 + 10 * (GEAR[id]?.tier || 1))) : 20;
}

for (const id of Object.keys(DUNGEON_DROPS)) GATHERED.add(id);   // 12-06 (c)
for (const id of ["fanedv", "farkashus", "gyikhus", "denevercomb", "vadvirag", "fenygomba", "holdvirag"]) GATHERED.add(id);   // 12-07: a vadon és a barlang alapanyagai csillagosak   // 12-06 (c): a kazamatai zsákmány csillagos, a boltok nem hozzák be

/* ══ 12-07: receptek ══
   Csak az ismert receptekből lehet készíteni (a készítésnél csak ezek látszanak). Az 1. szintű receptek alapból ismertek.
   Recept-lap (rc_<recept>): a táskában „Megtanulom”; eladható a műhely boltjában, kérhető a Kérések falán.
   Az egyszerűeket (RECIPE_SHOP_LVL szintig) a műhely boltja árulja; a jobbakat a kazamatai ládákban lehet találni (kis eséllyel),
   és a szörnyek is ejthetik (nagyon kis eséllyel) — ők inkább a hozzávalókat dobják.
   Szakmavizsga: EXAM_GATES szinteken megáll a tapasztalat (a szint végén), amíg le nem adod a mesternek a vizsgadarabot:
   az adott szintig elérhető legmagasabb szintű recept tárgyát. */
export const RECIPE_SHOP_LVL = 5;
export const recipeShop = id => { const st = RECIPES[id]?.station; return SHOPS[st] ? st : "piac"; };   // konyhai és tanyai receptek a Piacon
export const recipeValue = lvl => Math.round(10 + Math.pow(lvl, 1.6) * 6);
for (const [id, r] of Object.entries(RECIPES)) {
  ITEMS[`rc_${id}`] = { name: `Recept: ${r.title || ITEMS[id]?.name || id}`, icon: "scroll.png", value: recipeValue(r.lvl), recipe: id,
    desc: `Megtanulod belőle: ${r.title || ITEMS[id]?.name || id} (${SKILLS[STATION_SKILL[r.station]]?.name || ""} ${r.lvl}. szint).` };
  if (r.lvl > 1 && r.lvl <= RECIPE_SHOP_LVL) SHOPS[recipeShop(id)].buy.push(`rc_${id}`);
}
export const isRecipeItem = id => !!ITEMS[id]?.recipe;
export const STARTER_RECIPES = new Set(Object.keys(RECIPES).filter(id => RECIPES[id].lvl <= 1));
export const knowsRecipe = (known, id) => STARTER_RECIPES.has(id) || (Array.isArray(known) && known.includes(id));
/* a kazamata jobb receptjei: a mélységgel egyre jobbak (1. szint: 6–8., 8. szint: legfeljebb 29.) */
export function deepRecipe(depth, rand = Math.random) {
  const top = RECIPE_SHOP_LVL + 3 * Math.max(1, depth);
  const pool = Object.keys(RECIPES).filter(id => RECIPES[id].lvl > RECIPE_SHOP_LVL && RECIPES[id].lvl <= top);
  if (!pool.length) return null;
  const tot = pool.reduce((a, id) => a + RECIPES[id].lvl, 0); let x = rand() * tot;
  for (const id of pool) { x -= RECIPES[id].lvl; if (x <= 0) return `rc_${id}`; }
  return `rc_${pool.at(-1)}`;
}
/* a szörnyek és a ládák inkább hozzávalót adnak: a mélységhez illő receptek nyers alapanyagai (nem ritkaság, nem készített tárgy) */
const RAW_RARE = new Set(["lelekkristaly", "rubin", "ametiszt", "smaragd", "topaz", "erositoko", "tuztekercs", "aranykehely", "szobor"]);
export function deepIngredient(depth, rand = Math.random) {
  const top = RECIPE_SHOP_LVL + 3 * Math.max(1, depth), set = new Set();
  for (const r of Object.values(RECIPES)) if (r.lvl <= top && r.lvl > Math.max(1, top - 10)) for (const k of Object.keys(r.in)) if (!RECIPES[k] && !GEAR[k] && !RAW_RARE.has(k) && ITEMS[k] && !ITEMS[k].recipe) set.add(k);
  const pool = [...set]; return pool.length ? pool[Math.floor(rand() * pool.length)] : null;
}
/* szakmavizsga */
export const EXAM_GATES = [5, 10, 15, 20];
export const EXAM_MASTER = { smith: { npc: "kovacs", map: "kovacsmuhely", who: "a Kovácsnak" }, alch: { npc: "bajitalos", map: "bajitalbolt", who: "a Bájitalosnak" },
  wood: { npc: "asztalos", map: "asztalos", who: "az Asztalosnak" }, jewel: { npc: "ekszeresz", map: "ekszeresz", who: "Ékszerész Editnek" },
  tailor: { npc: "szabo", map: "szabo", who: "Teréznek, a szabónak" }, cook: { npc: "pek", map: "pekseg", who: "a Pék néninek" }, farm: { npc: "gazda", map: "tanya", who: "Gyuri gazdának" } };
const SKILL_STATIONS = sk => Object.keys(STATION_SKILL).filter(st => STATION_SKILL[st] === sk);
export function examItem(skill, G) {
  const ids = Object.keys(RECIPES).filter(id => SKILL_STATIONS(skill).includes(RECIPES[id].station) && RECIPES[id].lvl <= G);
  ids.sort((a, b) => RECIPES[b].lvl - RECIPES[a].lvl || (ITEMS[b]?.value || 0) - (ITEMS[a]?.value || 0) || a.localeCompare(b));
  return ids[0] || null;
}
/* csak ott van vizsga, ahol az előző vizsga óta van új recept (a tanyán pl. csak az 5.-nél) */
export const examGates = skill => EXAM_GATES.filter((G, i) => { const it = examItem(skill, G); return it && RECIPES[it].lvl > (EXAM_GATES[i - 1] || 0); });
/* a következő le nem tett vizsga (passed: [5, 10…]) */
export const nextExam = (skill, passed = []) => examGates(skill).find(G => !passed.includes(G)) || null;
/* a tapasztalat felső határa: a következő vizsga szintjének vége (null: nincs határ) */
export const xpCapFor = (skill, passed = []) => { const G = nextExam(skill, passed); return G ? xpForLevel(G + 1) - 1 : null; };
