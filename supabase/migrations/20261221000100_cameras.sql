-- Camera list for /caparica, readable only by active members.
-- Run after 20261221000000_camera_members.sql. Edit cameras in the Supabase
-- Table Editor: lower position shows first; enabled = false hides a camera.

create table public.cameras (
  id uuid primary key default gen_random_uuid(),
  anchor text not null unique check (anchor ~ '^[A-Za-z0-9_-]+$'),
  title text not null check (char_length(btrim(title)) > 0),
  type text not null check (type in ('application/x-mpegURL', 'video/youtube', 'previsoes')),
  src text not null default '' check (type = 'previsoes' or btrim(src) <> ''),
  link text,
  position integer not null default 0,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index cameras_position_idx on public.cameras (position);

alter table public.cameras enable row level security;
revoke all on public.cameras from anon, authenticated;
grant select on public.cameras to authenticated;

-- Admins also see hidden cameras; the page asks only for enabled ones.
create policy "Active members read cameras"
  on public.cameras for select to authenticated
  using ((select public.is_active_member()) and (enabled or (select public.is_member_admin())));

create function public.touch_camera () returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger cameras_touch before update on public.cameras
  for each row execute function public.touch_camera();

revoke all on function public.touch_camera () from public, anon, authenticated;

-- Copy of https://api.huna.pt/urllinks.json as of 21 December 2026.
insert into public.cameras (anchor, title, type, src, link, position) values
  ('cova-do-vapor', 'Cova do vapor', 'application/x-mpegURL', 'https://hls.cdn-surfline.com/ireland/pt-covadovapor/playlist.m3u8', 'https://www.surfline.com/surf-report/cova-do-vapor/584204204e65fad6a77096ad?view=table', 10),
  ('saojoaocovavapor', 'Cova vapor - S.joão', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bccostasaojoao/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-de-caparica-sao-joao-cova-do-vapor/', 20),
  ('sao-joao', 'São João', 'application/x-mpegURL', 'https://hls.cdn-surfline.com/ireland/pt-saojoaocaparica/playlist.m3u8', 'https://www.surfline.com/surf-report/s-o-jo-o-da-caparica/5dbb587ff387900001fee288?view=table', 30),
  ('inatel', 'Norte e Inatel', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/costacaparicasaojoao/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-sao-joao/', 40),
  ('norteestatica', 'Norte estática', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bccostasantoantonio/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-sao-joao/', 50),
  ('marcelinonorte', 'Marcelino - CDS ', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/costacaparicacds/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica/', 60),
  ('cds_Barbas', 'CDS - Barbas', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/costacaparicabernard/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-cds/', 70),
  ('cds', 'CDS', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bcdrbernard/playlist.m3u8', 'https://beachcam.meo.pt/livecams/', 80),
  ('cds_norte', 'CDS - Norte', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bccaparicanortefixa/playlist.m3u8', '----', 90),
  ('barbas', 'Barbas', 'application/x-mpegURL', 'https://hls.cdn-surfline.com/ireland/pt-barbas/playlist.m3u8', 'https://www.surfline.com/surf-report/praia-do-barbas/584204214e65fad6a7709d16?view=table', 100),
  ('tarquinho', 'Tarquinho', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bctarquinho/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-tarquinio/', 110),
  ('tarquinhoestatico', 'Tarquinho estatico', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bctarquinho2/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-tarquinio/', 120),
  ('praianovadragao', 'Dragão - Praia nova', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bccaparicanovapraia/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-praia-nova/', 130),
  ('praianova', 'Praia nova estatica', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bcnovapraia/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-praia-nova/', 140),
  ('panoramica-nos-pontoes', 'Dentro dos pontões', 'application/x-mpegURL', 'https://hls.cdn-surfline.com/ireland/pt-costadacaparicaoverview/playlist.m3u8', 'https://www.surfline.com/surf-report/costa-da-caparica/5842041f4e65fad6a7708e65?view=table&camId=60956af96fe5bbe4ad8557fc', 150),
  ('panoramica-fora-pontoes', 'Fora dos pontões', 'video/youtube', 'https://www.youtube.com/embed/oDbKeeojgyk?autoplay=1&controls=0&mute=1', 'https://m.youtube.com/live/oDbKeeojgyk', 160),
  ('riviera', 'Praia da Riviera', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/riviera/playlist.m3u8', 'https://beachcam.meo.pt/livecams/costa-da-caparica-riviera/', 170),
  ('fontedatelhasul2', 'Fonte da telha - Sul2', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bcbambu/playlist.m3u8', 'https://hlsviewer.pages.dev/?url=https://video-auth1.iol.pt/beachcam/bcbambu/playlist.m3u8', 180),
  ('fontedatelha', 'Fonte da telha', 'application/x-mpegURL', 'https://dev.surfeye.video/livestream/caparica-fonta-da-talha/stream.m3u8', 'https://www.surfeye.video/beachcam/caparica-fonte-da-telha', 190),
  ('lagoadealbufeira', 'Lagoa de albufeira', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bclagoaalbufeira/playlist.m3u8', 'https://beachcam.meo.pt/livecams/', 200),
  ('meco', 'Meco', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bcmeco/playlist.m3u8', 'https://beachcam.meo.pt/livecams/praia-das-bicas/', 210),
  ('bicas', 'Bicas', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/bcpraiadasbicas/chunks.m3u8', 'https://beachcam.meo.pt/livecams/praia-das-bicas/', 220),
  ('sesimbra', 'Sesimbra', 'application/x-mpegURL', 'https://video-auth1.iol.pt/beachcam/sesimbra/chunks.m3u8', 'https://beachcam.meo.pt/livecams/praia-sesimbra/', 230),
  ('windguru', 'Windguru', 'previsoes', 'none', 'http://www.windguru.cz/pt/index.php?sc=48963', 240),
  ('tide', 'Tabela de Marés', 'previsoes', 'none', 'http://www.windguru.cz/pt/index.php?sc=48963', 250),
  ('surfforecast', 'Surf Forecast', 'previsoes', 'none', 'none', 260);
