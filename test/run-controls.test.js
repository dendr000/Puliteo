// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert')
const { runControls } = require('../src/ui/run-controls')

const idle = { running: false, casesRunning: false, external: false }

test('아무것도 돌지 않으면 실행만 누를 수 있다', () => {
  assert.deepStrictEqual(runControls(idle), { canRun: true, canStop: false })
})

test('한 번 실행이든 케이스 실행이든 도는 동안에는 중지만 누를 수 있다', () => {
  assert.deepStrictEqual(runControls({ ...idle, running: true }), { canRun: false, canStop: true })
  assert.deepStrictEqual(runControls({ ...idle, casesRunning: true }), { canRun: false, canStop: true })
})

test('제출 전 점검 중에는 둘 다 누를 수 없다(점검 창에서 멈춘다)', () => {
  assert.deepStrictEqual(runControls({ ...idle, external: true }), { canRun: false, canStop: false })
})
