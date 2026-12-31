// Copyright (c) dendr000. MIT License.
// 코드 만들기(생성자, getter, setter, toString, equals·hashCode). 코드의 | 가 커서 자리다. 만든 코드는 실제로 컴파일하고 실행한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { choicesAt, generateAt } = require('../src/ui/java-generate')

function split(marked) {
  const [before, after] = marked.split('|')
  return [before + after, before.length]
}
const choices = (marked) => choicesAt(...split(marked))
const ids = (marked) => (choices(marked).items || []).map((i) => i.id).join(' ')
function apply(source, edits) {
  for (const e of [...edits].sort((a, b) => b.from - a.from)) source = source.slice(0, e.from) + e.text + source.slice(e.to)
  return source
}
function make(marked, id, tabSize = 4) {
  const r = generateAt(...split(marked), id, tabSize)
  return r.ok ? apply(split(marked)[0], r.edits) : r.reason
}

const PERSON = 'class Person {\n    private String name; // 이름\n    int age;|\n}\n'

test('생성자는 필드 다음에 넣는다', () => {
  const body = '    public Person(String name, int age) {\n        this.name = name;\n        this.age = age;\n    }'
  assert.strictEqual(make(PERSON, 'constructor'), `class Person {\n    private String name; // 이름\n    int age;\n\n${body}\n}\n`)
  assert.strictEqual(make('class Person {\n    String name;\n    int age; // 나이\n\n    void f() {|}\n}\n', 'constructor'), `class Person {\n    String name;\n    int age; // 나이\n\n${body}\n\n    void f() {}\n}\n`)
  assert.strictEqual(make('class Person {\n    String name;\n    int age;\n    void f() {|}\n}\n', 'constructor'), `class Person {\n    String name;\n    int age;\n\n${body}\n\n    void f() {}\n}\n`)
  assert.strictEqual(make(PERSON, 'emptyConstructor'), 'class Person {\n    private String name; // 이름\n    int age;\n\n    public Person() {\n    }\n}\n')
})

test('getter, setter, toString 은 클래스 끝에 넣는다', () => {
  assert.strictEqual(make('class A {\n    int n;\n    boolean ok;|\n\n    // 끝\n}\n', 'getter'),
    'class A {\n    int n;\n    boolean ok;\n\n    // 끝\n\n    public int getN() {\n        return n;\n    }\n\n    public boolean isOk() {\n        return ok;\n    }\n}\n')
  assert.strictEqual(make('class A {\n    int n;|\n}\n', 'setter'), 'class A {\n    int n;\n\n    public void setN(int n) {\n        this.n = n;\n    }\n}\n')
  assert.strictEqual(make('class A {\n    int n;|\n}\n', 'accessors'), 'class A {\n    int n;\n\n    public int getN() {\n        return n;\n    }\n\n    public void setN(int n) {\n        this.n = n;\n    }\n}\n')
  assert.strictEqual(make('class A {\n    int n, m[];|\n}\n', 'toString'),
    'import java.util.Arrays;\n\nclass A {\n    int n, m[];\n\n    @Override\n    public String toString() {\n        return "A{n=" + n + ", m=" + Arrays.toString(m) + "}";\n    }\n}\n')
})

test('equals 와 hashCode 는 import 와 함께 넣는다', () => {
  assert.strictEqual(make('import java.util.List;\n\nclass A {\n    int n;\n    String s;|\n}\n', 'equals'), `import java.util.List;
import java.util.Objects;

class A {
    int n;
    String s;

    @Override
    public boolean equals(Object o) {
        if (this == o) return true;
        if (o == null || getClass() != o.getClass()) return false;
        A other = (A) o;
        return n == other.n && Objects.equals(s, other.s);
    }

    @Override
    public int hashCode() {
        return Objects.hash(n, s);
    }
}
`)
})

test('들여쓰기: 탭 칸 수, 탭 문자, CRLF, 안쪽 클래스, 한 줄 클래스', () => {
  assert.strictEqual(make('class A {\n  int n;|\n}', 'setter', 2), 'class A {\n  int n;\n\n  public void setN(int n) {\n    this.n = n;\n  }\n}')
  assert.strictEqual(make('class A {\r\n\tint n;|\r\n}\r\n', 'setter'), 'class A {\r\n\tint n;\r\n\r\n\tpublic void setN(int n) {\r\n\t\tthis.n = n;\r\n\t}\r\n}\r\n')
  assert.strictEqual(make('class Main {\n    static class B { int n;| }\n}\n', 'constructor'), 'class Main {\n    static class B { int n;\n\n        public B(int n) {\n            this.n = n;\n        }\n    }\n}\n')
  assert.strictEqual(make('class A {|}', 'emptyConstructor'), 'class A {\n    public A() {\n    }\n}')
  assert.strictEqual(make('class A {\n\n    |\n}\n', 'emptyConstructor'), 'class A {\n    public A() {\n    }\n}\n')
})

