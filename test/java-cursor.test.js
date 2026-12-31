// Copyright (c) dendr000. MIT License.
// 이어 쓰는 자동 완성, 인수 안내, 메서드 설명. 코드의 | 가 커서 자리다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const { membersAt, callAt, methodInfoAt } = require('../src/ui/java-cursor')
const { BY_TYPE, STATIC } = require('../src/ui/member-data')
const { TABLE } = require('../src/ui/java-chain-types')
const { INTERFACES } = require('../src/ui/java-symbols')
const { receiverOf } = require('../src/ui/member-data')

const wrap = (body) => `import java.util.*;\nclass Main {\n  static class Node { int cost; String name; Node next() { return this; } static Node make(int cost, String name) { return new Node(); } }\n  enum Level { LOW, HIGH }\n  static int add(int a, int b) { return a + b; }\n  static <T> T same(T x) { return x; }\n  void f(List<String> list, Map<String, Integer> map, String s, Node node, List<Node> nodes, int[] nums, List raw) {\n    ${body}\n  }\n}\n`

function names(marked) {
  const offset = marked.indexOf('|')
  const source = marked.replace('|', '')
  const wordStart = offset - /[\w$]*$/.exec(source.slice(0, offset))[0].length
  const line = source.slice(source.lastIndexOf('\n', wordStart - 1) + 1, wordStart - 1)
  return membersAt(source, wordStart, offset, receiverOf(line)).map((m) => m.name)
}
const KIND = { trim: 'String', nextInt: 'Scanner', put: 'Map', subList: 'List', average: 'IntStream', mapToInt: 'Stream', getKey: 'Entry', orElse: 'Optional', cost: 'Node', retainAll: 'Set', thenComparing: 'Comparator', groupingBy: 'Collectors', firstKey: 'TreeMap', deleteCharAt: 'StringBuilder' }
// 목록에만 있는 이름으로 어떤 타입의 목록인지 알아낸다. 목록이 비면 ''.
function kind(body) {
  const list = names(body.includes('class ') ? body : wrap(body))
  if (list.length === 0) return ''
  if (list.includes('ordinal') || (list.includes('length') && list.includes('clone'))) return 'array'
  const key = Object.keys(KIND).find((k) => list.includes(k))
  return key ? KIND[key] : list.join(',')
}

test('계획에서 안 되던 세 가지가 나온다', () => {
  assert.strictEqual(kind('list.get(0).|'), 'String')
  assert.strictEqual(kind('s.trim().toLowerCase().|'), 'String')
  assert.strictEqual(kind('list.stream().|'), 'Stream')
})

test('이어 쓴 식을 왼쪽부터 따라간다', () => {
  for (const [body, expected] of [
    ['s.toCharArray().|', 'array'], ['s.split(" ")[0].|', 'String'], ['s.split(" ").|', 'array'], ['s.chars().|', 'IntStream'],
    ['"a,b".|', 'String'], ['new StringBuilder(s).append(1).reverse().|', 'StringBuilder'], ['new StringBuilder().append(s).toString().|', 'String'],
    ['map.keySet().|', 'Set'], ['map.entrySet().iterator().next().|', 'Entry'], ['map.entrySet().iterator().next().getKey().|', 'String'],
    ['list.stream().filter(x -> x.isEmpty()).sorted().|', 'Stream'], ['list.stream().mapToInt(x -> 1).|', 'IntStream'], ['list.stream().toList().get(0).|', 'String'],
    ['list.stream().collect(Collectors.toList()).|', 'List'], ['list.stream().collect(Collectors.joining()).|', 'String'], ['list.stream().findFirst().|', 'Optional'],
    ['Arrays.stream(nums).|', 'IntStream'], ['Arrays.asList(s.split("")).get(0).|', 'String'], ['String.valueOf(3).|', 'String'], ['Arrays.toString(nums).|', 'String'],
    ['nodes.get(0).|', 'Node'], ['nodes.get(0).name.|', 'String'], ['node.next().next().|', 'Node'], ['Node.make(1, s).name.|', 'String'],
    ['for (Node n : nodes) n.|', 'Node'], ['for (var e : map.entrySet()) e.|', 'Entry'], ['var x = nodes.get(0); x.|', 'Node'], ['list\n      .stream()\n      .|', 'Stream'],
    ['nodes.get(0).na|', 'Node'], ['Level.values().|', 'array'], ['nodes.sort((p, q) -> p.|);', 'Node'],
  ]) assert.strictEqual(kind(body), expected, body)
})

