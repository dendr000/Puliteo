// Copyright (c) dendr000. MIT License.
// 창을 닫거나 문제 폴더를 바꾸기 전에 저장하고, 저장하지 못한 내용이 있으면 버려도 되는지 묻는다. 화면을 몰라 Node 시험에서도 쓴다.
(function (root) {
  // savers: [async () => ({ ok, reason })]. 하나가 실패해도 나머지를 모두 저장하고, 실패한 이유를 모아 돌려준다.
  async function saveAll(savers) {
    const reasons = []
    for (const save of savers) {
      try {
        const r = await save()
        if (!r.ok) reasons.push(r.reason.replace(/\.$/, ''))
      } catch {
        reasons.push('저장 중에 오류가 났습니다')
      }
    }
    return { ok: reasons.length === 0, reason: reasons.join('. ') }
  }

  // save: async () => ({ ok, reason }), ask: (reason, discardLabel) => Promise<boolean>(버려도 되면 true)
  // isAsking: 다른 곳에서 띄운 확인 창이 이미 떠 있으면 true
  function createLeaveGuard({ save, ask, isAsking = () => false }) {
    let asking = false
    const busy = () => asking || isAsking()

    async function trySave(saver) {
      try {
        return await saver()
      } catch {
        return { ok: false, reason: '저장 중에 오류가 났습니다' }
      }
    }

    return {
      get asking() {
        return busy()
      },
      // 떠나도 되면 true. onAsk: 묻는 창이 떠 있음을 알린다(다른 쪽에서 먼저 띄운 창이어도 부른다).
      // onlySave: 전부가 아니라 이것만 저장하고 확인할 때 준다.
      async canLeave(discardLabel, onAsk, onlySave) {
        const result = busy() ? null : await trySave(onlySave || save)
        if (busy()) {
          // 이미 묻는 중이면(저장하는 사이 다른 쪽에서 물은 경우 포함) 창을 또 띄우지 않는다.
          if (onAsk) onAsk()
          return false
        }
        if (result.ok) return true
        asking = true
        try {
          const answer = ask(result.reason, discardLabel)
          if (onAsk) onAsk()
          return (await answer) === true
        } finally {
          asking = false
        }
      },
    }
  }

  const api = { createLeaveGuard, saveAll }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.leaveGuard = api
})(typeof window !== 'undefined' ? window : globalThis)
