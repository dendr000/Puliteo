// Copyright (c) dendr000. MIT License.
// 자동 컴파일 점검의 시점: 가짜 시계와 가짜 점검으로 확인한다.
const test = require('node:test')
const assert = require('node:assert')
const { createLiveCheck, DELAY_MS } = require('../src/ui/live-check')

const settle = () => new Promise((r) => setImmediate(r))

function setup(overrides = {}) {
  const t = { version: 1, language: 'java', enabled: true, hidden: false, timers: new Map(), checks: [], applied: [], cancelled: 0, nextId: 1 }
  t.live = createLiveCheck({
    snapshot: () => ({ modelId: 'm', version: t.version, language: t.language }),
    check: (snapshot) => new Promise((resolve, reject) => t.checks.push({ snapshot, resolve, reject })),
    cancel: () => t.cancelled++,
    apply: (snapshot, result) => t.applied.push([snapshot.version, result.id]),
    isEnabled: () => t.enabled,
    isHidden: () => t.hidden,
    setTimer: (fn, ms) => {
      assert.strictEqual(ms, DELAY_MS)
      t.timers.set(t.nextId, fn)
      return t.nextId++
    },
    clearTimer: (id) => t.timers.delete(id),
    ...overrides,
  })
  t.edit = () => {
    t.version++
    t.live.changed()
  }
  t.tick = async () => {
    const fns = [...t.timers.values()]
    t.timers.clear()
    fns.forEach((fn) => fn())
    await settle()
  }
  t.answer = async (i, result) => {
    t.checks[i].resolve(result)
    await settle()
  }
  return t
}
const compiled = (id) => ({ ok: false, phase: 'compile', id })

test('계속 입력하면 멈춘 뒤 한 번만 점검한다', async () => {
  const t = setup()
  t.edit()
  t.edit()
  t.edit()
  assert.strictEqual(t.timers.size, 1)
  await t.tick()
  assert.strictEqual(t.checks.length, 1)
  await t.answer(0, compiled('a'))
  assert.deepStrictEqual(t.applied, [[4, 'a']])
})

test('점검 중에 고치면 앞 점검을 멈추고 늦게 온 결과를 버린다', async () => {
  const t = setup()
  t.edit()
  await t.tick()
  t.edit()
  t.edit()
  assert.strictEqual(t.cancelled, 1) // 이미 멈춘 점검을 또 멈추지 않는다
  await t.tick()
  await t.answer(0, compiled('old'))
  assert.deepStrictEqual(t.applied, [])
  t.edit()
  assert.strictEqual(t.cancelled, 2) // 앞 결과가 늦게 와도 새 점검은 돌고 있는 것으로 본다
  await t.tick()
  await t.answer(2, compiled('new'))
  assert.deepStrictEqual(t.applied, [[5, 'new']])
})

test('이미 점검한 코드는 다시 점검하지 않는다', async () => {
  const t = setup()
  t.edit()
  t.live.done({ modelId: 'm', version: t.version })
  await t.tick()
  assert.strictEqual(t.checks.length, 0)
  t.live.recheck()
  await t.tick()
  assert.strictEqual(t.checks.length, 1)
})

test('풀이가 실행 중이거나 실행 때문에 멈췄으면 나중에 다시 한다', async () => {
  const t = setup()
  t.edit()
  await t.tick()
  await t.answer(0, { ok: false, error: 'BUSY' })
  await t.tick()
  await t.answer(1, { ok: false, phase: 'compile', stopped: true })
  await t.tick()
  await t.answer(2, compiled('c'))
  assert.deepStrictEqual(t.applied, [[2, 'c']])
  assert.strictEqual(t.timers.size, 0)
})

test('컴파일러가 없는 언어는 파일을 다시 열 때까지 묻지 않는다', async () => {
  const t = setup()
  t.edit()
  await t.tick()
  await t.answer(0, { ok: false, phase: 'prepare', error: 'TOOL_MISSING' })
  t.edit()
  await t.tick()
  assert.strictEqual(t.checks.length, 1)
  t.live.opened()
  await t.tick()
  assert.strictEqual(t.checks.length, 2)
})

test('끄거나 창이 가려져 있으면 점검하지 않는다', async () => {
  const t = setup()
  t.enabled = false
  t.edit()
  assert.strictEqual(t.timers.size, 0)
  t.enabled = true
  t.hidden = true
  t.edit()
  await t.tick()
  assert.strictEqual(t.checks.length, 0)
})

test('점검이 실패하거나 시간이 넘으면 밑줄을 바꾸지 않는다', async () => {
  const t = setup()
  t.edit()
  await t.tick()
  t.checks[0].reject(new Error('x'))
  await settle()
  t.edit()
  await t.tick()
  await t.answer(1, { ok: false, phase: 'compile', timedOut: true })
  assert.deepStrictEqual(t.applied, [])
  assert.strictEqual(t.timers.size, 0)
})

test('다녀온 파일은 같은 코드라도 다시 점검한다(밑줄이 지워져 있으므로)', async () => {
  const t = setup()
  t.live.opened()
  await t.tick()
  await t.answer(0, compiled('a'))
  t.live.changed()
  await t.tick()
  assert.strictEqual(t.checks.length, 1)
  t.live.opened()
  await t.tick()
  assert.strictEqual(t.checks.length, 2)
})
