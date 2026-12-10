// Copyright (c) dendr000. MIT License.
const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { createStatementStore, detectExt, MAX_TEXT_LENGTH, MAX_IMAGES, MAX_IMAGE_BYTES } = require('../electron/core/statement-store')

const ID = 'Lv0_기초연습/01_A+B'
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from('fake')])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'puliteo-statement-'))
  return { dir, store: createStatementStore(dir), done: () => fs.rmSync(dir, { recursive: true, force: true }) }
}

test('아무것도 저장하지 않은 문제는 빈 지문을 돌려준다', () => {
  const t = setup()
  assert.deepEqual(t.store.get(ID), { text: '', images: [] })
  t.done()
})

test('글을 저장하면 다시 읽을 수 있고 다른 문제와 섞이지 않는다', () => {
  const t = setup()
  assert.equal(t.store.setText(ID, '두 수를 더하세요').ok, true)
  assert.equal(t.store.get(ID).text, '두 수를 더하세요')
  assert.equal(t.store.get('Lv0_기초연습/02_구구단').text, '')
  t.done()
})

test('글을 비우면 저장 항목이 사라진다', () => {
  const t = setup()
  t.store.setText(ID, 'x')
  t.store.setText(ID, '')
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(t.dir, 'statements.json'), 'utf8')), {})
  t.done()
})

test('글이 너무 길면 거절한다', () => {
  const t = setup()
  assert.equal(t.store.setText(ID, 'a'.repeat(MAX_TEXT_LENGTH + 1)).error, 'TEXT_TOO_LONG')
  t.done()
})

test('잘못된 문제 id 는 거절한다', () => {
  const t = setup()
  assert.equal(t.store.setText('../x', 'a').error, 'BAD_PROBLEM_ID')
  assert.equal(t.store.addImage('../x', PNG).error, 'BAD_PROBLEM_ID')
  assert.deepEqual(t.store.get('../x'), { text: '', images: [] })
  t.done()
})

test('이미지를 추가하고 읽고 지운다', () => {
  const t = setup()
  const r = t.store.addImage(ID, PNG)
  assert.equal(r.ok, true)
  assert.equal(t.store.get(ID).images.length, 1)
  const read = t.store.readImage(ID, r.image.id)
  assert.match(read.dataUrl, /^data:image\/png;base64,/)
  assert.equal(t.store.removeImage(ID, r.image.id).ok, true)
  assert.equal(t.store.get(ID).images.length, 0)
  assert.equal(fs.readdirSync(path.join(t.dir, 'statement-images')).length, 0)
  t.done()
})

test('이미지가 아닌 파일은 거절한다', () => {
  const t = setup()
  assert.equal(t.store.addImage(ID, Buffer.from('<svg onload=alert(1)>')).error, 'BAD_IMAGE_TYPE')
  assert.equal(t.store.addImage(ID, Buffer.alloc(0)).error, 'BAD_ARGUMENT')
  t.done()
})

test('이미지가 너무 크거나 너무 많으면 거절한다', () => {
  const t = setup()
  assert.equal(t.store.addImage(ID, Buffer.concat([PNG, Buffer.alloc(MAX_IMAGE_BYTES)])).error, 'IMAGE_TOO_LARGE')
  for (let i = 0; i < MAX_IMAGES; i++) assert.equal(t.store.addImage(ID, JPG).ok, true)
  assert.equal(t.store.addImage(ID, JPG).error, 'TOO_MANY_IMAGES')
  t.done()
})

test('없는 이미지는 NOT_FOUND', () => {
  const t = setup()
  assert.equal(t.store.readImage(ID, '00000000-0000-0000-0000-000000000000').error, 'NOT_FOUND')
  assert.equal(t.store.removeImage(ID, 'nope').error, 'NOT_FOUND')
  t.done()
})

test('이미지 형식은 첫 바이트로 알아낸다', () => {
  assert.equal(detectExt(PNG), 'png')
  assert.equal(detectExt(JPG), 'jpg')
  assert.equal(detectExt(Buffer.from('RIFF1234WEBPxxxx')), 'webp')
  assert.equal(detectExt(Buffer.from('GIF89a..')), 'gif')
  assert.equal(detectExt(Buffer.from('hello')), null)
})
