// Copyright (c) dendr000. MIT License.
// Java 이름 바꾸기·정의 찾기·메서드 목록. 지어낸 코드의 이름을 하나씩 바꿔 실제로 컴파일하고, 모두 바꾼 코드는 실행해 출력을 비교한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { analyze } = require('../src/ui/java-symbols')
const { definitionAt, renameTarget, renameAt, outline } = require('../src/ui/java-rename')

function apply(source, edits, text) {
  const lines = source.split('\n')
  for (const e of [...edits].reverse()) lines[e.line] = lines[e.line].slice(0, e.column) + text + lines[e.line].slice(e.column + e.length)
  return lines.join('\n')
}
// source 안의 | 자리에서 바꾼다. 거절이면 이유를 돌려준다.
function rename(marked, name) {
  const [before, after] = marked.split('|')
  const source = before + after
  const r = renameAt(source, before.split('\n').length - 1, before.split('\n').pop().length, name)
  return r.ok ? apply(source, r.edits, name) : r.reason
}
function definition(marked) {
  const [before, after] = marked.split('|')
  const r = definitionAt(before + after, before.split('\n').length - 1, before.split('\n').pop().length)
  return r.ok ? [r.to.line, r.to.column] : r.reason
}

// 맨 위 주석을 줄 수는 그대로 두고 지운다.
const bare = (code) => code.replace(/^(\/\/[^\n]*\n)+/, (top) => top.replace(/[^\n]/g, ''))

// 기다리는 동안 다른 시험이 돌 수 있게 비동기로 실행한다.
function run(command, args) {
  return new Promise((resolve) => execFile(command, args, { encoding: 'utf8', windowsHide: true }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr })))
}

test('실제로 컴파일하고 실행해 비교', { concurrency: 2 }, (t) => Promise.all(['Shapes.java', 'Graph.java', 'Mixed.java'].map((file) =>
  t.test(`${file}: 이름을 하나씩 바꾼 코드가 모두 컴파일되고, 모두 바꿔도 출력이 같다`, async () => {
    const source = fs.readFileSync(path.join(__dirname, 'fixtures', 'java-rename', file), 'utf8').replace(/\r\n/g, '\n')
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-rename-'))
    try {
      const { tokens, symbols } = analyze(source)
      const files = []
      const save = (name, code) => {
        fs.mkdirSync(path.join(dir, 'src', name), { recursive: true })
        files.push(path.join(dir, 'src', name, 'Main.java'))
        fs.writeFileSync(files[files.length - 1], `package ${name}; ` + code) // 줄이 밀리지 않게 첫 줄 앞에 붙인다
      }
      save('before', bare(source))
      const refused = new Set()
      let all = source
      let done = 0
      for (const s of symbols) {
        const at = tokens[s.token]
        const one = renameAt(source, at.line, at.column, 'zq')
        if (!one.ok) {
          refused.add(s.name)
          continue
        }
        save('v' + done, bare(apply(source, one.edits, 'zq')))
        // 앞서 바꾼 이름 때문에 칸이 밀리므로 다시 분석해 같은 번호의 선언을 바꾼다.
        const t = analyze(all).tokens[s.token]
        const next = renameAt(all, t.line, t.column, 'zq' + done)
        assert.ok(next.ok, s.name + ': ' + next.reason)
        all = apply(all, next.edits, 'zq' + done)
        done++
      }
      save('after', bare(all))
      // 바꾸지 않는 이름은 이것뿐이다(물려받는 메서드, 이름이 같은 메서드, record 항목, instanceof 변수, main).
      const expected = { 'Shapes.java': ['Main', 'area', 'bonus', 'box', 'label', 'main', 'next', 'tag'], 'Graph.java': ['Main', 'compareTo', 'getCost', 'main', 'run', 'x', 'y'], 'Mixed.java': ['Main', 'compareTo', 'main', 'toString'] }[file]
      assert.deepStrictEqual([...refused].filter((n) => !expected.includes(n)), [])
      fs.writeFileSync(path.join(dir, 'files.txt'), files.map((f) => '"' + f.replace(/\\/g, '/') + '"').join('\n'))
      const javac = (...args) => run('javac', ['-encoding', 'UTF-8', '-nowarn', '-proc:none', '-d', path.join(dir, 'out'), ...args])
      // 하나씩 바꾼 코드는 오류 검사(타입·흐름)까지만 하고 class 파일은 만들지 않는다(파일 수천 개를 쓰느라 느리다). 실행할 두 벌만 만든다.
      const checked = await Promise.all([
        javac('-XDshould-stop.ifNoError=FLOW', '-Xmaxerrs', '20', '@' + path.join(dir, 'files.txt')),
        javac(files[0], files[files.length - 1]),
      ])
      for (const r of checked) assert.strictEqual(r.status, 0, r.stderr.slice(0, 3000))
      const [before, after] = await Promise.all(['before', 'after'].map((p) => run('java', ['-cp', path.join(dir, 'out'), p + '.Main'])))
      assert.strictEqual(before.status, 0, before.stderr)
      assert.ok(before.stdout.length > 50)
      assert.strictEqual(after.stdout, before.stdout)
      assert.ok(done > 40, String(done))
    } finally {
      fs.rmSync(dir, { recursive: true, force: true })
    }
  }))))

