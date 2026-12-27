// Copyright (c) dendr000. MIT License.
// 앱 디자인의 확인 창. 안전한 쪽(취소) 버튼에 포커스를 두어 Enter 나 Esc 로는 아무것도 잃지 않는다.
(function () {
  function el(tag, className, text) {
    const node = document.createElement(tag)
    if (className) node.className = className
    if (text !== undefined) node.textContent = text
    return node
  }

  function button(className, label) {
    const node = el('button', className, label)
    node.type = 'button'
    return node
  }

  // options: { title, message, confirmLabel, cancelLabel }. 확인을 누르면 true, 취소·Esc·바깥 누르기는 false.
  function open(options) {
    return new Promise((resolve) => {
      const returnFocus = document.activeElement
      const wasModal = window.appActions.isModal()
      const overlay = el('div', 'dialog-overlay')
      const box = el('div', 'dialog-box confirm-box')
      box.setAttribute('role', 'alertdialog')
      box.setAttribute('aria-modal', 'true')
      box.setAttribute('aria-label', options.title)
      const bar = el('div', 'dialog-bar')
      const confirmButton = button('text-button', options.confirmLabel)
      const cancelButton = button('text-button primary', options.cancelLabel)
      bar.append(el('span', 'spacer'), confirmButton, cancelButton)
      box.append(el('h2', 'dialog-title', options.title), el('p', 'confirm-text', options.message), bar)
      overlay.appendChild(box)

      function finish(result) {
        window.removeEventListener('keydown', onKey, true)
        window.appActions.setModal(wasModal)
        overlay.remove()
        if (returnFocus && returnFocus.focus) returnFocus.focus()
        resolve(result)
      }

      // window 에서 먼저 받아, 아래에 다른 대화창이 열려 있어도 그 창이 같은 키에 반응하지 않게 한다.
      function onKey(e) {
        e.stopPropagation()
        if (window.focusTrap.handleTab(overlay, e)) return
        if (e.key === 'Escape') {
          e.preventDefault()
          finish(false)
        }
      }

      confirmButton.addEventListener('click', () => finish(true))
      cancelButton.addEventListener('click', () => finish(false))
      overlay.addEventListener('mousedown', (e) => {
        if (e.target === overlay) finish(false)
      })
      document.body.appendChild(overlay)
      window.appActions.setModal(true)
      window.addEventListener('keydown', onKey, true)
      cancelButton.focus()
    })
  }

  window.confirmDialog = { open }
})()
