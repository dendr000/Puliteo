// Copyright (c) dendr000. MIT License.
// 창 닫기 순서: 화면에 "저장하라"고 알리고(ask), 닫아도 된다는 답(approve)을 받은 뒤 닫는다(close).
// 화면이 먹통이면 닫을 수 없게 되므로 답이 없으면 timeoutMs 뒤에 닫는다. 화면이 사용자에게 묻는 중이면(hold) 닫지 않고 기다린다.
function createCloseGuard({ ask, close, timeoutMs = 3000, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let approved = false
  let timer = null

  function stopTimer() {
    if (timer !== null) clearTimer(timer)
    timer = null
  }

  function approve() {
    if (approved) return
    approved = true
    stopTimer()
    close()
  }

  return {
    approve,
    // 이번 닫기를 멈춘다. 다시 닫으려고 하면 처음부터 새로 묻는다.
    hold: stopTimer,
    onClose(event) {
      if (approved) return
      event.preventDefault()
      if (timer !== null) return // 이미 답을 기다리는 중
      timer = setTimer(approve, timeoutMs)
      ask()
    },
    dispose: stopTimer,
  }
}

module.exports = { createCloseGuard }
