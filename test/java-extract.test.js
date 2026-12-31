// Copyright (c) dendr000. MIT License.
// 변수로 빼기. 코드의 [[ ]] 가 고른 글자다. 지어낸 코드의 식을 하나씩 모두 빼서 실제로 컴파일하고, 출력이 전과 같은지 본다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFile } = require('node:child_process')
const { extractAt, createExtractor } = require('../src/ui/java-extract')

function apply(source, edits) {
  for (const e of [...edits].sort((x, y) => y.from - x.from)) source = source.slice(0, e.from) + e.text + source.slice(e.to)
  return source
}
function extract(marked) {
  const from = marked.indexOf('[[')
  const to = marked.indexOf(']]') - 2
  const source = marked.replace('[[', '').replace(']]', '')
  const r = extractAt(source, from, to)
  return r.ok ? apply(source, r.edits) : r.reason
}
const FIELDS = 'static int seq; static int[] arr; static int next() { return ++seq; } static int same(int v) { return v; } '
const method = (body) => `import java.util.*;\nclass A { ${FIELDS}\n    void f(int a, int b, String s, List<Integer> list, StringBuilder sb) {\n        ${body}\n    }\n}\n`
// 메서드 안의 문장만 본다.
const inMethod = (body) => {
  const r = extract(method(body))
  return r.includes('void f(') ? r.split('sb) {\n')[1].slice(8, -9) : r
}

test('바로 앞 줄에 변수를 만들고 고른 자리를 바꾼다', () => {
  assert.strictEqual(inMethod('System.out.println([[a + b]] * 2);'), '더 큰 식의 일부라서 뺄 수 없습니다. 온전한 식 하나를 고르세요')
  assert.strictEqual(inMethod('System.out.println(([[a + b]]) * 2);'), 'int n = a + b;\n        System.out.println((n) * 2);')
  assert.strictEqual(inMethod('System.out.println([[(a + b)]] * 2);'), 'int n = (a + b);\n        System.out.println(n * 2);')
  assert.strictEqual(inMethod('if ([[s.isEmpty()]]) { return; }'), 'boolean ok = s.isEmpty();\n        if (ok) { return; }')
  assert.strictEqual(inMethod('for (int x : [[list.subList(0, a)]]) sb.append(x);'), 'List<Integer> list2 = list.subList(0, a);\n        for (int x : list2) sb.append(x);')
})

test('빈칸과 끝의 ; 까지 골라도 되고, 문장 전체면 앞에 붙인다', () => {
  assert.strictEqual(inMethod('int k =[[ a * b;]]'), 'int n = a * b;\n        int k = n;')
  assert.strictEqual(inMethod('[[next();]]'), 'int n = next();')
  assert.strictEqual(inMethod('[[list.add(3)]];'), 'boolean ok = list.add(3);')
})

test('한 줄에 문장이 여럿이면 그 줄 안에 넣는다', () => {
  assert.strictEqual(inMethod('if (a > 0) { sb.append([[a * 2]]); }'), 'if (a > 0) { int n = a * 2; sb.append(n); }')
  assert.strictEqual(inMethod('switch (a) { case 1: sb.append([[a * 2]]); }'), 'switch (a) { case 1: int n = a * 2; sb.append(n); }')
  assert.strictEqual(inMethod('Runnable r = () -> { sb.append([[a * 2]]); };'), 'Runnable r = () -> { int n = a * 2; sb.append(n); };')
})

test('종류: 좁은 숫자, 꺾쇠를 줄여 쓴 것, import', () => {
  assert.strictEqual(inMethod('byte k = [[1]];'), 'byte b2 = 1;\n        byte k = b2;'.replace(/b2/g, 'n'))
  assert.strictEqual(inMethod('List<String> k = [[new ArrayList<>()]];'), 'List<String> list2 = new ArrayList<>();\n        List<String> k = list2;')
  assert.match(inMethod('System.out.println([[new ArrayList<>()]]);'), /종류/)
  assert.match(inMethod('list.addAll([[new ArrayList<>()]]);'), /^ArrayList<Integer> list2 = /)
  assert.ok(inMethod('sb.append([[Math.max(a, Math.abs(b - 1))]]);').startsWith('int n = '))
  assert.ok(inMethod('sb.append([[Math.min(a, 2L)]]);').startsWith('long n = '))
  assert.ok(inMethod('sb.append([[Math.max(a, b)]] / 2.0);').startsWith('int n = '))
  assert.match(inMethod('char k = [[a]] + 1;'), /일부/)
  assert.ok(inMethod('char k = (char) ([[a + 1]]);').startsWith('int n = '))
  assert.match(inMethod('sb.append([[unknown(a)]]);'), /종류/)
  assert.match(inMethod('byte[] k = {[[1]], 2};'), /종류/)
  assert.ok(extract('import java.util.HashMap;\nclass A {\n    void f(HashMap<String, Integer> m) {\n        for (String k : [[m.keySet()]]) { }\n    }\n}\n').startsWith('import java.util.HashMap;\nimport java.util.Set;\n'))
})

