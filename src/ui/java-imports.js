// Copyright (c) dendr000. MIT License.
// Java 코드에 빠진 import 를 어디에 어떻게 넣을지 계산한다. 화면(DOM)과 Monaco 를 모르는 순수 함수라 시험할 수 있다.
// 어떤 클래스가 어느 패키지에 있는지는 java-diagnostics.js 의 표를 쓴다("import 가 필요합니다" 경고와 어긋나지 않게).
(function (root) {
  const node = typeof module !== 'undefined' && module.exports
  const jc = node ? require('./java-classes') : root.javaClasses
  const diagnostics = node ? require('./java-diagnostics') : root.javaDiagnostics

  // 코드를 한 번만 읽고, 클래스 이름 목록마다 넣을 내용을 계산하는 함수를 돌려준다.
  // 반환 함수: (names) => { offset, text } 또는 null(넣을 것이 없음). 여러 개면 한 덩어리로 넣는다.
  function createImporter(source, eol) {
    const code = jc.blank(source)
    const missing = diagnostics.missingImportChecker(source)
    const place = insertPlace(code, source, eol || '\n')
    return (names) => {
      const lines = [...new Set(names)].map(missing).filter(Boolean).sort().map((full) => `import ${full};`)
      return lines.length === 0 ? null : { offset: place.offset, text: place.before + lines.join(eol || '\n') + place.after }
    }
  }

  // 마지막 import 뒤 -> package 뒤 -> 파일 맨 위 순서로 자리를 고른다. code 는 주석·문자열을 지운 글자(위치는 같음).
  function insertPlace(code, source, eol) {
    const last = [...code.matchAll(/^[ \t]*import\s+[^;{}]*;/gm)].pop()
    if (last) return { offset: last.index + last[0].length, before: eol, after: '' }
    const pkg = /^\s*package\s+[^;{}]*;/.exec(code)
    if (pkg) return { offset: pkg[0].length, before: eol + eol, after: '' }
    return { offset: 0, before: '', after: /^[ \t]*(\r?\n|$)/.test(source) ? eol : eol + eol }
  }

  // 스니펫 글자에 나오는 클래스 이름들(대문자로 시작하는 낱말)
  const classNamesIn = (text) => String(text).match(/(?<![\w$.])[A-Z][A-Za-z0-9_$]*/g) || []

  const api = { createImporter, classNamesIn }
  if (node) module.exports = api
  else root.javaImports = api
})(typeof window !== 'undefined' ? window : globalThis)
