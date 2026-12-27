// Copyright (c) dendr000. MIT License.
// 저장하지 못한 코드가 있을 때 묻지 않고 닫히지 않는지(화면 쪽 판단과 메인 쪽 닫기 순서)
const test = require('node:test')
const assert = require('node:assert')
const { createLeaveGuard, saveAll } = require('../src/ui/leave-guard')
const { createCloseGuard } = require('../electron/core/close-guard')

function leave(saveResult, answer) {
  const asked = []
  const guard = createLeaveGuard({
    save: async () => {
      if (saveResult instanceof Error) throw saveResult
      return saveResult
    },
    ask: async (reason, label) => {
      asked.push([reason, label])
      return answer
    },
  })
  return { guard, asked }
}

test('저장됐으면 묻지 않고 떠난다', async () => {
  const { guard, asked } = leave({ ok: true }, false)
  assert.strictEqual(await guard.canLeave('버리기'), true)
  assert.strictEqual(asked.length, 0)
})

test('저장하지 못했으면 이유와 함께 묻고, 답에 따른다', async () => {
  for (const answer of [true, false]) {
    const { guard, asked } = leave({ ok: false, reason: '이유' }, answer)
    let held = 0
    assert.strictEqual(await guard.canLeave('버리기', () => held++), answer)
    assert.deepStrictEqual(asked, [['이유', '버리기']])
    assert.strictEqual(held, 1)
    assert.strictEqual(guard.asking, false)
  }
})

test('저장 중 예상 못 한 오류도 저장 실패로 보고 묻는다', async () => {
  const { guard, asked } = leave(new Error('x'), false)
  assert.strictEqual(await guard.canLeave('버리기'), false)
  assert.strictEqual(asked.length, 1)
})

test('묻는 창은 한 번에 하나만 띄운다', async () => {
  let answer
  let count = 0
  const guard = createLeaveGuard({
    save: async () => ({ ok: false, reason: '이유' }),
    ask: () => {
      count++
      return new Promise((resolve) => (answer = resolve))
    },
  })
  const a = guard.canLeave('버리기')
  let held = 0
  const b = guard.canLeave('버리기', () => held++)
  assert.strictEqual(await b, false)
  assert.strictEqual(guard.asking, true)
  assert.strictEqual(await guard.canLeave('버리기', () => held++), false)
  assert.strictEqual(held, 2, '이미 떠 있는 창도 닫기를 멈춘다')
  answer(true)
  assert.strictEqual(await a, true)
  assert.strictEqual(count, 1)
})

test('다른 곳의 확인 창이 떠 있으면 저장도 묻기도 하지 않고 닫기만 멈춘다', async () => {
  const log = []
  const guard = createLeaveGuard({ save: async () => log.push('save'), ask: async () => log.push('ask'), isAsking: () => true })
  assert.strictEqual(await guard.canLeave('버리기', () => log.push('hold')), false)
  assert.deepStrictEqual(log, ['hold'])
})

test('저장할 것을 따로 주면 그것만 저장한다', async () => {
  const { guard, asked } = leave({ ok: false, reason: '코드' }, false)
  assert.strictEqual(await guard.canLeave('옮기기', null, async () => ({ ok: true })), true)
  assert.strictEqual(asked.length, 0)
})

function closing() {
  const log = []
  let timer = null
  const guard = createCloseGuard({
    ask: () => log.push('ask'),
    close: () => log.push('close'),
    setTimer: (fn) => (timer = { fn }),
    clearTimer: () => (timer = null),
  })
  const press = () => {
    let prevented = false
    guard.onClose({ preventDefault: () => (prevented = true) })
    return prevented
  }
  return { log, guard, press, expire: () => timer && timer.fn(), waiting: () => timer !== null }
}

test('닫기: 답을 받은 뒤에만 닫고, 여러 번 눌러도 한 번만 묻는다', () => {
  const c = closing()
  assert.strictEqual(c.press(), true)
  assert.strictEqual(c.press(), true)
  assert.deepStrictEqual(c.log, ['ask'])
  c.guard.approve()
  c.guard.approve()
  assert.deepStrictEqual(c.log, ['ask', 'close'])
  assert.strictEqual(c.press(), false, '승인된 뒤의 닫기는 막지 않는다')
})

test('닫기: 사용자에게 묻는 동안에는 시간이 지나도 닫지 않고, 다시 누르면 새로 묻는다', () => {
  const c = closing()
  c.press()
  c.guard.hold()
  assert.strictEqual(c.waiting(), false)
  c.expire()
  assert.deepStrictEqual(c.log, ['ask'])
  assert.strictEqual(c.press(), true)
  assert.deepStrictEqual(c.log, ['ask', 'ask'])
})

test('닫기: 화면이 답하지 않으면 시간이 지난 뒤 닫는다', () => {
  const c = closing()
  c.press()
  c.expire()
  assert.deepStrictEqual(c.log, ['ask', 'close'])
})

test('여러 곳을 저장할 때 하나가 실패해도 나머지를 저장하고, 실패한 이유를 모은다', async () => {
  const done = []
  const r = await saveAll([
    async () => ({ ok: false, reason: '코드 이유' }),
    async () => {
      throw new Error('x')
    },
    async () => {
      done.push('지문')
      return { ok: true }
    },
  ])
  assert.deepStrictEqual(done, ['지문'])
  assert.deepStrictEqual(r, { ok: false, reason: '코드 이유. 저장 중에 오류가 났습니다' })
  assert.deepStrictEqual(await saveAll([async () => ({ ok: true })]), { ok: true, reason: '' })
})
