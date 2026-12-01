"use client"

import { useEffect, useId, useRef, useState } from "react"
import { gsap, useGSAP, MOTION_OK } from "@/lib/gsap"
import { cn } from "./cn"

export interface StageCycle {
  id: string
  label: string
  status: string
  /** Fabric behaviour: 0 = billow (wash), 1 = shimmer (dry clean), 2 = crisp press. */
  mode: number
  tint: [number, number, number]
  /** Telemetry ring label. */
  ring: string
}

export const STAGE_CYCLES: StageCycle[] = [
  { id: "wash-fold", label: "Wash & Fold", status: "Eco-Wash • 40°C • Fresh Delivery", mode: 0, tint: [0.008, 0.518, 0.78], ring: "40°C • ENZYME CARE" },
  { id: "dry-clean", label: "Dry Clean", status: "Gentle Care • Pressed Finish", mode: 1, tint: [0.36, 0.78, 0.98], ring: "PERC-FREE • GENTLE" },
  { id: "steam-press", label: "Steam Press", status: "Steam Press • Wrinkle-Free • Crisp Finish", mode: 2, tint: [0.7, 0.93, 1.0], ring: "160°C • STEAM" },
]

/* ------------------------------------------------------------------ */
/*  Procedural garment textures (2D canvas, no external assets)         */
/* ------------------------------------------------------------------ */

// Shirt in a 360-wide design space (x 40-320, y 56-384).
const SHIRT_PATH =
  "M108 80 L40 168 L66 198 L112 150 L116 372 Q180 384 244 372 L248 150 L294 198 L320 168 L252 80 L214 64 Q180 84 146 64 Z"
const COLLAR_L = "M141 56 L180 110 L152 126 L122 84 Z"
const COLLAR_R = "M219 56 L180 110 L208 126 L238 84 Z"
const NECK = "M146 64 Q180 88 214 64 L180 110 Z"
const POCKET = "M202 160 H242 V192 L222 202 L202 192 Z"
const CUFF_L = "M40 168 L66 198 L75.8 185.4 L49.8 155.4 Z"
const CUFF_R = "M320 168 L294 198 L284.2 185.4 L310.2 155.4 Z"

const TEX_W = 512
const TEX_H = 640

function makeCanvas() {
  const c = document.createElement("canvas")
  c.width = TEX_W
  c.height = TEX_H
  return [c, c.getContext("2d")!] as const
}
const place = (g: CanvasRenderingContext2D) => g.setTransform(1.5, 0, 0, 1.5, -14, -10)

