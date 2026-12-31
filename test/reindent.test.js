// Copyright (c) dendr000. MIT License.
// 들여쓰기 정리: 앞 공백만 바뀌는지, 두 번 해도 같은지, 문자열·주석을 건드리지 않는지 확인한다.
const test = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const path = require('node:path')
const { reindent } = require('../src/ui/reindent')

function apply(source, edits) {
  const lines = source.replace(/\r\n/g, '\n').split('\n')
  for (const e of edits) lines[e.line] = e.text + lines[e.line].slice(e.length)
  return lines.join('\n')
}
const flat = (s) => s.split('\n').map((l) => l.trimStart()).join('\n')

// 정리한 결과를 돌려준다. 앞 공백 말고 달라진 글자가 없고, 두 번 해도 같은지 함께 본다.
function tidy(source, language, unit = 4) {
  const first = reindent(source, language, unit)
  assert.ok(first.ok, JSON.stringify(first))
  const result = apply(source, first.edits)
  assert.strictEqual(flat(result), flat(source.replace(/\r\n/g, '\n')))
  assert.deepStrictEqual(reindent(result, language, unit), { ok: true, edits: [] })
  return result
}
// 바른 모양에서 앞 공백을 모두 지운 뒤 정리하면 바른 모양으로 돌아온다.
function restores(expected, language, unit) {
  assert.strictEqual(tidy(flat(expected), language, unit), expected)
  assert.strictEqual(tidy(expected, language, unit), expected)
}

test('Java: 클래스, 메서드, 중괄호 없는 if·for·else', () => {
  restores(`import java.util.*;

public class Main {
    static int n = 1;

    @Override
    public String toString() {
        return "}";
    }

    public static void main(String[] args) {
        for (int i = 0; i < 3; i++)
            for (int j = 0; j < 3; j++)
                if (i == j)
                    System.out.println(i);
                else if (i > j)
                    System.out.println(j);
                else
                    System.out.println("{");
        if (n > 0) {
            n--;
        } else {
            n++;
        }
        do
            n++;
        while (n < 3);
        do {
            n--;
        } while (n > 0);
        n = 5;
        try {
            n = 1 / 0;
        } catch (ArithmeticException e) {
            n = 0;
        } finally {
            n = 2;
        }
    }
}
`, 'java')
})

test('Java: 앞의 else 는 가장 가까운 if 와 짝이 된다', () => {
  restores(`void f() {
    if (a)
        if (b)
            x();
        else
            y();
    else
        z();
    w();
}`, 'java')
})

test('Java: switch 두 가지 모양과 이름표', () => {
  restores(`int f(int x) {
    switch (x) {
        case 1:
        case 2: {
            x++;
            break;
        }
        // 나머지
        default:
            x = x > 0 ? 1 : 2;
            break;
    }
    int y = switch (x) {
        case 1 -> 10;
        case 2 -> {
            x++;
            yield 3;
        }
        default -> 0;
    };
    outer:
    for (int i = 0; i < 3; i++) {
        continue outer;
    }
    return y;
}`, 'java')
})

test('Java: 배열, 람다, 익명 클래스, enum', () => {
  restores(`class A {
    int[][] map = {
        {1, 2},
        {3, 4}
    };
    enum Color {
        RED,
        BLUE;
        int v = 1;
    }
    void f() {
        list.forEach(x -> {
            use(x);
        });
        Runnable r = new Runnable() {
            public void run() {
                use(1);
            }
        };
        use(r);
    }
}`, 'java')
})

test('중괄호가 다음 줄에 있는 모양도 맞춘다', () => {
  restores(`class A
{
    void f()
    {
        if (x)
        {
            y();
        }
        else
        {
            z();
        }
    }
}`, 'java')
})

test('이어지는 줄은 첫 줄과 함께 옮기고 간격을 유지한다', () => {
  assert.strictEqual(tidy(`class A {
  int x = a +
          b;
  void f(int a,
         int b) {
  return;
  }
}`, 'java'), `class A {
    int x = a +
            b;
    void f(int a,
           int b) {
        return;
    }
}`)
  // 붙어 버린 이어지는 줄은 한 단계 안으로
  restores('void f() {\n    list.stream()\n        .map(x -> {\n            return x;\n        })\n        .toList();\n    g(\n        1,\n        2\n    );\n}', 'java')
})