test('다른 메서드의 같은 이름, 문자열, 주석은 그대로 둔다', () => {
  assert.strictEqual(rename('class A {\n  void f() { int n|um = 1; print(num + "num"); } // num\n  void g(int num) { print(num); }\n}', 'cnt'),
    'class A {\n  void f() { int cnt = 1; print(cnt + "num"); } // num\n  void g(int num) { print(num); }\n}')
})

test('필드와 같은 이름의 지역 변수를 구분한다', () => {
  assert.strictEqual(rename('class A { int |x; A(int x) { this.x = x; } int g() { return x; } }', 'y'), 'class A { int y; A(int x) { this.y = x; } int g() { return y; } }')
  assert.strictEqual(rename('class A { int x; A(int |x) { this.x = x; } int g() { return x; } }', 'y'), 'class A { int x; A(int y) { this.x = y; } int g() { return x; } }')
})

test('클래스 이름은 생성자와 함께 바뀐다', () => {
  assert.strictEqual(rename('class Item { Item() {} static Item make() { return new |Item(); } }', 'Thing'), 'class Thing { Thing() {} static Thing make() { return new Thing(); } }')
})

test('CRLF 와 한글 이름', () => {
  assert.strictEqual(rename('class A {\r\n  int 값|;\r\n  int f() { return 값; }\r\n}', '수'), 'class A {\r\n  int 수;\r\n  int f() { return 수; }\r\n}')
})

test('이미 쓰는 이름, 예약어, 잘못된 이름은 거절한다', () => {
  const src = 'class A { int f; void g() { int a| = 1; int b = 2; h(a + f); } void h(int c) {} }'
  assert.match(rename(src, 'b'), /이미 쓰는/)
  assert.match(rename(src, 'f'), /이미 쓰는/) // 필드 f 를 가려 뜻이 달라진다
  assert.match(rename(src, 'int'), /자바가 쓰는 말/)
  for (const bad of ['1a', 'a b', '', 'a-b']) assert.match(rename(src, bad), /글자나 _/)
  assert.ok(rename(src, 'c').includes('int c = 1')) // 다른 메서드의 이름과는 겹쳐도 된다
  assert.strictEqual(rename(src, 'a'), src.replace('|', ''))
  assert.match(rename('class A { void f|() {} void g() {} }', 'g'), /이미 쓰는/)
  assert.match(rename('class A| {}', 'String'), /이미 쓰는/)
})

test('실행에 쓰는 이름과 물려받은 메서드는 거절한다', () => {
  assert.match(rename('class Main { public static void |main(String[] a) {} }', 'go'), /채점/)
  assert.match(rename('class |Solution { }', 'go'), /채점/)
  assert.match(rename('class A { public String |toString() { return ""; } }', 'go'), /물려받은/)
  assert.match(rename('class A implements Runnable { public void |run() {} }', 'go'), /물려받은/)
  assert.match(rename('class A { void |f(int a) {} void f(long a) {} }', 'go'), /여러 개/)
  assert.match(rename('class A { void |f() {} } class B extends A { void f() {} }', 'go'), /여러 개/)
})

