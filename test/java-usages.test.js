// Copyright (c) dendr000. MIT License.
// 같은 변수 강조와 쓰인 곳 찾기. 코드의 | 가 커서 자리다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { analyze } = require('../src/ui/java-symbols')
const { renameAt } = require('../src/ui/java-rename')
const { usagesAt } = require('../src/ui/java-usages')

function usages(marked) {
  const [before, after] = marked.split('|')
  return usagesAt(before + after, before.split('\n').length - 1, before.split('\n').pop().length)
}
// 찾은 자리를 [ ] (값을 바꾸는 곳은 { })로 표시한 글. 못 찾으면 null
function mark(marked) {
  const found = usages(marked)
  if (!found.ok) return null
  const lines = marked.replace('|', '').split('\n')
  for (const p of [...found.places].reverse()) {
    const [open, close] = p.isWrite ? '{}' : '[]'
    lines[p.line] = lines[p.line].slice(0, p.column) + open + lines[p.line].slice(p.column, p.column + p.length) + close + lines[p.line].slice(p.column + p.length)
  }
  return lines.join('\n')
}

test('같은 것을 가리키는 이름만 찾는다', () => {
  assert.strictEqual(mark('class A {\n  void f() { int n|um = 1; print(num + "num"); } // num\n  void g(int num) { print(num); }\n}'),
    'class A {\n  void f() { int {num} = 1; print([num] + "num"); } // num\n  void g(int num) { print(num); }\n}')
  // 쓰인 곳에서 눌러도 결과가 같다
  assert.strictEqual(mark('class A { int x; A(int x) { this.x| = x; } int g() { return x; } }'), 'class A { int {x}; A(int x) { this.{x} = x; } int g() { return [x]; } }')
  assert.strictEqual(mark('class A { int x; A(int x) { this.x = |x; } int g() { return x; } }'), 'class A { int x; A(int {x}) { this.x = [x]; } int g() { return x; } }')
  assert.strictEqual(mark('class A {\r\n  int 값|;\r\n  int f() { return 값; }\r\n}'), 'class A {\r\n  int {값};\r\n  int f() { return [값]; }\r\n}')
})

test('값을 바꾸는 곳과 읽는 곳을 나눈다', () => {
  const body = (text) => mark(`class A { int[] a; int x; void f(A o, int n|) { ${text} } }`).slice('class A { int[] a; int x; void f(A o, int {n}) { '.length, -4)
  for (const [text, expected] of [
    ['n = 1;', '{n} = 1;'], ['n += 1;', '{n} += 1;'], ['n >>= 1; n <<= 2; n >>>= 3;', '{n} >>= 1; {n} <<= 2; {n} >>>= 3;'], ['n++; --n; n--;', '{n}++; --{n}; {n}--;'],
    ['g(n == 1, n >= 2, n <= 3, n != 4);', 'g([n] == 1, [n] >= 2, [n] <= 3, [n] != 4);'], ['x = n;', 'x = [n];'], ['a[n] = 1; a[n]++;', 'a[[n]] = 1; a[[n]]++;'], ['g(1 + +n, x - n);', 'g(1 + +[n], x - [n]);'],
  ]) assert.strictEqual(body(text), expected)
  assert.strictEqual(mark('class A { int x|; void f(A[] o) { ++o[0].x; ++this.x; o[1].x -= 2; g(-o[0].x); } }'), 'class A { int {x}; void f(A[] o) { ++o[0].{x}; ++this.{x}; o[1].{x} -= 2; g(-o[0].[x]); } }')
  assert.strictEqual(mark('class A { int[] a|; void f() { a[0] = 1; a[0]++; ++a[0]; a = null; } }'), 'class A { int[] {a}; void f() { [a][0] = 1; [a][0]++; ++[a][0]; {a} = null; } }')
})

test('쓰인 곳은 이름 바꾸기가 바꾸는 곳과 같다', () => {
  let count = 0
  for (const file of ['Shapes.java', 'Graph.java', 'Mixed.java']) {
    const source = fs.readFileSync(path.join(__dirname, 'fixtures', 'java-rename', file), 'utf8').replace(/\r\n/g, '\n')
    const { tokens, symbols } = analyze(source)
    for (const s of symbols) {
      const at = tokens[s.token]
      const renamed = renameAt(source, at.line, at.column, 'zq')
      const found = usagesAt(source, at.line, at.column)
      assert.ok(found.ok, s.name)
      if (!renamed.ok) continue
      const plain = found.places.map(({ line, column, length }) => ({ line, column, length }))
      assert.deepStrictEqual(plain, renamed.edits, file + ' ' + s.name)
      assert.deepStrictEqual(found.unsure, [], file + ' ' + s.name)
      // 어느 자리에서 눌러도 같다
      for (const p of plain) assert.deepStrictEqual(usagesAt(source, p.line, p.column).places, found.places)
      count++
    }
  }
  assert.ok(count > 200, String(count))
})

test('확실하지 않은 곳은 섞지 않고 줄 번호로 알린다', () => {
  // o 의 종류를 몰라 o.x 가 이 x 인지 알 수 없다
  const found = usages('class A { int x|;\n void f() { x = 1; }\n void g(Object p) { var o = unknown(p); print(o.x);\n print(o.x); } }')
  assert.deepStrictEqual([found.places.length, found.unsure], [2, [3, 4]])
  // 지역 변수는 o.x 와 헷갈리지 않는다
  assert.deepStrictEqual(usages('class A { void g(Object p) { int x| = 1; var o = unknown(p); print(o.x + x); } }').unsure, [])
  // A::f 는 어느 f 인지 모른다
  const two = usages('class A { static int f|(int a) { return a; }\n static int f(int a, int b) { return f(a); }\n void g() { use(A::f);\n use(A::f); } }')
  assert.deepStrictEqual([two.places.map((p) => p.line), two.unsure], [[0, 1], [3, 4]])
})

test('찾을 수 없는 자리', () => {
  for (const code of ['class A { void f(String s) { s.trim|(); } }', 'class A { /* 값| */ int 값; }', 'class A { String s = "va|l"; int val; }', 'class A { int n; void f( { n| = 1; }', '|', 'class A { re|turn }']) assert.strictEqual(usages(code).ok, false, code)
})
