-- 이미 실행한 프로젝트에 새 팀 만들기만 추가할 때 SQL Editor에서 한 번 실행합니다.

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

revoke all on function public.harmony_new_team() from public;
grant execute on function public.harmony_new_team() to anon, authenticated;