test('흔한 인터페이스를 쓴 클래스에서도 직접 만든 메서드는 바꾸고, 인터페이스의 메서드는 거절한다', () => {
  const cls = (name, body) => `class A implements ${name} { ${body} }`
  assert.ok(rename(cls('Comparable<A>', 'public int compareTo(A o) { return size(); } int |size() { return 1; }'), 'len').includes('return len(); } int len()'))
  assert.match(rename(cls('Comparable<A>', 'public int |compareTo(A o) { return 0; }'), 'go'), /물려받은/) // @Override 가 없어도
  assert.match(rename(cls('Iterable<A>', 'public void |forEach(java.util.function.Consumer<? super A> c) {}'), 'go'), /물려받은/)
  assert.match(rename(cls('Runnable', 'public void run() {} void |go() {}'), 'run'), /이미 쓰는/)
  assert.match(rename(cls('Iterable<A>', 'void |go() {}'), 'forEach'), /이미 쓰는/) // 물려받은 것을 덮어쓰게 된다
  assert.match(rename('class A extends Thread { void |go() {} }', 'fly'), /물려받은/)
  assert.match(rename('class A implements Comparable<A>, KeyListener { void |go() {} }', 'fly'), /물려받은/)
  assert.match(rename('class A extends Thread {} class B extends A implements Runnable { void |go() {} }', 'fly'), /물려받은/)
})

test('이름이 같은 메서드는 인수 개수가 모두 다를 때 고른 것만 바꾼다', () => {
  const src = 'class A { int f(int a) { return a; } int |f(int a, int b) { return f(a) + this.f(b); } int g() { return f(1, 2) + f(f(3)); } }'
  assert.strictEqual(rename(src, 'sum'), 'class A { int f(int a) { return a; } int sum(int a, int b) { return f(a) + this.f(b); } int g() { return sum(1, 2) + f(f(3)); } }')
  assert.match(rename(src, 'g'), /이미 쓰는/)
  assert.match(rename('class A { void |f(int a) {} void f(String a) {} void f() {} }', 'go'), /여러 개/)
  assert.match(rename('class A { void |f(int a) {} void f(int a, int... b) {} }', 'go'), /여러 개/) // f(1, 2, 3) 이 어느 것인지 개수로 알 수 없다
  assert.match(rename('class A { void |f() {} void f(int a) {} } class B extends A { void f() {} }', 'go'), /여러 개/)
  assert.match(rename('class A {\n static void |f() {}\n static void f(int a) {}\n java.util.function.IntConsumer c = A::f; }', 'go'), /^4번째 줄의 'f'/)
  assert.match(rename('class A {\n void |f() {}\n void f(int a) {}\n void g() { f(1, 2); } }', 'go'), /^4번째 줄의 'f'/)
})