test('여러 줄 문자열과 주석의 안쪽은 그대로 둔다', () => {
  assert.strictEqual(tidy('class A {\n/*\n  그림 {\n     */\nString s = """\n  { 글\n      """;\nint a; // {\nint b; /* } */\nchar c = \'{\';\n}', 'java'),
    'class A {\n    /*\n  그림 {\n     */\n    String s = """\n  { 글\n      """;\n    int a; // {\n    int b; /* } */\n    char c = \'{\';\n}')
})

test('JavaScript: 세미콜론이 없어도 문장을 나눈다', () => {
  restores(`function solution(a, b) {
  const x = 1
  let y = a
    + b
  const o = {
    k: 1,
    f() {
      return x
    },
  }
  if (x) return y
  if (y)
    y++
  else
    y--
  const g = (v) => {
    return v
  }
  // 끝
  return a.map((v) => {
    return v / 2
  }).filter(Boolean)
}`, 'javascript', 2)
})

test('JavaScript: 백틱 문자열과 정규식 속 괄호에 속지 않고 값도 바꾸지 않는다', () => {
  const src = 'function f(v) {\nconst s = `a {\n   ${[1].map((x) => {\n return `${x}}`\n })} (\n  끝`\nconst r = /[/{(]+\\/"/g\nconst d = v / 2 / 1\nreturn s + r + d\n}\nf(4)'
  const out = tidy(src, 'javascript', 2)
  assert.strictEqual(eval(out), eval(src))
  assert.match(out, /\n {2}const r = /)
  assert.match(out, /\n {2}return s/)
})

test('C·C++: # 줄은 그대로, struct·라벨·생성자', () => {
  restores(`#include <stdio.h>
#define MAX(a, b) \\
((a) > (b) ? (a) : (b))

struct P {
    int x;
};
int arr[2] = {
    1,
    2
};
int main(void) {
    #ifdef DEBUG
    printf("{");
    #endif
    while (1)
        ;
    return 0;
}`.replace('    #ifdef', '#ifdef').replace('    #endif', '#endif'), 'c')
  restores(`template <typename T>
class S {
public:
    vector<int> v{
        1,
        2
    };
    int big = 1'000'000;
    string raw = R"x({ )" )x";
    void f() const {
        for (auto &x : v) {
            cout << x;
        }
    }
};
int main() {
    auto g = [&](int a) {
        return a;
    };
}`, 'cpp')
})

test('탭 문자와 CRLF', () => {
  assert.strictEqual(tidy('class A {\r\n\tint a;\r\n\t\tint b;\r\n}\r\n', 'java'), 'class A {\n    int a;\n    int b;\n}\n')
})

test('빈 파일·한 줄·빈 줄은 그대로', () => {
  for (const s of ['', '\n', 'int a;', 'class A {\n        \n}']) assert.strictEqual(tidy(s, 'java'), s)
})

test('짝이 안 맞으면 바꾸지 않고 줄 번호를 알린다', () => {
  assert.deepStrictEqual(reindent('class A {\nvoid f( {\n}\n}', 'java', 4), { ok: false, reason: 'BRACKET', line: 1 })
  assert.deepStrictEqual(reindent('class A {\nint a;\n)\n}', 'java', 4), { ok: false, reason: 'BRACKET', line: 2 })
  assert.deepStrictEqual(reindent('class A {\nint a;', 'java', 4), { ok: false, reason: 'BRACKET', line: 0 })
  assert.deepStrictEqual(reindent('}', 'java', 4), { ok: false, reason: 'BRACKET', line: 0 })
  assert.deepStrictEqual(reindent('int a;\nString s = "abc;\n', 'java', 4), { ok: false, reason: 'UNCLOSED', line: 1 })
  assert.deepStrictEqual(reindent('/* a', 'c', 4), { ok: false, reason: 'UNCLOSED', line: 0 })
  assert.deepStrictEqual(reindent('let a = `${', 'javascript', 2), { ok: false, reason: 'UNCLOSED', line: 0 })
})

test('Python 과 SQL 은 다루지 않는다', () => {
  for (const language of ['python', 'sql', undefined]) assert.strictEqual(reindent('a', language, 4).reason, 'LANGUAGE')
})

test('이미 맞춰진 이 저장소의 JavaScript 파일은 한 줄도 바뀌지 않는다', () => {
  const root = path.join(__dirname, '..')
  for (const dir of ['src/ui', 'electron/core', 'electron/core/runners']) {
    for (const name of fs.readdirSync(path.join(root, dir)).filter((n) => /\.c?js$/.test(n))) {
      assert.deepStrictEqual(reindent(fs.readFileSync(path.join(root, dir, name), 'utf8'), 'javascript', 2), { ok: true, edits: [] }, dir + '/' + name)
    }
  }
})
