import { useCallback, useEffect, useRef, useState } from 'react'
import LuxBrandMark from './LuxBrandMark'
import './AberturaLuxOverlay.css'

const GRID = 46
const DOTS = 40
const NS = 'http://www.w3.org/2000/svg'

const ETAPAS = ['dados', 'agentes', 'integrações', 'ambiente'] as const

const AVATARES = [
  { sigla: 'EF', cls: 'c-plum' },
  { sigla: 'AF', cls: 'c-blue' },
  { sigla: 'AO', cls: 'c-green' },
  { sigla: 'AV', cls: 'c-orange' },
  { sigla: 'AA', cls: 'c-teal' },
] as const

type Props = {
  nomeUsuario: string
  stats?: { agentes: number; integracoes: number; falhas: number; latenciaMs: number | null }
  onComplete: () => void
}

export default function AberturaLuxOverlay({ nomeUsuario, stats, onComplete }: Props) {
  const primeiroNome = nomeUsuario.trim().split(/\s+/)[0] || 'Olá'
  const reduce = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

  const stageRef = useRef<HTMLDivElement>(null)
  const meshRef = useRef<SVGSVGElement>(null)
  const wiresRef = useRef<SVGSVGElement>(null)
  const fieldRef = useRef<HTMLDivElement>(null)
  const railRef = useRef<HTMLDivElement>(null)
  const sweepRef = useRef<HTMLDivElement>(null)
  const bootTextRef = useRef<HTMLSpanElement>(null)

  const [on, setOn] = useState(false)
  const [brandIn, setBrandIn] = useState(false)
  const [wordIn, setWordIn] = useState(false)
  const [ruleIn, setRuleIn] = useState(false)
  const [kickIn, setKickIn] = useState(false)
  const [brandCompact, setBrandCompact] = useState(false)
  const [brandHidden, setBrandHidden] = useState(false)
  const [bootIn, setBootIn] = useState(false)
  const [nodesIn, setNodesIn] = useState<boolean[]>([false, false, false, false])
  const [nodesDone, setNodesDone] = useState<boolean[]>([false, false, false, false])
  const [railQuiet, setRailQuiet] = useState(false)
  const [agentsIn, setAgentsIn] = useState(false)
  const [agentsHidden, setAgentsHidden] = useState(false)
  const [avIn, setAvIn] = useState<boolean[]>(AVATARES.map(() => false))
  const [readyIn, setReadyIn] = useState(false)
  const [readyHidden, setReadyHidden] = useState(false)
  const [greetIn, setGreetIn] = useState(false)
  const [meshIn, setMeshIn] = useState(false)
  const [wiresIn, setWiresIn] = useState(false)
  const [speed, setSpeed] = useState(reduce ? 0.25 : 1)

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const abortedRef = useRef(false)
  const meshRafRef = useRef<number | null>(null)
  const meshTRef = useRef(0)
  const dotsRef = useRef<HTMLDivElement[]>([])

  const wait = useCallback(
    (ms: number) =>
      new Promise<void>((resolve) => {
        timerRef.current = setTimeout(resolve, ms * speed)
      }),
    [speed],
  )

  const log = useCallback(
    async (txt: string) => {
      const el = bootTextRef.current
      if (!el) return
      el.style.opacity = '0'
      await wait(140)
      el.textContent = txt
      el.style.opacity = '1'
    },
    [wait],
  )

  const drawMesh = useCallback(() => {
    const mesh = meshRef.current
    if (!mesh) return
    mesh.innerHTML = ''
    const W = window.innerWidth
    const H = window.innerHeight
    const ox = (W % GRID) / 2
    const oy = (H % GRID) / 2
    for (let x = ox; x <= W; x += GRID) {
      const l = document.createElementNS(NS, 'line')
      l.setAttribute('x1', String(x))
      l.setAttribute('y1', '0')
      l.setAttribute('x2', String(x))
      l.setAttribute('y2', String(H))
      l.setAttribute('opacity', Math.abs(x - W / 2) < GRID ? '.42' : '.16')
      if (Math.abs(x - W / 2) < 2) l.setAttribute('class', 'ax')
      mesh.appendChild(l)
    }
    for (let y = oy; y <= H; y += GRID) {
      const l = document.createElementNS(NS, 'line')
      l.setAttribute('x1', '0')
      l.setAttribute('y1', String(y))
      l.setAttribute('x2', String(W))
      l.setAttribute('y2', String(y))
      l.setAttribute('opacity', Math.abs(y - H / 2) < GRID ? '.42' : '.16')
      if (Math.abs(y - H / 2) < 2) l.setAttribute('class', 'ax')
      mesh.appendChild(l)
    }
  }, [])

  const placeDots = useCallback(() => {
    const field = fieldRef.current
    if (!field) return
    field.innerHTML = ''
    dotsRef.current = []
    const W = window.innerWidth
    const H = window.innerHeight
    const ox = (W % GRID) / 2
    const oy = (H % GRID) / 2
    const cols = Math.floor(W / GRID)
    const rows = Math.floor(H / GRID)
    for (let i = 0; i < DOTS; i++) {
      const d = document.createElement('div')
      d.className = `abertura-dot${i % 7 === 0 ? ' gold' : ''}`
      const c = ox + GRID * (1 + Math.floor(Math.random() * (cols - 2)))
      const r = oy + GRID * (1 + Math.floor(Math.random() * (rows - 2)))
      const gc = Math.min(cols - 2, 14)
      const k = i % gc
      const row = Math.floor(i / gc)
      d.dataset.gx = String(ox + GRID * (Math.floor((cols - gc) / 2) + k))
      d.dataset.gy = String(oy + GRID * (Math.floor(rows / 2) - 1 + row))
      d.style.transform = `translate(${c}px,${r}px)`
      field.appendChild(d)
      dotsRef.current.push(d)
    }
  }, [])

  const driftMesh = useCallback(() => {
    const mesh = meshRef.current
    if (!mesh) return
    meshTRef.current += reduce ? 0 : 0.18
    const dx = Math.sin(meshTRef.current * 0.012) * 7
    const dy = (meshTRef.current * 0.09) % GRID
    mesh.style.transform = `translate(${dx.toFixed(1)}px,${(-dy).toFixed(1)}px)`
    meshRafRef.current = requestAnimationFrame(driftMesh)
  }, [reduce])

  const toGrid = useCallback(() => {
    dotsRef.current.forEach((d) => {
      d.style.transform = `translate(${d.dataset.gx}px,${d.dataset.gy}px)`
    })
  }, [])

  const toClusters = useCallback(() => {
    const rail = railRef.current
    if (!rail) return
    const nodes = [...rail.querySelectorAll('.abertura-node')]
    nodes.forEach((n, k) => {
      const disc = n.querySelector('.abertura-disc')
      if (!disc) return
      const b = disc.getBoundingClientRect()
      const cx = b.left + b.width / 2
      const cy = b.top + b.height / 2
      dotsRef.current
        .filter((_, i) => i % 4 === k)
        .forEach((d, j) => {
          const ring = j % 2 ? GRID : GRID * 1.6
          const ang = (j / 5) * Math.PI * 2
          d.style.transform = `translate(${cx + Math.cos(ang) * ring}px,${cy + Math.sin(ang) * ring * 0.55}px)`
        })
    })
  }, [])

  const drawWires = useCallback(() => {
    const wires = wiresRef.current
    const rail = railRef.current
    if (!wires || !rail) return
    wires.innerHTML = ''
    const nodes = [...rail.querySelectorAll('.abertura-node')]
    const pts = nodes.map((n) => {
      const disc = n.querySelector('.abertura-disc')
      const b = disc!.getBoundingClientRect()
      return { x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 }
    })
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i]!
      const b = pts[i + 1]!
      const x1 = a.x + a.r + 10
      const x2 = b.x - b.r - 10
      const mid = (x1 + x2) / 2
      const p = document.createElementNS(NS, 'path')
      p.setAttribute('d', `M${x1} ${a.y}H${mid}V${a.y}H${x2}`)
      const len = x2 - x1
      p.setAttribute('stroke-dasharray', String(len))
      p.setAttribute('stroke-dashoffset', String(len))
      p.style.transition = `stroke-dashoffset ${520 * speed}ms ${150 * i * speed}ms cubic-bezier(.22,.7,.2,1)`
      wires.appendChild(p)
      requestAnimationFrame(() => p.setAttribute('stroke-dashoffset', '0'))
    }
    setWiresIn(true)
  }, [speed])

  const runSweep = useCallback(
    (ms: number) => {
      const sweep = sweepRef.current
      if (!sweep) return
      sweep.style.transition = 'none'
      sweep.style.transform = 'translateY(-240px)'
      sweep.style.opacity = '1'
      requestAnimationFrame(() => {
        sweep!.style.transition = `transform ${ms * speed}ms cubic-bezier(.4,0,.5,1), opacity 300ms ease ${(ms - 300) * speed}ms`
        sweep!.style.transform = `translateY(${window.innerHeight + 40}px)`
        sweep!.style.opacity = '0'
      })
    },
    [speed],
  )

  const finish = useCallback(() => {
    abortedRef.current = true
    if (timerRef.current) clearTimeout(timerRef.current)
    if (meshRafRef.current) cancelAnimationFrame(meshRafRef.current)
    const stage = stageRef.current
    if (stage) {
      stage.classList.add('gone')
      stage.style.transition = 'opacity 500ms ease'
      stage.style.opacity = '0'
      window.setTimeout(() => {
        stage.style.display = 'none'
        onComplete()
      }, 520)
    } else {
      onComplete()
    }
  }, [onComplete])

  const jump = useCallback(() => {
    finish()
  }, [finish])

  useEffect(() => {
    drawMesh()
    placeDots()
    const onResize = () => {
      if (!stageRef.current?.classList.contains('gone')) {
        placeDots()
        drawMesh()
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [drawMesh, placeDots])

  useEffect(() => {
    abortedRef.current = false
    let cancelled = false

    async function run() {
      setOn(true)
      driftMesh()
      await wait(140)
      if (cancelled || abortedRef.current) return
      setMeshIn(true)
      setBrandIn(true)
      await wait(120)
      setBootIn(true)
      await log('inicializando núcleo')
      await wait(760)
      setWordIn(true)
      await wait(380)
      setRuleIn(true)
      await wait(340)
      setKickIn(true)

      await log('indexando fontes de dados')
      dotsRef.current.forEach((d, i) => {
        setTimeout(
          () => {
            d.style.opacity = d.classList.contains('gold') ? '0.95' : '0.45'
          },
          i * 16 * speed,
        )
      })
      await wait(700)
      toGrid()
      await wait(1000)

      setKickIn(false)
      setBrandCompact(true)
      await wait(320)
      toClusters()
      for (let i = 0; i < 4; i++) {
        setTimeout(() => {
          setNodesIn((prev) => {
            const next = [...prev]
            next[i] = true
            return next
          })
        }, i * 160 * speed)
      }
      await wait(560)
      drawWires()

      for (let i = 0; i < ETAPAS.length; i++) {
        await log(`preparando ${ETAPAS[i]}`)
        setNodesDone((prev) => {
          const next = [...prev]
          next[i] = true
          return next
        })
        await wait(420)
      }

      await log('ativando agentes')
      setBrandHidden(true)
      await wait(220)
      setAgentsIn(true)
      AVATARES.forEach((_, i) => {
        setTimeout(() => {
          setAvIn((prev) => {
            const next = [...prev]
            next[i] = true
            return next
          })
        }, i * 210 * speed)
      })
      await wait(1500)

      setAgentsHidden(true)
      setRailQuiet(true)
      dotsRef.current.forEach((d) => {
        d.style.opacity = '0.14'
      })
      if (wiresRef.current) wiresRef.current.style.opacity = '0.25'
      await log('verificando integridade')
      runSweep(1100)
      await wait(1150)
      setReadyIn(true)
      await log('operação disponível')
      await wait(1900)

      setReadyHidden(true)
      await wait(380)
      setBootIn(false)
      setGreetIn(true)
      await wait(1450)
      if (!abortedRef.current) finish()
    }

    run()
    return () => {
      cancelled = true
      abortedRef.current = true
      if (timerRef.current) clearTimeout(timerRef.current)
      if (meshRafRef.current) cancelAnimationFrame(meshRafRef.current)
    }
  }, [drawWires, driftMesh, finish, log, runSweep, speed, toClusters, toGrid, wait])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') jump()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [jump])

  const agentes = stats?.agentes ?? 10
  const integracoes = stats?.integracoes ?? 4
  const falhas = stats?.falhas ?? 0
  const latencia = stats?.latenciaMs ?? 38

  return (
    <div ref={stageRef} className={`abertura-stage${on ? ' on' : ''}`} aria-live="polite">
      <div className="abertura-veil" />
      <svg ref={meshRef} className={`abertura-mesh${meshIn ? ' in' : ''}`} aria-hidden="true" />
      <svg ref={wiresRef} className={`abertura-wires${wiresIn ? ' in' : ''}`} aria-hidden="true" />
      <div ref={sweepRef} className="abertura-sweep" aria-hidden="true" />
      <div ref={fieldRef} className="abertura-field" aria-hidden="true" />

      {!brandHidden && (
        <div
          className={`abertura-layer abertura-brand${brandIn ? ' in' : ''}${wordIn ? ' word-in' : ''}${ruleIn ? ' rule-in' : ''}${kickIn ? ' kick-in' : ''}${brandCompact ? ' compact' : ''}`}
          style={brandCompact ? { transform: 'translateY(-27vh)' } : undefined}
        >
          <div className="mark">
            <LuxBrandMark />
          </div>
          <div className="word">
            LUX<em>BRAIN</em>
          </div>
          <div className="rule" />
          <div className="kicker">uma plataforma Luxtia</div>
        </div>
      )}

      <div
        ref={railRef}
        className={`abertura-rail${railQuiet ? ' quiet' : ''}${agentsIn && !agentsHidden ? ' agents-on' : ''}`}
        aria-hidden="true"
      >
        {ETAPAS.map((cap, i) => (
          <div key={cap} className={`abertura-node${nodesIn[i] ? ' in' : ''}${nodesDone[i] ? ' done' : ''}`}>
            <div className="abertura-disc">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                {i === 0 && (
                  <>
                    <ellipse cx="12" cy="6" rx="7.5" ry="3" />
                    <path d="M4.5 6v12c0 1.7 3.4 3 7.5 3s7.5-1.3 7.5-3V6" />
                  </>
                )}
                {i === 1 && (
                  <>
                    <path d="M12 3.5l1.6 4.4 4.4 1.6-4.4 1.6L12 15.5l-1.6-4.4L6 9.5l4.4-1.6z" />
                    <circle cx="18.5" cy="17.5" r="2.4" />
                  </>
                )}
                {i === 2 && (
                  <>
                    <path d="M4 6h6a3 3 0 0 1 3 3v6a3 3 0 0 0 3 3h4" />
                    <path d="M17 15l3 3-3 3" />
                  </>
                )}
                {i === 3 && (
                  <>
                    <path d="M12 3l7.5 3v5.4c0 4.3-3 8.2-7.5 9.6-4.5-1.4-7.5-5.3-7.5-9.6V6z" />
                    <path d="M8.8 11.8l2.2 2.2 4.2-4.4" />
                  </>
                )}
              </svg>
              <span className="tick">
                <svg viewBox="0 0 24 24">
                  <path d="M6 12.4l4 4 8-8.4" />
                </svg>
              </span>
            </div>
            <div className="cap">{cap}</div>
            <div className="bar">
              <i />
            </div>
          </div>
        ))}
      </div>

      {agentsIn && !agentsHidden && (
        <div className={`abertura-layer abertura-agents${agentsIn ? ' in' : ''}`}>
          <div className="row">
            {AVATARES.map((av, i) => (
              <div key={av.sigla} className={`abertura-av ${av.cls}${avIn[i] ? ' in' : ''}`}>
                {av.sigla}
              </div>
            ))}
          </div>
          <div className="note">Ativando agentes</div>
          <div className="tier">Assistente · Analista · Especialista</div>
        </div>
      )}

      {readyIn && !readyHidden && (
        <div className={`abertura-layer abertura-ready${readyIn ? ' in' : ''}`}>
          <div className="mark">
            <LuxBrandMark />
          </div>
          <div className="head">
            Inteligência em ação.
            <br />
            Resultados no real.
          </div>
          <div className="stats">
            <div>
              <b>{agentes}</b>
              <span>agentes</span>
            </div>
            <div>
              <b>{integracoes}</b>
              <span>integrações</span>
            </div>
            <div>
              <b>{falhas}</b>
              <span>falhas</span>
            </div>
            <div>
              <b>
                {latencia}
                <small style={{ fontSize: 12 }}>ms</small>
              </b>
              <span>latência</span>
            </div>
          </div>
          <div className="stamp">✓ Sistema pronto</div>
        </div>
      )}

      {greetIn && (
        <div className={`abertura-layer abertura-greet${greetIn ? ' in' : ''}`}>
          <div className="hi">
            Olá, <span>{primeiroNome}</span>.
          </div>
          <div className="line">Tudo pronto para transformar negócios hoje.</div>
        </div>
      )}

      <div className={`abertura-boot${bootIn ? ' in' : ''}`}>
        <i />
        <span ref={bootTextRef} style={{ transition: 'opacity 220ms ease' }} />
      </div>

      <div className="abertura-controls">
        <button
          type="button"
          onClick={() => {
            setSpeed((s) => (s === 1 ? 0.34 : 1))
          }}
        >
          {speed === 1 ? 'Modo rápido' : 'Velocidade normal'}
        </button>
        <button type="button" onClick={jump}>
          Pular abertura
        </button>
      </div>
    </div>
  )
}