test('스트림의 람다 변수: 확실하면 바꾸고, 다른 것을 뜻하면 섞지 않는다', () => {
  const src = (body) => `import java.util.*;\nimport java.util.stream.*;\nclass P { int |x; P next; List<P> kids; String name; int length() { return 1; } }\nclass A { Object f(List<P> list, Map<String, P> map) {\n return ${body}; } }`
  for (const body of [
    'list.stream().collect(Collectors.groupingBy(p -> p.x))', 'list.stream().map(p -> p.next).mapToInt(p -> p.x).sum()', 'list.stream().flatMap(p -> p.kids.stream()).map(p -> p.x)',
    'list.stream().collect(Collectors.partitioningBy(p -> p.x > 1, Collectors.mapping(p -> p.next, Collectors.averagingInt(q -> q.x))))',
    'list.stream().collect(Collectors.toMap(p -> p.x, p -> p, (p, q) -> p.x > q.x ? p : q))', 'list.stream().collect(Collectors.maxBy((p, q) -> p.x - q.x))', 'list.stream().max(Comparator.comparing(p -> p.x)).map(p -> p.next).get().x',
    'IntStream.range(0, 3).mapToObj(i -> list.get(i)).filter(p -> p.x > 0)', 'map.entrySet().stream().map(e -> e.getValue()).map(p -> p.x)', 'map.computeIfPresent("a", (k, v) -> v.x > 0 ? v : null)', 'Stream.of(list.get(0), list.get(1)).map(p -> p.x)', 'List.of(list.get(0)).get(0).x',
    'list.stream().collect(Collectors.collectingAndThen(Collectors.minBy(Comparator.comparing(p -> p.x)), o -> o))', 'list.stream().reduce(0, (acc, p) -> acc + p.x, (a, b) -> a + b)',
  ]) {
    const out = rename(src(body), 'zz')
    assert.ok(out.includes('int zz;'), body + ': ' + out)
    assert.ok(!/\.x\b/.test(out), out)
  }
  // 종류를 확실히 알 수 없는 자리는 지금처럼 거절한다
  for (const body of ['list.stream().map(p -> p.x > 0 ? p : p.next).map(p -> p.x)', 'list.stream().map(p -> { return p.next; }).map(p -> p.x)', 'list.stream().map(this::pick).map(p -> p.x)', 'list.stream().collect(Collectors.collectingAndThen(Collectors.toList(), l -> l.get(0).x))', 'Stream.of(list.get(0), "a").map(p -> p.x)', 'Stream.<P>of(list.get(0)).map(p -> p.x)', 'list.stream().<P>map(p -> p.next).map(p -> p.x)'])
    assert.match(rename(src(body), 'zz'), /^5번째 줄의 'x'/, body)
  // 비교 방법의 둘째 인수와 누적 값은 원소가 아니다: P 의 length 가 아니라 String 의 length
  for (const body of ['list.stream().sorted(Comparator.comparing(p -> p.name, (a, b) -> a.length() - b.length()))', 'list.stream().reduce("", (acc, p) -> acc.length() > 3 ? acc : p.name, (a, b) -> a.length() > 1 ? a : b)', 'list.stream().collect(Collectors.toMap(p -> p.x, p -> p.name, (a, b) -> a.length() > 1 ? a : b))', 'list.stream().collect(StringBuilder::new, (sb, p) -> sb.append(sb.length()), (a, b) -> a.append(b.length()))']) {
    const out = rename(src(body).replace('|x', 'x').replace('int length', 'int |length'), 'zz')
    assert.ok(!out.includes('.zz('), out)
  }
})

test('내가 만든 제네릭 클래스는 꺾쇠에 적은 종류를 따라간다', () => {
  const src = (use) => `class P { int |x; }\nclass Box<T, U> { T a; U b; T[] many; T get() { return a; } Box<U, T> turn() { return null; } }\ninterface Fn<T> { int go(T t); }\nclass A { void f(Box<String, P> box, Box raw) {\n ${use}; } }`
  for (const use of ['box.b.x = 1', 'box.turn().a.x = 1', 'box.turn().get().x = 1', 'box.turn().many[0].x = 1', 'Fn<P> fn = p -> p.x', 'var b = new Box<P, P>(); b.a.x = 1', 'Box<P, P> c = new Box<>(); c.b.x = 1']) {
    const out = rename(src(use), 'zz')
    assert.ok(out.includes('int zz;') && !/\.x\b/.test(out), use + ': ' + out)
  }
  for (const use of ['raw.b.x = 1', 'box.a.x = 1; raw.a.x = 1']) assert.match(rename(src(use), 'zz'), /^5번째 줄의 'x'/, use)
})

test('무엇인지 모르는 같은 이름이 있으면 줄 번호와 함께 거절한다', () => {
  assert.match(rename('class A {\n  int |v;\n  int f(Object o) {\n    return pick(o).v;\n  }\n}', 'w'), /^4번째 줄의 'v'/)
  // 지역 변수는 점 뒤의 이름과 상관없다
  assert.ok(rename('class A { int f(Object o) { int |v = 1; return pick(o).v + v; } }', 'w').includes('pick(o).v + w'))
})

