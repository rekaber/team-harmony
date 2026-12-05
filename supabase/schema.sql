-- TEAM HARMONY
-- 제주 플랫폼 프로젝트가 아닌, 새 Supabase 프로젝트의 SQL Editor에서 한 번 실행합니다.
-- anon 키로는 표에 직접 접근하지 못하고, harmony_call 함수만 사용합니다.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.harmony_team (
  id int primary key default 1 check (id = 1),
  team_name text not null default '',
  sport text not null default '',
  setup_done boolean not null default false
);

create table if not exists public.harmony_users (
  id text primary key,
  role text not null check (role in ('coach', 'manager', 'player')),
  name text not null,
  pin_hash text not null,
  player_id text not null default '',
  active boolean not null default true,
  photo text not null default ''
);

create table if not exists public.harmony_sessions (
  token text primary key,
  user_id text not null references public.harmony_users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists public.harmony_players (
  id text primary key,
  name text not null,
  number text not null,
  position text not null default '',
  height text not null default '',
  goal text not null default '',
  strengths text not null default '',
  improve text not null default '',
  active boolean not null default true,
  photo text not null default ''
);

create table if not exists public.harmony_checkins (
  id text primary key,
  player_id text not null,
  date text not null,
  condition int not null,
  satisfaction int not null,
  body jsonb not null default '[]'::jsonb,
  highlight text not null default '',
  lacking text not null default '',
  team_note text not null default '',
  created_at text not null,
  unique (player_id, date)
);

create table if not exists public.harmony_feedbacks (
  id text primary key,
  from_id text not null,
  to_id text not null,
  anonymous boolean not null default false,
  kind text not null,
  status text not null,
  date text not null,
  created_at text not null,
  manager_note text not null default '',
  message text not null default '',
  situation text not null default '',
  positive text not null default '',
  improve text not null default '',
  next_goal text not null default '',
  edited_message text not null default '',
  edited_situation text not null default '',
  edited_positive text not null default '',
  edited_improve text not null default '',
  edited_next_goal text not null default '',
  reviewed boolean not null default false
);

create table if not exists public.harmony_matches (
  id text primary key,
  player_id text not null,
  date text not null,
  opponent text not null,
  minutes text not null default '',
  role text not null default '',
  changes text not null default '',
  before_text text not null default '',
  recent text not null default '',
  next_goal text not null default '',
  created_at text not null
);

create table if not exists public.harmony_trainings (
  id text primary key,
  player_id text not null,
  date text not null,
  attended boolean not null default true,
  observation text not null,
  created_at text not null
);

create table if not exists public.harmony_reports (
  id text primary key,
  date text not null unique,
  body text not null,
  author_name text not null,
  created_at text not null
);

create table if not exists public.harmony_stats (
  id text primary key,
  player_id text not null,
  date text not null,
  sport text not null,
  note text not null default '',
  counts jsonb not null,
  created_at text not null
);

create table if not exists public.harmony_fails (
  name text primary key,
  n int not null default 0,
  until_at timestamptz
);

insert into public.harmony_team (id) values (1) on conflict (id) do nothing;

alter table public.harmony_team enable row level security;
alter table public.harmony_users enable row level security;
alter table public.harmony_sessions enable row level security;
alter table public.harmony_players enable row level security;
alter table public.harmony_checkins enable row level security;
alter table public.harmony_feedbacks enable row level security;
alter table public.harmony_matches enable row level security;
alter table public.harmony_trainings enable row level security;
alter table public.harmony_reports enable row level security;
alter table public.harmony_stats enable row level security;
alter table public.harmony_fails enable row level security;

revoke all on public.harmony_team, public.harmony_users, public.harmony_sessions, public.harmony_players,
  public.harmony_checkins, public.harmony_feedbacks, public.harmony_matches, public.harmony_trainings,
  public.harmony_reports, public.harmony_stats, public.harmony_fails
  from public, anon, authenticated;

create or replace function public.harmony_today()
returns text language sql stable as $$
  select to_char(timezone('Asia/Tokyo', now()), 'YYYY-MM-DD');
$$;

create or replace function public.harmony_now()
returns text language sql stable as $$
  select to_char(timezone('Asia/Tokyo', now()), 'YYYY-MM-DD"T"HH24:MI:SS');
$$;

create or replace function public.harmony_day(p text)
returns date language sql immutable as $$
  select case when p ~ '^\d{4}-\d{2}-\d{2}' then left(p, 10)::date else null end;
$$;

create or replace function public.harmony_pin(p text)
returns text language sql immutable as $$
  select encode(extensions.digest(convert_to('team-harmony-v1:' || coalesce(p, ''), 'UTF8'), 'sha256'), 'hex');
$$;

create or replace function public.harmony_id()
returns text language sql volatile as $$
  select substr(replace(gen_random_uuid()::text, '-', ''), 1, 12);
$$;

create or replace function public.harmony_err(p_msg text, p_status int default 400)
returns jsonb language sql immutable as $$
  select jsonb_build_object('error', p_msg, 'status', p_status);
$$;

create or replace function public.harmony_clip(p_body jsonb, p_key text, p_max int, p_required boolean, p_label text)
returns text language plpgsql as $$
declare s text := trim(coalesce(p_body ->> p_key, ''));
begin
  if p_required and s = '' then
    raise exception 'need:%', p_label;
  end if;
  if char_length(s) > p_max then
    raise exception 'long:%:%', p_label, p_max;
  end if;
  return s;
exception
  when others then
    raise;
end;
$$;

create or replace function public.harmony_body(p_raw jsonb)
returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(jsonb_build_object('part', e ->> 'part', 'level', e ->> 'level')), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_raw, '[]'::jsonb)) e
  where e ->> 'part' in ('목', '어깨', '허리', '허벅지', '무릎', '발목', '종아리', '손목', '등')
    and e ->> 'level' in ('stiff', 'pain');
$$;

create or replace function public.harmony_counts(p_sport text, p_raw jsonb)
returns jsonb language plpgsql immutable as $$
declare
  keys text[];
  k text;
  n int;
  any_pos boolean := false;
  out jsonb := '{}'::jsonb;
