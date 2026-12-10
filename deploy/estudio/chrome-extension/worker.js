import { instagramControl } from './controls.js'
import { prepareLive } from './prepare.js'

const endpoint = 'ws://127.0.0.1:4180/extension'
let link
let pairing = false
let busy = false
let retryTimer
let retryDelay = 2000
let prepared
const reconnectAlarm = 'reconnect-panel'

async function connect(auth, tabId) {
  if (pairing) return { status: 'error', message: 'Aguarde a conexão com o painel.' }
  if (!Number.isInteger(tabId)) return { status: 'tab-needed', message: 'Abra o Instagram e selecione a aba pela extensão.' }

  pairing = true
  try {
    const [target] = await chrome.scripting.executeScript({
      target: { tabId }, func: instagramControl, args: ['probe']
    })
    if (target?.result !== 'ready' || !target.documentId) {
      return { status: 'error', message: 'Abra o Instagram e clique na extensão nessa aba.' }
    }
    return await connectPanel(auth, { tabId, documentIds: [target.documentId] })
  } catch {
    return { status: 'error', message: 'Abra o Instagram e clique na extensão nessa aba.' }
  } finally {
    pairing = false
  }
}

function retrySoon() {
  clearTimeout(retryTimer)
  retryTimer = setTimeout(() => { void restore().catch(() => {}) }, retryDelay)
  retryDelay = Math.min(retryDelay * 2, 30000)
}

async function restore() {
  if (link || pairing) return
  const [{ token }, { instagramTab }] = await Promise.all([
    chrome.storage.local.get('token'), chrome.storage.session.get('instagramTab')
  ])
  if (!token || !Number.isInteger(instagramTab) || link || pairing) return
  await chrome.alarms.create(reconnectAlarm, { periodInMinutes: 1 })
  const result = await connect({ type: 'resume', token }, instagramTab)
  if (result.status !== 'connected' && result.status !== 'denied') retrySoon()
}

function connectPanel(auth, target) {
  return new Promise(resolve => {
    const socket = new WebSocket(endpoint)
    let keepAlive
    const timeout = setTimeout(() => {
      resolve({ status: 'error', message: 'O painel local não respondeu.' })
      socket.close()
    }, 6000)
    socket.onopen = () => socket.send(JSON.stringify({ ...auth, version: chrome.runtime.getManifest().version }))
    socket.onmessage = async event => {
      let message
      try { message = JSON.parse(event.data) } catch { return }
      if (!message || typeof message !== 'object') return
      if (message.type === 'paired') {
        clearTimeout(timeout)
        const previous = link
        if (auth.type === 'pair') prepared = undefined
        link = { socket, tabId: target.tabId }
        previous?.socket.close()
        clearTimeout(retryTimer)
        retryDelay = 2000
        keepAlive = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send('{"type":"ping"}')
        }, 18000)
        try {
          await Promise.all([
            chrome.storage.local.set({ token: message.token ?? auth.token }),
            chrome.storage.session.set({ instagramTab: target.tabId }),
            chrome.alarms.create(reconnectAlarm, { periodInMinutes: 1 })
          ])
          resolve({ status: 'connected' })
        } catch {
          socket.close()
          resolve({ status: 'error', message: 'O Chrome não conseguiu guardar o vínculo com o painel.' })
        }
      } else if (message.type === 'denied') {
        resolve({ status: 'denied', message: 'O vínculo não é mais válido. Gere um código novo no painel.' })
        if (auth.type === 'resume') {
          await chrome.storage.local.remove('token').catch(() => {})
          await chrome.storage.session.remove('instagramTab').catch(() => {})
        }
      } else if (link?.socket === socket && message.type === 'command' &&
                 ['prepare', 'start', 'link', 'comment', 'end'].includes(message.action) && typeof message.id === 'string') {
        if (busy) {
          socket.send(JSON.stringify({ type: 'result', id: message.id, result: 'unconfirmed' }))
          return
        }
        busy = true
        let result = 'unconfirmed'
        try {
          if (message.action === 'prepare') {
            prepared = undefined
            // An Instagram reload can change the document without changing the authorized tab.
            const [opened] = await chrome.scripting.executeScript({
              target: { tabId: target.tabId }, func: instagramControl, args: ['probe']
            })
            if (opened?.result !== 'ready' || !opened.documentId) {
              result = 'tab-unavailable'
            } else {
              target.documentIds = [opened.documentId]
              if (!message.details?.checkOnly) {
                const [previous] = await chrome.scripting.executeScript({
                  target, func: instagramControl, args: ['dismiss-ended', { discardRecording: true }]
                })
                if (previous?.result !== 'closed') {
                  result = previous?.result === 'discard-pending' ? 'reset-discard-pending' : 'reset-missing'
                }
              }
              if (result === 'unconfirmed') {
                const [response] = await chrome.scripting.executeScript({
                  target, func: prepareLive, args: [message.details]
                })
                const prepareResults = ['ready', 'create-missing', 'details-missing', 'practice-missing', 'public-missing', 'preview-missing', 'key-missing', 'key-not-listed', 'unavailable']
                result = prepareResults.includes(response?.result) ? response.result : 'script-error'
                if (result === 'ready' && !message.details?.checkOnly) {
                  prepared = { audience: message.details?.audience ?? 'practice', documentId: target.documentIds[0] }
                }
              }
            }
          } else if (message.action === 'start' && message.details?.audience &&
                     (message.details.audience !== prepared?.audience || target.documentIds[0] !== prepared.documentId)) {
            prepared = undefined
            result = 'start-audience-changed'
          } else {
            const [response] = await chrome.scripting.executeScript({
              target, func: instagramControl, args: [message.action, message.details ?? null]
            })
            result = response?.result ?? 'unconfirmed'
            if (message.action === 'start' && result !== 'start-disabled') prepared = undefined
          }
        } catch (error) {
          if (message.action === 'prepare') {
            const reason = String(error?.message ?? '')
            if (/cannot access|host permission|permission to access/i.test(reason)) result = 'tab-unavailable'
            else if (/frame .*removed|no document|no frame|no tab|context invalidated|tab was closed|unloaded/i.test(reason)) result = 'tab-changed'
            else result = 'script-error'
          }
        } finally {
          busy = false
        }
        if (socket.readyState === WebSocket.OPEN) {
          socket.send(JSON.stringify({ type: 'result', id: message.id, result }))
        }
      }
    }
    socket.onerror = () => {
      resolve({ status: 'error', message: 'Abra o Estúdio de Lives no Mac e tente conectar novamente.' })
    }
    socket.onclose = () => {
      clearTimeout(timeout)
      clearInterval(keepAlive)
      if (link?.socket === socket) {
        link = undefined
        retrySoon()
      }
      resolve({ status: 'error', message: 'A conexão com o painel foi encerrada.' })
    }
  })
}

