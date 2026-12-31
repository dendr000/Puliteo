// Copyright (c) dendr000. MIT License.
// 만들 코드를 고르는 창. 위아래 키로 고르고 Enter 로 정하고 Esc 로 닫는다. 글자는 textContent 로만 넣는다.
(function () {
  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  // items: [{ id, label, detail }]. 고른 항목의 id 를, 닫으면 null 을 돌려준다.
  function open(title, items) {
    return new Promise((resolve) => {
      const wasModal = window.appActions.isModal()
      const overlay = el('div', 'dialog-overlay')
      const box = el('div', 'dialog-box choice-box')
      box.setAttribute('role', 'dialog')
      box.setAttribute('aria-modal', 'true')
      box.setAttribute('aria-label', title)
      const list = el('div', 'choice-list')
      const buttons = items.map((item) => {
        const row = el('button', 'choice-item')
        row.type = 'button'
        row.title = item.detail
        row.append(el('span', 'choice-label', item.label), el('span', 'choice-detail', item.detail))
        row.addEventListener('click', () => finish(item.id))
        row.addEventListener('mousemove', () => row.focus())
        return row
      })
      list.append(...buttons)
      box.append(el('h2', 'dialog-title', title), el('p', 'dialog-sub', '↑ ↓ 로 고르고 Enter 로 넣습니다. Esc 로 닫습니다.'), list)
      overlay.appendChild(box)

      function finish(id) {
        window.removeEventListener('keydown', onKey, true)
        window.appActions.setModal(wasModal)
        overlay.remove()
        resolve(id)
      }

      function onKey(e) {
        e.stopPropagation()
        if (window.focusTrap.handleTab(overlay, e)) return
        const at = buttons.indexOf(document.activeElement)
        const next = { ArrowDown: at + 1, ArrowUp: at < 0 ? -1 : at - 1, Home: 0, End: -1 }[e.key]
        if (next !== undefined) {
          e.preventDefault()
          buttons[(next + buttons.length) % buttons.length].focus()
        } else if (e.key === 'Escape') {
          e.preventDefault()
          finish(null)
        } else if (e.key === 'Enter' && e.repeat) e.preventDefault() // 메뉴에서 누른 Enter 로 바로 정해지지 않게 한다
      }

      overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) finish(null)
      })
      document.body.appendChild(overlay)
      window.appActions.setModal(true)
      window.addEventListener('keydown', onKey, true)
      buttons[0].focus()
    })
  }

  window.generateDialog = { open }
})()