begin
  keys := case p_sport
    when 'volleyball' then array['receive','attack','block','serve','dig','toss','fault']
    when 'baseball' then array['ab','hit','bb','so','rbi','run','error','sb','hr']
    when 'soccer' then array['shot','goal','assist','pass','tackle','foul']
    when 'basketball' then array['pts','reb','ast','stl','blk','tov']
    else null
  end;
  if keys is null then
    return jsonb_build_object('__error', '종목을 골라 주세요.');
  end if;
  foreach k in array keys loop
    n := 0;
    if p_raw ? k and coalesce(p_raw ->> k, '') <> '' then
      if (p_raw ->> k) !~ '^[0-9]+$' then
        return jsonb_build_object('__error', '기록은 숫자로 적어 주세요.');
      end if;
      n := (p_raw ->> k)::int;
    end if;
    if n < 0 or n > 999 then
      return jsonb_build_object('__error', '기록은 0에서 999 사이로 적어 주세요.');
    end if;
    if n > 0 then any_pos := true; end if;
    out := out || jsonb_build_object(k, n);
  end loop;
  if not any_pos then
    return jsonb_build_object('__error', '한 항목 이상 숫자를 적어 주세요.');
  end if;
  return out;
end;
$$;

create or replace function public.harmony_purge()
returns int language plpgsql security definer set search_path = public, extensions as $$
declare n int := 0; d int := 0; today date := timezone('Asia/Tokyo', now())::date;
begin
  delete from harmony_checkins
  where harmony_day(created_at) < (today - interval '1 month')::date
    and exists (select 1 from jsonb_array_elements(body) e where e ->> 'level' = 'pain');
  get diagnostics d = row_count; n := n + d;
  delete from harmony_checkins
  where harmony_day(created_at) < (today - interval '3 months')::date
    and not exists (select 1 from jsonb_array_elements(body) e where e ->> 'level' = 'pain');
  get diagnostics d = row_count; n := n + d;
  delete from harmony_feedbacks where harmony_day(created_at) < (today - interval '3 months')::date;
  get diagnostics d = row_count; n := n + d;
  delete from harmony_trainings where harmony_day(created_at) < (today - interval '3 months')::date;
  get diagnostics d = row_count; n := n + d;
  delete from harmony_reports where harmony_day(created_at) < (today - interval '3 months')::date;
  get diagnostics d = row_count; n := n + d;
  delete from harmony_matches where harmony_day(created_at) < (today - interval '3 months')::date;
  get diagnostics d = row_count; n := n + d;
  delete from harmony_stats where harmony_day(created_at) < (today - interval '3 months')::date;
  get diagnostics d = row_count; n := n + d;
  delete from harmony_sessions where expires_at < now();
  return n;
end;
$$;

create or replace function public.harmony_actor(p_token text)
returns public.harmony_users language plpgsql security definer set search_path = public, extensions as $$
declare u public.harmony_users;
begin
  select users.* into u
  from harmony_sessions s
  join harmony_users users on users.id = s.user_id
  where s.token = coalesce(p_token, '') and s.expires_at > now() and users.active;
  if not found then
    return null;
  end if;
  return u;
end;
$$;

create or replace function public.harmony_session_for(p_user text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare tok text := replace(gen_random_uuid()::text, '-', '');
begin
  insert into harmony_sessions (token, user_id, expires_at)
  values (tok, p_user, now() + interval '14 hours');
  return tok;
end;
$$;

create or replace function public.harmony_bootstrap(u public.harmony_users, p_purged int)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare
  v_role text := u.role;
  v_self text := u.player_id;
  v_players jsonb;
  v_checks jsonb;
  v_fb jsonb;
  v_matches jsonb;
  v_trains jsonb;
  v_reports jsonb;
  v_stats jsonb;
  v_users jsonb;
  v_team public.harmony_team;
begin
  select * into v_team from harmony_team where id = 1;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', p.id, 'name', p.name, 'number', p.number, 'position', p.position,
    'active', p.active, 'photo', p.photo, 'height', p.height,
    'goal', case when v_role <> 'player' or p.id = v_self then p.goal else '' end,
    'strengths', case when v_role <> 'player' or p.id = v_self then p.strengths else '' end,
    'improve', case when v_role <> 'player' or p.id = v_self then p.improve else '' end
  ) order by lpad(p.number, 4, '0')), '[]'::jsonb)
  into v_players
  from harmony_players p
  where v_role <> 'player' or p.active or p.id = v_self;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', c.id, 'playerId', c.player_id, 'date', c.date,
    'condition', c.condition, 'satisfaction', c.satisfaction,
    'body', c.body, 'highlight', c.highlight, 'lacking', c.lacking, 'createdAt', c.created_at,
    'teamNote', case when v_role = 'manager' or c.player_id = v_self then c.team_note else null end
  ) order by c.created_at desc), '[]'::jsonb)
  into v_checks
  from harmony_checkins c
  where v_role <> 'player' or c.player_id = v_self;

  if v_role = 'manager' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', f.id, 'fromId', f.from_id,
      'fromName', coalesce((select name from harmony_players p where p.id = f.from_id), ''),
      'toId', f.to_id,
      'toName', coalesce((select name from harmony_players p where p.id = f.to_id), ''),
      'anonymous', f.anonymous, 'kind', f.kind, 'status', f.status, 'date', f.date, 'createdAt', f.created_at,
      'managerNote', f.manager_note, 'message', f.message, 'situation', f.situation,
      'positive', f.positive, 'improve', f.improve, 'nextGoal', f.next_goal,
      'editedMessage', f.edited_message, 'editedSituation', f.edited_situation,
      'editedPositive', f.edited_positive, 'editedImprove', f.edited_improve, 'editedNextGoal', f.edited_next_goal
    ) order by f.created_at desc), '[]'::jsonb)
    into v_fb from harmony_feedbacks f;
  elsif v_role = 'player' then
    select coalesce(jsonb_agg(obj order by sort_at desc), '[]'::jsonb) into v_fb
    from (
      select f.created_at as sort_at, jsonb_build_object(
        'id', f.id, 'direction', 'sent', 'toId', f.to_id,
        'toName', coalesce((select name from harmony_players p where p.id = f.to_id), ''),
        'anonymous', f.anonymous, 'kind', f.kind, 'status', f.status, 'date', f.date,
        'message', f.message, 'situation', f.situation, 'positive', f.positive,
        'improve', f.improve, 'nextGoal', f.next_goal
      ) as obj
      from harmony_feedbacks f where f.from_id = v_self
      union all
      select f.created_at, jsonb_build_object(
        'id', f.id, 'direction', 'received',
        'fromName', case when f.anonymous then '' else coalesce((select name from harmony_players p where p.id = f.from_id), '') end,
        'anonymous', f.anonymous, 'kind', f.kind, 'date', f.date,
        'message', case when f.reviewed then f.edited_message else f.message end,
        'situation', case when f.reviewed then f.edited_situation else f.situation end,
        'positive', case when f.reviewed then f.edited_positive else f.positive end,
        'improve', case when f.reviewed then f.edited_improve else f.improve end,
        'nextGoal', case when f.reviewed then f.edited_next_goal else f.next_goal end
      )
      from harmony_feedbacks f
      where f.to_id = v_self and f.status = 'approved'
    ) q;
  else
    v_fb := '[]'::jsonb;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', m.id, 'playerId', m.player_id, 'date', m.date, 'opponent', m.opponent,
    'minutes', m.minutes, 'role', m.role, 'changes', m.changes,
    'before', m.before_text, 'recent', m.recent, 'nextGoal', m.next_goal, 'createdAt', m.created_at
  ) order by m.date desc), '[]'::jsonb)
  into v_matches from harmony_matches m
  where v_role <> 'player' or m.player_id = v_self;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'playerId', t.player_id, 'date', t.date, 'attended', t.attended,
    'observation', t.observation, 'createdAt', t.created_at
  ) order by t.date desc), '[]'::jsonb)
  into v_trains from harmony_trainings t
  where v_role <> 'player' or t.player_id = v_self;

  if v_role = 'player' then
    v_reports := '[]'::jsonb;
  else
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'date', r.date, 'body', r.body, 'authorName', r.author_name, 'createdAt', r.created_at
    ) order by r.date desc), '[]'::jsonb)
    into v_reports from harmony_reports r;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'playerId', s.player_id, 'date', s.date, 'sport', s.sport,
    'note', s.note, 'counts', s.counts, 'createdAt', s.created_at
  ) order by s.date desc, s.created_at desc), '[]'::jsonb)
  into v_stats from harmony_stats s;

  if v_role = 'coach' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'name', x.name, 'role', x.role, 'playerId', x.player_id, 'active', x.active, 'photo', x.photo
    )), '[]'::jsonb) into v_users from harmony_users x;
  elsif v_role = 'manager' then
    select coalesce(jsonb_agg(jsonb_build_object(
      'id', x.id, 'name', x.name, 'role', x.role, 'playerId', x.player_id, 'active', x.active, 'photo', x.photo
    )), '[]'::jsonb) into v_users from harmony_users x where x.role = 'player';
  else
    v_users := '[]'::jsonb;
  end if;

  return jsonb_build_object(
    'today', harmony_today(),
    'teamName', v_team.team_name,
    'sport', v_team.sport,
    'purged', p_purged,
    'me', jsonb_build_object('id', u.id, 'name', u.name, 'role', u.role, 'playerId', u.player_id, 'photo', u.photo),
    'players', v_players,
    'checkins', v_checks,
    'feedbacks', v_fb,
    'matches', v_matches,
    'trainings', v_trains,
    'reports', v_reports,
    'users', v_users,
    'stats', v_stats
  );
