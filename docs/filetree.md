# 파일 구조

```text
Puliteo/
  README.md  CLAUDE.md  CHANGELOG.md  LICENSE  package.json
  assets/icons/        화면에서 쓰는 아이콘(sun, moon, monitor, menu)
  build/               앱 아이콘 (icon.svg 원본, icon.ico, icon.png)
  docs/
    plans/00-master-plan.md   마스터 계획서
    plans/01-statement-tab.md  지문 탭 계획서
    plans/02-editor-assist.md  편집기 보조 기능 계획서
    plans/03-editor-convenience.md  편집기 편의 기능 계획서(인텔리제이 키 등)
    features/app-shell.md     앱 뼈대·테마 설명
    features/problem-list.md  문제 목록·검색 설명
    features/editor.md        편집기·저장 설명
    features/run.md           실행 패널·러너 설명
    features/test-cases.md    시험 케이스 설명
    features/function-problems.md 함수 작성 문제 시험 설명
    features/shortcuts.md      단축키와 편의 기능 설명
    features/statement.md      지문 탭 설명
    features/menubar-keymap.md 메뉴바·단축키 설정 설명
    features/submit-check.md   제출 전 점검 설명
    features/settings.md       환경 설정 설명
    features/mobile-access.md  폰 접속 설명
    features/progress.md       진행 현황 설명
    features/storage-safety.md 저장 파일 보호와 자동 백업 설명
    troubleshooting.md        문제 해결 기록
    filetree.md               이 문서
  electron/
    main.js            메인 프로세스(창, AppUserModelId, IPC 등록)
    preload.js         화면에 노출하는 함수(runnerApi, 허용 목록 방식)
    ipc-handlers.js    화면 요청 처리(앱 정보, 설정, 폴더 선택, 문제 스캔)
    core/
      scanner.js       문제 폴더를 읽어 단계·문제·파일 목록 생성
      settings.js      설정(문제 폴더 경로, 시간 제한, 폰 접속) 저장·불러오기
      mobile-auth.js   폰 접속 보안 부품(사설 주소 검사, 토큰, 실패 횟수 제한)
      mobile-server.js 폰용 읽기 전용 웹 서버
      mobile-control.js 폰 접속 켜기·끄기와 접속 주소
      solution-files.js  풀이 파일 읽기·저장·되돌리기(경로 검사 포함)
      process-runner.js  외부 프로그램 실행(시간 제한·출력 상한·중지)
      run-service.js   임시 폴더에서 컴파일·실행하고 정리
      check-service.js 자동 컴파일 점검(실행하지 않음)
      tool-locator.js  javac/java/python 위치 찾기
      code-backup.js   풀이 코드를 덮기 전 백업
      json-file.js     앱 데이터 JSON 파일 읽기·쓰기·백업(케이스·지문·SQL 묶음·설정 공용)
      case-store.js    시험 케이스 저장(cases.json)
      code-hash.js     코드 정규화와 해시(진행 현황)
      progress-status.js  문제별 진행 정보(시작 코드와 비교)
      output-compare.js  기대/실제 출력 비교
      exact-json.js    큰 정수를 잃지 않는 JSON 읽기·쓰기
      json-compare.js  함수 문제 반환값(JSON) 비교
      harness/java-harness.js  Java 함수 문제 호출 코드 생성
      runners/         언어별 러너(index.js 목록, java.js, python.js, javascript.js, c-family.js, sql.js, sql-script.cjs, sql-presets/ 기본 데이터 .sql)
    core/sql-preset-store.js  SQL 기본 데이터 수정본·사용자 묶음 저장소
    core/close-guard.js        창 닫기 순서(저장 기다리기, 묻는 동안 멈추기)
    core/migrate-user-data.js  옛 이름(AcademicRunner) 설정 폴더에서 설정·통과 기록 가져오기
    core/statement-store.js    지문(글·이미지) 저장소(설정 폴더에만 저장)
    core/statement-examples.js 지문 글에서 예시를 찾아 케이스 후보로 바꾸기
    core/sql-tables.js    SQL 표 보기: 풀이에서 쓸 수 있는 표의 열·내용 조사(메모리 DB)
  samples/             샘플 문제 5개의 시작 코드(+ original, README)
  scripts/
    make-icon.cjs      icon.svg 에서 icon.ico 생성
    package-win.js     exe 패키징(허용 목록 방식)
    verify-exe.ps1     exe 파일 정보·아이콘 확인
    vendor-monaco.js   Monaco 편집기 부품을 src/vendor 로 복사
  src/
    index.html  renderer.js  theme.js
    styles/tokens.css  styles/app.css  styles/problem-list.css  styles/editor.css  styles/run-panel.css  styles/menubar.css
    vendor/monaco/     편집기 부품(복사본, git 제외)
    ui/problem-list.js    왼쪽 문제 목록 그리기
    ui/problem-filter.js  검색·단계 필터(순수 함수)
    ui/editor-pane.js     편집 영역(탭, 저장 상태, 복사·되돌리기, 충돌 안내)
    ui/monaco-loader.js   Monaco 불러오기
    ui/leave-guard.js     떠나기 전 저장과 확인(순수 로직)
    ui/confirm-dialog.js  앱 디자인의 확인 창
    ui/generate-dialog.js 만들 코드를 고르는 창
    ui/autosaver.js       자동 저장 조율(순수 로직)
    ui/cases-panel.js     케이스 탭(목록·편집·전부 실행·결과)
    ui/run-panel.js       실행 패널(입력·출력 탭, 실행·중지·컴파일, 단축키)
    ui/run-summary.js     실행 결과 한 줄 요약(순수 함수)
    ui/run-controls.js    실행·중지 버튼을 누를 수 있는지 판단(순수 함수)
    ui/snippet-data.js    단축 입력(스니펫) 목록(순수 데이터)
    ui/snippet-data-more.js  C/C++/SQL 단축 입력 목록
    ui/sql-presets-dialog.js  SQL 기본 데이터 편집 창
    ui/sql-name.js        표 이름으로 조회문 만들기(순수 함수)
    ui/sql-tables-panel.js    실행 패널의 "표" 탭(SQL 전용)
    ui/statement-panel.js     실행 패널의 "지문" 탭(글·이미지 붙여 두기, 예시를 케이스로)
    ui/snippets.js        스니펫을 편집기에 등록
    ui/java-classes.js    같은 파일의 내 클래스 필드·메서드 읽기(순수 함수)
    ui/new-completion.js  new 뒤 클래스 제안과 꺾쇠 자동 닫기 판단(순수 함수)
    ui/param-hints.js     매개변수 이름 힌트 계산(순수 함수)
    ui/java-syntax.js     괄호·키워드 중복·조건식 =·리터럴 타입 점검(순수 함수)
    ui/java-arity.js      메서드·생성자 인수 개수 점검(순수 함수)
    ui/java-scope.js      변수 선언·범위 점검(순수 함수)
    ui/java-diagnostics.js 타입 오타·빠진 import 점검과 위 점검 합치기(순수 함수)
    ui/java-editor-features.js 위 둘을 Monaco 에 연결
    ui/code-tokens.js     코드를 낱말·기호·문자열·주석으로 나누기(들여쓰기 정리와 Java 이름 찾기용)
    ui/reindent.js        들여쓰기 정리: 줄 앞 공백 계산(순수 함수)
    ui/java-chain-types.js 표준 메서드가 돌려주는 타입 표(순수 함수)
    ui/java-lambda-types.js 표준 메서드에 넣는 람다(p -> ...)의 매개변수 타입(순수 함수)
    ui/java-symbols.js    Java 선언과 쓰인 자리를 연결(순수 함수)
    ui/java-rename.js     이름 바꾸기·정의 찾기·메서드 목록 계산(순수 함수)
    ui/java-usages.js     같은 변수가 쓰인 곳 찾기(강조, 쓰인 곳 찾기용. 순수 함수)
    ui/java-generate.js   생성자·getter·setter·toString·equals 만들기(순수 함수)
    ui/java-navigation.js 위 기능을 Monaco 에 연결(F2, F12, Shift+F12, Ctrl+Shift+O, 강조)
    ui/java-cursor.js     커서 자리의 제안 목록·인수·메서드 설명 찾기(순수 함수)
    ui/java-expression-type.js 계산식(a + b 등)의 종류 구하기(순수 함수)
    ui/java-variable-names.js 새 변수의 종류를 글로 쓰고 이름 고르기(순수 함수)
    ui/java-extract.js    변수로 빼기 계산(순수 함수)
    ui/java-extract-place.js 변수를 넣을 문장 찾기, 옮기면 안 되는 자리(순수 함수)
    ui/java-effects.js    코드가 읽고 바꾸는 것을 모아 순서를 바꿔도 되는지 보기(순수 함수)
    ui/java-postfix.js    식 뒤에 붙이는 단축 입력(x.sout 등) 계산(순수 함수)
    ui/java-signature-help.js 인수 안내와 메서드 설명을 Monaco 에 연결
    ui/model-cache.js     최근 파일의 되돌리기 기록과 커서 자리 기억
    ui/java-imports.js    빠진 import 를 넣을 자리와 글자 계산(순수 함수)
    ui/java-quick-fix.js  Ctrl+. 빠른 수정(import 넣기, 오타 고치기)
    ui/compile-errors.js  오류 글자에서 줄·칸·설명 읽기(순수 함수)
    ui/compile-marks.js   컴파일 오류를 편집기 밑줄로 표시
    ui/live-check.js      자동 점검을 언제 할지 결정(순수 로직)
    ui/output-links.js    출력의 오류 위치를 누를 수 있게 하기
    ui/member-data.js     점 자동 완성 목록과 변수 종류 짐작(순수 함수)
    ui/member-completion.js 점 자동 완성을 편집기에 등록
    ui/problem-nav.js     이전/다음 문제 계산(순수 함수)
    ui/keymap.js          동작 목록·기본 키·충돌 검사·저장(순수 로직)
    ui/shortcuts.js       동작 등록소와 키 처리
    ui/menubar.js         최상단 메뉴바
    ui/focus-trap.js      대화창 안에서만 Tab 이 돌게 함
    ui/keymap-dialog.js   단축키 설정 창
    ui/editor-settings.js 편집기 설정 기본값·검사·저장(순수 로직)
    ui/editor-settings-dialog.js 환경 설정 창
    ui/mobile-section.js  환경 설정 창의 폰 접속 부분
    mobile/               폰 브라우저용 화면(index.html, m.css, m.js)
    ui/storage-notice.js  저장 파일 문제를 알리는 위쪽 안내 줄
    ui/about-dialog.js    정보 창
    ui/submit-check.js    제출 전 점검 규칙(순수 함수)
    ui/submit-flow.js     제출 전 점검 진행과 결과 창
    ui/progress.js        진행 상태 판단·통과 기록·집계(순수 함수)
  test/
    package-lock.test.js    부품 목록의 버전이 실제와 맞는지 점검
    packaging.test.js       아이콘·메인 프로세스·패키징 설정 점검
    scanner.test.js         스캐너(임시 폴더)
    problem-filter.test.js  검색·필터
    solution-files.test.js  파일 읽기·저장·충돌·되돌리기
    leave-guard.test.js     저장 못 한 내용이 있을 때 닫기·떠나기
    autosaver.test.js       자동 저장 타이밍
    process-runner.test.js  프로세스 실행(제한·중지·입력)
    run-service-java.test.js  Java 컴파일·실행(실제 javac)
    run-service-script.test.js  Python·JS 실행(실제 실행)
    monaco-korean.test.js   편집기 한국어 번역 복사와 불러오기
    java-cursor.test.js     이어 쓰는 자동 완성, 인수 안내, 타입 표와 제안 목록을 실제 JDK 와 대조
    java-postfix.test.js    뒤에 붙이는 단축 입력으로 만든 코드를 실제로 컴파일, 계산식의 종류를 Java 와 대조
    java-rename.test.js     이름을 바꾼 코드를 실제로 컴파일·실행해 비교, 정의 찾기, 메서드 목록
    java-usages.test.js     쓰인 곳이 이름 바꾸기와 같은지, 값을 바꾸는 곳 구분
    java-generate.test.js   만든 코드의 모양과 자리, 실제로 컴파일·실행
    java-extract.test.js    지어낸 코드의 식을 하나씩 모두 빼서 컴파일하고 출력 비교
    fixtures/java-extract/  위 시험에 쓰는 지어낸 코드와, 여러 벌을 한 번에 컴파일·실행하는 도구
    fixtures/java-rename/   이름 바꾸기와 변수로 빼기 시험에 쓰는 지어낸 Java 코드
    reindent.test.js        들여쓰기 정리
    model-cache.test.js     최근 파일 기억(개수 제한, 비우기, 파일 비교)
    java-imports.test.js    import 넣기와 빠른 수정
    check-service.test.js   자동 점검이 실행하지 않는지, 멈춤, 임시 폴더 정리
    live-check.test.js      자동 점검 시점(가짜 시계)
    compile-errors.test.js  오류 위치 읽기(실제 컴파일러 포함)
    run-summary.test.js     결과 요약
    run-controls.test.js    실행·중지 버튼 상태
    code-backup.test.js     덮기 전 코드 백업
    json-file.test.js       JSON 파일 읽기·쓰기·백업
    storage-safety.test.js  깨짐·잠김 때 네 저장소가 자료를 지키는지
    case-store.test.js      케이스 저장
    output-compare.test.js  출력 비교
    run-service-cases.test.js  케이스 전부 실행
    json-compare.test.js    반환값 비교
    java-harness.test.js    Java 호출 코드 생성
    run-service-function.test.js  함수 문제 실행
    problem-nav.test.js     이전/다음 문제 계산
    keymap.test.js          단축키 표·충돌·저장
    editor-settings.test.js 편집기 설정 검사·저장·알림
    mobile.test.js          폰 접속(보안·서버·설정·제어)
    submit-check.test.js    제출 전 점검 규칙
    theme-colors.test.js    라이트·다크의 스크롤 막대 색 설정
    progress.test.js        진행 상태·통과 기록·집계
    progress-status.test.js 코드 정규화·해시, 시작 코드와 비교
    snippet-data.test.js    스니펫 목록 형식
    snippets.test.js         점 뒤 등 단축 입력이 뜨면 안 되는 자리
    run-service-sql-c.test.js  SQL 실행·C/C++ 러너 준비 단계
    sql-preset-store.test.js  SQL 기본 데이터 저장소와 묶음 선택
    sql-name.test.js        조회문의 표 이름 감싸기
    sql-tables.test.js      SQL 표 보기(표·열·행 조사)
    samples.test.js         샘플 문제 폴더와 기본 문제 폴더 선택
    statement-store.test.js    지문 저장소 시험
    statement-examples.test.js 예시 추출 시험
    migrate-user-data.test.js  설정 폴더 이전 시험
    repo-rules.test.js      지문 파일·외부 문제 사이트 연동이 없는지 점검
    member-data.test.js     변수 종류 짐작·점 자동 완성 목록
    new-completion.test.js  new 뒤 제안·꺾쇠 자동 닫기
    param-hints.test.js     매개변수 이름 힌트
    java-diagnostics.test.js 타입 오타·빠진 import 점검
    java-checks.test.js     괄호·키워드 중복·리터럴·변수 범위 점검
    tool-cache.test.js      도구 위치 캐시(못 찾음·사라짐 재탐색)
    interactive-input.test.js  실시간 입력(콘솔처럼)
    settings-timeout.test.js  시간 제한 설정
```