test('모르는 타입이면 틀린 제안을 하지 않는다', () => {
  for (const body of ['same(s).|', 'raw.get(0).|', 'unknown().|', 'list.stream().map(x -> 1).findFirst().get().|', 'list.stream().map(x -> x + 1).forEach(y -> y.|);', 'nums[0].|', 's.length().|', 'list.size().|', 'nodes.get(0).cost.|', '(s + 1).|', 'raw.iterator().next().|', 'list.stream().collect(Collectors.groupingBy(x -> x)).|', 'list.toArray(n -> n.|);'])
    assert.strictEqual(kind(body), '', body)
  assert.ok(!names(wrap('map.values().|')).includes('get')) // Collection 은 위치로 꺼낼 수 없다
})

test('클래스 이름 뒤의 목록과 비교 방법', () => {
  for (const [body, need] of [
    ['List.|', 'of'], ['Set.|', 'of'], ['Map.|', 'of'], ['Map.|', 'Entry'], ['Map.Entry.|', 'comparingByValue'], ['Comparator.|', 'comparingInt'], ['Collectors.|', 'joining'], ['Stream.|', 'of'], ['IntStream.|', 'rangeClosed'],
    ['Comparator.comparing(x -> 1).|', 'reversed'], ['Comparator<String> c = null; c.|', 'reversed'], ['map.|', 'computeIfAbsent'], ['TreeMap<String, Integer> t = null; t.|', 'floorKey'], ['TreeSet<Integer> t = null; t.|', 'ceiling'],
    ['Map.of(1, 2).|', 'getOrDefault'], ['IntStream.range(0, 3).|', 'sum'],
  ]) assert.ok(names(wrap(body)).includes(need), body)
  // 값에서 부르는 메서드는 클래스 이름 뒤에 나오지 않는다
  assert.ok(!names(wrap('List.|')).includes('size'))
  assert.ok(!names(wrap('String.|')).includes('length'))
  assert.ok(!names(wrap('Set<Integer> t = null; t.|')).includes('first'))
})

test('스트림의 람다 변수와 내가 만든 제네릭 클래스', () => {
  for (const [body, expected] of [
    ['nodes.stream().collect(Collectors.groupingBy(p -> p.|));', 'Node'], ['nodes.stream().collect(Collectors.toMap(p -> p.cost, p -> p.|));', 'Node'], ['nodes.stream().map(p -> p.next()).map(p -> p.|);', 'Node'],
    ['nodes.stream().map(p -> p.name).map(p -> p.|);', 'String'], ['nodes.stream().map(p -> p.name).toList().get(0).|', 'String'], ['nodes.stream().map(p -> p.name).collect(Collectors.toList()).get(0).|', 'String'],
    ['List.of(s, s).get(0).|', 'String'], ['map.computeIfAbsent(s, k -> k.|);', 'String'], ['nodes.stream().sorted(Comparator.comparing(p -> p.name, (a, b) -> a.|));', 'String'],
    ['nodes.stream().collect(Collectors.toMap(p -> p.cost, p -> p.name, (a, b) -> a.|));', 'String'], ['map.entrySet().stream().sorted(Map.Entry.comparingByKey((a, b) -> a.|));', 'String'],
  ]) assert.strictEqual(kind(body), expected, body)
  const box = (use) => `class Box<A, B> { A a; B b; A get() { return a; } Box<B, A> turn() { return null; } }\nclass Main { void f(Box<String, java.util.List<Integer>> box, Box raw) { ${use} } }`
  for (const [use, expected] of [['box.a.|', 'String'], ['box.b.|', 'List'], ['box.get().|', 'String'], ['box.turn().a.|', 'List'], ['raw.a.|', 'toString,equals,hashCode,getClass'], ['raw.get().|', '']]) assert.strictEqual(kind(box(use)), expected, use)
})

test('시험 코드의 모든 점 뒤에서 쓴 이름이 목록에 나온다', () => {
  const source = fs.readFileSync(path.join(__dirname, 'fixtures', 'java-rename', 'Mixed.java'), 'utf8').replace(/\r\n/g, '\n')
  const missing = []
  let count = 0
  for (const m of source.matchAll(/\.([a-zA-Z]\w*)/g)) {
    const [at, start, end] = [m.index + 1, source.lastIndexOf('\n', m.index) + 1, source.indexOf('\n', m.index)]
    if (source.startsWith('import', start)) continue
    const receiver = receiverOf(source.slice(start, m.index))
    // 다 쓴 줄과, 점까지만 치고 뒤를 아직 안 쓴 줄
    const lists = [membersAt(source, at, at + m[1].length, receiver), membersAt(source.slice(0, at) + source.slice(end), at, at, receiver)]
    for (const list of lists) if (!list.some((x) => x.name === m[1])) missing.push(source.slice(start, end).trim().slice(0, 60) + ' ... .' + m[1])
    count++
  }
  assert.ok(count > 150, String(count))
  assert.deepStrictEqual(missing, [])
})

