// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert')
const { createModelCache, sameAsFile } = require('../src/ui/model-cache')

const fake = (name) => ({ name, disposed: 0, dispose() { this.disposed++ } })

test('다시 열면 같은 모델과 마지막 화면 상태를 돌려준다', () => {
  const cache = createModelCache()
  const a = fake('a')
  cache.add('a', a)
  cache.add('b', fake('b'))
  cache.saveView(a, { line: 7 })
  assert.deepStrictEqual(cache.use('a').view, { line: 7 })
  assert.strictEqual(cache.use('a').model, a)
  assert.strictEqual(cache.use('b').view, null)
  assert.strictEqual(cache.use('없음'), null)
})

test('정해 둔 개수를 넘으면 가장 오래 안 쓴 것만 버린다', () => {
  const cache = createModelCache(2)
  const [a, b, c] = ['a', 'b', 'c'].map(fake)
  cache.add('a', a)
  cache.add('b', b)
  cache.trim()
  cache.use('a') // a 를 다시 써서 b 가 가장 오래된 것이 된다
  cache.add('c', c)
  cache.trim()
  assert.deepStrictEqual([a.disposed, b.disposed, c.disposed], [0, 1, 0])
  assert.strictEqual(cache.use('b'), null)
})

test('비우면 모두 버리고 다시 꺼낼 수 없다', () => {
  const cache = createModelCache()
  const a = fake('a')
  cache.add('a', a)
  cache.clear()
  cache.clear()
  assert.strictEqual(a.disposed, 1)
  assert.strictEqual(cache.use('a'), null)
})

test('파일 내용 비교: 글자나 줄바꿈 종류가 바뀌면 다르다', () => {
  assert.ok(sameAsFile('a\nb', 'a\nb'))
  assert.ok(sameAsFile('', ''))
  assert.ok(!sameAsFile('a\nb', 'a\nc'))
  assert.ok(!sameAsFile('a\nb\n', 'a\r\nb\r\n')) // 밖에서 줄바꿈을 통째로 바꿈
})

test('줄바꿈이 섞인 파일은 한 가지로 맞춰 읽은 글자와 같다고 본다', () => {
  const mixed = 'a\r\nb\nc\r\n'
  assert.ok(sameAsFile('a\r\nb\r\nc\r\n', mixed))
  assert.ok(sameAsFile('a\nb\nc\n', mixed))
  assert.ok(sameAsFile('\n\n', '\n\r\n'))
  assert.ok(!sameAsFile('a\nb\nd\n', mixed))
})
