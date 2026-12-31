// Copyright (c) dendr000. MIT License.
// 자동 컴파일 점검을 언제 할지 정한다(순수 로직이라 시험할 수 있다). 입력을 멈추고 잠시 뒤 한 번만 점검한다.
(function (root) {
  const DELAY_MS = 1200

  // deps: {
  //   snapshot(): 지금 코드의 사본 또는 null, check(snapshot): Promise<result>, cancel(): 돌고 있는 점검 멈추기,
  //   apply(snapshot, result): 밑줄 표시, isEnabled(), isHidden(): 창이 가려져 있는가, setTimer, clearTimer
  // }
  function createLiveCheck(deps) {
    const setTimer = deps.setTimer || ((fn, ms) => setTimeout(fn, ms))
    const clearTimer = deps.clearTimer || ((t) => clearTimeout(t))
    const missing = new Set() // 컴파일러를 찾지 못한 언어(파일을 다시 열 때까지 묻지 않는다)
    let timer = null
    let serial = 0
    let checking = 0 // 돌고 있는 점검의 serial(없으면 0)
    let checkedKey = '' // 마지막으로 점검이 끝난 코드
    const keyOf = (s) => s.modelId + ':' + s.version

    // 코드가 바뀌었거나 다시 점검해야 할 때. 앞서 시작한 점검의 결과는 버린다.
    function changed() {
      serial++
      clearTimer(timer)
      timer = null
      if (checking) deps.cancel()
      checking = 0
      if (deps.isEnabled()) timer = setTimer(run, DELAY_MS)
    }

    async function run() {
      timer = null
      if (!deps.isEnabled() || deps.isHidden()) return // 다시 보이면 changed() 를 부른다
      const snapshot = deps.snapshot()
      if (!snapshot || keyOf(snapshot) === checkedKey || missing.has(snapshot.language)) return
      const mine = serial
      let result = null
      checking = mine
      try {
        result = await deps.check(snapshot)
      } catch {
        // 점검은 보조 기능이라 실패해도 편집을 방해하지 않는다.
      }
      if (mine !== serial) return
      checking = 0
      if (!result) return
      if (result.error === 'TOOL_MISSING') missing.add(snapshot.language)
      else if (result.error === 'BUSY' || result.stopped) changed() // 풀이가 실행 중이면 끝난 뒤에 다시 한다
      else if (result.phase === 'compile' && !result.timedOut) {
        checkedKey = keyOf(snapshot)
        deps.apply(snapshot, result)
      }
    }

    return {
      changed,
      // 파일을 열었을 때: 그사이 컴파일러를 설치했을 수 있으므로 다시 찾아본다. 다녀온 파일은 밑줄이 지워져 있으므로 같은 코드라도 다시 점검한다.
      opened() {
        checkedKey = ''
        missing.clear()
        changed()
      },
      // 설정을 켰을 때: 같은 코드라도 다시 점검한다.
      recheck() {
        checkedKey = ''
        changed()
      },
      // 컴파일 확인(F6)·실행으로 이미 점검한 코드는 다시 하지 않는다.
      done(snapshot) {
        checkedKey = keyOf(snapshot)
      },
    }
  }

  const api = { createLiveCheck, DELAY_MS }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.liveCheck = api
})(typeof window !== 'undefined' ? window : globalThis)
