// Copyright (c) dendr000. MIT License.
// 시험 글은 모두 지어낸 문장이다(실제 문제 지문을 넣지 않는다).
const test = require('node:test')
const assert = require('node:assert/strict')
const { extractExamples, markExisting, splitAtArrow, toJsonText } = require('../electron/core/statement-examples')

const fn = (text) => extractExamples(text, 'function')
const io = (text) => extractExamples(text, 'io')

test('이름 있는 함수 호출과 화살표를 읽는다', () => {
  const r = fn('solution("a b a") → {"a": 2, "b": 1}')
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '["a b a"]', expected: '{"a":2,"b":1}' }])
  assert.equal(r.skipped, 0)
})

test('함수 이름 없이 인수만 있어도 읽고 글머리 기호는 걷어 낸다', () => {
  const r = fn('· "x y" → {"x": 1, "y": 1}\n- [1, 2, 3], 2 -> [2, 4, 6]')
  assert.deepEqual(r.candidates.map((c) => c.input), ['["x y"]', '[[1,2,3],2]'])
  assert.deepEqual(r.candidates.map((c) => c.expected), ['{"x":1,"y":1}', '[2,4,6]'])
})

test('여러 모양의 화살표와 = 를 읽는다', () => {
  const r = fn('f(10) => 55\nf(3) ⇒ 6\nf(4) = 10\nf(5) ⟶ 15')
  assert.deepEqual(r.candidates.map((c) => c.expected), ['55', '6', '10', '15'])
})

test('문자열 안의 쉼표·화살표·괄호는 나누지 않는다', () => {
  const r = fn('f("a, b -> c (d)") → "ok, fine"')
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '["a, b -> c (d)"]', expected: '"ok, fine"' }])
})

test('파이썬식 값(작은따옴표, True, None, 튜플)을 JSON 으로 바꾼다', () => {
  const r = fn("f('hi', True, None) → (1, 2)")
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '["hi",true,null]', expected: '[1,2]' }])
})

test('따옴표 없는 키와 끝 쉼표도 읽는다', () => {
  assert.equal(toJsonText('{a: 1, b: [1, 2,],}'), '{"a": 1, "b": [1, 2]}')
})

test('결과 뒤의 설명은 걷어 낸다', () => {
  const r = fn('f(10) → 55 (1부터 10까지의 합)\nf(1) → 1 // 하나')
  assert.deepEqual(r.candidates.map((c) => c.expected), ['55', '1'])
})

test('읽을 수 없는 줄은 건너뛰고 개수를 알려 준다', () => {
  const r = fn('f(new int[]{1,2}) → 3\n설명 문장입니다.\nf(1) → 2')
  assert.equal(r.candidates.length, 1)
  assert.equal(r.skipped, 1)
})

test('화살표가 없는 일반 문장은 건너뛴 줄로 세지 않는다', () => {
  const r = fn('두 수를 더하세요.\n제한: 1 <= n <= 100')
  assert.deepEqual(r, { candidates: [], skipped: 0 })
})

test('빈 글은 후보가 없다', () => {
  assert.deepEqual(fn(''), { candidates: [], skipped: 0 })
  assert.deepEqual(io(undefined), { candidates: [], skipped: 0 })
})

test('splitAtArrow 는 따옴표 밖 첫 화살표에서만 나눈다', () => {
  assert.deepEqual(splitAtArrow('f("->") -> 1'), ['f("->") ', ' 1'])
  assert.equal(splitAtArrow('그냥 문장'), null)
})

test('입출력 문제: 예제 입력/출력 이름표 덩어리를 짝짓는다', () => {
  const text = ['입력 형식', '첫 줄에 두 수', '', '예제 입력 1', '3 4', '예제 출력 1', '7', '', '예제 입력 2', '1', '2', '예제 출력 2', '3'].join('\n')
  const r = io(text)
  assert.deepEqual(r.candidates, [
    { name: '예시 1', input: '3 4', expected: '7' },
    { name: '예시 2', input: '1\n2', expected: '3' },
  ])
})

test('입출력 문제: 입력 예/출력 예와 같은 줄 값을 읽는다', () => {
  const r = io('입력 예: 5\n출력 예: 25')
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '5', expected: '25' }])
})

test('입출력 문제: 이름표가 약하면 콜론이 있는 입력:/출력: 으로 읽는다', () => {
  const r = io('입력: 3 4\n출력: 7')
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '3 4', expected: '7' }])
})

test('입출력 문제: 출력이 없는 덩어리는 버리고 코드 울타리는 무시한다', () => {
  const r = io('예제 입력 1\n```\n9\n```\n예제 입력 2\n1\n예제 출력 2\n1')
  assert.deepEqual(r.candidates, [{ name: '예시 1', input: '1', expected: '1' }])
})

test('이미 있는 케이스는 exists 로 표시한다(JSON 은 공백 무관, 일반 글은 줄 끝 공백 무관)', () => {
  const f = markExisting([{ name: 'a', input: '[1,2]', expected: '3' }], [{ input: '[1, 2]', expected: '3' }], 'function')
  assert.equal(f[0].exists, true)
  const o = markExisting([{ name: 'a', input: '3 4', expected: '7' }], [{ input: '3 4  ', expected: '7\n' }], 'io')
  assert.equal(o[0].exists, true)
  assert.equal(markExisting([{ name: 'a', input: '1', expected: '2' }], [], 'io')[0].exists, false)
})
