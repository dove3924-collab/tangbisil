-- 월루: 테두리 잇기 대결 (2~4명, 같은 판 동시에 · 먼저 고리를 완성하면 1점 · 넘기기) (2026-11-30)
-- 링크업 대결(lkv_*)과 같은 구조. 판(숫자)은 방장 브라우저가 올리고 정답 고리는 lpv_answers(읽기 정책 없음)에
-- 남의 진행은 맞은 숫자 %만 공개. 완성은 서버가 고리를 직접 검사

create or replace function public._max_players_for(p_game text) returns int language sql immutable as $$
  select case when p_game = 'alkkagi' then 2 when p_game in ('bell', 'shapevs', 'cablevs', 'linkvs', 'loopvs') then 4 else 8 end
$$;

create or replace function public.create_room(p_game text) returns text
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := _require_uid();
  chars text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  c text;
  i int;
begin
  if p_game not in ('liar', 'bingo', 'bell', 'shapevs', 'alkkagi', 'cablevs', 'linkvs', 'loopvs') then raise exception 'BAD_GAME'; end if;

  -- 오래된 방 정리 (마지막 활동 후 2시간)
  delete from rooms where last_active_at < now() - interval '2 hours';

  loop
    c := '';
    for i in 1..4 loop
      c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1);
    end loop;
    exit when not exists (select 1 from rooms where code = c);
  end loop;

  insert into rooms (code, game, host_id, settings)
  values (c, p_game, uid,
          case p_game
            when 'bingo' then jsonb_build_object('category', 'random', 'size', 5, 'lines', 3)
            when 'bell' then jsonb_build_object('limitMin', 10)
            when 'shapevs' then jsonb_build_object('shLevel', 'normal', 'shTarget', 3, 'shSec', 90)
            when 'cablevs' then jsonb_build_object('cbLevel', 'normal', 'cbTarget', 3)
            when 'linkvs' then jsonb_build_object('lkLevel', 'normal', 'lkTarget', 3)
            when 'loopvs' then jsonb_build_object('lpLevel', 'normal', 'lpTarget', 3)
            when 'alkkagi' then jsonb_build_object('alkN', 5, 'alkTarget', 2, 'alkSec', 15, 'alkPlace', 'free')
            else jsonb_build_object('category', 'random', 'hintRounds', 2, 'hintSeconds', 30, 'discussSeconds', 90)
          end);
  insert into room_secrets (code) values (c);
  return c;
end $$;