end;
$$;

create or replace function public.harmony_seed()
returns void language plpgsql security definer set search_path = public, extensions as $$
declare
  today text := harmony_today();
  d1 text := to_char(harmony_day(today) - 1, 'YYYY-MM-DD');
  d3 text := to_char(harmony_day(today) - 3, 'YYYY-MM-DD');
  i int;
  day text;
begin
  delete from harmony_stats;
  delete from harmony_reports;
  delete from harmony_trainings;
  delete from harmony_matches;
  delete from harmony_feedbacks;
  delete from harmony_checkins;
  delete from harmony_sessions;
  delete from harmony_fails;
  delete from harmony_users;
  delete from harmony_players;

  update harmony_team set team_name = '사운토리 선버즈 오사카', sport = '배구', setup_done = true where id = 1;

  insert into harmony_users (id, role, name, pin_hash, player_id, photo) values
    ('ucoach', 'coach', 'A', harmony_pin('1234'), '', 'photos/coach.svg'),
    ('umgr', 'manager', 'B', harmony_pin('1234'), '', 'photos/manager.svg');

  insert into harmony_players (id, name, number, position, height, photo, goal, strengths, improve) values
    ('pran', '다카하시 란', '12', 'OH', '188cm', 'photos/ran.jpg', '리시브 이후 공격 각도를 더 넓히기', '퀵 오픈과 후위 공격', '블로커를 보고 코스를 고르기'),
    ('prui', '다카하시 루이', '21', 'OH', '186cm', 'photos/rui.svg', '서브 리시브 후 연결을 안정적으로', '넓은 수비 범위', '감정 대신 상황으로 말하기'),
    ('pono', '오노데라 타이시', '1', 'MB', '202cm', 'photos/ono.svg', '이동 블로킹 타이밍을 맞추기', '높은 블로킹 도달', '착지 후 무릎 관리'),
    ('psek', '세키타 마사히로', '8', 'S', '176cm', 'photos/sek.svg', '템포 배급을 경기 흐름에 맞추기', '빠른 토스 판단', '블로커가 몰릴 때 반대 코스'),
    ('pmus', '무셀스키', '13', 'OP', '218cm', 'photos/mus.jpg', '후위 공격을 결정구로 쓰기', '타점과 블로킹', '어깨 피로를 연습 중에 말하기'),
    ('pkii', '기이레 요시미츠', '15', 'L', '174cm', 'photos/kii.svg', '리시브를 세터 앞으로 모으기', '낮은 리시브', '수비 후 바로 포메이션 복귀'),
    ('poniki', '오니키 렌', '14', 'MB', '204cm', 'photos/oniki.svg', '퀵과 백어택의 간격을 읽기', '읽기 블로킹', '점프 횟수 조절'),
    ('pkai', '카이 코타로', '19', 'OP', '187cm', 'photos/kai.svg', '서브로 상대 리시브를 흔들기', '서브 코스', '경기 초반 서브 성공률');

  insert into harmony_users (id, role, name, pin_hash, player_id, photo)
  select 'u' || id, 'player', name, harmony_pin('1111'), id, photo from harmony_players;

  insert into harmony_checkins (id, player_id, date, condition, satisfaction, body, highlight, lacking, team_note, created_at) values
    ('c1', 'pono', today, 2, 3, '[{"part":"무릎","level":"pain"},{"part":"어깨","level":"stiff"}]'::jsonb, '읽기 블로킹은 두 번 통했다', '착지할 때 오른쪽 무릎이 당겼다', '연습 후반에는 말이 줄었다', today || 'T08:10:00'),
    ('c2', 'pran', today, 5, 5, '[]'::jsonb, '퀵 오픈으로 블로커를 한 명 흔들었다', '후위 공격 한 개가 아웃됐다', '', today || 'T08:12:00'),
    ('c3', 'psek', today, 4, 4, '[]'::jsonb, '속공을 너무 몰지 않았다', '백어택 토스 높이가 들쭉날쭉했다', '타임아웃 때 목소리가 더 있으면 좋겠다', today || 'T08:14:00'),
    ('c4', 'pmus', today, 4, 3, '[{"part":"어깨","level":"stiff"}]'::jsonb, '후위 결정타가 두 번 들어갔다', '왼쪽 어깨가 연습 후반에 묵직했다', '', today || 'T08:16:00'),
    ('c5', 'prui', today, 4, 4, '[]'::jsonb, '리시브를 세터 앞으로 올렸다', '서브 코스가 한쪽으로 몰렸다', '', today || 'T08:17:00'),
    ('c6', 'pkii', today, 4, 4, '[]'::jsonb, '낮은 리시브가 안정됐다', '수비 후 자리 복귀가 늦었다', '', today || 'T08:18:00'),
    ('c7', 'poniki', today, 4, 3, '[]'::jsonb, '퀵 블로킹이 맞았다', '점프가 후반에 줄었다', '', today || 'T08:19:00'),
    ('c8', 'pran', d1, 4, 4, '[]'::jsonb, '크로스 각도가 열렸다', '서브가 길었다', '', d1 || 'T18:00:00'),
    ('c9', 'pono', d3, 3, 3, '[{"part":"무릎","level":"stiff"}]'::jsonb, '이동 블로킹이 맞았다', '점프 수가 많았다', '', d3 || 'T18:00:00');

  insert into harmony_feedbacks (id, from_id, to_id, anonymous, kind, status, date, created_at, message, situation, positive, improve, next_goal, edited_message, edited_situation, edited_positive, edited_improve, edited_next_goal, reviewed, manager_note) values
    ('fb1', 'pkii', 'pran', false, 'thanks', 'pending', today, today || 'T09:00:00', '리시브 각도를 살려 줘서 공격이 쉬워졌다', '', '', '', '', '', '', '', '', '', false, ''),
    ('fb2', 'prui', 'pono', true, 'play', 'pending', today, today || 'T09:10:00', '', '블로킹 후 착지가 흔들렸다', '읽기 자체는 빨랐다', '착지 위치를 한 발 더 정리하면 좋겠다', '다음 연습에서 착지 세 번만 맞춰 보자', '', '', '', '', '', false, ''),
    ('fb3', 'pran', 'psek', false, 'play', 'approved', d1, d1 || 'T19:00:00', '토스가 늦다', '속공 타이밍이 한 박자 늦었다', '빠른 판단은 좋았다', '블로커가 몰릴 때 반대 코스를 보자', '다음 경기 속공 성공률을 올리자', '속공 타이밍을 맞추면 공격이 더 산다', '속공 한 박자가 늦었다', '빠른 판단은 좋았다', '블로커가 몰릴 때 반대 코스', '다음 경기 속공을 더 맞추자', true, '표현만 다듬어 전달'),
    ('fb4', 'poniki', 'prui', false, 'play', 'rejected', d1, d1 || 'T19:20:00', '제대로 못해', '리시브가 엉망이다', '', '', '', '', '', '', '', '', false, '인신공격이라 전달하지 않음');

  insert into harmony_matches (id, player_id, date, opponent, minutes, role, changes, before_text, recent, next_goal, created_at) values
    ('m1', 'pran', d1, '제이테크트', '75', '아웃사이드', '후반 크로스 각도가 열렸다', '코스가 중앙에 몰렸다', '블로커를 보고 코스를 골랐다', '리시브 이후 각도를 더 넓히기', d1 || 'T21:00:00');

  insert into harmony_trainings (id, player_id, date, attended, observation, created_at) values
    ('t1', 'pono', today, true, '이동 블로킹 드릴에 참여했다. 후반 착지 때 오른쪽 무릎 통증을 말했다.', today || 'T08:40:00'),
    ('t2', 'pkai', today, false, '학교 일정으로 불참. 컨디션 기록도 제출되지 않았다.', today || 'T08:42:00');

  insert into harmony_reports (id, date, body, author_name, created_at) values
    ('r1', today, '오노데라 타이시는 오른쪽 무릎 통증으로 점프 수를 줄이는 편이 좋겠습니다. 카이 코타로는 오늘 기록 미제출입니다.', 'B', today || 'T08:50:00');

  for i in 0..3 loop
    day := to_char(harmony_day(today) - i, 'YYYY-MM-DD');
    insert into harmony_stats (id, player_id, date, sport, note, counts, created_at) values
      ('sv' || i || 'a', 'pran', day, 'volleyball', '연습', jsonb_build_object('receive', 8+i, 'attack', 6, 'block', 1, 'serve', 2, 'dig', 4, 'toss', 0, 'fault', 1), day || 'T08:00:00'),
      ('sv' || i || 'b', 'pono', day, 'volleyball', '연습', jsonb_build_object('receive', 2, 'attack', 3, 'block', 4+i, 'serve', 1, 'dig', 1, 'toss', 0, 'fault', 1), day || 'T08:01:00'),
      ('sv' || i || 'c', 'psek', day, 'volleyball', '연습', jsonb_build_object('receive', 1, 'attack', 0, 'block', 1, 'serve', 1, 'dig', 2, 'toss', 20+i, 'fault', 2), day || 'T08:02:00');
  end loop;

  insert into harmony_stats (id, player_id, date, sport, note, counts, created_at) values
    ('sb1', 'pran', d1, 'baseball', '기록 화면 확인', '{"ab":4,"hit":2,"bb":1,"so":1,"rbi":1,"run":1,"error":0,"sb":1,"hr":0}'::jsonb, d1 || 'T12:00:00'),
    ('ss1', 'prui', d1, 'soccer', '기록 화면 확인', '{"shot":3,"goal":1,"assist":1,"pass":20,"tackle":2,"foul":1}'::jsonb, d1 || 'T12:10:00'),
    ('sk1', 'pmus', d1, 'basketball', '기록 화면 확인', '{"pts":14,"reb":6,"ast":2,"stl":1,"blk":2,"tov":2}'::jsonb, d1 || 'T12:20:00');
