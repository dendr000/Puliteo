// Copyright (c) dendr000. MIT License.
// Java 의 정의로 가기(F12, Ctrl+클릭), 이름 바꾸기(F2), 메서드 목록(Ctrl+Shift+O), 같은 변수 강조, 쓰인 곳 찾기(Shift+F12)를 Monaco 에 연결한다.
// 무엇을 바꾸고 찾을지는 java-rename.js, java-usages.js(순수 함수)가 정하고, 여기서는 위치 변환과 등록만 한다.
(function () {
  let registered = false

  // notice(글): 새 이름을 거절한 이유 등을 화면에 알린다(Monaco 는 거절한 이유를 개발자용 기록에만 남긴다).
  function registerJavaNavigation(monaco, notice) {
    if (registered) return
    registered = true
    const lib = window.javaRename
    const rangeOf = (r) => new monaco.Range(r.line + 1, r.column + 1, r.line + 1, r.column + r.length + 1)

    monaco.languages.registerDefinitionProvider('java', {
      provideDefinition(model, position) {
        const found = lib.definitionAt(model.getValue(), position.lineNumber - 1, position.column - 1)
        return found.ok ? [{ uri: model.uri, range: rangeOf(found.to), originSelectionRange: rangeOf(found.from) }] : []
      },
    })

    monaco.languages.registerRenameProvider('java', {
      resolveRenameLocation(model, position) {
        const target = lib.renameTarget(model.getValue(), position.lineNumber - 1, position.column - 1)
        if (target.ok) return { range: rangeOf(target.range), text: target.name }
        return { range: monaco.Range.fromPositions(position), text: '', rejectReason: target.reason }
      },
      provideRenameEdits(model, position, newName) {
        const result = lib.renameAt(model.getValue(), position.lineNumber - 1, position.column - 1, newName.trim())
        if (!result.ok) {
          notice(result.reason)
          return { edits: [], rejectReason: result.reason }
        }
        const versionId = model.getVersionId()
        return { edits: result.edits.map((e) => ({ resource: model.uri, versionId, textEdit: { range: rangeOf(e), text: newName.trim() } })) }
      },
    })

    // 커서가 놓인 변수만 칠한다. 찾을 수 없는 이름이면 null 을 돌려줘 편집기의 글자 기준 강조가 대신한다.
    const kindOf = (place) => (place.isWrite ? monaco.languages.DocumentHighlightKind.Write : monaco.languages.DocumentHighlightKind.Read)
    monaco.languages.registerDocumentHighlightProvider('java', {
      provideDocumentHighlights(model, position) {
        const found = window.javaUsages.usagesAt(model.getValue(), position.lineNumber - 1, position.column - 1)
        return found.ok ? found.places.map((p) => ({ range: rangeOf(p), kind: kindOf(p) })) : null
      },
    })

    monaco.languages.registerReferenceProvider('java', {
      provideReferences(model, position) {
        const found = window.javaUsages.usagesAt(model.getValue(), position.lineNumber - 1, position.column - 1)
        if (!found.ok) return []
        if (found.unsure.length > 0) notice(`확실하지 않은 곳 ${found.unsure.length}개는 뺐습니다(${found.unsure.slice(0, 5).join(', ')}번째 줄)`)
        else if (found.places.length === 1) notice(`'${found.name}' 이(가) 쓰인 곳이 없습니다`)
        return found.places.map((p) => ({ uri: model.uri, range: rangeOf(p) }))
      },
    })

    const kinds = { type: monaco.languages.SymbolKind.Class, method: monaco.languages.SymbolKind.Method, constructor: monaco.languages.SymbolKind.Constructor, field: monaco.languages.SymbolKind.Field }
    monaco.languages.registerDocumentSymbolProvider('java', {
      displayName: 'Java',
      provideDocumentSymbols(model) {
        const convert = (item) => {
          const name = rangeOf(item.range)
          return {
            name: item.name,
            detail: item.detail,
            kind: kinds[item.kind],
            tags: [],
            range: new monaco.Range(name.startLineNumber, 1, item.end.line + 1, item.end.column + 1),
            selectionRange: name,
            children: item.children.map(convert),
          }
        }
        return lib.outline(model.getValue()).map(convert)
      },
    })
  }

  window.registerJavaNavigation = registerJavaNavigation
})()
