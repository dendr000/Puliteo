// Copyright (c) dendr000. MIT License.
// 앱 디자인의 확인 창. 보통은 안전한 쪽(취소) 버튼에 포커스를 두어 Enter 나 Esc 로는 아무것도 잃지 않는다.
// 사용자가 직접 고른 삭제·되돌리기는 enterConfirms 로 Enter 한 번에 확인되게 한다(Esc 는 늘 취소).
(function () {
  let openCount = 0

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

  // options: { title, message, confirmLabel, cancelLabel, enterConfirms }. 확인을 누르면 true, 취소·Esc·바깥 누르기는 false.
  function open(options) {
    return new Promise((resolve) => {
      openCount++
      const returnFocus = document.activeElement
      const wasModal = window.appActions.isModal()
      const overlay = el('div', 'dialog-overlay')
      const box = el('div', 'dialog-box confirm-box')
      box.setAttribute('role', 'alertdialog')
      box.setAttribute('aria-modal', 'true')
      box.setAttribute('aria-label', options.title)
      const bar = el('div', 'dialog-bar')
      const confirmButton = button('text-button' + (options.enterConfirms ? ' primary' : ''), options.confirmLabel)
      const cancelButton = button('text-button' + (options.enterConfirms ? '' : ' primary'), options.cancelLabel)
      bar.append(el('span', 'spacer'), confirmButton, cancelButton)
      box.append(el('h2', 'dialog-title', options.title), el('p', 'confirm-text', options.message), bar)
      overlay.appendChild(box)

      function finish(result) {
        openCount--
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
        } else if (e.key === 'Enter' && e.repeat) {
          e.preventDefault() // 창을 띄운 Enter 를 계속 누르고 있어도 묻자마자 확인되지 않게 한다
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
      ;(options.enterConfirms ? confirmButton : cancelButton).focus()
    })
  }

  // 저장하지 못한(않은) 내용을 버려도 되는지 묻는다. 버려도 되면 true.
  function askDiscard(reason, discardLabel) {
    return open({
      title: '저장하지 못한 내용이 있습니다',
      message: reason.replace(/\.$/, '') + '. 이대로 진행하면 그 내용이 사라집니다. 돌아가면 내용을 복사하거나 다시 저장할 수 있습니다.',
      confirmLabel: discardLabel,
      cancelLabel: '돌아가기',
    })
  }

  window.confirmDialog = { open, askDiscard, isOpen: () => openCount > 0 }
})()
