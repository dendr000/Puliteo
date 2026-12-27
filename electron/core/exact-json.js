// Copyright (c) dendr000. MIT License.
// 큰 정수를 잃지 않는 JSON 읽기·쓰기. 자바스크립트 숫자는 약 9천조(2^53)를 넘는 정수의 끝자리를 반올림한다.
// 그 범위를 넘는 정수만 BigInt 로 읽고, 나머지는 JSON.parse 와 똑같이 읽는다.

const INTEGER_RE = /^-?\d+$/

function parseExact(text) {
  return JSON.parse(text, (_key, value, context) => {
    if (typeof value !== 'number' || Number.isSafeInteger(value)) return value
    return INTEGER_RE.test(context.source) ? BigInt(context.source) : value
  })
}

function stringifyExact(value) {
  return JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? JSON.rawJSON(String(v)) : v))
}

module.exports = { parseExact, stringifyExact }
