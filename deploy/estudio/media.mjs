import { execFile, spawn } from 'node:child_process'
import { stat } from 'node:fs/promises'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { promisify } from 'node:util'
import { isAbsolute } from 'node:path'

const exec = promisify(execFile)
const width = 720
const height = 1280
const fps = 30
const videoBytes = width * height * 3 / 2
const audioBytes = 44100 / fps * 4
const silence = Buffer.alloc(audioBytes)
const standby = Buffer.alloc(videoBytes, 128)
standby.fill(32, 0, width * height)
for (let y = 600; y < 680; y++) {
  const row = y * width
  standby.fill(92, row + 240, row + 312)
  standby.fill(150, row + 324, row + 396)
  standby.fill(210, row + 408, row + 480)
}

export async function inspectVideo(path) {
  if (typeof path !== 'string' || !isAbsolute(path)) throw new Error('Selecione um arquivo de vídeo.')
  let streams
  let format
  try {
    if (!(await stat(path)).isFile()) throw new Error()
    const result = await exec('ffprobe', [
      '-v', 'error', '-protocol_whitelist', 'file', '-show_streams', '-show_format', '-of', 'json', path
    ], { timeout: 10000 })
    const metadata = JSON.parse(result.stdout)
    streams = metadata.streams
    format = metadata.format
  } catch (error) {
    if (error.code === 'ENOENT' && error.syscall === 'spawn ffprobe') throw new Error('Instale o FFmpeg, incluindo ffprobe.')
    throw new Error('O arquivo não pôde ser lido. Selecione um vídeo local válido.')
  }
  const video = streams.find(stream => stream.codec_type === 'video' && !stream.disposition?.attached_pic)
  const duration = [video?.duration, format?.duration].map(Number).find(value => Number.isFinite(value) && value > 0)
  if (!video || duration === undefined) {
    throw new Error('Escolha um vídeo com duração conhecida.')
  }
  const audio = streams.find(stream => stream.codec_type === 'audio')
  return { duration, width: video.width, height: video.height, videoIndex: video.index, audioIndex: audio?.index }
}

