// Copyright (c) dendr000. MIT License.
// 편집기 메뉴의 한국어 번역: 필요한 파일만 복사하는지, 편집기보다 먼저 불러오는지, 없어도 편집기가 열리는지 확인한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const { isSkipped } = require('../scripts/vendor-monaco')

const code = fs.readFileSync(path.join(__dirname, '..', 'src', 'ui', 'monaco-loader.js'), 'utf8')

// 가짜 화면에서 불러오기를 실행한다. failing: 불러오지 못하는 모듈
async function load(failing) {
  const order = []
  const window = { addEventListener() {}, monaco: { fake: true } }
  window.require = (names, ok, fail) => {
    order.push(names[0])
    if (failing.includes(names[0])) return fail(new Error('없음: ' + names[0]))
    if (names[0] === 'vs/nls.messages.ko') window._VSCODE_NLS_MESSAGES = ['찾기', '<Alt>', '<Alt> 키를 누르세요']
    ok()
  }
  window.require.config = () => {}
  const document = { baseURI: 'file:///app/index.html', createElement: () => ({}), head: { appendChild: (s) => s.onload() } }
  vm.runInNewContext(code, { window, document, URL })
  const result = await window.loadMonaco().catch((e) => e.message)
  return { order, messages: window._VSCODE_NLS_MESSAGES, result: typeof result === 'string' ? result : result === window.monaco }
}

test('번역은 한국어만 복사한다', () => {
  assert.strictEqual(isSkipped('nls.messages.ko.js'), false)
  for (const rel of ['nls.messages.ja.js', 'nls.messages.zh-cn.js', 'nls.messages.ko.js.map', 'language/typescript/tsMode.js']) assert.strictEqual(isSkipped(rel), true, rel)
  assert.strictEqual(isSkipped('editor/editor.main.js'), false)
})

test('한국어 번역을 편집기보다 먼저 불러온다', async () => {
  const { order, result, messages } = await load([])
  assert.deepStrictEqual({ order, result }, { order: ['vs/nls.messages.ko', 'vs/editor/editor.main'], result: true })
  assert.deepStrictEqual([...messages], ['찾기', 'Alt', '<Alt> 키를 누르세요']) // 키 이름만 고치고 순서와 나머지는 그대로
})

test('번역 파일이 없어도 편집기는 열린다', async () => {
  const { order, result } = await load(['vs/nls.messages.ko'])
  assert.deepStrictEqual({ order, result }, { order: ['vs/nls.messages.ko', 'vs/editor/editor.main'], result: true })
})

test('편집기를 불러오지 못하면 오류를 알린다', async () => {
  assert.strictEqual((await load(['vs/editor/editor.main'])).result, '없음: vs/editor/editor.main')
})