test('점 하나만 쓴 식은 전처럼 나온다', () => {
  for (const [body, expected] of [['s.|', 'String'], ['list.|', 'List'], ['map.|', 'Map'], ['nums.|', 'array'], ['node.|', 'Node'], ['Scanner sc = new Scanner(System.in); sc.|', 'Scanner']]) assert.strictEqual(kind(body), expected, body)
  assert.ok(names(wrap('Math.|')).includes('sqrt'))
  assert.ok(names(wrap('System.out.|')).includes('println'))
  assert.ok(names(wrap('System.|')).includes('out'))
  assert.deepStrictEqual(names(wrap('Level.|')), ['LOW', 'HIGH'])
  assert.ok(names(wrap('Node.|')).includes('make') && !names(wrap('Node.|')).includes('cost'))
  assert.ok(names(wrap('this.|')).includes('add'))
})

test('같은 이름의 변수가 메서드마다 타입이 달라도 맞는 쪽을 쓴다', () => {
  assert.strictEqual(kind('class A { void f(String v) {} void g(java.util.List<Integer> v) { v.| } }'), 'List')
})

test('쓰다 만 코드, CRLF, 탭, 한글, 문자열·주석 속 괄호', () => {
  assert.strictEqual(kind('if (list.get(0).|'), 'String') // 닫는 괄호가 없음
  assert.strictEqual(kind('class A {\r\n\tvoid f(String 이름) {\r\n\t\tint 수 = 1; // 주석 (\r\n\t\t이름.trim().|\r\n\t}\r\n}\r\n'), 'String')
  assert.strictEqual(kind('String t = ")("; s.trim().|'), 'String')
  assert.strictEqual(kind('s.trim().|\n    int n = 3;'), 'String')
  assert.deepStrictEqual(names('|'), [])
  assert.deepStrictEqual(names('.|'), [])
  assert.deepStrictEqual(names(wrap('// 끝.|')), [])
})

function call(body) {
  const marked = body.includes('class ') ? body : wrap(body)
  const r = callAt(marked.replace('|', ''), marked.indexOf('|'))
  if (!r) return null
  const s = r.signatures[r.active]
  const range = s.parameters[r.parameter]
  return s.label + ' / ' + (range ? s.label.slice(...range) : '')
}

test('인수 안내: 지금 채우는 칸을 알려 준다', () => {
  assert.strictEqual(call('add(|)'), 'int add(int a, int b) / int a')
  assert.strictEqual(call('add(1, |)'), 'int add(int a, int b) / int b')
  assert.strictEqual(call('add(add(1, 2), |)'), 'int add(int a, int b) / int b')
  assert.strictEqual(call('add(new int[]{1, 2}.length, |)'), 'int add(int a, int b) / int b')
  assert.strictEqual(call('add((1 + |), 2)'), 'int add(int a, int b) / int a')
  assert.strictEqual(call('add(1, '+'|'), 'int add(int a, int b) / int b') // 닫는 괄호를 아직 안 씀
  assert.strictEqual(call('Node.make(1, "a, b|")'), 'Node make(int cost, String name) / String name')
  assert.strictEqual(call('s.substring(1, |)'), 'String substring(from, to) / to')
  assert.strictEqual(call('map.put("a", |)'), 'Integer put(key, value) / value')
  assert.strictEqual(call('Math.pow(2, |)'), 'double pow(a, b) / b')
  assert.strictEqual(call('map.forEach(|)'), 'forEach((k, v) -> 할 일) / (k, v) -> 할 일')
})

test('인수 안내: 생성자와 인수 개수가 다른 메서드', () => {
  const cls = 'class A { A(int x) {} A(int x, Map<String, Integer> m) {} void f(int n) {} void f(int n, int[] list) {} void g() { BODY } }'
  assert.strictEqual(call(cls.replace('BODY', 'new A(1, |);')), 'A(int x, Map<String, Integer> m) / Map<String, Integer> m')
  assert.strictEqual(call(cls.replace('BODY', 'new A(|);')), 'A(int x) / int x')
  assert.strictEqual(call(cls.replace('BODY', 'f(1, |);')), 'void f(int n, int[] list) / int[] list')
  assert.strictEqual(call('record P(int x, int y) {} class A { P p = new P(1, |); }'), 'P(int x, int y) / int y')
})

test('인수 안내: 모르는 메서드, 선언, if·for 에서는 띄우지 않는다', () => {
  for (const body of ['unknown(|)', 'if (|) {}', 'for (int i = 0; |;) {}', 'int x = (|3);', 'add(1, 2);|', 'list.forEach(x -> { | });', 'class A { void f(int a, |int b) {} }', 'raw.get(0).trim(|)']) assert.strictEqual(call(body), null, body)
})

