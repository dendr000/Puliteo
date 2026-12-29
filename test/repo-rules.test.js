// Copyright (c) dendr000. MIT License.
// CLAUDE.md 의 올리지 않는 것 규칙을 지키는지 확인한다(지문 파일, 외부 문제 사이트 연동).
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const SKIP = new Set(['node_modules', '.git', 'dist', 'out', 'release', 'vendor'])

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    if (SKIP.has(e.name)) return []
    const full = path.join(dir, e.name)
    return e.isDirectory() ? walk(full) : [full]
  })
}

test('지문 파일 이름(문제.md, problem.md, 지문)이 저장소에 없다', () => {
  const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/')
  const bad = walk(ROOT).map(rel).filter((f) => /(^|\/)(문제\.md|problem\.md|지문[^/]*)$/i.test(f))
  assert.deepEqual(bad, [])
})

test('samples 폴더에는 시작 코드 파일과 README.md 만 있다', () => {
  const rel = (f) => path.relative(path.join(ROOT, 'samples'), f).split(path.sep).join('/')
  const ok = /^(original\/)?Lv\d+_[^/]+\/\d+_[^/]+\/(Main|Solution)\.(c|cpp|java|js|py|sql)$/
  const bad = walk(path.join(ROOT, 'samples')).map(rel).filter((f) => f !== 'README.md' && !ok.test(f))
  assert.deepEqual(bad, [])
})

test('앱 코드가 외부 문제 사이트(백준, 프로그래머스 등)를 호출하지 않는다', () => {
  const pattern = new RegExp(['acmicpc', 'programmers\.co\.kr', 'leetcode\.com', 'codeforces'].join('|'), 'i')
  const files = [...walk(path.join(ROOT, 'electron')), ...walk(path.join(ROOT, 'src'))].filter((f) => /\.(js|cjs|mjs|html)$/.test(f))
  const hits = files.filter((f) => pattern.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f))
  assert.deepEqual(hits, [])
})

test('앱 코드가 Windows 기본 확인·알림 창을 쓰지 않는다(src/ui/confirm-dialog.js 를 쓴다)', () => {
  const files = [...walk(path.join(ROOT, 'electron')), ...walk(path.join(ROOT, 'src'))].filter((f) => /\.(js|cjs|mjs|html)$/.test(f))
  const hits = files.filter((f) => /\b(confirm|alert|prompt)\(|showMessageBox|showErrorBox/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(ROOT, f))
  assert.deepEqual(hits, [])
})

test('화면을 덮는 창은 모두 Tab 을 창 안에 가둔다(src/ui/focus-trap.js 를 쓴다)', () => {
  const files = walk(path.join(ROOT, 'src')).filter((f) => f.endsWith('.js'))
  const dialogs = files.map((f) => ({ f, text: fs.readFileSync(f, 'utf8') })).filter((d) => d.text.includes("'dialog-overlay'"))
  assert.ok(dialogs.length > 0)
  const bad = dialogs.filter((d) => !d.text.includes('focusTrap.handleTab(overlay, e)')).map((d) => path.basename(d.f))
  assert.deepEqual(bad, [])
})
