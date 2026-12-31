// Copyright (c) dendr000. MIT License.
// 식 뒤에 붙이는 단축 입력(x.sout 등). 코드의 | 가 커서 자리다. 만든 코드는 실제 javac 로 확인한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { postfixAt } = require('../src/ui/java-postfix')
const { createImporter, classNamesIn } = require('../src/ui/java-imports')

const HEAD = `class Main {
  static class Node { int cost; String name; Node next() { return this; } boolean isEnd() { return true; } String getName() { return name; } }
  static class Pair<A, B> { A first; B second; }
  static void nothing() {}
  static int add(int a, int b) { return a + b; }
  int field; static int[] nums;
  enum Level { LOW }
`
const PARAMS = 'int n, long big, double d, char c, String s, boolean ok, Integer box, int[] arr, int[][] grid, java.util.List<String> list, java.util.List raw, java.util.Set<Integer> set, java.util.Map<String, Integer> map, java.util.List<Node> nodes, Node node, Pair<String, Node> pair, java.util.ArrayDeque<int[]> dq'
const wrap = (body, returns = 'Object') => `${HEAD}  ${returns} f(${PARAMS}) {\n    ${body}\n  }\n}\n`

function at(marked) {
  const offset = marked.lastIndexOf('|')
  const source = marked.slice(0, offset) + marked.slice(offset + 1)
  const wordStart = offset - /[\w$]*$/.exec(source.slice(0, offset))[0].length
  return { source, offset, wordStart, items: postfixAt(source, wordStart, offset) }
}
const labels = (marked) => at(marked).items.map((i) => i.label)
// 단축 입력의 자리표시를 처음 값으로 바꾼 글
const expand = (body) => body.replace(/\$\{\d+:([^}]*)\}/g, '$1').replace(/(?<!\\)\$\d/g, '').replace(/\\([$}\\])/g, '$1')
// 커서 앞 낱말을 고른 결과. 없으면 null
function pick(marked) {
  const { source, offset, wordStart, items } = at(marked)
  const item = items.find((i) => i.label === source.slice(wordStart, offset))
  return item ? source.slice(0, item.from) + expand(item.body) + source.slice(item.to) : null
}
const [BEFORE, AFTER] = wrap('|').split('|')
const line = (body) => {
  const out = pick(wrap(body))
  return out && out.slice(BEFORE.length, -AFTER.length)
}