create or replace function public.update_room_settings(p_code text, p_settings jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare
  r rooms := _require_host(upper(p_code));
  s jsonb := r.settings;
begin
  if p_settings ? 'category' and jsonb_typeof(p_settings->'category') = 'string'
     and char_length(p_settings->>'category') <= 20 then
    s := s || jsonb_build_object('category', p_settings->'category');
  end if;
  if (p_settings->>'hintRounds')     in ('1','2','3')        then s := s || jsonb_build_object('hintRounds',     (p_settings->>'hintRounds')::int); end if;
  if (p_settings->>'hintSeconds')    in ('20','30','45')     then s := s || jsonb_build_object('hintSeconds',    (p_settings->>'hintSeconds')::int); end if;
  if (p_settings->>'discussSeconds') in ('60','90','120')    then s := s || jsonb_build_object('discussSeconds', (p_settings->>'discussSeconds')::int); end if;
  -- 빙고
  if (p_settings->>'size')           in ('4','5')            then s := s || jsonb_build_object('size',           (p_settings->>'size')::int); end if;
  if (p_settings->>'lines')          in ('1','2','3')        then s := s || jsonb_build_object('lines',          (p_settings->>'lines')::int); end if;
  -- 5건 승인
  if (p_settings->>'limitMin')       in ('0','3','5','10','15')  then s := s || jsonb_build_object('limitMin',       (p_settings->>'limitMin')::int); end if;
  -- 도형 배치 대결
  if (p_settings->>'shLevel')        in ('easy','normal','hard','expert') then s := s || jsonb_build_object('shLevel', p_settings->>'shLevel'); end if;
  if (p_settings->>'shTarget')       in ('1','2','3','4','5')            then s := s || jsonb_build_object('shTarget',       (p_settings->>'shTarget')::int); end if;
  if (p_settings->>'shSec')          in ('0','60','90')      then s := s || jsonb_build_object('shSec',          (p_settings->>'shSec')::int); end if;
  -- 알까기
  if (p_settings->>'alkN')           in ('3','5','7')        then s := s || jsonb_build_object('alkN',           (p_settings->>'alkN')::int); end if;
  if (p_settings->>'alkTarget')      in ('1','2','3')        then s := s || jsonb_build_object('alkTarget',      (p_settings->>'alkTarget')::int); end if;
  if (p_settings->>'alkSec')         in ('0','15','30')      then s := s || jsonb_build_object('alkSec',         (p_settings->>'alkSec')::int); end if;
  if (p_settings->>'alkPlace')       in ('free','line')      then s := s || jsonb_build_object('alkPlace', p_settings->>'alkPlace'); end if;
  -- 케이블 연결 대결
  if (p_settings->>'cbLevel')        in ('easy','normal','hard') then s := s || jsonb_build_object('cbLevel', p_settings->>'cbLevel'); end if;
  if (p_settings->>'cbTarget')       in ('1','2','3','4','5')            then s := s || jsonb_build_object('cbTarget',       (p_settings->>'cbTarget')::int); end if;
  -- 셀 링크 대결
  if (p_settings->>'lkLevel')        in ('easy','normal','hard') then s := s || jsonb_build_object('lkLevel', p_settings->>'lkLevel'); end if;
  if (p_settings->>'lkTarget')       in ('1','2','3','4','5')            then s := s || jsonb_build_object('lkTarget',       (p_settings->>'lkTarget')::int); end if;
  -- 테두리 잇기 대결
  if (p_settings->>'lpLevel')        in ('easy','normal','hard') then s := s || jsonb_build_object('lpLevel', p_settings->>'lpLevel'); end if;
  if (p_settings->>'lpTarget')       in ('1','2','3','4','5')            then s := s || jsonb_build_object('lpTarget',       (p_settings->>'lpTarget')::int); end if;
  update rooms set settings = s, last_active_at = now() where code = r.code;
end $$;

create table if not exists public.lpv_games (
  room_code   text primary key references public.rooms(code) on delete cascade,
  round_no    int not null default 0,
  phase       text not null,
  player_ids  uuid[] not null,
  level       text not null,
  target      int not null,
  sec         int not null default 0,
  puzzles     jsonb not null,                         -- [{n, clues: [숫자 또는 -1, ...]}]
  round       int not null default 1,
  started_at  timestamptz not null,
  deadline    timestamptz,
  progress    jsonb not null default '{}'::jsonb,     -- {uid: {placed: 맞은 숫자 수, pct: %}}
  points      jsonb not null default '{}'::jsonb,
  stats       jsonb not null default '{}'::jsonb,
  last        jsonb,
  winner      uuid,
  result      jsonb,
  scores      jsonb not null default '{}'::jsonb,
  skip_votes  uuid[] not null default '{}',
  version     int not null default 0,
  updated_at  timestamptz not null default now()
);
create table if not exists public.lpv_answers (
  room_code text not null references public.rooms(code) on delete cascade,
  idx       int not null,
  sol       jsonb not null,                            -- 정답 고리의 변 번호들
  primary key (room_code, idx)
);
create table if not exists public.lpv_chats (
  id          bigserial primary key,
  room_code   text not null references public.rooms(code) on delete cascade,
  user_id     uuid,
  body        text not null,
  created_at  timestamptz not null default now()
);
create index if not exists lpv_chats_room on public.lpv_chats (room_code, id);
alter table public.lpv_games enable row level security;
alter table public.lpv_answers enable row level security;
alter table public.lpv_chats enable row level security;
drop policy if exists lpv_games_read on public.lpv_games;
create policy lpv_games_read on public.lpv_games for select to authenticated using (public.is_room_member(room_code));
drop policy if exists lpv_chats_read on public.lpv_chats;
create policy lpv_chats_read on public.lpv_chats for select to authenticated using (public.is_room_member(room_code));
alter table public.lpv_games replica identity full;
alter table public.lpv_chats replica identity full;
do $$ begin
  begin alter publication supabase_realtime add table public.lpv_games; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.lpv_chats; exception when duplicate_object then null; end;
end $$;

create or replace function public._lpv_lock(p_code text) returns lpv_games
language plpgsql security definer set search_path = public as $$
declare g lpv_games;
begin
  if not is_room_member(p_code) then raise exception 'NOT_MEMBER'; end if;
  select * into g from lpv_games where room_code = p_code for update;
  if not found then raise exception 'NO_GAME'; end if;
  return g;
end $$;

create or replace function public._lpv_sys(p_code text, p_body text) returns void
language sql security definer set search_path = public as $$
  insert into lpv_chats (room_code, user_id, body) values (p_code, null, p_body)
$$;

create or replace function public._lpv_name(p_code text, p_uid uuid) returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select nickname from room_players where room_code = p_code and user_id = p_uid), '?')
$$;