end;
$$;

create or replace function public.harmony_call(p_action text, p_body jsonb, p_token text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare
  u public.harmony_users;
  v_name text;
  v_pin text;
  v_hash text;
  n_found int;
  found_id text;
  fail harmony_fails;
  purged int;
  team harmony_team;
  label text;
  lim int;
  txt text;
  cond int;
  sat int;
  parts jsonb;
  existing_id text;
  target public.harmony_players;
  kind text;
  anon boolean;
  cnt int;
  action text;
  fb public.harmony_feedbacks;
  v_on boolean;
  except_id text;
  counts jsonb;
  sport text;
  the_date text;
  photo text;
  player_id text;
  user_id text;
  old_photo text;
begin
  p_body := coalesce(p_body, '{}'::jsonb);
  purged := harmony_purge();
  u := harmony_actor(p_token);
  select * into team from harmony_team where id = 1;

  if p_action = 'session' then
    return jsonb_build_object(
      'setupDone', coalesce(team.setup_done, false),
      'teamName', coalesce(team.team_name, ''),
      'sport', coalesce(team.sport, ''),
      'me', case when u is null then null else jsonb_build_object('id', u.id, 'name', u.name, 'role', u.role, 'playerId', u.player_id) end
    );
  elsif p_action = 'login' then
    v_name := trim(coalesce(p_body ->> 'name', ''));
    v_pin := coalesce(p_body ->> 'pin', '');
    select * into fail from harmony_fails where name = v_name;
    if found and fail.until_at is not null and fail.until_at > now() then
      return harmony_err('시도가 많아 30초 동안 잠겼습니다.');
    end if;
    v_hash := harmony_pin(v_pin);
    select count(*), min(id) into n_found, found_id
    from harmony_users
    where name = v_name and pin_hash = v_hash and active;
    if n_found <> 1 then
      insert into harmony_fails (name, n, until_at) values (v_name, 1, null)
      on conflict (name) do update set n = harmony_fails.n + 1
      returning n into cnt;
      if cnt >= 8 then
        update harmony_fails set n = 0, until_at = now() + interval '30 seconds' where name = v_name;
      end if;
      return harmony_err('이름 또는 비밀번호가 올바르지 않습니다.');
    end if;
    delete from harmony_fails where name = v_name;
    return jsonb_build_object('token', harmony_session_for(found_id));
  elsif p_action = 'logout' then
    delete from harmony_sessions where token = coalesce(p_token, '');
    return jsonb_build_object('ok', true);
  elsif p_action = 'newteam' then
    return public.harmony_new_team();
  elsif p_action = 'demo' then
    if coalesce(team.setup_done, false) and (u is null or u.role <> 'coach') then
      return harmony_err('예시 팀 불러오기는 감독만 할 수 있습니다.', 403);
    end if;
    perform harmony_seed();
    return jsonb_build_object(
      'token', harmony_session_for('ucoach'),
      'notice', '예시 팀을 불러왔습니다. 시연이 끝나면 비밀번호를 바꿔 주세요.',
      'accounts', jsonb_build_array(
        jsonb_build_object('role', '감독', 'name', 'A', 'pin', '1234'),
        jsonb_build_object('role', '매니저', 'name', 'B', 'pin', '1234'),
        jsonb_build_object('role', '선수', 'name', '다카하시 란 외 7명', 'pin', '1111')
      )
    );
  end if;

  if p_action = 'setup' then
    if coalesce(team.setup_done, false) then
      return harmony_err('이미 팀이 만들어져 있습니다.');
    end if;
    if trim(coalesce(p_body ->> 'coachName', '')) = trim(coalesce(p_body ->> 'managerName', '')) then
      return harmony_err('감독과 매니저 이름은 다르게 정해 주세요.');
    end if;
    begin
      perform harmony_clip(p_body, 'teamName', 40, true, '팀 이름');
      perform harmony_clip(p_body, 'sport', 20, true, '종목');
      perform harmony_clip(p_body, 'coachName', 30, true, '감독 이름');
      perform harmony_clip(p_body, 'managerName', 30, true, '매니저 이름');
      if char_length(trim(coalesce(p_body ->> 'coachPin', ''))) < 4 or char_length(trim(coalesce(p_body ->> 'managerPin', ''))) < 4 then
        return harmony_err('비밀번호는 4자 이상 20자 이하로 정해 주세요.');
      end if;
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    insert into harmony_users (id, role, name, pin_hash) values
      (harmony_id(), 'coach', trim(p_body ->> 'coachName'), harmony_pin(trim(p_body ->> 'coachPin'))),
      (harmony_id(), 'manager', trim(p_body ->> 'managerName'), harmony_pin(trim(p_body ->> 'managerPin')));
    update harmony_team set team_name = trim(p_body ->> 'teamName'), sport = trim(p_body ->> 'sport'), setup_done = true where id = 1;
    select id into found_id from harmony_users where role = 'coach' order by id limit 1;
    return jsonb_build_object('token', harmony_session_for(found_id));
  end if;

  if u is null then
    return harmony_err('로그인이 필요합니다.', 401);
  end if;

  if p_action = 'bootstrap' then
    return harmony_bootstrap(u, purged);
  elsif p_action = 'checkin' then
    if u.role <> 'player' then return harmony_err('컨디션 기록은 선수만 남길 수 있습니다.'); end if;
    begin
      cond := trim(coalesce(p_body ->> 'condition', ''))::int;
      sat := trim(coalesce(p_body ->> 'satisfaction', ''))::int;
    exception when others then
      return harmony_err('오늘 컨디션을 1에서 5 사이로 골라 주세요.');
    end;
    if cond < 1 or cond > 5 then return harmony_err('오늘 컨디션을 1에서 5 사이로 골라 주세요.'); end if;
    if sat < 1 or sat > 5 then return harmony_err('플레이 만족도를 1에서 5 사이로 골라 주세요.'); end if;
    begin
      txt := harmony_clip(p_body, 'highlight', 80, false, '잘된 점');
      if txt = '' and harmony_clip(p_body, 'lacking', 80, false, '부족했던 점') = '' then
        return harmony_err('잘된 점이나 부족했던 점 중 하나는 적어 주세요.');
      end if;
      parts := harmony_body(p_body -> 'body');
      the_date := harmony_today();
      select id into existing_id from harmony_checkins where player_id = u.player_id and date = the_date;
      if existing_id is null then
        insert into harmony_checkins (id, player_id, date, condition, satisfaction, body, highlight, lacking, team_note, created_at)
        values (harmony_id(), u.player_id, the_date, cond, sat, parts,
          harmony_clip(p_body, 'highlight', 80, false, '잘된 점'),
          harmony_clip(p_body, 'lacking', 80, false, '부족했던 점'),
          harmony_clip(p_body, 'teamNote', 80, false, '팀 분위기'),
          harmony_now());
      else
        update harmony_checkins set
          condition = cond, satisfaction = sat, body = parts,
          highlight = harmony_clip(p_body, 'highlight', 80, false, '잘된 점'),
          lacking = harmony_clip(p_body, 'lacking', 80, false, '부족했던 점'),
          team_note = harmony_clip(p_body, 'teamNote', 80, false, '팀 분위기')
        where id = existing_id;
      end if;
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'feedback' then
    if u.role <> 'player' then return harmony_err('피드백은 선수가 작성합니다.'); end if;
    begin
      player_id := harmony_clip(p_body, 'toId', 20, true, '대상 선수');
      if player_id = u.player_id then return harmony_err('본인에게는 남길 수 없습니다.'); end if;
      select * into target from harmony_players where id = player_id and active;
      if not found then return harmony_err('대상 선수를 다시 골라 주세요.'); end if;
      kind := coalesce(p_body ->> 'kind', '');
      if kind not in ('thanks', 'play') then return harmony_err('피드백 종류를 골라 주세요.'); end if;
      anon := case when p_body ? 'anonymous' then (p_body ->> 'anonymous')::boolean else false end;
      if kind = 'thanks' and harmony_clip(p_body, 'message', 80, false, '한마디') = '' then
        return harmony_err('전하고 싶은 한마디를 적어 주세요.');
      end if;
      if kind = 'play'
        and harmony_clip(p_body, 'situation', 200, false, '관찰한 상황') = ''
        and harmony_clip(p_body, 'positive', 200, false, '긍정적인 부분') = ''
        and harmony_clip(p_body, 'improve', 200, false, '개선하면 좋을 부분') = ''
        and harmony_clip(p_body, 'nextGoal', 200, false, '다음 목표') = '' then
        return harmony_err('경기나 훈련에서 본 내용을 한 가지 이상 적어 주세요.');
      end if;
      select count(*) into cnt from harmony_feedbacks where from_id = u.player_id and date = harmony_today();
      if cnt >= 10 then return harmony_err('하루에 남길 수 있는 피드백은 10개까지입니다.'); end if;
      insert into harmony_feedbacks (id, from_id, to_id, anonymous, kind, status, date, created_at, message, situation, positive, improve, next_goal)
      values (harmony_id(), u.player_id, player_id, anon, kind, 'pending', harmony_today(), harmony_now(),
        harmony_clip(p_body, 'message', 80, false, '한마디'),
        harmony_clip(p_body, 'situation', 200, false, '관찰한 상황'),
        harmony_clip(p_body, 'positive', 200, false, '긍정적인 부분'),
        harmony_clip(p_body, 'improve', 200, false, '개선하면 좋을 부분'),
        harmony_clip(p_body, 'nextGoal', 200, false, '다음 목표'));
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'feedback_review' then
    if u.role <> 'manager' then return harmony_err('피드백 정리는 매니저만 할 수 있습니다.'); end if;
    select * into fb from harmony_feedbacks where id = coalesce(p_body ->> 'id', '');
    if not found then return harmony_err('해당 피드백을 찾지 못했습니다.'); end if;
    action := coalesce(p_body ->> 'action', '');
    begin
      if action = 'reject' then
        update harmony_feedbacks set status = 'rejected', manager_note = harmony_clip(p_body, 'managerNote', 200, false, '메모') where id = fb.id;
        return jsonb_build_object('ok', true);
      end if;
      if action <> 'approve' then return harmony_err('처리 방법이 올바르지 않습니다.'); end if;
      update harmony_feedbacks set
        edited_message = harmony_clip(p_body, 'message', 80, false, '전달 문장'),
        edited_situation = harmony_clip(p_body, 'situation', 200, false, '관찰한 상황'),
        edited_positive = harmony_clip(p_body, 'positive', 200, false, '긍정적인 부분'),
        edited_improve = harmony_clip(p_body, 'improve', 200, false, '개선하면 좋을 부분'),
        edited_next_goal = harmony_clip(p_body, 'nextGoal', 200, false, '다음 목표'),
        manager_note = harmony_clip(p_body, 'managerNote', 200, false, '메모'),
        status = 'approved',
        reviewed = true
      where id = fb.id;
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'player' then
    if u.role = 'player' then return harmony_err('선수 추가는 감독 또는 매니저가 합니다.'); end if;
    begin
      v_name := harmony_clip(p_body, 'name', 30, true, '이름');
      txt := harmony_clip(p_body, 'number', 4, true, '등번호');
      kind := harmony_clip(p_body, 'position', 20, true, '포지션');
      v_pin := trim(coalesce(p_body ->> 'pin', ''));
      if char_length(v_pin) < 4 or char_length(v_pin) > 20 then
        return harmony_err('비밀번호는 4자 이상 20자 이하로 정해 주세요.');
      end if;
      if exists (select 1 from harmony_users x where x.active and x.name = v_name) then
        return harmony_err('같은 이름의 계정이 있습니다. 이름을 구분해 주세요.');
      end if;
      if exists (select 1 from harmony_players p where p.active and p.number = txt) then
        return harmony_err('같은 등번호가 이미 있습니다.');
      end if;
      player_id := harmony_id();
      insert into harmony_players (id, name, number, position) values (player_id, v_name, txt, kind);
      insert into harmony_users (id, role, name, pin_hash, player_id) values (harmony_id(), 'player', v_name, harmony_pin(v_pin), player_id);
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'profile' then
    if u.role <> 'player' then return harmony_err('목표와 강점은 선수 본인이 적습니다.'); end if;
    begin
      update harmony_players set
        goal = harmony_clip(p_body, 'goal', 200, false, '목표'),
        strengths = harmony_clip(p_body, 'strengths', 200, false, '강점'),
        improve = harmony_clip(p_body, 'improve', 200, false, '개선 목표')
      where id = u.player_id;
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'photo' then
    user_id := trim(coalesce(p_body ->> 'id', ''));
    if user_id !~ '^[A-Za-z0-9_-]{1,40}$' then return harmony_err('사진 대상을 확인하지 못했습니다.'); end if;
    v_on := false;
    select * into target from harmony_players where id = user_id;
    if found then
      v_on := true;
      if u.role = 'player' and target.id <> u.player_id then return harmony_err('본인 사진만 등록할 수 있습니다.'); end if;
      old_photo := target.photo;
      player_id := target.id;
    else
      select x.id, x.photo, x.role into found_id, old_photo, kind from harmony_users x where x.id = user_id;
      if not found then return harmony_err('사진 대상을 찾지 못했습니다.'); end if;
      if found_id <> u.id and u.role = 'player' then return harmony_err('본인 사진만 등록할 수 있습니다.'); end if;
      if found_id <> u.id and kind = 'player' then return harmony_err('선수 사진은 선수 화면에서 등록합니다.'); end if;
    end if;
    if coalesce((p_body ->> 'clear')::boolean, false) then
      photo := '';
    else
      photo := trim(coalesce(p_body ->> 'data', ''));
      if char_length(photo) < 32 or char_length(photo) > 700000 then
        return harmony_err('사진은 줄인 뒤에도 너무 큽니다.');
      end if;
      if left(photo, 11) <> 'data:image/' then
        return harmony_err('jpg 또는 png 사진을 골라 주세요.');
      end if;
    end if;
    if v_on then
      update harmony_players set photo = photo where id = target.id;
      update harmony_users set photo = photo where player_id = target.id;
    else
      update harmony_users set photo = photo where id = user_id;
    end if;
    return jsonb_build_object('ok', true, 'photo', photo);
  elsif p_action = 'player_update' then
    if u.role = 'player' then return harmony_err('기본 정보 수정은 감독 또는 매니저가 합니다.'); end if;
    select * into target from harmony_players where id = coalesce(p_body ->> 'id', '');
    if not found then return harmony_err('선수를 찾지 못했습니다.'); end if;
    begin
      v_name := harmony_clip(p_body, 'name', 30, true, '이름');
      txt := harmony_clip(p_body, 'number', 4, true, '등번호');
      kind := harmony_clip(p_body, 'position', 20, true, '포지션');
      photo := harmony_clip(p_body, 'height', 12, false, '신장');
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    select id into except_id from harmony_users where player_id = target.id limit 1;
    if exists (select 1 from harmony_users x where x.active and x.name = v_name and x.id <> coalesce(except_id, '')) then
      return harmony_err('같은 이름의 계정이 있습니다. 이름을 구분해 주세요.');
    end if;
    if exists (select 1 from harmony_players p where p.active and p.number = txt and p.id <> target.id) then
      return harmony_err('같은 등번호가 이미 있습니다.');
    end if;
    v_on := case when p_body ? 'active' then (p_body ->> 'active')::boolean else true end;
    update harmony_players set name = v_name, number = txt, position = kind, height = photo, active = v_on where id = target.id;
    update harmony_users set name = v_name, active = v_on where player_id = target.id;
    return jsonb_build_object('ok', true);
  elsif p_action = 'pin' then
    v_pin := trim(coalesce(p_body ->> 'newPin', ''));
    if char_length(v_pin) < 4 or char_length(v_pin) > 20 then
      return harmony_err('비밀번호는 4자 이상 20자 이하로 정해 주세요.');
    end if;
    if u.pin_hash <> harmony_pin(coalesce(p_body ->> 'oldPin', '')) then
      return harmony_err('현재 비밀번호가 올바르지 않습니다.');
    end if;
    update harmony_users set pin_hash = harmony_pin(v_pin) where id = u.id;
    return jsonb_build_object('ok', true);
  elsif p_action = 'reset-pin' then
    select id, role into found_id, kind from harmony_users where id = coalesce(p_body ->> 'id', '');
    if not found then return harmony_err('계정을 찾지 못했습니다.'); end if;
    if u.role = 'manager' and kind <> 'player' then
      return harmony_err('매니저는 선수 비밀번호만 바꿀 수 있습니다.');
    end if;
    if u.role = 'player' then
      return harmony_err('비밀번호 재설정 권한이 없습니다.');
    end if;
    v_pin := trim(coalesce(p_body ->> 'pin', ''));
    if char_length(v_pin) < 4 or char_length(v_pin) > 20 then
      return harmony_err('비밀번호는 4자 이상 20자 이하로 정해 주세요.');
    end if;
    update harmony_users set pin_hash = harmony_pin(v_pin) where id = found_id;
    return jsonb_build_object('ok', true);
  elsif p_action = 'match' then
    if u.role = 'player' then return harmony_err('경기 기록은 감독 또는 매니저가 남깁니다.'); end if;
    select * into target from harmony_players where id = coalesce(p_body ->> 'playerId', '');
    if not found then return harmony_err('선수를 골라 주세요.'); end if;
    the_date := coalesce(p_body ->> 'date', '');
    if the_date !~ '^\d{4}-\d{2}-\d{2}$' or harmony_day(the_date) > harmony_day(harmony_today()) then
      return harmony_err('오늘 이후 날짜는 적을 수 없습니다.');
    end if;
    begin
      if harmony_clip(p_body, 'recent', 300, false, '최근') = '' and harmony_clip(p_body, 'nextGoal', 300, false, '다음 목표') = '' then
        return harmony_err('최근 변화나 다음 목표 중 하나는 적어 주세요.');
      end if;
      insert into harmony_matches (id, player_id, date, opponent, minutes, role, changes, before_text, recent, next_goal, created_at)
      values (harmony_id(), target.id, the_date,
        harmony_clip(p_body, 'opponent', 40, true, '상대 또는 경기명'),
        harmony_clip(p_body, 'minutes', 4, false, '출전 시간'),
        harmony_clip(p_body, 'role', 40, false, '역할'),
        harmony_clip(p_body, 'changes', 300, false, '경기 중 변화'),
        harmony_clip(p_body, 'before', 300, false, '이전'),
        harmony_clip(p_body, 'recent', 300, false, '최근'),
        harmony_clip(p_body, 'nextGoal', 300, false, '다음 목표'),
        harmony_now());
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'stat' then
    if u.role <> 'manager' then return harmony_err('종목 기록은 매니저가 입력합니다.'); end if;
    select * into target from harmony_players where id = coalesce(p_body ->> 'playerId', '');
    if not found then return harmony_err('선수를 골라 주세요.'); end if;
    the_date := coalesce(p_body ->> 'date', '');
    if the_date !~ '^\d{4}-\d{2}-\d{2}$' or harmony_day(the_date) > harmony_day(harmony_today()) then
      return harmony_err('오늘 이후 날짜는 적을 수 없습니다.');
    end if;
    sport := coalesce(p_body ->> 'sport', '');
    counts := harmony_counts(sport, coalesce(p_body -> 'counts', '{}'::jsonb));
    if counts ? '__error' then return harmony_err(counts ->> '__error'); end if;
    begin
      insert into harmony_stats (id, player_id, date, sport, note, counts, created_at)
      values (harmony_id(), target.id, the_date, sport, harmony_clip(p_body, 'note', 40, false, '경기 또는 상대'), counts, harmony_now());
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'stat_delete' then
    if u.role <> 'manager' then return harmony_err('기록 삭제는 매니저만 할 수 있습니다.'); end if;
    delete from harmony_stats where id = coalesce(p_body ->> 'id', '');
    if not found then return harmony_err('기록을 찾지 못했습니다.'); end if;
    return jsonb_build_object('ok', true);
  elsif p_action = 'training' then
    if u.role = 'player' then return harmony_err('훈련 기록은 감독 또는 매니저가 남깁니다.'); end if;
    select * into target from harmony_players where id = coalesce(p_body ->> 'playerId', '');
    if not found then return harmony_err('선수를 골라 주세요.'); end if;
    the_date := coalesce(p_body ->> 'date', '');
    if the_date !~ '^\d{4}-\d{2}-\d{2}$' or harmony_day(the_date) > harmony_day(harmony_today()) then
      return harmony_err('오늘 이후 날짜는 적을 수 없습니다.');
    end if;
    v_on := case when p_body ? 'attended' then (p_body ->> 'attended')::boolean else true end;
    begin
      insert into harmony_trainings (id, player_id, date, attended, observation, created_at)
      values (harmony_id(), target.id, the_date, v_on, harmony_clip(p_body, 'observation', 300, true, '관찰 내용'), harmony_now());
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    return jsonb_build_object('ok', true);
  elsif p_action = 'report' then
    if u.role <> 'manager' then return harmony_err('감독 보고는 매니저가 작성합니다.'); end if;
    begin
      txt := harmony_clip(p_body, 'body', 1000, true, '보고 내용');
    exception when others then
      return harmony_err(public.harmony_msg(sqlerrm));
    end;
    insert into harmony_reports (id, date, body, author_name, created_at)
    values (harmony_id(), harmony_today(), txt, u.name, harmony_now())
    on conflict (date) do update set body = excluded.body, author_name = excluded.author_name;
    return jsonb_build_object('ok', true);
  elsif p_action = 'purge' then
    if u.role = 'player' then return harmony_err('보관 정리는 감독 또는 매니저가 합니다.'); end if;
    return jsonb_build_object('removed', purged);
  end if;

  return harmony_err('없는 요청입니다.', 404);
end;
$$;

create or replace function public.harmony_msg(p_err text)
returns text language plpgsql immutable as $$
declare msg text := p_err;
begin
  msg := regexp_replace(msg, '^P0001:\s*', '');
  if msg like 'need:%' then
    return split_part(msg, ':', 2) || ' 을(를) 입력해 주세요.';
  end if;
  if msg like 'long:%' then
    return split_part(msg, ':', 2) || ' 은(는) ' || split_part(msg, ':', 3) || ' 자까지 적을 수 있습니다.';
  end if;
  if position('중복' in msg) > 0 or position('duplicate' in msg) > 0 then
    return '같은 기록이 이미 있습니다.';
  end if;
  return '입력 내용을 확인해 주세요.';
end;
$$;

revoke all on function public.harmony_today() from public, anon, authenticated;
revoke all on function public.harmony_now() from public, anon, authenticated;
revoke all on function public.harmony_day(text) from public, anon, authenticated;
revoke all on function public.harmony_pin(text) from public, anon, authenticated;
revoke all on function public.harmony_id() from public, anon, authenticated;
revoke all on function public.harmony_err(text, int) from public, anon, authenticated;
revoke all on function public.harmony_clip(jsonb, text, int, boolean, text) from public, anon, authenticated;
revoke all on function public.harmony_body(jsonb) from public, anon, authenticated;
revoke all on function public.harmony_counts(text, jsonb) from public, anon, authenticated;
revoke all on function public.harmony_purge() from public, anon, authenticated;
revoke all on function public.harmony_actor(text) from public, anon, authenticated;
revoke all on function public.harmony_session_for(text) from public, anon, authenticated;
revoke all on function public.harmony_bootstrap(public.harmony_users, int) from public, anon, authenticated;
revoke all on function public.harmony_seed() from public, anon, authenticated;
revoke all on function public.harmony_msg(text) from public, anon, authenticated;
create or replace function public.harmony_new_team()
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  delete from harmony_stats;
  delete from harmony_reports;
  delete from harmony_trainings;
  delete from harmony_matches;
  delete from harmony_feedbacks;
  delete from harmony_checkins;
  delete from harmony_sessions;
  delete from harmony_fails;
  delete from harmony_users;
  delete from harmony_players;
  update harmony_team set team_name = '', sport = '', setup_done = false where id = 1;
  return jsonb_build_object('ok', true);
end;
$$;

revoke all on function public.harmony_call(text, jsonb, text) from public;
revoke all on function public.harmony_new_team() from public;
grant execute on function public.harmony_new_team() to anon, authenticated;
grant execute on function public.harmony_call(text, jsonb, text) to anon, authenticated;

do $$
begin
  if not coalesce((select setup_done from public.harmony_team where id = 1), false) then
    perform public.harmony_seed();
  end if;
end $$;
