# 리더보드 서버 켜기 (Supabase, 무료)

1. https://supabase.com 에 가입하고 **New project**를 만든다 (지역: Northeast Asia (Seoul) 추천, DB 비밀번호는 아무거나 저장해 둔다).
2. 왼쪽 **SQL Editor** → **New query**에 `tools/leaderboard/supabase.sql` 내용을 통째로 붙여 넣고 **Run**.
3. **Project Settings → API Keys**에서 두 값을 복사한다.
   - Project URL (예: `https://abcdefgh.supabase.co`, Project Settings → Data API 에 있음)
   - 공개 키: 새 프로젝트는 **Publishable key**(`sb_publishable_...`), 예전 프로젝트는 **anon public**(`eyJ...`). 둘 다 게임 코드에 들어가는 공개용 키다. **Secret key·service_role 키는 절대 쓰지 않는다.**
4. GitHub 저장소 **Settings → Secrets and variables → Actions → Variables** 탭에 두 변수를 만든다. 다음 main 배포부터 리더보드가 켜진다.
   - `SUPABASE_URL` = Project URL
   - `SUPABASE_KEY` = 공개 키
5. 내 컴퓨터에서 빌드할 때는 저장소 루트의 `.env`에 넣는다.
   ```
   VITE_SUPABASE_URL=https://abcdefgh.supabase.co
   VITE_SUPABASE_ANON_KEY=sb_publishable_...
   ```

## 구조
- 표 `scores`: 기기(player_id)마다 최고 기록 한 줄. 누구나 읽기만 가능.
- 함수 `submit_score`: 더 높은 점수일 때만 기록을 바꾸고, 닉네임은 늘 최신으로. 게임 공식으로 나올 수 없는 점수는 거른다.
- 함수 `score_rank`: 내 순위.
- 점수 공식은 `src/systems/Leaderboard.ts`의 `calcScore`.

## 한계
- 기기 단위 기록이라 브라우저 데이터를 지우면 새 사람으로 잡힌다 (닉네임은 같아도 다른 줄).
- 점수는 브라우저가 계산해 보내므로, 마음먹고 조작하면 상한 안의 가짜 점수는 막을 수 없다. 이상한 기록은 Supabase Table Editor에서 지우면 된다.
- claude.ai 아티팩트 판은 외부 서버 접속이 막혀 있어 이 기기 기록만 보인다.