chrome.tabs.onRemoved.addListener(tabId => {
  void chrome.storage.session.get('instagramTab').then(async ({ instagramTab }) => {
    if (instagramTab !== tabId) return
    await chrome.storage.session.remove('instagramTab')
    if (link?.tabId === tabId) link.socket.close()
  }).catch(() => {})
})

chrome.alarms.onAlarm.addListener(alarm => {
  if (alarm.name === reconnectAlarm) void restore().catch(() => {})
})
void restore().catch(() => {})

async function popupMessage(message) {
  if (message.type === 'disconnect') {
    if (pairing) return { status: 'error', message: 'Aguarde a tentativa de conexão.' }
    const previous = link
    link = undefined
    clearTimeout(retryTimer)
    if (previous?.socket.readyState === WebSocket.OPEN) previous.socket.send('{"type":"revoke"}')
    previous?.socket.close()
    await Promise.all([chrome.storage.local.remove('token'), chrome.storage.session.remove('instagramTab'), chrome.alarms.clear(reconnectAlarm)])
    return { status: 'disconnected' }
  }
  if (message.type === 'connect' && /^[0-9]{8}$/.test(message.code)) {
    return connect({ type: 'pair', code: message.code }, message.tabId)
  }
  const { token } = await chrome.storage.local.get('token')
  if (message.type === 'resume' && token && !link) {
    return connect({ type: 'resume', token }, message.tabId)
  }
  if (link?.socket.readyState === WebSocket.OPEN) return { status: 'connected' }
  return { status: token ? 'saved' : 'disconnected' }
}

chrome.runtime.onMessage.addListener((message, sender, reply) => {
  if (sender.url !== chrome.runtime.getURL('popup.html')) return
  if (!['status', 'connect', 'disconnect', 'resume'].includes(message?.type)) return
  void popupMessage(message).then(reply, () => reply({ status: 'error', message: 'Não foi possível acessar o vínculo do Chrome.' }))
  return true
})
