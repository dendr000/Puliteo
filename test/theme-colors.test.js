// Copyright (c) dendr000. MIT License.
// 스크롤 막대·체크 상자처럼 브라우저가 그리는 부품도 앱의 라이트/다크를 따르는지 확인한다.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const css = fs.readFileSync(path.join(__dirname, '..', 'src', 'styles', 'tokens.css'), 'utf8')

function schemeOf(selector) {
  const start = css.indexOf(selector + ' {')
  assert.notEqual(start, -1, selector)
  const match = /[\s;{]color-scheme:\s*([^;]+);/.exec(css.slice(start, css.indexOf('}', start)))
  return match && match[1].trim()
}

test('라이트 모드는 color-scheme 이 light 다', () => {
  assert.equal(schemeOf(':root'), 'light')
})

test('다크 모드는 color-scheme 이 dark 다', () => {
  assert.equal(schemeOf(':root[data-theme="dark"]'), 'dark')
})
