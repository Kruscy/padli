-- Fejezetek megjelenő neve (pl. „S2 End”, „S3 Start”) — 2026-12-24
-- display_name_source: 'manual' (feltöltő/admin írta, vagy kézzel törölte → az automatika nem nyúl hozzá) | 'mu' (MangaUpdates-évadokból)
ALTER TABLE chapter ADD COLUMN IF NOT EXISTS display_name text,
                    ADD COLUMN IF NOT EXISTS display_name_source text,
                    ADD COLUMN IF NOT EXISTS display_name_by integer,
                    ADD COLUMN IF NOT EXISTS display_name_at timestamptz;
-- a MangaUpdates állapot-szövege (évadbontás), hetente frissítve
ALTER TABLE manga_source_watch ADD COLUMN IF NOT EXISTS mu_status text,
                               ADD COLUMN IF NOT EXISTS mu_status_at timestamptz;