create or replace function public._lpv_puzzle(g lpv_games, p_round int) returns jsonb
language sql immutable as $$
  select g.puzzles -> ((p_round - 1) % jsonb_array_length(g.puzzles))
$$;

-- 대결 끝: 점수 순 (같으면 최고 기록 빠른 순)
create or replace function public._lpv_finish(p_code text, p_reason text) returns void
language plpgsql security definer set search_path = public as $$
declare g lpv_games; w uuid; players jsonb := '{}'::jsonb; pid uuid;
begin
  select * into g from lpv_games where room_code = p_code;
  if g.phase <> 'play' then return; end if;
  foreach pid in array g.player_ids loop
    players := players || jsonb_build_object(pid::text, jsonb_build_object(
      'points', coalesce((g.points->>pid::text)::int, 0),
      'best', g.stats->pid::text->'best',
      'avg', case when coalesce((g.stats->pid::text->>'n')::int, 0) > 0 then ((g.stats->pid::text->>'sum')::int / (g.stats->pid::text->>'n')::int) end));
  end loop;
  select pid2 into w from unnest(g.player_ids) pid2
   where _liar_active(p_code, pid2)
   order by coalesce((g.points->>pid2::text)::int, 0) desc, coalesce((g.stats->pid2::text->>'best')::int, 2147483647) limit 1;
  update lpv_games set phase = 'result', winner = w, deadline = null, version = version + 1, updated_at = now(),
    result = jsonb_build_object('reason', p_reason, 'players', players, 'rounds', g.round),
    scores = case when w is null then scores else scores || jsonb_build_object(w::text, coalesce((scores->>w::text)::int, 0) + 1) end
  where room_code = p_code;
  perform _lpv_sys(p_code, '대결 끝! ' || coalesce(_lpv_name(p_code, w) || ' 님 1위', '승자 없음'));
end $$;