test('이미 있는 것과 만들 수 없는 것은 목록에 내지 않는다', () => {
  assert.strictEqual(ids(PERSON), 'constructor emptyConstructor accessors getter setter toString equals')
  assert.strictEqual(ids('class A {|}'), 'emptyConstructor')
  assert.strictEqual(ids('class A { static int n; static final int M = 1;| }'), 'emptyConstructor')
  assert.strictEqual(ids('class A { int n;| A() {} A(int k) {} int getN() { return n; } void setN(int n) {} public String toString() { return ""; } public boolean equals(Object o) { return true; } public int hashCode() { return 1; } }'), '')
  assert.strictEqual(ids('class A { int n;| A(String s) {} int getN(int k) { return n; } String toString(int k) { return ""; } }'), 'constructor emptyConstructor accessors getter setter toString equals')
  // 처음 값이 있는 final 은 다시 넣을 수 없고, 값이 없는 final 은 기본 생성자로 만들 수 없다
  assert.strictEqual(ids('class A { final int n = 1;| }'), 'emptyConstructor getter toString equals')
  assert.strictEqual(ids('class A { final int n;| }'), 'constructor getter toString equals')
  assert.ok(make('class A { final int n = 1; int m;| }', 'constructor').includes('A(int m)'))
  // equals 만 있으면 hashCode 만 만든다
  const half = make('class A {\n    int n;|\n    public boolean equals(Object o) { return true; }\n}', 'equals')
  assert.ok(half.includes('hashCode()') && half.match(/equals\(/g).length === 1)
  // enum 은 getter 와 toString 만
  assert.strictEqual(ids('enum E { A, B; int n;| }'), 'getter toString')
  for (const [code, reason] of [['record R(int a) { | }', /record/], ['interface I { | }', /interface/], ['int a;|', /클래스 안에/], ['', /클래스 안에/], ['class A { void f( {| }', /짝이/]]) assert.match(choices(code.includes('|') ? code : code + '|').reason, reason)
})

test('커서가 든 가장 안쪽 클래스에 만든다', () => {
  const code = 'class Main {\n    int a;\n    static class B {\n        int b;\n    }\n    void f() { Runnable r = new Runnable() { int c; public void run() { } }; }\n}\n'
  const at = (text) => choicesAt(code, code.indexOf(text)).className
  assert.strictEqual(at('int a'), 'Main')
  assert.strictEqual(at('int b'), 'B')
  assert.strictEqual(at('static class'), 'B') // 클래스를 여는 줄도 그 클래스로 본다
  assert.strictEqual(choicesAt('class A { int n; class B { int k; } }', 0).className, 'A')
  assert.strictEqual(at('int c'), 'Main') // 이름 없는 클래스에는 만들지 않는다
})

test('부모의 생성자에 인수가 필요하면 함께 받아 넘긴다', () => {
  const parent = 'class P {\n    String name;\n    P(String name) { this.name = name; }\n}\n'
  assert.ok(make(parent + 'class C extends P {\n    int n;|\n}', 'constructor').includes('    public C(String name, int n) {\n        super(name);\n        this.n = n;\n    }'))
  assert.strictEqual(ids(parent + 'class C extends P { int n;| }').includes('emptyConstructor'), false)
  assert.ok(make(parent + 'class C extends P {\n    int name;|\n}', 'constructor').includes('public C(String superName, int name) {\n        super(superName);\n        this.name = name;'))
  assert.ok(make('class P { P(int... a, final String b[]) {} }\nclass C extends P { int n;| }', 'constructor').includes('public C(int[] a, String[] b, int n)'))
})

// 만들 수 있는 것을 차례로 모두 만든다. className 의 클래스 여는 줄에 커서를 둔다.
function makeAll(source, className) {
  const at = () => source.search(new RegExp('class ' + className + '\\b'))
  const made = []
  for (;;) {
    const { items } = choicesAt(source, at())
    const next = items.find((i) => !made.includes(i.id))
    if (!next) return source
    made.push(next.id)
    source = apply(source, generateAt(source, at(), next.id, 4).edits)
  }
}

test('만든 코드가 컴파일되고 뜻대로 움직인다', () => {
  let code = `import java.util.List;
class Empty {}
class One { int n; }
class Many {
    byte b; short sh; int i; long l; float f; double d; char c; boolean ok; String s; Integer box;
    int[] arr; String[][] grid; double matrix[][]; List<String> list; java.util.Map<String, int[]> map;
    static int count; final int fixed = 3; int o, other; int aB; String 이름;
}
class Holder<A, B extends Comparable<B>> { A first; B second; A[] all; List<? extends A> some; }
class Base { protected String name; Base(String name) { this.name = name; } String getName() { return name; } }
class Child extends Base implements Named { int name; boolean isEnd; class Inner { int z; } }
interface Named { }
class Grid { int[][] cells; double d; float f; }
class Point { final int x; final double y; int[] tag; }
`
  for (const name of ['Empty', 'One', 'Many', 'Holder', 'Child', 'Inner', 'Point', 'Grid']) code = makeAll(code, name)
  // 배열·종류 이름이 같은 내 클래스가 있어도 표준 것을 쓴다
  const own = makeAll('class Arrays {}\nclass Objects {}\nclass Own { int[] a; String s; }\n', 'Own')
  const main = `class Main { static void p(Object o) { System.out.println(o); } public static void main(String[] args) {
    Point a = new Point(1, 2.5, new int[]{1, 2}), b = new Point(1, 2.5, new int[]{1, 2}), c = new Point(1, 2.5, new int[]{1, 3});
    p(a); p(a.equals(b)); p(a.hashCode() == b.hashCode()); p(a.equals(c)); p(a.equals(null)); p(a.equals("x"));
    Child k = new Child("부모", 7, true); p(k.getName()); p(k.isEnd()); k.setEnd(false); p(k); p(new Empty() != null);
    Many m = new Many(); m.setO(3); m.setOther(4); Many m2 = new Many(); m2.setO(3); m2.setOther(4); p(m.equals(m2)); m2.setO(5); p(m.equals(m2)); m2.setO(3); m2.setOther(9); p(m.equals(m2)); m.set이름("가"); p(m.get이름() + m.getAB());
    Grid g = new Grid(new int[][]{{1}, {2}}, Double.NaN, 0f); Grid h = new Grid(new int[][]{{1}, {2}}, Double.NaN, 0f); p(g.equals(h)); p(g.hashCode() == h.hashCode()); p(g);
    p(new Holder<String, Integer>("a", 1, null, null).equals(new Holder<String, Integer>("a", 1, null, null))); p(new One(3)); } }`
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-generate-'))
  try {
    fs.mkdirSync(path.join(dir, 'own'))
    fs.writeFileSync(path.join(dir, 'Main.java'), code + main)
    fs.writeFileSync(path.join(dir, 'own', 'Own.java'), 'package own;\n' + own)
    const run = (cmd, args) => spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true })
    const built = run('javac', ['-encoding', 'UTF-8', '-nowarn', '-proc:none', '-d', path.join(dir, 'out'), path.join(dir, 'Main.java'), path.join(dir, 'own', 'Own.java')])
    assert.strictEqual(built.status, 0, built.stderr + code)
    const r = run('java', ['-Dstdout.encoding=UTF-8', '-cp', path.join(dir, 'out'), 'Main'])
    assert.strictEqual(r.status, 0, r.stderr)
    assert.deepStrictEqual(r.stdout.trim().split(/\r?\n/), ['Point{x=1, y=2.5, tag=[1, 2]}', 'true', 'true', 'false', 'false', 'false', '부모', 'true', 'Child{name=7, isEnd=false}', 'true', 'true', 'false', 'false', '가0', 'true', 'true', 'Grid{cells=[[1], [2]], d=NaN, f=0.0}', 'true', 'One{n=3}'])
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})

test('넣은 코드의 첫 줄에 커서를 둔다', () => {
  const [source, at] = split('class A {\n    int[] n;|\n}\n')
  const r = generateAt(source, at, 'toString', 4)
  assert.ok(apply(source, r.edits).slice(r.cursor).startsWith('@Override'))
})