/** Albedo: crisp white tailored shirt with seams, stitching, placket, buttons, pocket, collar and cuffs. */
function drawAlbedo() {
  const [c, g] = makeCanvas()
  place(g)
  const body = new Path2D(SHIRT_PATH)
  g.fillStyle = "#F5F8FC"
  g.fill(body)

  const line = (color: string, w: number, dash?: number[]) => {
    g.strokeStyle = color
    g.lineWidth = w
    g.setLineDash(dash ?? [])
    g.lineCap = "round"
  }

  // Armhole seams, side seams, hem stitching
  line("#A5B3C4", 1.3, [4, 3])
  for (const d of ["M108 80 Q121 120 112 150", "M252 80 Q239 120 248 150", "M112 150 L116 372", "M248 150 L244 372", "M120 364 Q180 376 240 364"]) g.stroke(new Path2D(d))

  // Placket
  g.fillStyle = "#FFFFFF"
  g.fillRect(172, 108, 16, 264)
  line("#B3C0CF", 1.3)
  g.strokeRect(172, 108, 16, 264)
  line("#C2CDD9", 0.9, [3, 3])
  g.beginPath(); g.moveTo(174.5, 112); g.lineTo(174.5, 370); g.moveTo(185.5, 112); g.lineTo(185.5, 370); g.stroke()

  // Buttons
  for (const y of [138, 178, 218, 258, 298, 338]) {
    g.fillStyle = "#EEF2F7"
    line("#8E9DB0", 1.4)
    g.beginPath(); g.arc(180, y, 4.2, 0, Math.PI * 2); g.fill(); g.stroke()
    g.fillStyle = "#7C8CA1"
    for (const [dx, dy] of [[-1.4, -1.2], [1.4, -1.2], [-1.4, 1.3], [1.4, 1.3]]) { g.beginPath(); g.arc(180 + dx, y + dy, 0.8, 0, Math.PI * 2); g.fill() }
  }

  // Pocket
  g.fillStyle = "#FBFCFE"
  g.fill(new Path2D(POCKET))
  line("#A5B3C4", 1.5)
  g.stroke(new Path2D(POCKET))
  line("#C2CDD9", 0.9, [3, 3])
  g.beginPath(); g.moveTo(205, 168); g.lineTo(239, 168); g.stroke()

  // Cuffs
  for (const d of [CUFF_L, CUFF_R]) {
    g.fillStyle = "#FFFFFF"
    g.fill(new Path2D(d))
    line("#A5B3C4", 1.5)
    g.stroke(new Path2D(d))
  }
  g.fillStyle = "#EEF2F7"; line("#8E9DB0", 1.2)
  for (const [x, y] of [[58.5, 182], [301.5, 182]]) { g.beginPath(); g.arc(x, y, 2.8, 0, Math.PI * 2); g.fill(); g.stroke() }

  // Neck opening (in shadow), collar flaps
  const neck = g.createLinearGradient(0, 56, 0, 112)
  neck.addColorStop(0, "#6F8AA3"); neck.addColorStop(1, "#C4D3E1")
  g.fillStyle = neck
  g.fill(new Path2D(NECK))
  for (const d of [COLLAR_L, COLLAR_R]) {
    g.fillStyle = "#FFFFFF"
    g.fill(new Path2D(d))
    line("#9FB0C3", 1.7)
    g.stroke(new Path2D(d))
  }
  line("#C2CDD9", 0.9, [3, 3])
  g.beginPath(); g.moveTo(146, 66); g.lineTo(158, 118); g.moveTo(214, 66); g.lineTo(202, 118); g.stroke()
  return c
}

/** Height: R = body inflation (distance from edge), G = raised details (collar, placket, pocket, cuffs). */
function drawHeight() {
  const [c, g] = makeCanvas()
  g.fillStyle = "#000"
  g.fillRect(0, 0, TEX_W, TEX_H)
  place(g)
  const body = new Path2D(SHIRT_PATH)

  // Body inflation: clip to silhouette, then paint shells that get brighter further from the edge.
  g.save()
  g.clip(body)
  g.fillStyle = "rgb(255,0,0)"
  g.fill(body)
  g.lineJoin = "round"
  for (let d = 34; d >= 1; d -= 1.5) {
    const v = Math.round(255 * Math.pow(Math.min(1, d / 34), 0.7))
    // Drawn widest first; each narrower, darker stroke sits closer to the edge.
    g.strokeStyle = `rgb(${255 - (255 - v)},0,0)`
    g.lineWidth = d * 2
    g.stroke(body)
  }
  g.restore()

  // Raised details in the green channel (additive).
  g.globalCompositeOperation = "lighter"
  const raise = (d: string | Path2D, v: number) => {
    g.fillStyle = `rgb(0,${v},0)`
    g.fill(typeof d === "string" ? new Path2D(d) : d)
  }
  raise(COLLAR_L, 255); raise(COLLAR_R, 255)
  raise(CUFF_L, 190); raise(CUFF_R, 190)
  raise(POCKET, 110)
  const plk = new Path2D(); plk.rect(172, 108, 16, 264); raise(plk, 130)
  g.globalCompositeOperation = "source-over"
  return c
}

/* ------------------------------------------------------------------ */
/*  Shaders                                                             */
/* ------------------------------------------------------------------ */