test('CRLF 와 여러 줄 식', () => {
  const code = method('sb.append([[a\n            + b]]);').replace(/\n/g, '\r\n')
  assert.ok(extract(code).includes('        int n = a\r\n            + b;\r\n        sb.append(n);'))
})

test('옮기면 뜻이 달라지는 자리는 이유를 알리고 하지 않는다', () => {
  const cases = [
    ['while ([[a > b]]) { a--; }', /반복/], ['for (int i = 0; [[i < a]]; i++) { }', /반복/], ['for (int i = 0; i < a; [[i++]]) { }', /반복/], ['do { a--; } while ([[a > 0]]);', /반복/],
    ['if (s != null && [[s.isEmpty()]]) { }', /&&/], ['if (s == null || ([[s.isEmpty()]])) { }', /&&/], ['int k = s == null ? 0 : [[s.length()]];', /&&/],
    ['list.removeIf(x -> [[x > a]]);', /람다/], ['Runnable r = () -> sb.append([[a + b]]);', /람다/],
    ['switch (a) { case [[1]]: break; }', /case/], ['int k = switch (a) { case 1 -> [[a + b]]; default -> 0; };', /중괄호/],
    ['if (a > 0) sb.append([[a * 2]]);', /중괄호/], ['if (a > 0) { } else if ([[b > 0]]) { }', /중괄호/], ['for (int x : list) sb.append([[x * 2]]);', /중괄호/],
    ['assert [[a > 0]];', /assert/], ['try (Scanner sc = new Scanner([[s + "a"]])) { }', /try/],
  ]
  for (const [code, reason] of cases) assert.match(inMethod(code), reason, code)
  assert.match(extract('class A {\n    int k = [[1 + 2]];\n}'), /메서드 안/)
  assert.match(extract('class A {\n    A(int a) { }\n    A() { this([[1 + 2]]); }\n}'), /this/)
  // 안쪽이 중괄호로 되어 있으면 된다
  assert.ok(inMethod('if (a > 0) { } else if (b > 0) { sb.append([[b * 2]]); }').includes('{ int n = b * 2; sb.append(n); }'))
})

test('앞의 계산과 순서가 바뀌면 하지 않는다', () => {
  for (const code of ['int k = next() + [[next()]];', 'int k = seq + [[next()]];', 'int k = a++ + [[a]];', 'arr[a] = [[a++]];', 'int k = arr[0] + [[next() + arr.length]] + 1;', 'int k = next(), m = [[k + 1]];', 'seq += [[next()]];', 'sb.append(a).append([[sb.length()]]);', 'int k = list.remove(0) + [[list.size()]];']) {
    const r = inMethod(code)
    if (!/arr\[0\]/.test(code)) assert.match(r, /순서|같은 문장/, code)
  }
  for (const code of ['int k = [[next()]] + next();', 'int k = a + [[next()]];', 'arr[a] = [[next()]];', 'int k = same(a) + [[same(b)]];', 'sb.append(a).append([[list.size()]]);', 'int k = s.length() + [[list.size()]];']) assert.match(inMethod(code), /int n = /, code)
})

test('순서와 상관없는 것은 막지 않는다', () => {
  assert.match(inMethod('int k = next(), m = [[k + 1]];'), /만든 변수/)
  // 쉼표 앞의 ? : 는 뒤의 식과 상관없다
  assert.ok(inMethod('int k = a > 0 ? 1 : 2, m = [[a * b]];').startsWith('int n = a * b;'))
  // 새로 만드는 객체의 필드에 넣는 것은 다른 객체와 상관없다
  const code = 'class P {\n    int x; static int made;\n    P(int v) { x = v; }\n    int f(P p) {\n        return p.x + [[new P(3).x]];\n    }\n}\n'
  assert.ok(extract(code).includes('int n = new P(3).x;\n        return p.x + n;'))
  assert.match(extract(code.replace('{ x = v; }', '{ x = v; made++; }').replace('p.x +', 'made +')), /순서/)
})