const CASES = [
  ['n.sout|', 'System.out.println(n);'],
  ['n + d.sout|', 'System.out.println(n + d);'],
  ['list.get(0).trim().sout|', 'System.out.println(list.get(0).trim());'],
  ['list\n        .get(0)\n        .sout|', 'System.out.println(list\n    .get(0));'], // 줄 앞 간격은 편집기가 다시 붙인다
  ['n.sout|;', 'System.out.println(n);'],
  ['n.soutv|', 'System.out.println("n = " + n);'],
  ['n + 1.soutv|', 'System.out.println("n + 1 = " + (n + 1));'],
  ['s.equals("a\\n").soutv|', 'System.out.println("s.equals(\\"a\\\\n\\") = " + s.equals("a\\n"));'],
  ['if (ok) n.sout|', 'if (ok) System.out.println(n);'],
  ['if (ok) n++; else n.sout|', 'if (ok) n++; else System.out.println(n);'],
  ['for (int k = 0; k < 3; k++) k + n.sout|', 'for (int k = 0; k < 3; k++) System.out.println(k + n);'],
  ['switch (n) { case 1: n.sout| }', 'switch (n) { case 1: System.out.println(n); }'],
  ['switch (n) { case 1 -> n.sout| }', 'switch (n) { case 1 -> System.out.println(n); }'],
  ['ok ? n : 3.sout|', 'System.out.println(ok ? n : 3);'],
  ['ok.if|', 'if (ok) {\n\t\n}'],
  ['n > 3 && !ok.if|', 'if (n > 3 && !ok) {\n\t\n}'],
  ['s.isEmpty().if|', 'if (s.isEmpty()) {\n\t\n}'],
  ['node.next().isEnd().if|', 'if (node.next().isEnd()) {\n\t\n}'],
  ['if (ok.not|) {}', 'if (!ok) {}'],
  ['if (ok && s.isEmpty().not|) {}', 'if (ok && !s.isEmpty()) {}'],
  ['if (ok && n > 3.not|) {}', 'if (ok && !(n > 3)) {}'],
  ['boolean b = ok.not|;', 'boolean b = !ok;'],
  ['list.stream().filter(x -> x.isEmpty().not|).count();', 'list.stream().filter(x -> !x.isEmpty()).count();'],
  ['list.for|', 'for (String s2 : list) {\n\t\n}'],
  ['arr.for|', 'for (int x : arr) {\n\t\n}'],
  ['grid.for|', 'for (int[] row : grid) {\n\t\n}'],
  ['set.for|', 'for (Integer x : set) {\n\t\n}'],
  ['nodes.for|', 'for (Node node2 : nodes) {\n\t\n}'],
  ['map.entrySet().for|', 'for (Map.Entry<String, Integer> entry : map.entrySet()) {\n\t\n}'],
  ['new int[]{1, 2}.for|', 'for (int x : new int[]{1, 2}) {\n\t\n}'],
  ['s.toCharArray().for|', 'for (char c2 : s.toCharArray()) {\n\t\n}'],
  ['n.fori|', 'for (int i = 0; i < n; i++) {\n\t\n}'],
  ['n + 1.fori|', 'for (int i = 0; i < n + 1; i++) {\n\t\n}'],
  ['(n & 3).fori|', 'for (int i = 0; i < (n & 3); i++) {\n\t\n}'],
  ['n & 3.fori|', 'for (int i = 0; i < (n & 3); i++) {\n\t\n}'],
  ['arr.fori|', 'for (int i = 0; i < arr.length; i++) {\n\t\n}'],
  ['list.fori|', 'for (int i = 0; i < list.size(); i++) {\n\t\n}'],
  ['for (int i = 0; i < 3; i++) { arr.fori| }', 'for (int i = 0; i < 3; i++) { for (int j = 0; j < arr.length; j++) {\n\t\n} }'],
  ['for (int i = 0; i < 3; i++) {} arr.fori|', 'for (int i = 0; i < 3; i++) {} for (int i = 0; i < arr.length; i++) {\n\t\n}'],
  ['n.forr|', 'for (int i = n - 1; i >= 0; i--) {\n\t\n}'],
  ['arr.forr|', 'for (int i = arr.length - 1; i >= 0; i--) {\n\t\n}'],
  ['n << 1.forr|', 'for (int i = (n << 1) - 1; i >= 0; i--) {\n\t\n}'],
  ['n * 2.var|', 'int n2 = n * 2;'],
  ['n + d.var|', 'double d2 = n + d;'],
  ['c + 1.var|', 'int n2 = c + 1;'],
  ['big * n.var|', 'long n2 = big * n;'],
  ['box + 1.var|', 'int n2 = box + 1;'],
  ['s + n.var|', 'String s2 = s + n;'],
  ['(double) n / 2.var|', 'double d2 = (double) n / 2;'],
  ['(int) -d.var|', 'int n2 = (int) -d;'],
  ['n / 2.0f.var|', 'float f2 = n / 2.0f;'],
  ['n > 3.var|', 'boolean ok2 = n > 3;'],
  ['node.getName().var|', 'String name2 = node.getName();'],
  ['node.next().var|', 'Node node2 = node.next();'],
  ['pair.second.var|', 'Node node2 = pair.second;'],
  ['list.stream().filter(x -> x.isEmpty()).toList().var|', 'List<String> list2 = list.stream().filter(x -> x.isEmpty()).toList();'],
  ['new java.util.ArrayList<String>().var|', 'ArrayList<String> list2 = new java.util.ArrayList<String>();'],
  ['new Pair<String, Integer>().var|', 'Pair<String, Integer> pair2 = new Pair<String, Integer>();'],
  ['map.get(s).var|', 'Integer n2 = map.get(s);'],
  ['grid[0].var|', 'int[] arr2 = grid[0];'],
  ['dq.poll()[0].var|', 'int n2 = dq.poll()[0];'],
  ['s.return|', 'return s;'],
  ['if (ok) s.return|', 'if (ok) return s;'],
]

