export async function prepareLive(details) {
  if (location.origin !== 'https://www.instagram.com' || !details?.keyName || (!details.checkOnly && !details.title)) return 'unavailable'
  delete globalThis.preparedPublicLive
  const isPublic = details.audience === 'public'
  const audienceName = isPublic ? /^(público|public)$/i : /^(prática|practice|modo prática|treino)$/i
  const audienceMissing = isPublic ? 'public-missing' : 'practice-missing'
  const deadline = performance.now() + 27000
  const button = 'button, [role="button"], a, [role="link"], [role="menuitem"], [role="option"], [role="radio"]'
  const titleNames = /^(título( do vídeo ao vivo)?|title( for your live video)?|adicione um título|add a title)(?:\s*\(.*\)|\.{3}|…)?$/i
  const live = /^(transmitir|transmitir ao vivo|entrar ao vivo|iniciar live|iniciar (a )?transmissão( ao vivo)?|iniciar (o )?vídeo ao vivo|go live|start live video)$/i

  const isVisible = node => node.getClientRects().length > 0 &&
    getComputedStyle(node).visibility === 'visible' && !node.closest('[aria-hidden="true"], [inert]')
  const clean = value => (value ?? '').replace(/\s+/g, ' ').trim()
  function label(node) {
    const references = clean(node.getAttribute('aria-labelledby')).split(' ').filter(Boolean)
    return clean(references.map(id => document.getElementById(id)?.textContent ?? '').join(' ') ||
      node.getAttribute('aria-label') || Array.from(node.labels ?? []).map(item => item.innerText).join(' ') ||
      node.getAttribute('placeholder') || clean(node.innerText) || node.getAttribute('title') ||
      node.querySelector('svg[aria-label]')?.getAttribute('aria-label'))
  }
  function one(selector, pattern, root = document, excluded) {
    const found = [...root.querySelectorAll(selector)].filter(node => isVisible(node) &&
      node !== excluded && !node.matches(':disabled, [aria-disabled="true"]') && pattern.test(label(node)))
    return found.length === 1 ? found[0] : undefined
  }
  function until(check, time = 4200) {
    return new Promise(resolve => {
      const untilTime = Math.min(deadline, performance.now() + time)
      const observer = new MutationObserver(inspect)
      const timer = setTimeout(() => finish(undefined), Math.max(0, untilTime - performance.now()))
      function finish(value) { clearTimeout(timer); observer.disconnect(); resolve(value) }
      function inspect() {
        if (performance.now() >= untilTime) return finish(undefined)
        const value = check()
        if (value) finish(value)
      }
      observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true })
      inspect()
    })
  }
  function choose(select, item) {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(select, item.value)
    select.dispatchEvent(new Event('input', { bubbles: true }))
    select.dispatchEvent(new Event('change', { bubbles: true }))
    return select.selectedOptions[0] === item
  }

  if (!details.checkOnly) {
    if (one(button, /^(encerrar (a |o )?(live|transmissão|vídeo ao vivo|vídeo)|end live( video)?|end video)$/i)) {
      return 'create-missing'
    }
    const title = () => one('input:not([type="password"]), textarea', titleNames)
    if (!title()) {
      const liveMenuName = /^(vídeo ao vivo|live video|ao vivo|live)$/i
      if (!one(button, liveMenuName)) {
        const create = one(button, /^(criar|create|novo post|new post)$/i)
        if (!create) return 'create-missing'
        create.click()
      }
      const liveItem = await until(() => one(button, liveMenuName))
      if (!liveItem) return 'create-missing'
      liveItem.click()
    }
    const titleField = await until(title)
    if (!titleField) return 'details-missing'
    const form = titleField.closest('[role="dialog"], dialog, form') ?? document
    const prototype = titleField instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    Object.getOwnPropertyDescriptor(prototype, 'value').set.call(titleField, details.title)
    titleField.dispatchEvent(new Event('input', { bubbles: true }))
    titleField.dispatchEvent(new Event('change', { bubbles: true }))

    const audience = [...form.querySelectorAll('select')].filter(select => isVisible(select) &&
      [...select.options].some(option => audienceName.test(clean(option.textContent))))
    if (audience.length === 1) {
      const items = [...audience[0].options].filter(option => !option.disabled && audienceName.test(clean(option.textContent)))
      if (items.length !== 1 || !choose(audience[0], items[0])) return audienceMissing
    } else {
      const menuNames = /^(?:público|audiência|public|audience|prática|practice|close friends|amigos próximos)$/i
      const menu = one('[role="combobox"], button, [role="button"]', menuNames, form)
      if (!menu) return audienceMissing
      if (isPublic || !audienceName.test(label(menu))) {
        menu.click()
        const item = await until(() => one(button, audienceName, document, menu))
        if (!item) return audienceMissing
        item.click()
        const selected = await until(() => audienceName.test(label(menu)) ||
          Boolean(one('[role="combobox"], button[aria-haspopup], [role="button"][aria-haspopup], [role="radio"][aria-checked="true"]', audienceName, form)))
        if (!selected) return audienceMissing
      }
    }

    const next = one(button, /^(avançar|continuar|seguinte|próximo|next|continue)$/i, form)
    if (!next) return 'details-missing'
    next.click()
  }
  // The Go Live control can remain disabled until the encoder sends preview frames.
  const preview = await until(() => {
    const isStart = node => isVisible(node) && live.test(label(node))
    if (!isPublic || details.checkOnly) return [...document.querySelectorAll(button)].find(isStart)
    // Live Producer renders two start controls in the same preview before the signal arrives.
    const keyField = one('input', /^(chave de (stream|transmissão)|stream key)$/i)
    const dialog = keyField?.closest('[role="dialog"], dialog')
    return dialog && [...dialog.querySelectorAll(button)].some(isStart) ? { dialog, keyField } : null
  }, 6000)
  if (!preview) return 'preview-missing'
  if (isPublic && !details.checkOnly) globalThis.preparedPublicLive = preview

  const normalized = value => clean(value.normalize('NFKC').replace(/\p{Cf}/gu, '')).toLocaleLowerCase()
  const requestedName = normalized(details.keyName)
  const exact = { test: value => normalized(value) === requestedName }
  const namedSelects = [...document.querySelectorAll('select')].filter(select => isVisible(select) &&
    [...select.options].some(option => exact.test(clean(option.textContent))))
  if (namedSelects.length === 1) {
    const select = namedSelects[0]
    const option = [...select.options].find(item => exact.test(clean(item.textContent)))
    return details.checkOnly || choose(select, option) ? 'ready' : 'key-missing'
  }

  function keyNameMatches(node) {
    // Instagram renders the name and its status on separate lines.
    const firstLine = (node.innerText ?? '').split('\n').map(clean).find(Boolean)
    return exact.test(firstLine || label(node)) ||
      [...node.querySelectorAll('span, div')].some(part =>
        isVisible(part) && part.childElementCount === 0 && exact.test(part.textContent))
  }

  const actualPicker = await until(() => {
    const field = one('input', /^(chave de (stream|transmissão)|stream key)$/i)
    const dialog = field?.closest('[role="dialog"], dialog')
    return dialog && one('[aria-haspopup="listbox"]', { test: () => true }, dialog)
  })
  if (actualPicker) {
    if (keyNameMatches(actualPicker) && actualPicker.getAttribute('aria-expanded') !== 'true') return 'ready'
    if (actualPicker.getAttribute('aria-expanded') !== 'true') actualPicker.click()
    const menu = await until(() => {
      const menuId = actualPicker.getAttribute('aria-controls')
      const controlled = menuId && document.getElementById(menuId)
      return controlled && isVisible(controlled) && controlled.querySelector('[role="option"]') ? controlled : undefined
    })
    if (!menu) return 'key-missing'
    const closeMenu = () => {
      if (actualPicker.getAttribute('aria-expanded') === 'true') actualPicker.click()
    }
    const options = () => [...menu.querySelectorAll('[role="option"]')].filter(node =>
      isVisible(node) && !node.matches(':disabled, [aria-disabled="true"]') && keyNameMatches(node))
    // The temporary key can appear before the saved keys finish loading.
    const namedOptions = await until(() => {
      const available = options()
      return available.length > 0 ? available : undefined
    }, 8000)
    if (namedOptions?.length !== 1) {
      closeMenu()
      return namedOptions ? 'key-missing' : 'key-not-listed'
    }
    const [option] = namedOptions
    if (details.checkOnly || option.getAttribute('aria-selected') === 'true') {
      closeMenu()
      return 'ready'
    }
    option.click()
    return await until(() => actualPicker.getAttribute('aria-expanded') !== 'true' && keyNameMatches(actualPicker)) ? 'ready' : 'key-missing'
  }

  const alreadySelected = one('[role="combobox"], button[aria-haspopup], [role="button"][aria-haspopup]', exact)
  if (alreadySelected) return 'ready'
  const keyMenu = one('[role="combobox"], button, [role="button"]',
    /^(chave (da live|de transmissão|temporária|padrão)|selecione (a )?chave( de transmissão)?|stream key|temporary key|default stream key|select stream key)$/i)
  if (!keyMenu) return 'key-missing'
  keyMenu.click()
  const key = await until(() => one(button, exact))
  if (!key) return 'key-missing'
  if (details.checkOnly) {
    if (keyMenu.getAttribute('aria-expanded') === 'true') keyMenu.click()
    return 'ready'
  }
  key.click()
  return await until(() => exact.test(label(keyMenu)) ||
    Boolean(one('[role="combobox"], button[aria-haspopup], [role="button"][aria-haspopup]', exact))) ? 'ready' : 'key-missing'
}
