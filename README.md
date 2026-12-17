# 위플랫폼 스튜디오

평판 · 소재 제작 · 광고 데이터 통합 대시보드. 프런트(`index.html`, `app.js`, `data.js`, `style.css`)와 백엔드(`server.js`)로 구성됩니다.
백엔드가 없으면(정적 호스팅) 프런트가 자동으로 **로컬 데모 모드**(브라우저 저장, 샘플 로그인)로 동작합니다.

## 배포 (Cloudflare Workers · 무료)

현재 운영 주소: https://weplatform-studio.tonibae1004.workers.dev

```powershell
cd studio/worker
npx wrangler deploy
```

`studio/worker/index.js`가 /api/*를 처리하고 `studio/public`이 화면입니다. 데이터는 Workers KV, 광고 지표는 6시간마다 자동 갱신됩니다. 비밀값은 `npx wrangler secret put 이름`으로 넣습니다(필수: `STUDIO_SESSION_SECRET`). `studio/server.js`(Node)는 로컬 개발용입니다.

## 실행 (로컬 Node)

```powershell
node studio/server.js
```

기본 계정 `weplatform01`(직원) · `bobw01`(고객사)은 해시로 내장돼 있어 바로 로그인됩니다. **운영 전 비밀번호를 바꾸려면** 아래 환경변수를 설정하세요(설정하면 내장 값 대신 사용). `NODE_ENV=production`에서는 `STUDIO_SESSION_SECRET`이 필수입니다.

`STUDIO_PW_WEPLATFORM01`, `STUDIO_PW_BOBW01`, `STUDIO_SESSION_SECRET`

## 환경변수 (비밀 값은 코드·채팅에 적지 말고 서버 환경변수에만)

| 변수 | 용도 |
| --- | --- |
| `STUDIO_PORT` | 포트 (기본 3300) |
| `STUDIO_DATA_FILE` | 상태 저장 파일 (기본 `data/studio.json`). Render 무료 플랜은 디스크가 초기화되므로 유료 디스크 또는 DB 필요 |
| `NAVER_SEARCHAD_KEY` / `_SECRET` / `_CUSTOMER` | 검색량 조회 (네이버 검색광고 키워드 도구) — 구현됨 |
| `IG_USER_ID` (+ `META_ACCESS_TOKEN`) | 인스타그램 계정 자동 분석·해시태그 인기게시물. 우리 쪽 인스타그램 비즈니스 계정 ID와 `instagram_basic`·`pages_read_engagement` 권한 토큰 필요. 대상은 공개 비즈니스/크리에이터 계정 |
| `SLACK_WEBHOOK_URL` | Slack 알림 (서버 `/api/notify`). VOC 통합 수신함 화면은 삭제되어 현재 화면에서는 쓰지 않음 |
| `HIGGSFIELD_API_KEY` | 이미지·영상 생성 — 어댑터 자리만 있음 (`/api/generate/:kind`) |
| `GOOGLE_ADS_DEVELOPER_TOKEN`, `META_ACCESS_TOKEN`, `GA4_PROPERTY_ID`, `KAKAO_ALIMTALK_KEY` | 연동 상태 표시만 구현, 데이터 수집은 미구현 |

## API

`GET /api/ig/discover?q=` (검색어 → 실제 인스타그램 계정) · `POST /api/ig/resolve` (링크·핸들 → 계정 정보) · `POST /api/ig/send` (이메일·인스타 DM 발송, 직원만) · `POST /api/rep/collect` (링크 최대 5개 → 원문·댓글 수집 + 감성 분석) · `POST /api/login` · `POST /api/logout` · `GET /api/me` · `GET /api/state` · `PUT /api/state/:key` · `GET /api/integrations` · `GET /api/keywords?q=` · `POST /api/notify` · `POST /api/generate/:kind`

고객사 계정은 자기 브랜드 데이터만 받고, `lib/events/camps/ugc/noti/inboxState/kwHist/rep/idb/htag/influencers` 키와 **관리 화면의 모니터링 설정**(SNS 채널 링크 `platforms`, 핵심 키워드 `brands[].kw`, 경쟁사 `competitors`)을 저장할 수 있습니다. 모니터링 설정은 서버가 자기 브랜드 몫만 바꾸고 다른 브랜드·직원 설정은 그대로 둡니다 (브랜드 이름 변경·추가 불가, 고객사 경쟁사는 브랜드별 최대 10개). API 연동·광고 계정·카테고리·Meta 토큰은 직원만 설정합니다.

## 평판·리뷰 실데이터 수집 (`studio/worker/rep.mjs`, Worker·Node 공용)

평판 › **브랜드 관리**에서 브랜드 키워드로 채널별 언급을 한 번에 모읍니다 — 네이버 블로그·카페·뉴스·웹문서/커뮤니티(네이버 검색 API 키 필요), 구글 뉴스, 유튜브(키 없이 검색), 인스타그램(Meta 토큰, 브랜드명 해시태그), X(X_BEARER_TOKEN), 스레드(THREADS_ACCESS_TOKEN). 화면 구성: ① 채널별 언급 분포 막대그래프 + 채널별 우선 대응 부정 이슈(대응 완료 체크) ② 긍정/부정 비율과 키워드 TOP 10(누르면 해당 글), 주요 긍·부정 글 ③ 주제별 이슈 비율(CS·A/S, 고객 응대, 제품·서비스, 효과·성능, 가격, 디자인, 배송·재고, 브랜드 인지·홍보) ④ 링크 등록 → 실데이터 수집(유튜브 영상 댓글 포함, YOUTUBE_API_KEY가 있으면 공식 API 사용). 검색 결과는 브랜드별 최근 500건까지 보관하고, 각 언급을 누르면 원문 링크가 새 탭으로 열립니다.

| 링크 | 가져오는 데이터 |
| --- | --- |
| 네이버 블로그 (`blog.naver.com/아이디/글번호`, 모바일·PostView·naver.me 포함) | 제목·작성자·작성일·본문 + 댓글(최대 300) |
| 네이버 카페 (`cafe.naver.com/카페/글번호`, `f-e/cafes/…`) | 공개 글: 제목·작성자·본문·조회수 + 댓글. 회원 전용 글은 수집 불가로 표시(언급 통계 제외) |
| 네이버 쇼핑라이브 (`view.shoppinglive.naver.com/lives·replays/번호`) | 방송 제목·진행자·상품 + 채팅/댓글(최대 300) |
| 인스타그램 게시물·프로필 | 공개 미리보기(캡션·좋아요·댓글 수). 우리 비즈니스 계정 게시물은 `META_ACCESS_TOKEN`·`IG_USER_ID` 설정 시 Graph API로 캡션·댓글 |
| 그 밖의 웹페이지 | 제목·OG 설명·본문 |

감성 판정은 한국어 감성 사전 + 부정어(`안 좋아`, `좋지 않`, `나쁘지 않`)·역접(`~지만`, `~는데` 뒤 절 가중) 규칙이며, 외부 패키지 없이 동작합니다.

## 인플루언서 발굴·등록 · 컨택 발송 (`studio/worker/sns.mjs` · `ig.mjs`)

- **주제 카테고리별 인스타그램 인플루언서 (팔로워순)**: 카테고리(관리 › 인플루언서 카테고리, 기본 10개 — 뷰티·스킨케어 · 패션·잡화 · 라이프스타일·인테리어 · 푸드·맛집·카페 · 육아·패밀리 · 헬스·웰니스·러닝 · 여행·액티비티 · 테크·가전·리뷰 · 재테크·커리어·자기계발 · 반려동물·컬처, 카테고리마다 설명·해시태그 편집 가능)의 해시태그로 **인스타그램 해시태그 인기 게시물**(Meta Graph API `ig_hashtag_search` · `top_media`)을 가져와 게시물 작성자를 공식 oEmbed(`instagram_oembed`)로 확인하고, 팔로워·게시물·최근 게시물 반응은 Business Discovery로 확인해 팔로워순으로 보여 줍니다 (`POST /api/ig/category`). 결과는 카테고리별로 저장(`idb`)되어 「더 찾기」마다 쌓이고, 해시태그 ID와 최근 7일 사용 해시태그(인스타그램 한도 7일 30개)는 `htag`에 저장해 같은 해시태그는 다시 세지 않습니다. 연동 확인: 관리 › API 연동 › 「연동 확인」(`GET /api/ig/metacheck`).
- **주의**: 인스타그램은 Cloudflare 서버의 공개 페이지 요청에 429(요청 제한)로 응답합니다. 그래서 운영(Worker)에서는 공개 페이지 대신 공식 API(Business Discovery · oEmbed)로만 계정을 확인하며, 비즈니스·크리에이터 계정만 팔로워 확인이 됩니다 (개인 계정은 확인 불가로 제외).
- **링크로 계정 찾기**: 5개 채널의 게시물·영상·프로필 링크를 붙여넣으면 키 없이 바로 실제 계정 정보를 가져옵니다 (`POST /api/sns/resolve`, 작성자 자동 확인).
- **발송** (컨택 관리 › 메시지 보내기 오른쪽 위 「발송」): 이메일은 실제로 발송됩니다 — BREVO_API_KEY 가 있으면 Brevo(contact@weplatform.kr), 없으면 메일 사이트와 같은 Gmail 계정으로 중계 Worker(weplatform-mail-relay, 서비스 바인딩)를 거쳐 SMTP 발송하고 답장 주소는 contact@weplatform.kr 입니다. 이메일이 없는 계정은 발송 표에서 바로 입력할 수 있고, 「메일 테스트 발송」으로 내 메일에 먼저 받아볼 수 있습니다. 인스타 DM은 Messenger Platform for Instagram API로 발송하지만, 인스타그램 정책상 API DM은 상대가 먼저 메시지를 보낸 계정에 24시간 안에만 가능하고 일반 계정에 보내려면 앱 검수(instagram_manage_messages 고급 액세스)가 필요합니다. 그래서 처음 연락하는 계정은 「DM 열기」(개인화 문구 복사 + ig.me DM 창) 후 「보냄 처리」합니다. 발송하면 상태가 컨택함으로 바뀌고 3일 뒤 팔로업 예정일이 잡힙니다.

| 기능 | 서버 비밀값 (`npx wrangler secret put 이름`) |
| --- | --- |
| 카테고리별 인플루언서 — 네이버 검색 (후보 출처) | `NAVER_CLIENT_ID` · `NAVER_CLIENT_SECRET` — 또는 관리 › API 연동 › 네이버 검색 API에 붙여넣고 「저장하고 연결 확인」 (직원만, 실제 검색이 되어야 KV `cfg:naver`에 저장, 화면으로 내보내지 않음). 네이버 개발자센터 앱의 사용 API에 「검색」 필수. 블로그·웹 글 속 @계정·「인스타: 아이디」를 모으고, 실행할 때마다 검색어·페이지를 넘겨 새 후보를 찾음 |
| 검색어 검색 — 유튜브 (구독자·조회수 정확) | `YOUTUBE_API_KEY` (Google Cloud, 무료 할당량) |
| 검색어 검색 — X | `X_BEARER_TOKEN` (X API 유료 요금제) |
| 검색어 검색 — 스레드 | `THREADS_ACCESS_TOKEN` (threads_keyword_search · threads_profile_discovery) |
| 카테고리별 인플루언서 — 게시물 작성자 확인 | Meta 앱의 「Meta oEmbed Read」 **고급 액세스**(비즈니스 인증 + 앱 검수 필요). 승인 전에는 해시태그 검색을 건너뛰고(주 30개 한도 절약) 네이버 검색 후보만 확인. 참고: Meta는 해시태그·Business Discovery 응답의 캡션에서 @멘션을 지워서 돌려줌 |
| 카테고리별 인플루언서 — 인스타 해시태그 | `META_ACCESS_TOKEN` · `IG_USER_ID` — 또는 관리 › API 연동 › 인스타그램 해시태그 API에 토큰을 붙여넣고 「저장하고 연동 확인」 (직원 계정만, 확인을 통과해야 KV `cfg:meta`에 저장, 화면으로는 다시 내보내지 않음, 서버 비밀값보다 우선, 계정 ID는 비우면 자동 탐색) |
| 계정 팔로워 확인 (Business Discovery) | 토큰 권한 6개 필요: instagram_basic · instagram_manage_insights · pages_show_list · pages_read_engagement · business_management · ads_read (시스템 사용자 토큰은 ads_read 필수). 저장할 때 빠진 권한을 알려 줌 |
| 이메일 발송 | Gmail 중계: `GMAIL_USER` · `GMAIL_APP_PASSWORD` · `MAIL_RELAY_SECRET` — `studio/worker` 에서 `.\connect-mail.ps1` 실행 시 메일 사이트 .env 에서 옮겨 넣음 (발신자 이름·답장 주소는 wrangler.toml [vars]). 또는 `BREVO_API_KEY` (+ `MAIL_FROM`) — 있으면 우선 |
| 인스타 DM API | `META_PAGE_TOKEN` · `FB_PAGE_ID` (권한 `instagram_manage_messages`) |

## 알려진 한계

- 콘텐츠·일정 등 일부 데이터는 아직 브랜드별로 분리 저장되지 않아 고객사 저장이 전체 값을 덮어씁니다.
- 광고 지표·경쟁사 소재는 아직 샘플 데이터입니다. 리뷰·브랜드 평판은 수집한 링크의 실데이터를 쓰고, 수집 전에는 대시보드 키워드 분석에 샘플 표시가 붙습니다.


개인정보처리방침: `/privacy` (Meta 앱 라이브 전환·앱 검수에 쓰는 URL)