test('표의 단축 입력이 정한 모양으로 들어간다', () => {
  for (const [body, expected] of CASES) assert.strictEqual(line(body), expected, body)
})

test('만든 코드가 모두 컴파일된다', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-postfix-'))
  try {
    let n = 0
    const files = []
    for (const [body, expected] of CASES) {
      let code = pick(wrap(body))
      // return 이 없는 메서드는 반환 타입을 없앤다
      if (!body.includes('.return')) code = code.replace('Object f(', 'void f(')
      const add = createImporter(code, '\n')(classNamesIn(expected))
      if (add) code = code.slice(0, add.offset) + add.text + code.slice(add.offset)
      if (body === 'if (ok) s.return|') code = code.replace('return s;', 'return s; return null;')
      const file = path.join(dir, 'p' + n, 'Main.java')
      fs.mkdirSync(path.dirname(file))
      fs.writeFileSync(file, `package p${n++}; ` + code)
      files.push(file)
    }
    const r = spawnSync('javac', ['-encoding', 'UTF-8', '-nowarn', '-proc:none', '-XDshould-stop.ifNoError=FLOW', '-d', path.join(dir, 'out'), ...files], { encoding: 'utf8', windowsHide: true })
    assert.strictEqual(r.status, 0, r.stderr)
    assert.ok(n > 50)
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('조건이 안 맞으면 나오지 않는다', () => {
  for (const [body, not] of [
    ['n.|', 'if not for'], ['ok.|', 'for fori forr not'], ['d.|', 'fori forr if for'], ['big.|', 'fori'], ['s.|', 'if for fori'], ['map.|', 'for fori'], ['set.|', 'fori forr'],
    ['raw.|', 'for'], ['raw.get(0).|', 'if for fori var'], ['if (ok) n.|', 'var'], ['switch (n) { case 1 -> n.| }', 'var return'], ['unknown().|', 'var if for fori'],
    ['nothing().|', 'sout soutv var return'], ['list.clear().|', 'sout soutv var return'], ['new java.util.ArrayList<>().|', 'var'],
  ]) for (const label of not.split(' ')) assert.ok(!labels(wrap(body)).includes(label), body + ' ' + label)
  assert.ok(labels(wrap('n.|')).includes('return'))
  assert.ok(!labels(wrap('n.|', 'void')).includes('return')) // 돌려줄 수 없는 메서드
  assert.ok(!labels('class A { int x; A() { x.| } }').includes('return'))
  assert.ok(!labels('class A { int x; { x.| } }').includes('return'))
})

test('문장 자리가 아니면 아무것도 나오지 않는다', () => {
  for (const body of ['int a = n.|', 'a = n.|', 'add(n.|, 1)', 'int[] a = { n.|', 'int[][] a = {{ n.| }};', 'return n.|', 'for (int i = 0; n.|', 'list.forEach(x -> x.|)', 'String n.|', 'int k = 3\n    n.|', 'n.| + 1', 'n.|\n      .foo()',
    'Math.|', 'System.|', 'System.out.|', 'List.|', 'super.|', 'undefined1.|', '// n.|', '/* n.| */', '"n.|"', 'String t = "a" + "n.|";', 'n /* 설명 */ .|', 'if (ok).|', 'x = ok ? n : 3.|', '.|', 'n.so|ut', 'Node::next.|', 'new java.util.PriorityQueue<>((a, b) -> a.cost - b.cost).|'])
    assert.deepStrictEqual(labels(wrap(body)), [], body)
  for (const code of ['|', '.|', 'n.|', 'import java.util.|', 'class A { int n; n.| }', 'class A { int a = 1; int b = a.| }', '@Foo.| class A {}']) assert.deepStrictEqual(labels(code), [], code)
})

test('쓰다 만 코드, CRLF, 탭, 한글 이름', () => {
  assert.strictEqual(pick('class A {\r\n\tvoid f(int 수) {\r\n\t\t수.sout|\r\n\t}\r\n}\r\n'), 'class A {\r\n\tvoid f(int 수) {\r\n\t\tSystem.out.println(수);\r\n\t}\r\n}\r\n')
  assert.strictEqual(pick('class A { void f(int n) { if (n > 0) { n.sout|'), 'class A { void f(int n) { if (n > 0) { System.out.println(n);')
  assert.strictEqual(pick('class A { void f(int n) { n.sout|\n int k = 3; } }'), 'class A { void f(int n) { System.out.println(n);\n int k = 3; } }')
  assert.strictEqual(pick('class A { void f(int $n) { $n.sout| } }'), 'class A { void f(int $n) { System.out.println($n); } }')
})

test('쓸 수 없는 이름의 종류는 var 로 내지 않는다', () => {
  // 표준 클래스와 이름이 같은 내 클래스가 있으면 뜻이 달라진다
  assert.ok(!labels('class List {} class A { void f(java.util.ArrayList<String> a) { a.stream().toList().| } }').includes('var'))
  // 다른 클래스 안의 클래스는 바깥 이름을 함께 쓴다
  assert.strictEqual(pick('class B { static class In {} static In make() { return null; } } class A { void f() { B.make().var| } }'), 'class B { static class In {} static In make() { return null; } } class A { void f() { B.In in = B.make(); } }')
  assert.ok(!labels('class A<T> { T t; void f() { t.| } }').includes('var'))
})

test('계산식의 종류가 실제 Java 와 같다', () => {
  const list = ['n + 1', 'n + big', 'n * d', 'c + c', 'c', 'n / 2f', '-c', '~n', 'n++', '--n', '+big', 'n << 2', 'big >> 1', 'n << big', 'n >>> 1', 'n & 3', 'big | n', 'ok & ok', 'ok ^ ok', 'n < 3', 'n < 3 == ok', 'n + 1 > 2 && ok', '!ok', 's instanceof String',
    's + n', 'n + 1 + s', 'n + (s + 1)', '(n + 1) * 2', '(long) n', '(double) n / 2', '(int) d * 2', '(int) -d', '(char) (c + 1)', 'ok ? n : 3', 'ok ? s : "a"', 'ok ? ok ? 1 : 2 : 3', '0x1F', '0x1FL', '1e3', "'a' + 1", 'box + 1', 'box * d', 's.length() + 1', 'arr[0] * 2L', 'arr.length % 3', '(String) obj', 'n - -1', 'box']
  const boxes = { int: 'Integer', long: 'Long', double: 'Double', float: 'Float', char: 'Character', boolean: 'Boolean' }
  const vars = 'int n = 5; long big = 7; double d = 1.5; char c = 98; String s = "s"; boolean ok = true; Integer box = 3; int[] arr = {4, 5}; Object obj = "o";'
  const mine = list.map((expr) => {
    const out = pick(`class Main { void f() { ${vars}\n    ${expr}.var| } }`)
    const name = out && /\n {4}(\w+) /.exec(out)[1]
    return expr + ' -> ' + (boxes[name] || name)
  })
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-type-'))
  try {
    const file = path.join(dir, 'Main.java')
    fs.writeFileSync(file, `class Main { static void p(Object o) { System.out.println(o.getClass().getSimpleName()); } public static void main(String[] args) { ${vars}\n${list.map((e) => `p(${e});`).join('\n')} } }`)
    const r = spawnSync('java', [file], { encoding: 'utf8', windowsHide: true })
    assert.strictEqual(r.status, 0, r.stderr)
    assert.deepStrictEqual(mine, r.stdout.trim().split(/\r?\n/).map((name, i) => list[i] + ' -> ' + name))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
