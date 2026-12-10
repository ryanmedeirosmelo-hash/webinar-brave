import { createHash, randomBytes, randomInt, randomUUID, timingSafeEqual } from 'node:crypto'
import { WebSocket, WebSocketServer } from 'ws'

const extensionOrigin = /^chrome-extension:\/\/[a-p]{32}$/
const validResults = {
  prepare: ['ready', 'create-missing', 'reset-missing', 'reset-discard-pending', 'details-missing', 'practice-missing', 'public-missing', 'preview-missing', 'key-missing', 'key-not-listed', 'tab-unavailable', 'tab-changed', 'script-error', 'prepare-timeout', 'unavailable', 'unconfirmed'],
  start: ['live', 'unavailable', 'unconfirmed', 'start-blocked', 'start-ambiguous', 'start-disabled', 'start-audience-changed'],
  link: ['applied', 'unavailable', 'unconfirmed', 'link-editor-missing', 'link-type-missing', 'link-fields-missing', 'link-save-disabled', 'link-not-verified'],
  comment: ['applied', 'unavailable', 'unconfirmed', 'posted-unpinned', 'pin-not-verified'],
  end: ['ended', 'ended-close-pending', 'ended-discard-pending', 'unavailable', 'unconfirmed']
}

export function attachExtensionBridge(server, { address, canPair, pairingStore }) {
  const endpoint = new URL(address)
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false })
  let link
  let challenge
  let pairing = pairingStore?.load()
  const digest = token => createHash('sha256').update(token).digest('hex')

  function savePairing(next) {
    pairingStore?.save(next ?? {})
    pairing = next
  }

  server.on('upgrade', (request, socket, head) => {
    if (request.url !== '/extension' || request.headers.host !== endpoint.host ||
        request.socket.remoteAddress !== endpoint.hostname ||
        !extensionOrigin.test(request.headers.origin ?? '')) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n')
      return
    }
    sockets.handleUpgrade(request, socket, head, connection => sockets.emit('connection', connection, request.headers.origin))
  })

  sockets.on('connection', (socket, origin) => {
    const connection = { socket, pending: new Map() }
    const authenticationTimer = setTimeout(() => socket.close(1008, 'Tempo para parear esgotado'), 5000)
    const alive = setInterval(() => {
      if (!connection.pong) socket.terminate()
      else {
        connection.pong = false
        socket.ping()
      }
    }, 22000)
    connection.pong = true
    socket.on('pong', () => { connection.pong = true })
    socket.on('error', () => socket.terminate())
    socket.on('close', () => {
      clearTimeout(authenticationTimer)
      clearInterval(alive)
      for (const operation of connection.pending.values()) operation.finish('unconfirmed')
      if (link === connection) link = undefined
    })

    socket.on('message', raw => {
      let message
      try { message = JSON.parse(String(raw)) } catch { return socket.close(1008) }
      if (!message || typeof message !== 'object') return socket.close(1008)
      if (link !== connection) {
        const resume = message.type === 'resume'
        const token = typeof message.token === 'string' ? message.token : ''
        const resumeValid = resume && /^[a-f0-9]{64}$/.test(token) && pairing?.origin === origin &&
          /^[a-f0-9]{64}$/.test(pairing.digest ?? '') &&
          timingSafeEqual(Buffer.from(digest(token)), Buffer.from(pairing.digest))
        const code = String(message.code ?? '')
        const correct = message.type === 'pair' && /^[0-9]{8}$/.test(code) && challenge &&
          Date.now() < challenge.expires && challenge.remaining > 0 &&
          timingSafeEqual(Buffer.from(code), Buffer.from(challenge.code))
        const occupied = resume && resumeValid && link?.socket.readyState === WebSocket.OPEN
        if (resume ? !resumeValid || occupied : !correct || !canPair()) {
          if (!resume && challenge) challenge.remaining--
          socket.send(JSON.stringify({ type: occupied ? 'busy' : 'denied' }))
          socket.close(1008)
          return
        }
        clearTimeout(authenticationTimer)
        let issuedToken
        if (!resume) {
          issuedToken = randomBytes(32).toString('hex')
          try { savePairing({ id: randomUUID(), digest: digest(issuedToken), origin }) }
          catch { socket.close(1011); return }
          challenge = undefined
        }
        const previous = link
        if (typeof message.version === 'string' && /^\d+\.\d+\.\d+$/.test(message.version)) {
          connection.version = message.version
        }
        link = connection
        connection.pairingId = pairing.id
        previous?.socket.close(1000)
        socket.send(JSON.stringify({ type: 'paired', token: issuedToken }))
        return
      }
      if (message.type === 'revoke') {
        try { savePairing(undefined) } catch { socket.close(1011); return }
        socket.close(1000)
        return
      }
      if (message.type !== 'result') return
      const operation = connection.pending.get(message.id)
      if (operation && validResults[operation.action].includes(message.result)) operation.finish(message.result)
    })
  })

  return {
    newCode() {
      challenge = {
        code: String(randomInt(100000000)).padStart(8, '0'),
        expires: Date.now() + 180000, remaining: 5
      }
      return { code: challenge.code, expires: challenge.expires }
    },
    pairingAvailable() {
      return Boolean(challenge && Date.now() < challenge.expires && challenge.remaining > 0)
    },
    connection() {
      return link?.socket.readyState === WebSocket.OPEN ? link : undefined
    },
    command(connection, action, details) {
      if (!connection || link?.socket.readyState !== WebSocket.OPEN || link.pairingId !== connection.pairingId) {
        return Promise.resolve('unavailable')
      }
      connection = link
      return new Promise(resolve => {
        const id = randomUUID()
        const timeout = { prepare: 45000, start: details?.audience ? 75000 : 12500, link: 24000, comment: 24000, end: 25000 }[action] ?? 12500
        const timer = setTimeout(() => finish(action === 'prepare' ? 'prepare-timeout' : 'unconfirmed'), timeout)
        function finish(result) {
          clearTimeout(timer)
          connection.pending.delete(id)
          resolve(result)
        }
        connection.pending.set(id, { action, finish })
        connection.socket.send(JSON.stringify({ type: 'command', id, action, details }), error => {
          if (error) finish('unconfirmed')
        })
      })
    }
  }
}