create or replace function public._lpv_end_round(p_code text, p_winner uuid, p_ms int, p_reason text, p_paths jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare g lpv_games; pts int; st jsonb; ranks jsonb; next_start timestamptz := now() + interval '5 seconds';
begin
  select * into g from lpv_games where room_code = p_code;
  select coalesce(jsonb_agg(jsonb_build_object('id', pid, 'placed', coalesce((g.progress->pid::text->>'placed')::int, 0),
           'pct', coalesce((g.progress->pid::text->>'pct')::int, 0))), '[]'::jsonb)
    into ranks from unnest(g.player_ids) pid;
  if p_winner is not null then
    pts := coalesce((g.points->>p_winner::text)::int, 0) + 1;
    st := coalesce(g.stats->p_winner::text, '{}'::jsonb);
    if p_ms is not null then
      st := jsonb_build_object('best', least(coalesce((st->>'best')::int, p_ms), p_ms), 'n', coalesce((st->>'n')::int, 0) + 1, 'sum', coalesce((st->>'sum')::int, 0) + p_ms);
    end if;
    update lpv_games set points = points || jsonb_build_object(p_winner::text, pts), stats = stats || jsonb_build_object(p_winner::text, st) where room_code = p_code;
  end if;
  update lpv_games set version = version + 1, updated_at = now(),
    last = jsonb_build_object('round', g.round, 'winner', p_winner, 'ms', p_ms, 'reason', p_reason, 'paths', p_paths, 'ranks', ranks,
                              'puzzle', _lpv_puzzle(g, g.round), 'at', now())
  where room_code = p_code;
  perform _lpv_sys(p_code, g.round || '라운드 · ' || case when p_winner is not null then _lpv_name(p_code, p_winner) || ' 님 +1점' when p_reason = 'skip' then '넘기기 (정답 공개)' else '무승부' end);
  if p_winner is not null and pts >= g.target then perform _lpv_finish(p_code, 'target'); return; end if;
  update lpv_games set round = g.round + 1, progress = '{}'::jsonb, skip_votes = '{}', started_at = next_start,
    deadline = case when g.sec > 0 then next_start + make_interval(secs => g.sec) end
  where room_code = p_code;
end $$;

create or replace function public._lpv_check_alone(p_code text) returns boolean
language plpgsql security definer set search_path = public as $$
declare g lpv_games; n int;
begin
  select * into g from lpv_games where room_code = p_code;
  if g.phase <> 'play' then return true; end if;
  select count(*) into n from unnest(g.player_ids) pid where _liar_active(p_code, pid);
  if n <= 1 then perform _lpv_finish(p_code, 'alone'); return true; end if;
  return false;
end $$;

create or replace function public.lpv_start(p_code text, p_puzzles jsonb, p_answers jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms; prev lpv_games; players uuid[]; n int; lv text; tg int; sc int; st timestamptz := now() + interval '3 seconds';
begin
  p_code := upper(p_code);
  r := _require_host(p_code);
  if r.game <> 'loopvs' then raise exception 'BAD_GAME'; end if;
  select * into prev from lpv_games where room_code = p_code for update;
  if r.status <> 'waiting' and coalesce(prev.phase, '') <> 'result' then raise exception 'IN_PROGRESS'; end if;
  if jsonb_typeof(p_puzzles) <> 'array' or jsonb_array_length(p_puzzles) < 1 or jsonb_array_length(p_puzzles) > 40 or length(p_puzzles::text) > 200000 then raise exception 'BAD_PUZZLE'; end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) <> jsonb_array_length(p_puzzles) or length(p_answers::text) > 400000 then raise exception 'BAD_PUZZLE'; end if;

  select array_agg(user_id order by joined_at) into players from room_players where room_code = p_code and left_at is null;
  n := coalesce(array_length(players, 1), 0);
  if n < 2 then raise exception 'NEED_PLAYERS_2'; end if;
  if n > 4 then raise exception 'MAX_PLAYERS_4'; end if;
  lv := coalesce(r.settings->>'lpLevel', 'normal'); if lv not in ('easy', 'normal', 'hard') then lv := 'normal'; end if;
  tg := coalesce((r.settings->>'lpTarget')::int, 3); if tg not between 1 and 5 then tg := 3; end if;
  sc := 0; -- 라운드 시간 제한 없음 (못 풀면 넘기기)

  delete from lpv_chats where room_code = p_code;
  delete from lpv_answers where room_code = p_code;
  insert into lpv_answers (room_code, idx, sol) select p_code, (o - 1)::int, a from jsonb_array_elements(p_answers) with ordinality t(a, o);
  insert into lpv_games (room_code, round_no, phase, player_ids, level, target, sec, puzzles, round, started_at, deadline, progress, points, stats, last, winner, result, scores, version)
  values (p_code, coalesce(prev.round_no, 0) + 1, 'play', players, lv, tg, sc, p_puzzles, 1, st,
          case when sc > 0 then st + make_interval(secs => sc) end, '{}', '{}', '{}', null, null, null, coalesce(prev.scores, '{}'::jsonb), 0)
  on conflict (room_code) do update set
    round_no = excluded.round_no, phase = 'play', player_ids = excluded.player_ids, level = lv, target = tg, sec = sc, puzzles = p_puzzles,
    round = 1, started_at = st, deadline = excluded.deadline, progress = '{}', points = '{}', stats = '{}', last = null, winner = null, result = null,
    version = 0, skip_votes = '{}', updated_at = now();
  update rooms set status = 'playing', last_active_at = now() where code = p_code;
  perform _lpv_sys(p_code, '시작! ' || tg || '점 먼저 · ' || case lv when 'easy' then '초급' when 'normal' then '중급' else '고급' end);
end $$;

create or replace function public.lpv_tick(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare g lpv_games;
begin
  p_code := upper(p_code);
  g := _lpv_lock(p_code);
  perform _lpv_check_alone(p_code);
end $$;

create or replace function public.lpv_state(p_code text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare uid uuid := _require_uid(); g lpv_games;
begin
  p_code := upper(p_code);
  if not is_room_member(p_code) then raise exception 'NOT_MEMBER'; end if;
  select * into g from lpv_games where room_code = p_code;
  if not found then return null; end if;
  return jsonb_build_object(
    'roundNo', g.round_no, 'phase', g.phase, 'playerIds', to_jsonb(g.player_ids), 'level', g.level, 'target', g.target, 'sec', g.sec,
    'round', g.round, 'startedAt', g.started_at, 'deadline', g.deadline, 'now', now(), 'version', g.version,
    'puzzle', case when g.phase = 'play' then _lpv_puzzle(g, g.round) end,
    -- 남의 진행은 맞은 숫자 %만 (어느 변인지는 비공개)
    'progress', (select coalesce(jsonb_object_agg(k, jsonb_build_object('placed', coalesce((v->>'placed')::int, 0), 'pct', coalesce((v->>'pct')::int, 0))), '{}'::jsonb) from jsonb_each(g.progress) e(k, v)),
    'points', g.points, 'last', g.last, 'winner', g.winner, 'result', g.result, 'scores', g.scores,
    'inGame', uid = any(g.player_ids), 'skipVotes', to_jsonb(g.skip_votes),
    'chats', (select coalesce(jsonb_agg(jsonb_build_object('id', m.id, 'userId', m.user_id, 'body', m.body, 'at', m.created_at) order by m.id), '[]'::jsonb)
                from (select * from lpv_chats where room_code = p_code order by id desc limit 120) m),
    'people', (select coalesce(jsonb_object_agg(user_id, jsonb_build_object('nickname', nickname, 'color', color)), '{}'::jsonb)
                 from room_players where room_code = p_code));
end $$;

create or replace function public.lpv_skip(p_code text, p_round int, p_vote boolean) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := _require_uid(); g lpv_games; votes uuid[]; need int; ans jsonb;
begin
  p_code := upper(p_code);
  g := _lpv_lock(p_code);
  if g.phase <> 'play' or g.round <> p_round or now() < g.started_at or not (uid = any(g.player_ids)) then return; end if;
  if not p_vote then
    if coalesce(array_length(g.skip_votes, 1), 0) > 0 then
      update lpv_games set skip_votes = '{}', version = version + 1, updated_at = now() where room_code = p_code;
      perform _lpv_sys(p_code, _lpv_name(p_code, uid) || ' 님: 계속 해볼게요');
    end if;
    return;
  end if;
  if uid = any(g.skip_votes) then return; end if;
  votes := g.skip_votes || uid;
  update lpv_games set skip_votes = votes, version = version + 1, updated_at = now() where room_code = p_code;
  if array_length(votes, 1) = 1 then perform _lpv_sys(p_code, _lpv_name(p_code, uid) || ' 님이 이 판 넘기기를 제안했어요'); end if;
  select count(*) into need from unnest(g.player_ids) pid where _liar_active(p_code, pid) and not (pid = any(votes));
  if need = 0 then
    select sol into ans from lpv_answers where room_code = p_code and idx = (g.round - 1) % jsonb_array_length(g.puzzles);
    perform _lpv_end_round(p_code, null, null, 'skip', ans);
  end if;
end $$;

create or replace function public.lpv_chat(p_code text, p_text text) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := _require_uid(); t text := btrim(coalesce(p_text, ''));
begin
  p_code := upper(p_code);
  if not is_room_member(p_code) then raise exception 'NOT_MEMBER'; end if;
  if not exists (select 1 from lpv_games where room_code = p_code) then raise exception 'NO_GAME'; end if;
  if char_length(t) < 1 or char_length(t) > 200 then raise exception 'BAD_TEXT'; end if;
  insert into lpv_chats (room_code, user_id, body) values (p_code, uid, t);
end $$;

create or replace function public.lpv_to_waiting(p_code text) returns void
language plpgsql security definer set search_path = public as $$
declare r rooms; g lpv_games;
begin
  p_code := upper(p_code);
  r := _require_host(p_code);
  select * into g from lpv_games where room_code = p_code;
  if found and g.phase <> 'result' then raise exception 'IN_PROGRESS'; end if;
  update rooms set status = 'waiting', last_active_at = now() where code = p_code;
end $$;

-- 내 진행: 맞은 숫자 수 · %
create or replace function public.lpv_progress(p_code text, p_round int, p_linked int, p_pct int) returns void
language plpgsql security definer set search_path = public as $$
declare uid uuid := _require_uid(); g lpv_games;
begin
  p_code := upper(p_code);
  g := _lpv_lock(p_code);
  if g.phase <> 'play' or g.round <> p_round or now() < g.started_at or not (uid = any(g.player_ids)) then return; end if;
  update lpv_games set progress = progress || jsonb_build_object(uid::text, jsonb_build_object(
      'placed', greatest(0, least(coalesce(p_linked, 0), 200)), 'pct', greatest(0, least(coalesce(p_pct, 0), 100)))),
    version = version + 1, updated_at = now()
  where room_code = p_code;
end $$;

-- 완성. p_edges = 선을 그은 변 번호들. 서버가 검사: 모든 점의 선이 0개 또는 2개 · 한 덩어리 고리 · 숫자 전부 맞음
create or replace function public.lpv_done(p_code text, p_round int, p_edges int[]) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := _require_uid(); g lpv_games; pz jsonb; n int; hh int; ne int; np int; e int; a int; b int; r int; c int; k int; cnt int; i int;
  ison boolean[]; deg int[]; seen boolean[]; q int[]; qi int; total int := 0; ms int;
begin
  p_code := upper(p_code);
  g := _lpv_lock(p_code);
  if g.phase <> 'play' or not (uid = any(g.player_ids)) or g.round <> p_round or now() < g.started_at then return jsonb_build_object('ok', false, 'late', true); end if;
  pz := _lpv_puzzle(g, g.round);
  n := (pz->>'n')::int; hh := n * (n + 1); ne := 2 * hh; np := (n + 1) * (n + 1);
  if p_edges is null or coalesce(array_length(p_edges, 1), 0) < 4 or array_length(p_edges, 1) > ne then raise exception 'BAD_LAYOUT'; end if;
  ison := array_fill(false, array[ne]); deg := array_fill(0, array[np]);
  foreach e in array p_edges loop
    if e is null or e < 0 or e >= ne or ison[e + 1] then raise exception 'BAD_LAYOUT'; end if;
    ison[e + 1] := true; total := total + 1;
    if e < hh then r := e / n; c := e % n; a := r * (n + 1) + c; b := a + 1;
    else r := (e - hh) / (n + 1); c := (e - hh) % (n + 1); a := r * (n + 1) + c; b := a + n + 1; end if;
    deg[a + 1] := deg[a + 1] + 1; deg[b + 1] := deg[b + 1] + 1;
  end loop;
  for i in 1..np loop if deg[i] <> 0 and deg[i] <> 2 then raise exception 'BAD_LAYOUT'; end if; end loop;
  -- 숫자
  for i in 0..n * n - 1 loop
    k := (pz->'clues'->>i)::int;
    if k is not null and k >= 0 then
      r := i / n; c := i % n;
      cnt := (case when ison[r * n + c + 1] then 1 else 0 end) + (case when ison[(r + 1) * n + c + 1] then 1 else 0 end)
           + (case when ison[hh + r * (n + 1) + c + 1] then 1 else 0 end) + (case when ison[hh + r * (n + 1) + c + 2] then 1 else 0 end);
      if cnt <> k then raise exception 'BAD_LAYOUT'; end if;
    end if;
  end loop;
  -- 한 덩어리 (변 기준 BFS)
  seen := array_fill(false, array[ne]); q := array[p_edges[1]]; seen[p_edges[1] + 1] := true; qi := 1; cnt := 1;
  while qi <= array_length(q, 1) loop
    e := q[qi]; qi := qi + 1;
    if e < hh then r := e / n; c := e % n; a := r * (n + 1) + c; b := a + 1;
    else r := (e - hh) / (n + 1); c := (e - hh) % (n + 1); a := r * (n + 1) + c; b := a + n + 1; end if;
    foreach i in array array[a, b] loop
      r := i / (n + 1); c := i % (n + 1);
      -- 점 i 에 닿은 변: 왼쪽·오른쪽 가로, 위·아래 세로
      foreach k in array array[
        case when c > 0 then r * n + c - 1 end, case when c < n then r * n + c end,
        case when r > 0 then hh + (r - 1) * (n + 1) + c end, case when r < n then hh + r * (n + 1) + c end] loop
        if k is not null and ison[k + 1] and not seen[k + 1] then seen[k + 1] := true; q := q || k; cnt := cnt + 1; end if;
      end loop;
    end loop;
  end loop;
  if cnt <> total then raise exception 'BAD_LAYOUT'; end if;
  ms := (extract(epoch from now() - g.started_at) * 1000)::int;
  update lpv_games set progress = progress || jsonb_build_object(uid::text, jsonb_build_object('placed', 999, 'pct', 100)) where room_code = p_code;
  perform _lpv_end_round(p_code, uid, ms, 'done', to_jsonb(p_edges));
  return jsonb_build_object('ok', true, 'ms', ms);
end $$;

do $$
declare f text;
begin
  foreach f in array array['_lpv_lock(text)', '_lpv_sys(text, text)', '_lpv_name(text, uuid)', '_lpv_finish(text, text)',
    '_lpv_end_round(text, uuid, int, text, jsonb)', '_lpv_check_alone(text)'] loop
    execute format('revoke all on function public.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['lpv_start(text, jsonb, jsonb)', 'lpv_progress(text, int, int, int)', 'lpv_done(text, int, int[])', 'lpv_tick(text)',
    'lpv_skip(text, int, boolean)', 'lpv_state(text)', 'lpv_chat(text, text)', 'lpv_to_waiting(text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
