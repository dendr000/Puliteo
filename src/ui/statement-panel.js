// Copyright (c) dendr000. MIT License.
// 실행 패널의 "지문" 탭: 문제 지문 글과 캡처 이미지를 붙여 두고 문제를 열 때마다 보여 준다.
// 내용은 앱 설정 폴더에만 저장된다(문제 폴더와 저장소에는 쓰지 않는다). 글자는 textContent 로만 넣는다.
(function () {
  const SAVE_DELAY_MS = 500
  const PLACEHOLDER = '문제 지문을 붙여 넣으세요. 이 PC 의 앱 설정 폴더에만 저장됩니다.'
  const ERROR_TEXT = {
    TEXT_TOO_LONG: '지문 글이 너무 깁니다(200KB 까지)',
    IMAGE_TOO_LARGE: '이미지가 너무 큽니다(8MB 까지)',
    TOO_MANY_IMAGES: '이미지는 문제당 20장까지 붙일 수 있습니다',
    BAD_IMAGE_TYPE: 'png, jpg, webp, gif 이미지만 붙일 수 있습니다',
  }

  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  // hooks: { onStatus(text, kind), onCasesAdded() } — 케이스를 저장한 뒤 케이스 탭이 목록을 다시 읽게 한다
  function createStatementPanel(api, hooks) {
    const root = el('section', 'statement-panel')
    root.setAttribute('aria-label', '지문')

    const head = el('div', 'statement-head')
    const hint = el('span', 'statement-hint', '글은 아래에 붙여 넣고, 캡처 이미지는 Ctrl+V 로 붙입니다')
    const fileButton = el('button', 'text-button', '이미지 파일 추가')
    fileButton.type = 'button'
    const fileInput = el('input')
    fileInput.type = 'file'
    fileInput.accept = 'image/png,image/jpeg,image/webp,image/gif'
    fileInput.multiple = true
    fileInput.hidden = true
    const examplesButton = el('button', 'text-button', '예시를 케이스로')
    examplesButton.type = 'button'
    examplesButton.title = '지문 글에서 예시를 찾아 시험 케이스 후보로 보여 줍니다'
    head.append(hint, el('span', 'spacer'), examplesButton, fileButton, fileInput)

    // 케이스 후보 확인 칸: 찾은 예시를 보여 주고 고른 것만 케이스로 저장한다.
    const picker = el('div', 'statement-picker')
    picker.hidden = true

    const body = el('div', 'statement-body')
    const textArea = el('textarea', 'statement-text')
    textArea.spellcheck = false
    textArea.placeholder = PLACEHOLDER
    textArea.setAttribute('aria-label', '문제 지문')
    const images = el('div', 'statement-images')
    body.append(textArea, images)
    root.append(head, picker, body)

    let problemId = null
    let problemKind = ''
    let lastError = ''
    let loadToken = 0

    function say(text, kind) {
      if (hooks.onStatus) hooks.onStatus(text, kind)
    }

    // 코드 편집기와 같은 자동 저장기를 쓴다. 저장에 실패한 글은 다음 flush 때 다시 저장해 본다.
    const saver = window.autosaver.createAutosaver({
      delay: SAVE_DELAY_MS,
      async save() {
        if (!problemId) return true
        lastError = '지문을 저장하지 못했습니다'
        const r = await api.setStatementText(problemId, textArea.value)
        if (!r.ok) lastError = r.message || ERROR_TEXT[r.error] || lastError
        return r.ok
      },
      onState(state) {
        if (state === 'error') say(lastError, 'fail')
      },
    })
    const flush = () => saver.flush()

    function renderImage(item) {
      const card = el('figure', 'statement-image')
      const img = el('img')
      img.alt = '지문 이미지'
      const remove = el('button', 'text-button', '삭제')
      remove.type = 'button'
      remove.addEventListener('click', async () => {
        const id = problemId
        const r = await api.removeStatementImage(id, item.id)
        if (id !== problemId || !r) return
        if (r.ok) card.remove()
        else say(r.message || '이미지를 지우지 못했습니다', 'fail')
      })
      card.append(img, remove)
      images.appendChild(card)
      const id = problemId
      api.getStatementImage(id, item.id).then((r) => {
        if (id === problemId && r && r.ok) img.src = r.dataUrl
      })
    }

    async function addImageFile(file) {
      const id = problemId
      if (!id || !file) return
      const bytes = await file.arrayBuffer()
      const r = await api.addStatementImage(id, bytes)
      if (id !== problemId) return
      if (r && r.ok) renderImage(r.image)
      else say((r && r.message) || ERROR_TEXT[r && r.error] || '이미지를 붙이지 못했습니다', 'fail')
    }

    async function load(id) {
      const token = ++loadToken
      const data = await api.getStatement(id)
      if (token !== loadToken || id !== problemId) return
      if (data.error) {
        // 못 읽은 지문 위에 새로 쓰지 않게 잠그고, 문제를 다시 열면 다시 읽게 한다.
        problemId = null
        textArea.placeholder = '지문 파일을 읽지 못했습니다. 잠시 뒤 이 문제를 다시 여세요.'
        return
      }
      textArea.readOnly = false
      textArea.value = data.text
      images.replaceChildren()
      for (const item of data.images) renderImage(item)
    }

    function closePicker() {
      picker.hidden = true
      picker.replaceChildren()
    }

    function candidateRow(c) {
      const label = el('label', 'statement-candidate' + (c.exists ? ' exists' : ''))
      const box = el('input')
      box.type = 'checkbox'
      box.checked = !c.exists
      box.disabled = Boolean(c.exists)
      const pre = el('span', 'statement-candidate-text')
      pre.textContent = c.input.replace(/\s*\n\s*/g, ' / ') + '  \u2192  ' + c.expected.replace(/\s*\n\s*/g, ' / ')
      label.append(box, pre)
      if (c.exists) label.append(el('span', 'statement-candidate-note', '이미 있음'))
      return { label, box, candidate: c }
    }

    async function showExamples() {
      const id = problemId
      if (!id) return
      await flush()
      const r = await api.getStatementExamples(id, problemKind)
      if (id !== problemId) return
      picker.replaceChildren()
      picker.hidden = false
      if (!r || !r.ok || r.candidates.length === 0) {
        picker.append(el('div', 'statement-picker-note', '지문 글에서 예시를 찾지 못했습니다. 함수 문제는 solution("abc") → "cba" 처럼 한 줄에 하나씩, 입출력 문제는 예제 입력 1 / 예제 출력 1 이름표가 필요합니다.'))
        const close = el('button', 'text-button', '닫기')
        close.type = 'button'
        close.addEventListener('click', closePicker)
        picker.append(close)
        return
      }
      const rows = r.candidates.map(candidateRow)
      const list = el('div', 'statement-picker-list')
      rows.forEach((row) => list.append(row.label))
      const note = r.skipped > 0 ? ' (읽지 못한 줄 ' + r.skipped + '개)' : ''
      const add = el('button', 'text-button primary', '고른 예시를 케이스로 추가')
      const close = el('button', 'text-button', '닫기')
      add.type = close.type = 'button'
      add.addEventListener('click', async () => {
        add.disabled = true
        let saved = 0
        for (const row of rows) {
          if (!row.box.checked || row.box.disabled) continue
          const s = await api.saveCase(id, { name: row.candidate.name, input: row.candidate.input, expected: row.candidate.expected })
          if (s && s.ok) saved++
          else {
            say((s && s.message) || '케이스를 저장하지 못했습니다(' + ((s && s.error) || '알 수 없음') + ')', 'fail')
            break
          }
        }
        closePicker()
        if (saved > 0) {
          say('케이스 ' + saved + '개를 추가했습니다. 케이스 탭에서 확인하세요', 'ok')
          if (hooks.onCasesAdded) hooks.onCasesAdded()
        }
      })
      close.addEventListener('click', closePicker)
      picker.append(el('div', 'statement-picker-note', '찾은 예시 ' + r.candidates.length + '개' + note + ' - 맞는 것만 남기고 추가하세요'), list, el('div', 'statement-picker-bar'))
      picker.lastChild.append(add, close)
    }

    textArea.addEventListener('input', () => {
      if (problemId) saver.changed()
    })
    examplesButton.addEventListener('click', showExamples)
    textArea.addEventListener('blur', flush)
    fileButton.addEventListener('click', () => fileInput.click())
    fileInput.addEventListener('change', async () => {
      for (const f of Array.from(fileInput.files || [])) await addImageFile(f)
      fileInput.value = ''
    })
    // 이미지가 클립보드에 있으면 글 대신 이미지로 붙인다. 글만 있으면 평소처럼 글 칸에 붙는다.
    root.addEventListener('paste', (e) => {
      const files = Array.from((e.clipboardData && e.clipboardData.files) || []).filter((f) => f.type.startsWith('image/'))
      if (files.length === 0) return
      e.preventDefault()
      files.forEach((f) => addImageFile(f))
    })

    return {
      element: root,
      // 문제를 열 때마다 부른다. 이전 문제의 저장 대기 글을 먼저 저장한다.
      async onOpened(problem) {
        problemKind = problem.kind || ''
        if (problemId === problem.id) return
        await flush()
        saver.reset()
        problemId = problem.id
        problemKind = problem.kind || ''
        closePicker()
        textArea.value = ''
        textArea.placeholder = PLACEHOLDER
        textArea.readOnly = true // 읽기가 끝나야 쓸 수 있다
        images.replaceChildren()
        load(problem.id)
      },
      // 떠나기 전 저장: 저장하지 못한 글이 있으면 ok 가 false 이고 reason 에 이유가 있다.
      async saveBeforeLeave() {
        await flush()
        return saver.state === 'error' ? { ok: false, reason: lastError } : { ok: true }
      },
    }
  }

  window.createStatementPanel = createStatementPanel
})()
