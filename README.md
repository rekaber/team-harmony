# TEAM HARMONY

감독, 매니저, 선수가 인터넷으로 같은 팀 기록을 보는 페이지입니다. 화면은 GitHub Pages에 두고, 로그인과 기록은 Supabase에 둡니다. PC에서 폴더로 실행하는 프로그램은 `harmony` 폴더에 그대로 있습니다.

공개 주소는 저장소를 올린 뒤 `https://rekaber.github.io/team-harmony/` 입니다.

## 연결 순서

1. [Supabase](https://supabase.com)에서 새 프로젝트를 만듭니다. 제주 부동산 프로젝트와 섞지 않습니다.
2. SQL Editor에 `supabase/schema.sql` 내용 전체를 붙여 넣고 실행합니다. 예시 팀과 시연 계정이 만들어집니다.
3. Project Settings → API 의 Project URL 과 `anon` `public` 키를 `js/config.js` 에 넣습니다. `service_role` 키는 넣지 않습니다.
4. 이 저장소를 GitHub `rekaber/team-harmony` 의 `main` 브랜치에 올립니다.
5. 저장소 Settings → Pages → Branch `main`, 폴더 `/ (root)` 로 저장합니다.
6. 주소가 열리면 감독 A, 매니저 B 로 들어가 비밀번호를 바꾼 다음 실제 선수 기록을 사용합니다.

시연 계정은 감독 A / 1234, 매니저 B / 1234, 선수 비밀번호 1111 입니다. 이 저장소는 공개될 수 있으므로, 실제 팀 기록을 넣기 전에 비밀번호를 바꿉니다.

감독은 피드백 원문과 팀 분위기 메모를 보지 않습니다. 매니저가 고친 문장만 선수에게 전달됩니다. 이 구분은 브라우저가 아니라 Supabase 함수 안에서 적용됩니다.
