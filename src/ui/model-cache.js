// Copyright (c) dendr000. MIT License.
// 최근에 연 파일의 편집 모델(글자와 되돌리기 기록)과 화면 상태(커서·스크롤·접기)를 기억한다. 앱을 끄면 사라진다.
// 화면(DOM)과 Monaco 를 모르는 순수 로직이라 시험할 수 있다.
(function (root) {
  const MAX_FILES = 20

  function createModelCache(max = MAX_FILES) {
    const entries = new Map() // key -> { model, view }. 뒤에 있을수록 최근에 쓴 것
    return {
      // 기억해 둔 것을 꺼내고 가장 최근으로 옮긴다. 없으면 null.
      use(key) {
        const entry = entries.get(key)
        if (!entry) return null
        entries.delete(key)
        entries.set(key, entry)
        return entry
      },
      add(key, model) {
        entries.set(key, { model, view: null })
      },
      // 편집기에 붙어 있는 모델의 화면 상태를 적어 둔다.
      saveView(model, view) {
        for (const entry of entries.values()) if (entry.model === model) entry.view = view
      },
      // 오래된 것부터 버린다. 가장 최근 것(지금 편집기에 붙은 것)은 남는다.
      trim() {
        while (entries.size > max) {
          const [key, entry] = entries.entries().next().value
          entries.delete(key)
          entry.model.dispose()
        }
      },
      clear() {
        for (const entry of entries.values()) entry.model.dispose()
        entries.clear()
      },
    }
  }

  // 편집기의 글자와 파일 내용이 같은가. 줄바꿈이 섞인 파일은 편집기가 한 가지로 맞춰 읽으므로 줄바꿈 차이를 무시한다.
  function sameAsFile(text, content) {
    if (text === content) return true
    const lf = content.replace(/\r\n/g, '\n')
    const mixed = content.includes('\r\n') && /(^|[^\r])\n/.test(content)
    return mixed && text.replace(/\r\n/g, '\n') === lf
  }

  const api = { createModelCache, sameAsFile, MAX_FILES }
  if (typeof module !== 'undefined' && module.exports) module.exports = api
  else root.modelCache = api
})(typeof window !== 'undefined' ? window : globalThis)
