// Copyright (c) dendr000. MIT License.
// Java 의 인수 안내(괄호 안에서 몇 번째 칸인지)와 메서드 위에 마우스를 올렸을 때의 설명을 Monaco 에 연결한다.
// 무엇을 보여 줄지는 java-cursor.js(순수 함수)가 정한다.
(function () {
  let registered = false

  // isEnabled(): 환경 설정의 "이어 쓰는 자동 완성"
  function registerJavaSignatureHelp(monaco, isEnabled) {
    if (registered) return
    registered = true
    monaco.languages.registerSignatureHelpProvider('java', {
      signatureHelpTriggerCharacters: ['(', ','],
      signatureHelpRetriggerCharacters: [')'],
      provideSignatureHelp(model, position) {
        const call = isEnabled() ? window.javaCursor.callAt(model.getValue(), model.getOffsetAt(position)) : null
        if (!call) return null
        return {
          value: {
            signatures: call.signatures.map((s) => ({ label: s.label, documentation: s.doc || undefined, parameters: s.parameters.map((range) => ({ label: range })) })),
            activeSignature: call.active,
            activeParameter: call.parameter,
          },
          dispose() {},
        }
      },
    })
    monaco.languages.registerHoverProvider('java', {
      provideHover(model, position) {
        const info = isEnabled() ? window.javaCursor.methodInfoAt(model.getValue(), model.getOffsetAt(position)) : null
        if (!info) return null
        return {
          range: new monaco.Range(info.line + 1, info.column + 1, info.line + 1, info.column + info.length + 1),
          contents: [{ value: '```java\n' + info.labels.join('\n') + '\n```' }, ...(info.doc ? [{ value: info.doc }] : [])],
        }
      },
    })
  }

  window.registerJavaSignatureHelp = registerJavaSignatureHelp
})()
