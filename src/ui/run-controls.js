// Copyright (c) dendr000. MIT License.
// 지금 돌고 있는 것에 따라 실행·중지 버튼을 누를 수 있는지 정한다. 화면(DOM)을 몰라서 Node 시험에서도 쓴다.
(function (root) {
  // running: 한 번 실행·컴파일 확인 중, casesRunning: 케이스 전부 실행 중, external: 제출 전 점검이 실행을 쓰는 중
  function runControls({ running, casesRunning, external }) {
    const canStop = running || casesRunning
    return { canRun: !canStop && !external, canStop }
  }

  const api = { runControls }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.runControlsLib = api
})(typeof window !== 'undefined' ? window : globalThis)