export function instagramDestination(server, key) {
  let endpoint
  try { endpoint = new URL(server) } catch { throw new Error('Cole a URL RTMPS do Live Producer.') }
  const host = endpoint.hostname
  const instagramHost = host.endsWith('.instagram.com') || /^edgetee-upload[-\w]*\.(xx\.)?fbcdn\.net$/.test(host)
  if (endpoint.protocol !== 'rtmps:' || !instagramHost ||
      endpoint.username || endpoint.password || endpoint.hash) {
    throw new Error('Use a URL RTMPS exibida pelo Live Producer do Instagram.')
  }
  const streamKey = typeof key === 'string' ? key.trim() : ''
  if (!streamKey || streamKey.length > 4096 || /[\s#\\]/.test(streamKey)) {
    throw new Error('Cole a chave exibida no Live Producer.')
  }
  const [streamPath, query] = streamKey.split(/\?(.*)/s)
  if (!/^[\w.%~+=-]+$/.test(streamPath) || streamPath === '.' || streamPath === '..') {
    throw new Error('O formato da chave é inválido.')
  }
  endpoint.pathname = endpoint.pathname.replace(/\/+$/, '') + '/' + streamPath
  if (query) endpoint.search += (endpoint.search ? '&' : '?') + query
  return endpoint.href
}

function outputError(diagnostic, network) {
  if (!network) return new Error('O FFmpeg não conseguiu gerar o sinal de teste.')
  if (/already publishing|already in use|badname|already exists/i.test(diagnostic)) {
    return new Error('O servidor recusou a transmissão. Pare o StreamYard se ainda estiver enviando e confira a chave desta sessão.')
  }
  if (/authoriz|authenticat|permission denied|invalid stream|forbidden|access denied|401|403/i.test(diagnostic)) {
    return new Error('O Instagram recusou a chave. Copie a URL e a chave da sessão atual do Live Producer.')
  }
  if (/resolve|not known|nodename|dns|network is unreachable|connection refused|timed? out/i.test(diagnostic)) {
    return Object.assign(new Error('O Mac não conseguiu conectar ao servidor de vídeo. Confira a internet e a URL RTMPS.'), { code: 'VIDEO_CONNECTION' })
  }
  if (/tls|certificate|handshake/i.test(diagnostic)) {
    return new Error('Falha na conexão segura com o servidor de vídeo. Confira a URL exibida pelo Instagram.')
  }
  return Object.assign(new Error('A conexão de vídeo falhou. Confira a URL, a chave e se a janela do Live Producer continua aberta.'), { code: 'VIDEO_CONNECTION' })
}

function processResult(child) {
  return new Promise(resolve => {
    child.once('error', () => resolve(-1))
    child.once('close', code => resolve(code ?? -1))
  })
}

async function* frames(stream, size, padLast = false) {
  let frame = Buffer.alloc(size)
  let offset = 0
  for await (const chunk of stream) {
    let start = 0
    while (start < chunk.length) {
      const count = chunk.copy(frame, offset, start, start + size - offset)
      start += count
      offset += count
      if (offset === size) {
        yield frame
        frame = Buffer.alloc(size)
        offset = 0
      }
    }
  }
  if (offset && padLast) yield frame
  else if (offset) throw new Error('O vídeo terminou com um quadro incompleto.')
}

function decoder(path, args) {
  const child = spawn('ffmpeg', [
    '-nostdin', '-v', 'error', '-protocol_whitelist', 'file', '-i', path, ...args, 'pipe:1'
  ], { stdio: ['ignore', 'pipe', 'ignore'] })
  return { child, result: processResult(child) }
}

function write(stream, data) {
  if (stream.destroyed) throw new Error('O transmissor foi desconectado.')
  if (!stream.write(data)) return once(stream, 'drain', { signal: AbortSignal.timeout(10000) })
}

export function startEncoder({ path, info, target, onProgress }) {
  const network = /^rtmps?:/.test(target)
  const outputFlags = network ? ['-rw_timeout', '12000000', '-flvflags', 'no_duration_filesize'] : []
  const encoder = spawn('ffmpeg', [
    '-hide_banner', '-nostdin', '-y', '-v', 'error', '-stats_period', '0.25', '-progress', 'pipe:1',
    '-thread_queue_size', '8', '-analyzeduration', '0', '-probesize', '32',
    '-f', 'rawvideo', '-pix_fmt', 'yuv420p', '-video_size', width + 'x' + height, '-framerate', String(fps), '-i', 'pipe:3',
    '-thread_queue_size', '32', '-analyzeduration', '0', '-probesize', '32',
    '-f', 's16le', '-ar', '44100', '-ac', '2', '-i', 'pipe:4',
    '-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'zerolatency', '-threads:v', '4',
    '-g', '60', '-sc_threshold', '0', '-b:v', '3200k', '-maxrate', '3200k', '-bufsize', '6400k',
    '-c:a', 'aac', '-b:a', '128k', '-flush_packets', '1', ...outputFlags, '-f', 'flv', target
  ], { stdio: ['ignore', 'pipe', 'pipe', 'pipe', 'pipe'] })
  // FFmpeg can include the publish URL in stderr. Only fixed messages leave this module.
  let diagnostic = ''
  encoder.stderr.setEncoding('utf8').on('data', chunk => { diagnostic = (diagnostic + chunk).slice(-8192) })
  const encoderResult = processResult(encoder)
  const videoIn = encoder.stdio[3]
  const audioIn = encoder.stdio[4]
  const clock = new AbortController()
  for (const pipe of [videoIn, audioIn]) pipe.on('error', () => clock.abort())

  let video
  let audio
  let playing = false
  let finishing = false
  let ended = false
  let outputTime = 0
  let firstFrame = null
  let lastFrame = null
  let pending = ''
  encoder.stdout.setEncoding('utf8').on('data', chunk => {
    pending += chunk
    const rows = pending.split('\n')
    pending = rows.pop()
    for (const line of rows) {
      const match = /^out_time_us=(\d+)$/.exec(line.trim())
      if (!match) continue
      outputTime = Number(match[1]) / 1e6
      report()
    }
  })

  function report() {
    onProgress({
      outputTime,
      elapsed: lastFrame !== null && outputTime >= lastFrame ? info.duration :
        Math.max(0, Math.min(info.duration, outputTime - (firstFrame ?? outputTime))),
      contentEnded: lastFrame !== null && outputTime >= lastFrame
    })
  }

  async function pump() {
    let frameCount = 0
    let nextFrameAt = performance.now()
    async function send(image, sound) {
      await Promise.all([write(videoIn, image), write(audioIn, sound)])
      frameCount++
      nextFrameAt = Math.max(nextFrameAt + 1000 / fps, performance.now() - 100)
      const wait = nextFrameAt - performance.now()
      if (wait > 0) await sleep(wait, undefined, { signal: clock.signal })
    }
    try {
      while (!playing && !finishing && !clock.signal.aborted) await send(standby, silence)
      if (!finishing && !clock.signal.aborted) {
        video = decoder(path, [
          '-map', '0:' + info.videoIndex,
          '-vf', 'fps=30,scale=720:1280:force_original_aspect_ratio=decrease:force_divisible_by=2,pad=720:1280:(ow-iw)/2:(oh-ih)/2,setsar=1,format=yuv420p',
          '-an', '-threads:v', '2', '-f', 'rawvideo'
        ])
        if (info.audioIndex !== undefined) audio = decoder(path, [
          '-map', '0:' + info.audioIndex, '-vn', '-ac', '2', '-ar', '44100', '-f', 's16le'
        ])
        const soundFrames = audio && frames(audio.child.stdout, audioBytes, true)
        for await (const pixelFrame of frames(video.child.stdout, videoBytes)) {
          if (finishing || clock.signal.aborted) break
          const sound = soundFrames && await soundFrames.next()
          if (firstFrame === null) firstFrame = frameCount / fps
          await send(pixelFrame, sound?.value ?? silence)
        }
        if (!finishing && !clock.signal.aborted) {
          if (firstFrame === null || await video.result !== 0) throw new Error('O vídeo não pôde ser reproduzido até o fim.')
          if (audio?.child.exitCode !== null && audio?.child.exitCode !== undefined && audio.child.exitCode !== 0) {
            throw new Error('A faixa de áudio falhou durante a reprodução.')
          }
          lastFrame = (frameCount - 1) / fps
          report()
          while (!finishing && !clock.signal.aborted) await send(standby, silence)
        }
      }
    } finally {
      video?.child.kill()
      audio?.child.kill()
      videoIn.end()
      audioIn.end()
    }
  }

  const running = pump().catch(error => {
    if (!finishing) {
      encoder.kill()
      if (error.name !== 'AbortError') throw error
    }
  })
  encoderResult.then(() => {
    ended = true
    clock.abort()
    video?.child.kill()
    audio?.child.kill()
  })

  const done = Promise.allSettled([running, encoderResult]).then(([feed, output]) => {
    if (output.value !== 0 && network && diagnostic && !finishing) throw outputError(diagnostic, network)
    if (feed.status === 'rejected') throw feed.reason
    if (output.value !== 0 && !finishing) throw outputError(diagnostic, network)
    if (finishing && output.value !== 0) throw new Error('O transmissor foi interrompido durante o encerramento.')
  })

  return {
    play() { playing = true },
    async stop() {
      if (ended) return done
      finishing = true
      clock.abort()
      video?.child.kill()
      audio?.child.kill()
      const fallback = setTimeout(() => encoder.kill('SIGKILL'), 4000)
      try { await done } finally { clearTimeout(fallback) }
    },
    done
  }
}
