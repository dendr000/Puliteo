// Copyright (c) dendr000. MIT License.
// 부품 목록(package-lock.json)이 실제로 받는 파일과 맞는지 확인한다.
// 앱 버전을 올리다가 우연히 버전이 같은 다른 부품의 버전까지 바꾸면 여기서 실패한다.
const test = require('node:test')
const assert = require('node:assert/strict')

const lock = require('../package-lock.json')
const pkg = require('../package.json')

test('부품마다 적힌 버전이 받는 파일의 버전과 같다', () => {
  const entries = Object.entries(lock.packages).filter(([, v]) => v.resolved)
  assert.ok(entries.length > 0)
  const bad = entries.filter(([, v]) => !v.resolved.endsWith(`-${v.version}.tgz`)).map(([name, v]) => `${name} ${v.version}`)
  assert.deepEqual(bad, [])
})

test('앱 버전이 package.json 과 package-lock.json 에서 같다', () => {
  assert.equal(lock.version, pkg.version)
  assert.equal(lock.packages[''].version, pkg.version)
})