test('표준 클래스를 상속한 안쪽 클래스에서 부른 이름은 물려받은 것일 수 있어 거절한다', () => {
  const src = 'class A {\n  int |size() { return 1; }\n  Object f() {\n    return new java.util.ArrayList<String>() { int g() { return size(); } };\n  }\n}'
  assert.match(rename(src, 'len'), /^4번째 줄의 'size'/)
  // 물려받을 것이 뻔한 흔한 인터페이스는 막지 않는다
  assert.ok(rename('class A { int |size() { return 1; } Runnable r = new Runnable() { public void run() { size(); } }; }', 'len').includes('{ len(); }'))
})

test('괄호 짝이 안 맞거나 선언이 없는 이름이면 이유를 알린다', () => {
  assert.match(rename('class A {\n  void f( {\n    int |a;\n  }\n}', 'b'), /^2번째 줄의 괄호/)
  assert.match(rename('class A { void f() { Sys|tem.out.println(); } }', 'b'), /선언한 이름이 아닙니다/)
  assert.match(rename('class A { | }', 'b'), /선언한 이름이 아닙니다/)
  assert.match(rename('|', 'b'), /선언한 이름이 아닙니다/)
})

test('이름을 바꿀 수 있는지 먼저 알려 준다', () => {
  assert.deepStrictEqual(renameTarget('class A { int abc; }', 0, 15), { ok: true, range: { line: 0, column: 14, length: 3 }, name: 'abc' })
  assert.strictEqual(renameTarget('class Main { }', 0, 7).ok, false)
})

test('정의로 가기', () => {
  assert.deepStrictEqual(definition('class A {\n  int v;\n  void f(int v) { this.|v = v; }\n}'), [1, 6])
  assert.deepStrictEqual(definition('class A {\n  int v;\n  void f(int v) { this.v = |v; }\n}'), [2, 13])
  assert.deepStrictEqual(definition('class A {\n  void f() { g|(1, 2); }\n  void g(int a) {}\n  void g(int a, int b) {}\n}'), [3, 7]) // 인수 개수로 고른다
  assert.deepStrictEqual(definition('class A {\n  B b;\n  void f() { b.|go(); }\n}\nclass B {\n  void go() {}\n}'), [5, 7])
  assert.match(definition('class A { void f() { Math.|max(1, 2); } }'), /선언한 이름이 아닙니다/)
})

test('메서드 목록: 클래스 안의 필드·생성자·메서드와 자리', () => {
  const list = outline('class A {\n  int a, b;\n  A(int a) {}\n  static List<String> f(int[] x, Map<String, Integer> m) {\n  }\n  enum E { X }\n}\ninterface B { void g(); }')
  assert.deepStrictEqual(list.map((x) => x.name), ['A', 'B'])
  assert.deepStrictEqual(list[0].children.map((x) => [x.kind, x.name, x.detail]), [
    ['field', 'a', 'int'], ['field', 'b', 'int'], ['constructor', 'A(int a)', ''], ['method', 'f(int[] x, Map<String, Integer> m)', 'List<String>'], ['type', 'E', ''],
  ])
  assert.deepStrictEqual(list[0].children[3].range, { line: 3, column: 22, length: 1 })
  assert.deepStrictEqual(list[0].children[3].end, { line: 4, column: 3 })
  assert.deepStrictEqual(outline(''), [])
  assert.deepStrictEqual(outline('class A {'), [])
})

test('쓰다 만 코드에서도 멈추거나 오류를 내지 않는다', () => {
  const source = fs.readFileSync(path.join(__dirname, 'fixtures', 'java-rename', 'Graph.java'), 'utf8')
  const pieces = source.split(/(?<=[\s;(){}.,<>])/)
  for (let i = 0; i < pieces.length; i += 7) {
    // 조각 하나를 빼고, 또는 거기서 끊고 분석한다.
    for (const broken of [pieces.filter((_, n) => n !== i).join(''), pieces.slice(0, i).join('')]) {
      analyze(broken)
      outline(broken)
    }
  }
})