const GARMENT_VERT = /* glsl */ `
uniform sampler2D uHeight;
uniform float uTime;
uniform float uMode;
uniform float uBurst;
uniform vec2 uPointer;
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vT;
varying vec3 vB;

void main() {
  vUv = uv;
  vec4 tex = texture2D(uHeight, uv);
  float body = tex.r;

  float wWash  = 1.0 - clamp(abs(uMode - 0.0), 0.0, 1.0);
  float wDry   = 1.0 - clamp(abs(uMode - 1.0), 0.0, 1.0);
  float wPress = 1.0 - clamp(abs(uMode - 2.0), 0.0, 1.0);

  vec3 p = position;
  float billow  = (sin(p.x * 3.0 + p.y * 1.4 + uTime * 0.9) * 0.055 + sin(p.x * 6.5 - uTime * 1.3) * 0.02) * wWash;
  float shimmer = (sin(p.x * 13.0 + p.y * 8.0 + uTime * 2.4) * 0.012 + sin(p.y * 4.0 + uTime * 0.8) * 0.03) * wDry;
  float crisp   = sin(p.x * 2.0 + uTime * 0.4) * 0.008 * wPress;

  float d = length(p.xy - uPointer);
  float bulge = exp(-d * d * 2.6) * 0.1;
  float r = length(p.xy);
  float burst = sin(r * 11.0 - uTime * 9.0) * uBurst * 0.1 * exp(-r * 0.6);

  float z = body * 0.36 + tex.g * 0.075 + (billow + shimmer + crisp + bulge + burst) * body;
  p.z += z;

  vT = normalMatrix * vec3(1.0, 0.0, 0.0);
  vB = normalMatrix * vec3(0.0, 1.0, 0.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vPos = mv.xyz;
  gl_Position = projectionMatrix * mv;
}
`

// Silk/cotton shading: wrapped diffuse, tight silk specular, broad tinted sheen, weave bump, AO from height.
const GARMENT_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uAlbedo;
uniform sampler2D uHeight;
uniform vec2 uTexel;
uniform vec3 uTint;
uniform vec2 uLight;
uniform float uBeam;
uniform float uTime;
varying vec2 vUv;
varying vec3 vPos;
varying vec3 vT;
varying vec3 vB;

float hsample(vec2 uv) {
  vec4 t = texture2D(uHeight, uv);
  return t.r * 0.36 + t.g * 0.075;
}

