-- 월루: 링크업 (셀 링크 규칙 변경) — 막힌 칸·다리 칸, 빈칸 남아도 완료 (2026-11-26)
-- 판에 blocks(막힌 칸)·bridges(다리 칸) 추가. 예전 판(둘 다 없음)도 그대로 검사됨
-- 완료 검사: 끝점끼리 이어짐 · 옆 칸으로만 · 막힌 칸 ✕ · 일반 칸은 한 번만 · 다리 칸은 곧게 지나가고 가로·세로 각 한 번까지

create or replace function public.lkv_done(p_code text, p_round int, p_paths jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := _require_uid(); g lkv_games; pz jsonb; n int; k int; c int; i int; len int; a int; b int; f int; l int; cell int; prev int; nxt int;
  seen boolean[]; blk boolean[]; brg boolean[]; bh boolean[]; bv boolean[]; path jsonb; ms int; x jsonb;
begin
  p_code := upper(p_code);
  g := _lkv_lock(p_code);
  if g.phase <> 'play' or not (uid = any(g.player_ids)) or g.round <> p_round or now() < g.started_at then return jsonb_build_object('ok', false, 'late', true); end if;
  pz := _lkv_puzzle(g, g.round);
  n := (pz->>'n')::int; k := jsonb_array_length(pz->'ends');
  if jsonb_typeof(p_paths) <> 'array' or jsonb_array_length(p_paths) <> k then raise exception 'BAD_LAYOUT'; end if;
  seen := array_fill(false, array[n * n]); blk := array_fill(false, array[n * n]); brg := array_fill(false, array[n * n]);
  bh := array_fill(false, array[n * n]); bv := array_fill(false, array[n * n]);
  for x in select * from jsonb_array_elements(coalesce(pz->'blocks', '[]'::jsonb)) loop blk[(x #>> '{}')::int + 1] := true; end loop;
  for x in select * from jsonb_array_elements(coalesce(pz->'bridges', '[]'::jsonb)) loop brg[(x #>> '{}')::int + 1] := true; end loop;
  for c in 0..k - 1 loop
    path := p_paths->c;
    if jsonb_typeof(path) <> 'array' then raise exception 'BAD_LAYOUT'; end if;
    len := jsonb_array_length(path);
    if len < 2 then raise exception 'BAD_LAYOUT'; end if;
    a := (pz->'ends'->c->>0)::int; b := (pz->'ends'->c->>1)::int;
    f := (path->>0)::int; l := (path->>(len - 1))::int;
    if not ((f = a and l = b) or (f = b and l = a)) then raise exception 'BAD_LAYOUT'; end if;
    prev := null;
    for i in 0..len - 1 loop
      cell := (path->>i)::int;
      if cell is null or cell < 0 or cell >= n * n or blk[cell + 1] then raise exception 'BAD_LAYOUT'; end if;
      if prev is not null and not (abs(cell - prev) = n or (abs(cell - prev) = 1 and cell / n = prev / n)) then raise exception 'BAD_LAYOUT'; end if;
      if brg[cell + 1] then
        if i = 0 or i = len - 1 then raise exception 'BAD_LAYOUT'; end if;
        nxt := (path->>(i + 1))::int;
        if nxt - cell <> cell - prev then raise exception 'BAD_LAYOUT'; end if;  -- 다리 위에선 곧게
        if abs(cell - prev) = 1 then
          if bh[cell + 1] then raise exception 'BAD_LAYOUT'; end if; bh[cell + 1] := true;
        else
          if bv[cell + 1] then raise exception 'BAD_LAYOUT'; end if; bv[cell + 1] := true;
        end if;
      else
        if seen[cell + 1] then raise exception 'BAD_LAYOUT'; end if;
        seen[cell + 1] := true;
      end if;
      prev := cell;
    end loop;
  end loop;
  ms := (extract(epoch from now() - g.started_at) * 1000)::int;
  update lkv_games set progress = progress || jsonb_build_object(uid::text, jsonb_build_object('placed', k, 'pct', 100)) where room_code = p_code;
  perform _lkv_end_round(p_code, uid, ms, 'done', p_paths);
  return jsonb_build_object('ok', true, 'ms', ms);
end $$;

revoke all on function public.lkv_done(text, int, jsonb) from public, anon;
grant execute on function public.lkv_done(text, int, jsonb) to authenticated;
