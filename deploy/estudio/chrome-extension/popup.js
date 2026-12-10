const status = document.getElementById('status')
const form = document.getElementById('pair')
const code = document.getElementById('code')
const connect = document.getElementById('connect')
const resume = document.getElementById('resume')
const disconnect = document.getElementById('disconnect')

function render(result) {
  const active = result?.status === 'connected'
  const saved = result?.status === 'saved' || result?.status === 'tab-needed'
  form.hidden = active || saved
  resume.hidden = !saved
  disconnect.hidden = !active && !saved
  status.textContent = active ? 'A aba do Instagram está conectada.' :
    result?.message ?? (saved ? 'Vínculo salvo. Se necessário, abra o Instagram e reconecte nesta aba.' :
      'Abra o Live Producer no Instagram e gere um código no painel local.')
}

async function send(message) {
  try { return await chrome.runtime.sendMessage(message) }
  catch { return { status: 'error', message: 'A extensão não respondeu. Feche e reabra esta janela.' } }
}

form.addEventListener('submit', async event => {
  event.preventDefault()
  connect.disabled = true
  status.textContent = 'Conectando ao painel…'
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    render(await send({ type: 'connect', tabId: tab?.id, code: code.value.trim() }))
  } finally {
    connect.disabled = false
  }
})
resume.addEventListener('click', async () => {
  resume.disabled = true
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const result = await send({ type: 'resume', tabId: tab?.id })
    render(result.status === 'error' ? { ...result, status: 'saved' } : result)
  } finally {
    resume.disabled = false
  }
})
disconnect.addEventListener('click', async () => render(await send({ type: 'disconnect' })))
render(await send({ type: 'status' }))
