-- Programjaink (Feltöltéseim → Programjaink fül, 2026-12-24)
-- A telepítők a /srv/padli-programok/<slug>/ mappában (a legújabb fájl számít); external_url esetén oda visz a gomb.
CREATE TABLE IF NOT EXISTS programs (
  id           serial PRIMARY KEY,
  slug         text UNIQUE NOT NULL,
  category     text NOT NULL,              -- letolto | osszefuzo | szinezo | fordito
  name         text NOT NULL,
  description  text NOT NULL DEFAULT '',
  version      text NOT NULL DEFAULT '',
  external_url text,
  steps        jsonb NOT NULL DEFAULT '[]', -- [{ "t": "cím", "d": "leírás" }]
  sort         integer NOT NULL DEFAULT 0,
  downloads    integer NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO programs (slug, category, name, description, version, external_url, steps, sort) VALUES
('fmd', 'letolto', 'FMD – Free Manga Downloader',
 'Nyílt forrású manga-letöltő. Rengeteg oldalt támogat, gyors és megbízható; mindig a hivatalos oldalról töltődik le a legújabb kiadás.',
 '', 'https://github.com/dazedcat19/FMD2/releases/latest',
 '[{"t":"Letöltés és kicsomagolás","d":"Töltsd le a legújabb kiadást (a Windowsos .7z vagy .zip fájlt), és csomagold ki egy saját mappába (pl. C:\\FMD2)."},
   {"t":"Első indítás","d":"Indítsd el az fmd.exe-t. Ha a Windows rákérdez, engedélyezd a futtatását."},
   {"t":"Oldal és mű keresése","d":"Válaszd ki a forrásoldalt (pl. Asura Scans), majd keress rá a kívánt műre."},
   {"t":"Fejezetek kijelölése","d":"Jelöld ki a letölteni kívánt fejezeteket."},
   {"t":"Letöltés indítása","d":"Kattints a Letöltés gombra, és várd meg a folyamat végét."}]', 10),
('downloader-hub', 'letolto', 'Padlizsán Downloader Hub',
 'Modern, többmotoros letöltő (FMD / HDoujin / Comix). Egyszerű kezelőfelület, napló, kedvencek, fejezetlista, több formátum (PNG/JPG/WEBP).',
 '', NULL, '[]', 20),
('ascyra-osszefuzo', 'osszefuzo', 'Ascyra-Padli-Képösszefűző',
 'Egyszerű, gyors képösszefűző. Mappánkénti feldolgozás, csúszkás finomhangolás és automatikus kihagyás.',
 '', NULL, '[]', 10),
('stukker-osszefuzo', 'osszefuzo', 'Stukker-Padli-Képösszefűző',
 'Fejlettebb, bővített funkciókkal: almappák, napló, beállításmentés, indítás/leállítás és haladó összeillesztés.',
 '2.3.2-BETA', NULL, '[]', 20),
('colorizer', 'szinezo', 'Padlizsán Manga Colorizer',
 'AI-alapú manga/manhwa színező. Természetes színek, stílushű eredmény és egyszerű, mappaalapú feldolgozás.',
 '', NULL, '[]', 10),
('stukker-studio', 'fordito', 'Stukker-Padlizsan Studio',
 'A fő fordító és typeset eszközünk. Torii API, több AI modell, fejlett OCR, buborékfelismerés, inpaint és betűkezelés.',
 '', NULL, '[]', 10),
('ascyra-studio', 'fordito', 'Ascyra-windowsPadlizsan Studio',
 'A Padlizsán Studio alternatív, Windowsra optimalizált kiadása. Stabil, gyors és könnyen használható.',
 '', NULL, '[]', 20)
ON CONFLICT (slug) DO NOTHING;