test('메서드 위의 설명', () => {
  const info = (body) => {
    const marked = wrap(body)
    const r = methodInfoAt(marked.replace('|', ''), marked.indexOf('|'))
    return r && [r.labels, r.doc]
  }
  assert.deepStrictEqual(info('ad|d(1, 2);'), [['int add(int a, int b)'], ''])
  assert.deepStrictEqual(info('s.tr|im();'), [['String trim()'], '앞뒤 공백 제거'])
  assert.deepStrictEqual(info('list.stream().fil|ter(x -> true);'), [['Stream<String> filter(x -> 할 일)'], '조건에 맞는 것만'])
  for (const body of ['int cou|nt = 1;', 'unk|nown();', 'raw.get(0).fo|o();']) assert.strictEqual(info(body), null, body)
})

// 줄마다 '종류 클래스 이름 값' 을 실제 JDK 와 견주고, 다른 줄을 돌려준다.
function compareWithJdk(lines) {
  const code = `import java.util.*;
public class Check {
  public static void main(String[] a) throws Exception {
    for (String line : java.nio.file.Files.readAllLines(java.nio.file.Path.of(a[0]))) {
      String[] p = line.split(" ");
      Class<?> c = p[0].equals("Entry") ? Map.Entry.class : null;
      for (String pkg : new String[]{"java.lang.", "java.util.", "java.util.stream.", "java.util.function.", "java.io."}) if (c == null) try { c = Class.forName(pkg + p[0]); } catch (ClassNotFoundException e) { }
      if (p[2].equals("static") || p[2].equals("value")) {
        boolean ok = p[0].equals("Map") && p[1].equals("Entry");
        for (var m : c.getMethods()) ok |= m.getName().equals(p[1]) && (p[2].equals("value") || java.lang.reflect.Modifier.isStatic(m.getModifiers()));
        for (var f : c.getFields()) ok |= f.getName().equals(p[1]);
        if (!ok) System.out.println(line);
        continue;
      }
      Set<String> found = new TreeSet<>();
      for (boolean bridge : new boolean[]{false, true})
        if (found.isEmpty()) for (var m : c.getMethods()) if (m.getName().equals(p[1]) && m.isBridge() == bridge) found.add(m.getReturnType().getSimpleName());
      if (!found.contains(p[2])) System.out.println(line + " <> " + found);
    }
  }
}
`
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-types-'))
  try {
    fs.writeFileSync(path.join(dir, 'Check.java'), code)
    fs.writeFileSync(path.join(dir, 'table.txt'), lines.join('\n'))
    return execFileSync('java', [path.join(dir, 'Check.java'), path.join(dir, 'table.txt')], { encoding: 'utf8', windowsHide: true }).trim()
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

test('돌려주는 타입 표와 제안 목록이 실제 JDK 와 맞는다', () => {
  const lines = []
  for (const [type, methods] of TABLE) for (const [name, returns] of methods) lines.push([type, name, returns.replace(/<.*>/, '').replace(/^[EKV?](?!\w)/, 'Object')].join(' '))
  for (const [type, list] of Object.entries(BY_TYPE)) for (const item of list) lines.push([type, item.name, 'value'].join(' '))
  for (const [type, list] of Object.entries(STATIC)) for (const item of list) lines.push([type.startsWith('System.') ? 'PrintStream' : type.replace('Map.', ''), item.name, type.startsWith('System.') ? 'value' : 'static'].join(' '))
  assert.ok(lines.length > 700, String(lines.length))
  assert.strictEqual(compareWithJdk(lines), '')
})

test('흔한 인터페이스의 메서드 이름 표가 실제 JDK 와 맞는다', () => {
  const code = 'public class Check { public static void main(String[] a) throws Exception { for (String n : a) { Class<?> c = null; for (String p : new String[]{"java.lang.", "java.util.", "java.util.concurrent.", "java.io."}) if (c == null) try { c = Class.forName(p + n); } catch (ClassNotFoundException e) { } var s = new java.util.TreeSet<String>(); for (var m : c.getMethods()) if (!java.lang.reflect.Modifier.isStatic(m.getModifiers()) && !m.getName().equals("equals")) s.add(m.getName()); System.out.println(n + " " + String.join(" ", s)); } } }'
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-interfaces-'))
  try {
    fs.writeFileSync(path.join(dir, 'Check.java'), code)
    const names = Object.keys(INTERFACES)
    const out = execFileSync('java', [path.join(dir, 'Check.java'), ...names], { encoding: 'utf8', windowsHide: true }).trim().split(/\r?\n/)
    // Serializable 은 메서드가 없지만 자바가 이름으로 찾는 비공개 메서드가 있다.
    for (const line of out) {
      const [name, ...methods] = line.trim().split(' ')
      if (name !== 'Serializable') assert.deepStrictEqual([...INTERFACES[name]].sort(), methods, name)
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
})
