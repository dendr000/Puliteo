// Copyright (c) dendr000. MIT License.
// Ctrl+. 빠른 수정(Java): 빠진 import 넣기, 이름 오타 고치기. 무엇이 틀렸는지는 java-diagnostics.js 의 결과(fix)를 쓴다.
(function (root) {
  // 선택 범위(start~end, 글자 위치)에 걸친 문제를 고치는 방법들. 순수 함수.
  // 반환: [{ title, edits: [{ start, end, text }], preferred }]
  function fixesAt(source, start, end, eol, tools) {
    const findings = tools.analyzeAll(source).filter((d) => d.fix)
    const importer = tools.createImporter(source, eol)
    const insertion = (names) => {
      const edit = importer(names)
      return edit ? [{ start: edit.offset, end: edit.offset, text: edit.text }] : []
    }
    const fixes = []
    const titles = new Set()
    const add = (title, edits, preferred) => {
      if (edits.length > 0 && !titles.has(title)) fixes.push({ title, edits, preferred })
      titles.add(title)
    }
    for (const d of findings.filter((f) => f.start <= end && f.end >= start)) {
      if (d.fix.importName) add(`${d.fix.importName} import 넣기`, insertion([d.fix.importName]), true)
      // 고친 이름에도 import 가 필요하면 함께 넣는다(ArrayLst -> ArrayList).
      if (d.fix.rename) add(`'${d.fix.rename}' (으)로 고치기`, [{ start: d.start, end: d.end, text: d.fix.rename }, ...insertion([d.fix.rename])], true)
    }
    const all = [...new Set(findings.map((d) => d.fix.importName).filter(Boolean))]
    if (fixes.length > 0 && all.length > 1) add(`import ${all.length}개 모두 넣기`, insertion(all), false)
    return fixes
  }

  let registered = false
  function registerQuickFix(monaco) {
    if (registered) return
    registered = true
    monaco.languages.registerCodeActionProvider('java', {
      provideCodeActions(model, range) {
        const at = (line, column) => model.getOffsetAt({ lineNumber: line, column })
        const tools = { analyzeAll: root.javaDiagnostics.analyzeAll, createImporter: root.javaImports.createImporter }
        const fixes = fixesAt(model.getValue(), at(range.startLineNumber, range.startColumn), at(range.endLineNumber, range.endColumn), model.getEOL(), tools)
        const versionId = model.getVersionId()
        const actions = fixes.map((fix) => ({
          title: fix.title,
          kind: 'quickfix',
          isPreferred: fix.preferred,
          edit: {
            edits: fix.edits.map((e) => ({
              resource: model.uri,
              versionId,
              textEdit: { range: monaco.Range.fromPositions(model.getPositionAt(e.start), model.getPositionAt(e.end)), text: e.text },
            })),
          },
        }))
        return { actions, dispose() {} }
      },
    })
  }

  const api = { fixesAt, registerQuickFix }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.javaQuickFix = api
})(typeof window !== 'undefined' ? window : globalThis)
