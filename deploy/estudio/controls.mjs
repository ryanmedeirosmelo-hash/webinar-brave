export async function instagramControl({ action, details }) {
  if (location.origin !== 'https://www.instagram.com') return 'unavailable'

  const startNames = /^(transmitir|transmitir ao vivo|entrar ao vivo|iniciar live|iniciar (a )?transmissão( ao vivo)?|iniciar (o )?vídeo ao vivo|go live|start live video)$/i
  const stopNames = /^(encerrar (a |o )?(live|transmissão|vídeo ao vivo|vídeo)|finalizar (a )?transmissão|end live( video)?|end broadcast|end video)$/i
  const confirmNames = /^(encerrar( agora)?|finalizar|end( now)?)$/i
  const endedNames = /^(vídeo ao vivo encerrado|live encerrada|transmissão encerrada|live video ended|your live video (has )?ended)$/i
  const dialogNames = /(encerrar|finalizar|end).*(live|transmissão|vídeo|broadcast|video)/i
  const buttonSelector = 'button, [role="button"]'
  const dialogSelector = 'dialog, [role="dialog"], [role="alertdialog"]'
  const headingSelector = 'h1,h2,h3,[role="heading"]'

  function visible(node) {
    return node.getClientRects().length > 0 && getComputedStyle(node).visibility === 'visible' &&
      !node.closest('[aria-hidden="true"], [inert]')
  }

  function matches(root, selector, pattern) {
    return [...root.querySelectorAll(selector)].filter(node => {
      if (!visible(node) || node.matches(':disabled, [aria-disabled="true"]')) return false
      const references = (node.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter(Boolean)
      const referenced = references.map(id => document.getElementById(id)?.textContent ?? '').join(' ')
      const label = (referenced || node.getAttribute('aria-label') || node.getAttribute('placeholder') || node.getAttribute('title') || node.innerText || node.querySelector('svg[aria-label]')?.getAttribute('aria-label') || '')
        .replace(/\s+/g, ' ').trim()
      return pattern.test(label)
    })
  }

  function actionable(node) {
    const rect = node.getBoundingClientRect()
    const point = document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2)
    return node.contains(point)
  }

  const controls = (root, pattern) => matches(root, buttonSelector, pattern).filter(actionable)
  const findStart = (root = document) => controls(root, startNames)
  const findStop = (root = document) => controls(root, stopNames)
  const dialogs = () => [...document.querySelectorAll(dialogSelector)].filter(visible)
  const extraDialogs = producer => dialogs().filter(dialog => dialog !== producer)
  function producerSurface({ preview = false } = {}) {
    const open = dialogs()
    if (!open.length) return document
    if (open.length !== 1) return null
    if (preview && !open[0].querySelector('input[aria-label="Chave de stream"], input[aria-label="Chave de transmissão"], input[aria-label="Stream key" i]')) return null
    return open[0]
  }

  function waitFor(check, duration, pollInterval) {
    return new Promise(resolve => {
      const deadline = performance.now() + duration
      const observer = new MutationObserver(inspect)
      const timer = setTimeout(() => finish(null), duration)
      const poll = pollInterval ? setInterval(inspect, pollInterval) : undefined
      function finish(result) {
        clearTimeout(timer)
        clearInterval(poll)
        observer.disconnect()
        resolve(result)
      }
      function inspect() {
        if (performance.now() >= deadline) return finish(null)
        const result = check()
        if (result) finish(result)
      }
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
      inspect()
    })
  }

  if (action === 'probe') return 'ready'
  if (action === 'start') {
    const publicPreview = details?.audience === 'public' && globalThis.preparedPublicLive
    if (details?.audience === 'public' && !publicPreview) return 'start-audience-changed'
    const ready = () => {
      const producer = producerSurface({ preview: true })
      if (publicPreview && (producer !== publicPreview.dialog || !producer.contains(publicPreview.keyField))) {
        return 'start-audience-changed'
      }
      if (!producer || findStop(producer).length) return null
      const starts = findStart(producer)
      return starts.length === 1 ? { start: starts[0], producer } : null
    }
    const target = details?.audience ? await waitFor(ready, 60000, 500) : ready()
    if (typeof target === 'string') return target
    if (!target) {
      const producer = producerSurface({ preview: true })
      if (!producer) return 'start-blocked'
      if (findStart(producer).length > 1) return 'start-ambiguous'
      return 'start-disabled'
    }
    const { start, producer } = target
    delete globalThis.preparedPublicLive
    start.click()
    return await waitFor(() => {
      const active = producer.isConnected ? producer : producerSurface()
      if (!active || extraDialogs(active).length) return 'unconfirmed'
      if (findStop(active).length === 1 && !findStart(active).length) return 'live'
    }, 6500) ?? 'unconfirmed'
  }
  function fill(node, value) {
    if (node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement) {
      const type = node instanceof HTMLInputElement ? HTMLInputElement : HTMLTextAreaElement
      Object.getOwnPropertyDescriptor(type.prototype, 'value').set.call(node, value)
    } else {
      node.textContent = value
    }
    node.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }))
    node.dispatchEvent(new Event('change', { bubbles: true }))
  }

  if (action === 'link' && typeof details?.value === 'string') {
    const producer = producerSurface()
    if (!producer || findStop(producer).length !== 1) return 'unavailable'
    const links = controls(producer, /^(adicionar (um )?link|add (a )?link)$/i)
    if (links.length !== 1) return 'unavailable'
    const linkTitle = /^(adicionar (um )?link|add (a )?link)$/i
    const linkDialog = () => {
      const open = extraDialogs(producer)
      return open.length === 1 && matches(open[0], 'h1,h2,h3,[role="heading"]', linkTitle).length === 1
        ? open[0] : null
    }
    function urlEditor() {
      const dialog = linkDialog()
      if (!dialog) return null
      const fields = matches(dialog, 'input[type="url"], input[type="text"]',
        /^(url( do link)?|link|website url|enter a link|insira (o )?link)$/i)
      return fields.length === 1 ? { dialog, field: fields[0] } : null
    }
    links[0].click()
    try {
      const screen = await waitFor(linkDialog, 3500)
      if (!screen) return 'link-editor-missing'
      if (!urlEditor()) {
        const web = controls(screen, /^(link adicionar (um )?url|link add (a |an )?url|website link)$/i)
        if (web.length !== 1) return 'link-type-missing'
        web[0].click()
      }
      const editor = await waitFor(urlEditor, 3500)
      if (!editor) return 'link-fields-missing'
      const requested = new URL(details.value)
      const publicUrl = requested.href
      fill(editor.field, publicUrl)
      const titles = matches(editor.dialog, 'input[type="text"]', /^(título|title)$/i)
      if (details.title && titles.length !== 1) return 'link-fields-missing'
      if (titles.length === 1 && (details.title || !titles[0].value)) {
        const title = details.title || requested.hostname.replace(/^www\./i, '').slice(0, 30)
        fill(titles[0], title)
        if (titles[0].value !== title) return 'link-fields-missing'
      }
      const expectedTitle = titles.length === 1 ? titles[0].value.trim() : ''
      const save = await waitFor(() => {
        const buttons = controls(editor.dialog, /^(salvar|adicionar( link)?|aplicar|add( link)?|save|apply|done|concluir)$/i)
        return buttons.length === 1 ? buttons[0] : null
      }, 2000)
      if (!save) return 'link-save-disabled'
      save.click()

      function isApplied() {
        if (extraDialogs(producer).length || findStop(producer).length !== 1) return false
        const hasLink = [...producer.querySelectorAll('a[href]')].some(item => visible(item) && item.href === publicUrl)
        if (hasLink || controls(producer, /^(editar (o )?link|remover (o )?link|edit link|remove link)$/i).length === 1) {
          return true
        }
        if (!expectedTitle || controls(producer, linkTitle).length) return false
        return controls(producer, /^(editar|edit)$/i).some(button => {
          for (let ancestor = button.parentElement, level = 0;
               ancestor && ancestor !== producer && level < 4;
               ancestor = ancestor.parentElement, level++) {
            if (ancestor.innerText.split('\n').some(line => line.trim() === expectedTitle)) return true
          }
          return false
        })
      }

      const approvalNames = /^(confirmar( (o )?link)?|confirm( link)?|adicionar (o )?link|add (this )?link|publicar link|publish link)$/i
      const next = await waitFor(() => {
        if (isApplied()) return 'applied'
        const open = extraDialogs(producer)
        if (open.length !== 1 || urlEditor()) return null
        const dialog = open[0]
        const pageLabels = /^(adicionar (um )?link|confirmar( (o )?link)?|add (a )?link|confirm( link)?)$/i
        if (matches(dialog, 'h1,h2,h3,[role="heading"]', pageLabels).length !== 1) return null
        const summaryUrl = publicUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')
        const urlShown = [...dialog.querySelectorAll('a[href]')].some(item => item.href === publicUrl && visible(item)) ||
          [...dialog.querySelectorAll('span,p,div')].some(item => item.childElementCount === 0 && visible(item) &&
            item.textContent.trim().replace(/^https?:\/\//i, '').replace(/\/$/, '') === summaryUrl)
        const confirmation = controls(dialog, approvalNames)
        return urlShown && confirmation.length === 1 ? confirmation[0] : null
      }, 3500)
      if (next === 'applied') return next
      if (!next) return 'link-not-verified'
      next.click()
      return await waitFor(() => isApplied() && 'applied', 3500) ?? 'link-not-verified'
    } finally {
      // An unfinished link editor obscures Postar and Encerrar in the producer.
      let pendingEditor = linkDialog()
      if (pendingEditor && urlEditor()) {
        const back = controls(pendingEditor, /^(voltar|back)$/i)
        if (back.length === 1) {
          back[0].click()
          pendingEditor = await waitFor(() => !urlEditor() && linkDialog(), 1500)
        }
      }
      if (pendingEditor) {
        const close = controls(pendingEditor, /^(fechar|cancelar|close|cancel)$/i)
        if (close.length === 1) {
          close[0].click()
          await waitFor(() => !linkDialog(), 1500)
        }
      }
    }
  }

  if (action === 'comment' && typeof details?.value === 'string') {
    const producer = producerSurface()
    if (!producer || findStop(producer).length !== 1) return 'unavailable'
    const normalize = value => value.replace(/\s+/g, ' ').trim()
    const requested = normalize(details.value)
    const inputs = matches(producer, 'textarea, input, [contenteditable="true"]',
      /^(adicione um comentário|escreva um comentário|comentar|add a comment|write a comment|comment)(?:\.{3}|…)?$/i)
    if (inputs.length !== 1) return 'unavailable'
    const input = inputs[0]
    const chat = input.closest('[role="tabpanel"]') ?? producer
    const exact = () => [...chat.querySelectorAll('span,p,div')].filter(node =>
      node.childElementCount === 0 && normalize(node.textContent) === requested && visible(node))
    if (!requested || exact().length) return 'unavailable'
    const posterNames = /^(publicar|postar|enviar|post|send)$/i
    fill(input, details.value)
    const submit = await waitFor(() => {
      let ancestor = input.parentElement
      for (let level = 0; ancestor && ancestor !== producer && level < 4; level++, ancestor = ancestor.parentElement) {
        const found = controls(ancestor, posterNames)
        if (found.length) return found.length === 1 ? found[0] : null
      }
      return null
    }, 1800)
    if (!submit) return 'unconfirmed'
    submit.click()
    const posted = await waitFor(() => {
      const shown = exact()
      return shown.length === 1 ? shown[0] : null
    }, 3500)
    if (!posted) return 'unconfirmed'
    const pinNames = /^(fixar( (o |este )?comentário)?|pin( (this )?comment)?)$/i
    const menuNames = /^(mais opções|opções(?: d[eo] comentário)?|more options|comment options)$/i
    const ancestors = []
    for (let row = posted.parentElement; row && row !== chat && ancestors.length < 7; row = row.parentElement) {
      if (row.contains(input) || findStop(row).length || row.querySelector('textarea,[contenteditable="true"]')) break
      ancestors.push(row)
    }
    const semantic = posted.closest('li, [role="listitem"], [role="article"], article')
    const searchRows = semantic && ancestors.includes(semantic) ? [semantic] : ancestors
    const pinSelector = buttonSelector + ', [role="menuitem"]'
    const knownPins = new Set(matches(document, pinSelector, pinNames))
    const openedPin = () => {
      const items = matches(document, pinSelector, pinNames)
        .filter(node => !knownPins.has(node) && actionable(node))
      return items.length === 1 ? items[0] : null
    }

    posted.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    if (!actionable(posted)) return 'posted-unpinned'
    posted.click()
    let pin = await waitFor(openedPin, 1800)

    if (!pin) {
      const box = posted.getBoundingClientRect()
      for (const name of ['mouseover', 'mousemove']) {
        posted.dispatchEvent(new MouseEvent(name, {
          bubbles: true, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2
        }))
      }
      const choice = await waitFor(() => {
        const row = searchRows.at(-1) ?? posted
        const direct = controls(posted.parentElement ?? posted, pinNames)
        if (direct.length === 1) return { pin: direct[0] }
        const options = controls(row, menuNames).filter(option => {
          const rect = option.getBoundingClientRect()
          // The comment menu is at the height of the text, away from the chat settings.
          return rect.bottom >= box.top - 24 && rect.top <= box.bottom + 24
        })
        return options.length === 1 ? { menu: options[0] } : null
      }, 500)
      pin = choice?.pin
      if (choice?.menu) {
        choice.menu.click()
        pin = await waitFor(openedPin, 2400)
      }
    }
    if (!pin) return 'posted-unpinned'
    pin.click()
    return await waitFor(() => {
      const pinned = /^(?:·\s*)?(fixado|pinned|comentário fixado|pinned comment)$/i
      return exact().some(body => {
        const parent = body.parentElement
        return parent && parent !== chat && matches(parent, 'span, [aria-label]', pinned).length > 0
      }) && 'applied'
    }, 3000) ?? 'pin-not-verified'
  }

  function endedDialog() {
    const headings = matches(document, headingSelector, endedNames)
    return headings.length === 1 ? headings[0].closest(dialogSelector) : null
  }

  function discardPrompt() {
    const label = /^(descartar vídeo ao vivo\??|discard live video\??)$/i
    const prompts = dialogs().filter(dialog => matches(dialog, headingSelector, label).length === 1)
    return prompts.length === 1 ? prompts[0] : null
  }

  async function dismissEnded(confirmedEnd) {
    let surface = endedDialog()
    let prompt = discardPrompt()
    if (!surface && !prompt && confirmedEnd) {
      await waitFor(() => endedDialog() || discardPrompt(), 2500)
      surface = endedDialog()
      prompt = discardPrompt()
    }
    if (!surface && !prompt) return confirmedEnd && dialogs().length ? 'close-pending' : 'closed'
    if (!prompt) {
      if (dialogs().length !== 1) return 'close-pending'
      let close
      for (let scope = surface; scope && scope !== document.body; scope = scope.parentElement) {
        const found = controls(scope, /^(fechar|close)$/i)
        if (found.length > 1) return 'close-pending'
        if (found.length === 1) { close = found[0]; break }
      }
      if (!close) return 'close-pending'
      close.click()
      const outcome = await waitFor(() => discardPrompt() || (!dialogs().length && 'closed'), 3500, 200)
      if (!outcome || outcome === 'closed') return outcome ?? 'close-pending'
      prompt = outcome
    }
    if (!details?.discardRecording) return 'discard-pending'
    const discard = controls(prompt, /^(descartar|discard)$/i)
    if (discard.length !== 1) return 'discard-pending'
    discard[0].click()
    return await waitFor(() => !dialogs().length && 'closed', 5000, 200) ?? 'discard-pending'
  }

  if (action === 'dismiss-ended') return dismissEnded(false)

  if (action === 'end') {
    if (endedDialog() || discardPrompt()) {
      const dismissed = await dismissEnded(false);
      return { closed: 'ended', 'discard-pending': 'ended-discard-pending', 'close-pending': 'ended-close-pending' }[dismissed];
    }
    const producer = producerSurface()
    if (!producer) return 'unavailable'
    const stops = findStop(producer)
    if (stops.length !== 1) return 'unavailable'
    const terminationShown = () => !findStop().length &&
      Boolean(endedDialog())
    stops[0].click()
    const outcome = await waitFor(() => {
      if (terminationShown()) return 'ended'
      const open = extraDialogs(producer)
      if (!open.length && !findStop().length && findStart().length === 1) return 'ended'
      if (open.length !== 1) return null
      const dialog = open[0]
      const buttons = matches(dialog, buttonSelector, stopNames)
      if (buttons.length === 1) return buttons[0]
      if (!dialogNames.test(dialog.textContent)) return 'unconfirmed'
      const confirmation = matches(dialog, buttonSelector, confirmNames)
      return confirmation.length === 1 ? confirmation[0] : 'unconfirmed'
    }, 4000)
    if (!outcome || outcome === 'unconfirmed') return 'unconfirmed'
    if (outcome !== 'ended') {
      outcome.click()
      const ended = await waitFor(() => (terminationShown() || !extraDialogs(producer).length && !findStop().length) && 'ended', 5500)
      if (!ended) return 'unconfirmed'
    }
    const dismissed = await dismissEnded(true)
    return { closed: 'ended', 'discard-pending': 'ended-discard-pending', 'close-pending': 'ended-close-pending' }[dismissed]
  }
  return 'unavailable'
}