void main() {
  vec4 alb = texture2D(uAlbedo, vUv);
  float alpha = smoothstep(0.3, 0.7, alb.a);
  if (alpha < 0.01) discard;

  // Geometry normal from the displaced surface, plus fine detail from the height field and cloth weave.
  vec3 ng = normalize(cross(dFdx(vPos), dFdy(vPos)));
  if (ng.z < 0.0) ng = -ng;
  float gx = hsample(vUv + vec2(uTexel.x, 0.0)) - hsample(vUv - vec2(uTexel.x, 0.0));
  float gy = hsample(vUv + vec2(0.0, uTexel.y)) - hsample(vUv - vec2(0.0, uTexel.y));
  vec2 weave = vec2(cos(vUv.x * 340.0) * sin(vUv.y * 420.0) * 0.5, sin(vUv.x * 340.0) * cos(vUv.y * 420.0) * 0.5);
  vec3 n = normalize(ng - (normalize(vT) * (gx * 9.0 + weave.x * 0.05) + normalize(vB) * (gy * 9.0 + weave.y * 0.05)));

  vec3 V = vec3(0.0, 0.0, 1.0);
  vec3 L = normalize(vec3(uLight, 0.85));
  float ndl = dot(n, L);
  float diff = clamp(ndl * 0.5 + 0.55, 0.0, 1.0);          // wrapped, cotton-soft
  vec3 H = normalize(L + V);
  float spec = pow(max(dot(n, H), 0.0), 70.0);               // silk glint
  float sheen = pow(1.0 - max(dot(n, V), 0.0), 3.0);         // fabric sheen
  float fill = max(dot(n, normalize(vec3(-0.8, 0.2, 0.6))), 0.0);

  vec4 hs = texture2D(uHeight, vUv);
  float ao = mix(0.6, 1.0, smoothstep(0.0, 0.45, hs.r));

  float threads = 0.93 + 0.07 * sin(vUv.x * 340.0) * sin(vUv.y * 420.0);
  vec3 col = alb.rgb * threads * (0.26 + diff * 0.86) * ao;
  col += uTint * fill * 0.22 + uTint * sheen * 0.5;
  col += vec3(1.0, 0.98, 0.95) * spec * 0.7;

  // Light-beam sweep on cycle change
  float pos = vUv.x * 0.7 + (1.0 - vUv.y) * 0.3;
  float c = uBeam * 1.6 - 0.3;
  float beam = smoothstep(0.2, 0.0, abs(pos - c)) * smoothstep(0.0, 0.08, uBeam) * smoothstep(1.0, 0.92, uBeam);
  col += (uTint * 1.4 + vec3(0.25)) * beam;

  gl_FragColor = vec4(col, alpha);
}
`

const DROP_VERT = /* glsl */ `
attribute float aSeed;
attribute vec3 aBase;
uniform float uTime;
uniform float uDpr;
varying float vSeed;
varying float vAlpha;
void main() {
  float t = uTime * (0.25 + aSeed * 0.3) + aSeed * 20.0;
  float f = fract(t * 0.35 + aSeed * 3.7);
  vec3 p = aBase;
  p.x += sin(t * 1.3 + aSeed * 6.0) * 0.2;
  p.y += (f - 0.5) * 3.2;
  p.z += 0.25 + sin(t * 0.9) * 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = (10.0 + aSeed * 22.0) * uDpr * (6.6 / -mv.z);
  vSeed = aSeed;
  vAlpha = smoothstep(0.0, 0.2, f) * smoothstep(1.0, 0.8, f);
}
`

const DROP_FRAG = /* glsl */ `
precision highp float;
uniform vec3 uTint;
varying float vSeed;
varying float vAlpha;
void main() {
  vec2 pc = gl_PointCoord * 2.0 - 1.0;
  float r2 = dot(pc, pc);
  if (r2 > 1.0) discard;
  vec3 n = vec3(pc, sqrt(1.0 - r2));
  float fres = pow(1.0 - n.z, 2.2);
  vec3 irid = 0.5 + 0.5 * cos(6.2831 * (fres * 1.4 + vSeed + vec3(0.0, 0.33, 0.67)));
  vec3 base = mix(uTint * 0.4, irid, 0.5 * fres + 0.15);
  float glint = smoothstep(0.3, 0.0, length(pc - vec2(-0.35, 0.4)));
  vec3 col = base + vec3(1.0) * glint * 0.9;
  float a = (0.2 + fres * 0.7 + glint) * vAlpha;
  gl_FragColor = vec4(col, a);
}
`

/* ------------------------------------------------------------------ */
/*  Component                                                           */
/* ------------------------------------------------------------------ */

interface CrispShirtHeroProps {
  onCycle?: (cycle: StageCycle) => void
  className?: string
}

/**
 * Hero studio card: a 3D-shaded crisp tailored dress shirt (procedural textures + silk/cotton shader),
 * floating iridescent droplets and a rotating telemetry ring. Switching cycle rotates the ring, shifts
 * the aura, sweeps a light beam across the garment and changes how the fabric moves.
 */
export default function CrispShirtHero({ onCycle, className }: CrispShirtHeroProps) {
  const uid = useId().replace(/:/g, "")
  const wrapRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const canvasHostRef = useRef<HTMLDivElement>(null)
  const [cycle, setCycle] = useState<StageCycle>(STAGE_CYCLES[0])
  const cycleIndex = STAGE_CYCLES.findIndex((c) => c.id === cycle.id)
  const domApi = useRef<(c: StageCycle, index: number) => void>(() => {})
  const glApi = useRef<(c: StageCycle, index: number) => void>(() => {})
  const pointerRef = useRef({ x: 0, y: 0 })

  // DOM motion: cursor tilt + sheen, ring spin, aura pulse
  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      const q = gsap.utils.selector(wrapRef)

      mm.add(MOTION_OK, () => {
        gsap.to(q(".ring-ticks"), { rotation: 360, svgOrigin: "200 200", duration: 70, ease: "none", repeat: -1 })
        gsap.to(q(".ring-arcs"), { rotation: -360, svgOrigin: "200 200", duration: 46, ease: "none", repeat: -1 })
        gsap.to(q(".aura-active"), { scale: 1.08, duration: 3.2, ease: "sine.inOut", yoyo: true, repeat: -1 })

        domApi.current = (c, index) => {
          gsap.to(q(".ring-labels"), { rotation: -index * 120, svgOrigin: "200 200", duration: 1.2, ease: "power3.inOut", overwrite: "auto" })
          q(".aura").forEach((el, i) => {
            gsap.to(el, { opacity: i === index ? 1 : 0, duration: 0.9, ease: "power2.out" })
            el.classList.toggle("aura-active", i === index)
          })
        }

        const frame = frameRef.current
        const wrap = wrapRef.current
        let cleanupPointer: (() => void) | undefined
        if (frame && wrap && window.matchMedia("(hover: hover) and (pointer: fine)").matches) {
          gsap.set(frame, { transformPerspective: 1100, transformOrigin: "50% 50%" })
          const rotY = gsap.quickTo(frame, "rotationY", { duration: 0.7, ease: "power3.out" })
          const rotX = gsap.quickTo(frame, "rotationX", { duration: 0.7, ease: "power3.out" })
          const onMove = (e: PointerEvent) => {
            const r = frame.getBoundingClientRect()
            const nx = gsap.utils.clamp(-1, 1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2))
            const ny = gsap.utils.clamp(-1, 1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2))
            pointerRef.current = { x: nx, y: ny }
            rotY(nx * 14)
            rotX(-ny * 11)
            frame.style.setProperty("--sx", `${((nx + 1) / 2) * 100}%`)
            frame.style.setProperty("--sy", `${((ny + 1) / 2) * 100}%`)
          }
          const onLeave = () => {
            pointerRef.current = { x: 0, y: 0 }
            rotY(0)
            rotX(0)
            frame.style.setProperty("--sx", "50%")
            frame.style.setProperty("--sy", "30%")
          }
          window.addEventListener("pointermove", onMove, { passive: true })
          wrap.addEventListener("pointerleave", onLeave)
          cleanupPointer = () => {
            window.removeEventListener("pointermove", onMove)
            wrap.removeEventListener("pointerleave", onLeave)
          }
        }
        return () => {
          cleanupPointer?.()
          domApi.current = () => {}
        }
      })
      return () => mm.revert()
    },
    { scope: wrapRef }
  )

  // WebGL garment (with a flat 2D fallback for reduced motion / no WebGL)
  useEffect(() => {
    const host = canvasHostRef.current
    if (!host) return

    const albedoCanvas = drawAlbedo()
    const showFallback = () => {
      albedoCanvas.style.cssText = "width:72%;height:auto;margin:6% auto 0;display:block;filter:drop-shadow(0 18px 24px rgba(2,132,199,.35))"
      host.appendChild(albedoCanvas)
    }
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      showFallback()
      return () => albedoCanvas.remove()
    }

    let disposed = false
    let cleanup: (() => void) | undefined

    import("three").then((THREE) => {
      if (disposed) return

      let renderer: InstanceType<typeof THREE.WebGLRenderer>
      try {
        renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "high-performance" })
      } catch {
        showFallback()
        return
      }
      const dpr = Math.min(window.devicePixelRatio, 2)
      renderer.setPixelRatio(dpr)
      renderer.setClearColor(0x000000, 0)
      host.appendChild(renderer.domElement)
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block"

      const scene = new THREE.Scene()
      const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 30)
      camera.position.set(0, 0, 6.6)

      const mkTex = (canvas: HTMLCanvasElement) => {
        const t = new THREE.CanvasTexture(canvas)
        t.colorSpace = THREE.NoColorSpace
        t.minFilter = THREE.LinearFilter
        t.magFilter = THREE.LinearFilter
        t.generateMipmaps = false
        return t
      }
      const albedoTex = mkTex(albedoCanvas)
      albedoTex.colorSpace = THREE.NoColorSpace
      const heightCanvas = drawHeight()
      const heightTex = mkTex(heightCanvas)

      const uniforms = {
        uAlbedo: { value: albedoTex },
        uHeight: { value: heightTex },
        uTexel: { value: new THREE.Vector2(1 / TEX_W, 1 / TEX_H) },
        uTime: { value: 0 },
        uMode: { value: 0 },
        uBurst: { value: 0 },
        uBeam: { value: 0 },
        uPointer: { value: new THREE.Vector2(0, 0) },
        uLight: { value: new THREE.Vector2(0.4, 0.5) },
        uTint: { value: new THREE.Color(...STAGE_CYCLES[0].tint) },
      }
      const geo = new THREE.PlaneGeometry(3.0, 3.75, 170, 212)
      const mat = new THREE.ShaderMaterial({ vertexShader: GARMENT_VERT, fragmentShader: GARMENT_FRAG, uniforms, transparent: true, side: THREE.DoubleSide })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.scale.setScalar(0.8)
      mesh.position.y = 0.1
      scene.add(mesh)

      // Iridescent droplets
      const N = 18
      const dGeo = new THREE.BufferGeometry()
      const seeds = new Float32Array(N)
      const base = new Float32Array(N * 3)
      for (let i = 0; i < N; i++) {
        seeds[i] = (i * 0.61803398875) % 1
        const side = i % 2 === 0 ? -1 : 1
        base[i * 3] = side * (0.7 + Math.random() * 0.9)
        base[i * 3 + 1] = (Math.random() - 0.5) * 2
        base[i * 3 + 2] = Math.random() * 0.6
      }
      dGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 3), 3))
      dGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1))
      dGeo.setAttribute("aBase", new THREE.BufferAttribute(base, 3))
      const dMat = new THREE.ShaderMaterial({
        vertexShader: DROP_VERT,
        fragmentShader: DROP_FRAG,
        uniforms: { uTime: uniforms.uTime, uDpr: { value: dpr }, uTint: uniforms.uTint },
        transparent: true,
        depthWrite: false,
      })
      const drops = new THREE.Points(dGeo, dMat)
      drops.frustumCulled = false
      drops.position.y = 0.1
      scene.add(drops)

      const resize = () => {
        const w = host.clientWidth || 1
        const h = host.clientHeight || 1
        renderer.setSize(w, h, false)
        camera.aspect = w / h
        camera.updateProjectionMatrix()
      }
      resize()
      const ro = new ResizeObserver(resize)
      ro.observe(host)

      glApi.current = (c: StageCycle, index: number) => {
        // DOM side (ring/aura) is handled by the GSAP effect; this drives the garment.
        gsap.to(uniforms.uMode, { value: c.mode, duration: 0.9, ease: "power2.inOut", overwrite: true })
        gsap.to(uniforms.uTint.value, { r: c.tint[0], g: c.tint[1], b: c.tint[2], duration: 0.8, overwrite: true })
        gsap.fromTo(uniforms.uBurst, { value: 1 }, { value: 0, duration: 1.8, ease: "power2.out", overwrite: true })
        gsap.fromTo(uniforms.uBeam, { value: 0 }, { value: 1, duration: 1.4, ease: "power2.inOut", overwrite: true })
        void index
      }

      let startedAt = performance.now()
      const elapsed = () => (performance.now() - startedAt) / 1000
      let raf = 0
      let running = false
      let visible = true
      const tick = () => {
        raf = requestAnimationFrame(tick)
        uniforms.uTime.value = elapsed()
        const { x, y } = pointerRef.current
        uniforms.uPointer.value.lerp(new THREE.Vector2(x * 1.4, y * -1.8), 0.12)
        uniforms.uLight.value.lerp(new THREE.Vector2(x * 1.1 + 0.25, -y * 1.1 + 0.45), 0.1)
        mesh.rotation.y += (x * 0.32 - mesh.rotation.y) * 0.08
        mesh.rotation.x += (y * 0.22 - mesh.rotation.x) * 0.08
        drops.rotation.y = mesh.rotation.y * 0.6
        renderer.render(scene, camera)
      }
      const sync = () => {
        const should = visible && !document.hidden
        if (should && !running) {
          running = true
          startedAt = performance.now() - uniforms.uTime.value * 1000
          raf = requestAnimationFrame(tick)
        } else if (!should && running) {
          running = false
          cancelAnimationFrame(raf)
        }
      }
      const io = new IntersectionObserver(
        ([entry]) => {
          visible = entry.isIntersecting
          sync()
        },
        { threshold: 0 }
      )
      io.observe(host)
      document.addEventListener("visibilitychange", sync)
      sync()

      cleanup = () => {
        running = false
        cancelAnimationFrame(raf)
        io.disconnect()
        ro.disconnect()
        document.removeEventListener("visibilitychange", sync)
        gsap.killTweensOf([uniforms.uMode, uniforms.uBurst, uniforms.uBeam, uniforms.uTint.value])
        glApi.current = () => {}
        geo.dispose()
        dGeo.dispose()
        mat.dispose()
        dMat.dispose()
        albedoTex.dispose()
        heightTex.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    })

    return () => {
      disposed = true
      cleanup?.()
      albedoCanvas.remove()
    }
  }, [])

  function selectCycle(next: StageCycle) {
    const index = STAGE_CYCLES.findIndex((c) => c.id === next.id)
    setCycle(next)
    domApi.current(next, index)
    glApi.current(next, index)
    onCycle?.(next)
  }

  const ringPath = `${uid}-ring`
  const circumferenceTicks = 2 * Math.PI * 190

  return (
    <div ref={wrapRef} className={cn("relative mx-auto w-full max-w-[26rem]", className)}>
      <div
        ref={frameRef}
        style={{ "--sx": "50%", "--sy": "30%" } as React.CSSProperties}
        className="relative aspect-[4/5] w-full overflow-hidden rounded-[2rem] border border-white/15 bg-[radial-gradient(120%_90%_at_50%_0%,#0B2A44_0%,#060B14_70%)] shadow-[0_40px_90px_-20px_rgba(2,132,199,0.45),inset_0_1px_0_rgba(255,255,255,0.18)] [transform-style:preserve-3d]"
      >
        {/* Aura (one layer per cycle, cross-faded) */}
        {[
          "radial-gradient(closest-side, rgba(2,132,199,0.55), rgba(2,132,199,0.12) 60%, transparent)",
          "radial-gradient(closest-side, rgba(125,211,252,0.42), rgba(56,189,248,0.1) 60%, transparent)",
          "radial-gradient(closest-side, rgba(224,247,255,0.6), rgba(125,211,252,0.18) 55%, transparent)",
        ].map((bg, i) => (
          <div
            key={i}
            aria-hidden
            style={{ background: bg, opacity: i === 0 ? 1 : 0 }}
            className={cn("aura pointer-events-none absolute left-1/2 top-[47%] h-[88%] w-[88%] -translate-x-1/2 -translate-y-1/2 rounded-full", i === 0 && "aura-active")}
          />
        ))}

        {/* Fine fabric grid (also what reduced-motion users see behind the garment) */}
        <div aria-hidden className="absolute inset-0 opacity-50 [background:repeating-linear-gradient(0deg,rgba(125,211,252,0.06)_0_1px,transparent_1px_5px),repeating-linear-gradient(90deg,rgba(125,211,252,0.04)_0_1px,transparent_1px_5px)]" />

        {/* Garment canvas */}
        <div ref={canvasHostRef} aria-hidden className="absolute inset-0 z-20" />

        {/* Telemetry ring */}
        <svg viewBox="0 0 400 400" className="pointer-events-none absolute left-1/2 top-[47%] z-30 w-[88%] -translate-x-1/2 -translate-y-1/2 overflow-visible" aria-hidden>
          <defs>
            <path id={ringPath} d="M200 22 a178 178 0 1 1 0 356 a178 178 0 1 1 0 -356" />
            <linearGradient id={`${uid}-rg`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#7DD3FC" stopOpacity="0.9" />
              <stop offset="1" stopColor="#0284C7" stopOpacity="0.2" />
            </linearGradient>
          </defs>
          <circle cx="200" cy="200" r="198" fill="none" stroke="rgba(125,211,252,0.18)" strokeWidth="1" />
          <g className="ring-ticks">
            <circle cx="200" cy="200" r="190" fill="none" stroke="rgba(125,211,252,0.5)" strokeWidth="5" strokeDasharray={`1.4 ${(circumferenceTicks / 120 - 1.4).toFixed(3)}`} />
          </g>
          <g className="ring-arcs">
            <circle cx="200" cy="200" r="166" fill="none" stroke={`url(#${uid}-rg)`} strokeWidth="2.5" strokeLinecap="round" strokeDasharray="120 62" />
          </g>
          <g className="ring-labels">
            <text className="font-mono text-[10.5px] font-semibold tracking-[0.22em]">
              {STAGE_CYCLES.map((c, i) => (
                <textPath
                  key={c.id}
                  href={`#${ringPath}`}
                  startOffset={`${(i * 100) / 3}%`}
                  textAnchor="middle"
                  fill={i === cycleIndex ? "#E0F7FF" : "rgba(186,230,253,0.4)"}
                >
                  {c.ring}
                </textPath>
              ))}
            </text>
          </g>
        </svg>

        {/* Hanging rail + cursor sheen */}
        <div aria-hidden className="absolute left-6 right-6 top-4 z-30 h-1.5 rounded-full bg-gradient-to-r from-white/10 via-white/40 to-white/10" />
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 z-40 mix-blend-screen [background:radial-gradient(circle_at_var(--sx)_var(--sy),rgba(255,255,255,0.22),transparent_42%)]"
        />
        <div aria-hidden className="pointer-events-none absolute inset-0 z-40 rounded-[inherit] ring-1 ring-inset ring-white/10" />

        {/* Parallax labels */}
        <p className="absolute left-5 top-9 z-40 font-mono text-[10px] tracking-[0.28em] text-sky-200/80 [transform:translateZ(40px)]">STUDIO 01 / LIVE CYCLE</p>
        <div className="absolute inset-x-5 bottom-5 z-40 [transform:translateZ(60px)]" role="status" aria-live="polite">
          <p className="text-2xl font-black uppercase tracking-tight text-white sm:text-3xl">{cycle.label}</p>
          <p className="mt-1 flex items-center gap-2 text-xs font-medium text-sky-100/90">
            <span className="inline-block h-2 w-2 rounded-full bg-accent" aria-hidden />
            {cycle.status}
          </p>
        </div>
      </div>

      {/* Cycle switches */}
      <div className="relative z-10 mt-5 flex flex-wrap justify-center gap-2" role="group" aria-label="Choose a garment-care cycle">
        {STAGE_CYCLES.map((c) => {
          const active = c.id === cycle.id
          return (
            <button
              key={c.id}
              type="button"
              aria-pressed={active}
              onClick={() => selectCycle(c)}
              className={cn(
                "cursor-pointer rounded-full border px-4 py-1.5 text-sm font-medium backdrop-blur transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-300",
                active ? "border-sky-300 bg-primary text-white" : "border-white/25 bg-white/10 text-white hover:bg-white/20"
              )}
            >
              {c.label}
            </button>
          )
        })}
      </div>
    </div>
  )
}
