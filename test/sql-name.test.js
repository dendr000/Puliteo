// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert')
const { DatabaseSync } = require('node:sqlite')
const { sqlName, selectAll } = require('../src/ui/sql-name')

test('보통 표 이름은 감싸지 않는다', () => {
  assert.strictEqual(selectAll('student'), 'SELECT * FROM student;')
  for (const name of ['ORDERS', 'order_items2', '_temp', '회원']) assert.strictEqual(sqlName(name), name)
})

test('그대로 쓰면 오류가 나는 이름만 ` 로 감싼다', () => {
  assert.strictEqual(sqlName('order'), '`order`')
  assert.strictEqual(sqlName('Rank'), '`Rank`') // MySQL 8 예약어
  assert.strictEqual(sqlName('my table'), '`my table`')
  assert.strictEqual(sqlName('2024'), '`2024`')
  assert.strictEqual(sqlName('a`b'), '`a``b`')
  assert.strictEqual(sqlName(''), '``')
})

test('복사한 문장이 SQLite 에서 그대로 실행된다(SQLite 의 모든 낱말 포함)', () => {
  // https://www.sqlite.org/lang_keywords.html 의 목록
  const keywords = `abort action add after all alter always analyze and as asc attach autoincrement before begin between by cascade case cast
    check collate column commit conflict constraint create cross current current_date current_time current_timestamp database default
    deferrable deferred delete desc detach distinct do drop each else end escape except exclude exclusive exists explain fail filter
    first following for foreign from full generated glob group groups having if ignore immediate in index indexed initially inner insert
    instead intersect into is isnull join key last left like limit match materialized natural no not nothing notnull null nulls of
    offset on or order others outer over partition plan pragma preceding primary query raise range recursive references regexp reindex
    release rename replace restrict returning right rollback row rows savepoint select set table temp temporary then ties to
    transaction trigger unbounded union unique update using vacuum values view virtual when where window with without`.split(/\s+/)
  const db = new DatabaseSync(':memory:')
  const failed = []
  for (const name of [...keywords, 'student', '회원', 'my table', '2024', 'a-b', 'a"b', 'a`b']) {
    db.exec('CREATE TABLE "' + name.replace(/"/g, '""') + '" (id INTEGER)')
    try {
      db.prepare(selectAll(name)).all()
    } catch (e) {
      failed.push(name + ': ' + e.message)
    }
  }
  db.close()
  assert.deepStrictEqual(failed, [])
})