test('온전한 식이 아니면 하지 않는다', () => {
  for (const code of ['int k = a - [[b - 1]];', 'int k = a [[+ b]];', 'int k = [[a +]] b;', 'int [[k]] = 1;', '[[int k = 1]];', '[[a]] = 3;', '[[a]] += 3;', '[[a]]++;', 'sb.[[append(a)]];', '[[sb.append]](a);', 'System.out.println([[a, b]]);', '[[String]] k = s;', '[[return]];', 'List<[[Integer]]> k = list;', 'int[] k = [[new int[2]]][0];', 'int k = [[Math]].abs(a);', 'int k = (int) [[a + b]];', 'int k = ([[int]]) a;', 'int k = -[[a + b]];', 'break [[a]];', 'try { next(); } catch (RuntimeException e) { throw [[e]]; }']) {
    assert.ok(!inMethod(code.replace('[[new int[2]]]', '[[new int[2] ]]')).includes(' = a') && !/^\w+ \w+ = /.test(inMethod(code)) || /[가-힣]{2}/.test(inMethod(code)), code + ' => ' + inMethod(code))
  }
  assert.match(extractAt(method('a = b;'), 5, 5).reason, /고르세요/)
  assert.match(extract('class A { void f( { int a = [[1 + 2]]; }'), /짝이/)
})

// ---- 실제로 컴파일하고 실행 ----
const run = (command, args) => new Promise((resolve) => execFile(command, args, { encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 }, (error, stdout, stderr) => resolve({ status: error ? error.code : 0, stdout, stderr })))

// 두 조각씩 짝지어 고를 수 있는 식을 모두 찾는다(문장 하나 안에서).
function everyExtract(source) {
  const x = createExtractor(source)
  const found = []
  for (let i = 0; i < x.count; i++) {
    for (let j = i; j < x.count && j < i + 45; j++) {
      if (/^[;]$/.test(source.slice(x.endOf(j) - 1, x.endOf(j)))) break
      const r = x.extract(x.startOf(i), x.endOf(j))
      if (r.ok) found.push({ ...r, text: source.slice(x.startOf(i), x.endOf(j)) })
    }
  }
  return found
}

const FILES = [['java-extract', 'Order.java', 330], ['java-rename', 'Shapes.java', 160], ['java-rename', 'Graph.java', 235], ['java-rename', 'Mixed.java', 320]]
// 식을 찾는 동안 앞 파일의 자바가 함께 돌게 한다(차례로 하면 두 배 걸린다).
test('식을 하나씩 모두 빼도 컴파일되고 출력이 같다', { concurrency: 4 }, (t) => Promise.all(FILES.map(([folder, file, least]) => t.test(file, async () => {
  const source = fs.readFileSync(path.join(__dirname, 'fixtures', folder, file), 'utf8').replace(/\r\n/g, '\n').replace(/^(\/\/[^\n]*\n)+/, '')
  const all = everyExtract(source)
  assert.ok(all.length >= least, `${file}: ${all.length}`)
  // 문장마다 하나씩만 빼서 한 벌로 묶는다. 이름이 겹치지 않게 번호를 붙인다.
  const sets = [[]]
  all.forEach((r, n) => {
    const edits = r.edits.map((e) => ({ ...e, text: e.text.replace(new RegExp(`\\b${r.name}\\b`, 'g'), 'zq' + n) }))
    const isFree = (set) => set.every((other) => other.statement !== r.statement && !other.edits.some((o) => edits.some((e) => e.from <= o.to && o.from <= e.to)))
    const set = sets.find(isFree) || sets[sets.push([]) - 1]
    set.push({ ...r, edits })
  })
  const codes = [source, ...sets.map((set) => apply(source, set.flatMap((r) => r.edits)))]
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-extract-'))
  try {
    codes.forEach((code, n) => {
      fs.mkdirSync(path.join(dir, 'v' + n))
      fs.writeFileSync(path.join(dir, 'v' + n, 'Main.java'), `package v${n}; ` + code)
    })
    // 잠깐 쓰는 프로그램이라 오래 걸리는 최적화를 끄면 더 빠르다.
    const done = await run('java', ['-XX:TieredStopAtLevel=1', '-XX:+UseSerialGC', '-Dstderr.encoding=UTF-8', path.join(__dirname, 'fixtures', 'java-extract', 'RunAll.java'), dir, String(codes.length)])
    assert.strictEqual(done.status, 0, done.stderr.slice(0, 6000))
    const outputs = done.stdout.trim().split(/\r?\n/).map((line) => Buffer.from(line, 'base64').toString())
    assert.strictEqual(outputs.length, codes.length, done.stderr)
    assert.ok(outputs[0].length > 50 && !outputs[0].includes('ERR'), outputs[0])
    outputs.forEach((out, n) => assert.strictEqual(out, outputs[0], n > 0 ? sets[n - 1].map((r) => r.text).join(' ## ') : file))
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}))))
