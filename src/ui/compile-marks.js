// Copyright (c) dendr000. MIT License.
// 컴파일 오류를 편집기 밑줄로 보여 준다. 오류 글자를 읽는 일은 compile-errors.js(순수 함수)가 한다.
(function () {
  const OWNER = 'puliteo-compile'

  // onChange: 밑줄이 바뀔 때마다 부른다(간이 점검이 같은 줄의 표시를 숨기도록).
  function createCompileMarks(monaco, editor, onChange) {
    let errors = []

    function render() {
      const model = editor.getModel()
      if (!model) return
      const markers = errors.map((e) => ({
        severity: e.severity === 'warning' ? monaco.MarkerSeverity.Warning : monaco.MarkerSeverity.Error,
        message: e.message,
        source: '컴파일',
        startLineNumber: e.line,
        startColumn: e.column,
        endLineNumber: e.endLine,
        endColumn: e.endColumn,
      }))
      monaco.editor.setModelMarkers(model, OWNER, markers)
      onChange()
    }

    editor.onDidChangeModelContent((e) => {
      if (errors.length === 0) return
      errors = window.compileErrors.shiftErrors(errors, e.changes)
      render()
    })
    // 다른 파일을 열면 앞 파일의 밑줄은 쓰지 않는다. 다녀온 파일에 남은 옛 밑줄도 지운다(다시 점검해서 긋는다).
    editor.onDidChangeModel(() => {
      errors = []
      if (editor.getModel()) monaco.editor.setModelMarkers(editor.getModel(), OWNER, [])
    })

    return {
      set(list) {
        errors = list
        render()
      },
      // 그 줄에 컴파일 오류(경고 제외)가 있는가
      hasErrorAt: (line) => errors.some((e) => e.severity === 'error' && e.line <= line && line <= e.endLine),
    }
  }

  window.createCompileMarks = createCompileMarks
})()
