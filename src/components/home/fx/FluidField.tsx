"use client"

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react"
import { gsap } from "@/lib/gsap"

export interface FluidHandle {
  /** Fire a fluid wave + particle burst. x/y are 0-1 within the field (y up). */
  burst: (x: number, y: number, strength?: number) => void
}

const SIM = 512

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

// Wave-equation ripple simulation (adapted from effects-lab / Effect01LiquidCursor).
// R = height, G = previous height.
const SIM_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform vec2 uMouse;
uniform vec2 uPrev;
uniform float uAspect;
uniform float uForce;
uniform vec3 uBurst;
varying vec2 vUv;

float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  return length(pa - ba * h);
}

void main() {
  vec4 s = texture2D(uState, vUv);
  float h = s.r, p = s.g;
  float l = texture2D(uState, vUv - vec2(uTexel.x, 0.0)).r;
  float r = texture2D(uState, vUv + vec2(uTexel.x, 0.0)).r;
  float d = texture2D(uState, vUv - vec2(0.0, uTexel.y)).r;
  float u = texture2D(uState, vUv + vec2(0.0, uTexel.y)).r;

  float next = (2.0 * h - p + 0.46 * (l + r + u + d - 4.0 * h)) * 0.992;

  vec2 asp = vec2(uAspect, 1.0);
  float dist = seg(vUv * asp, uPrev * asp, uMouse * asp);
  float radius = 0.04;
  next += exp(-(dist * dist) / (radius * radius)) * uForce * 0.55;

  // Cycle burst: a wide splat that radiates outward as waves.
  float bd = length((vUv - uBurst.xy) * asp);
  next += uBurst.z * exp(-(bd * bd) / 0.0035);

  gl_FragColor = vec4(clamp(next, -1.0, 1.0), h, 0.0, 1.0);
}
`

// Washland aqua / obsidian water: deep gradient, drifting light, caustics, ripple-lit highlights.
const COMP_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D uState;
uniform vec2 uTexel;
uniform float uTime;
uniform float uAspect;
uniform vec3 uTint;
varying vec2 vUv;

void main() {
  float h = texture2D(uState, vUv).r;
  float hx = texture2D(uState, vUv + vec2(uTexel.x, 0.0)).r - texture2D(uState, vUv - vec2(uTexel.x, 0.0)).r;
  float hy = texture2D(uState, vUv + vec2(0.0, uTexel.y)).r - texture2D(uState, vUv - vec2(0.0, uTexel.y)).r;
  vec2 grad = vec2(hx, hy);

  vec2 uv = vUv + grad * 0.18;
  vec2 p = vec2(uv.x * uAspect, uv.y);
  float t = uTime;

  vec3 deep = vec3(0.027, 0.043, 0.078);
  vec3 mid  = vec3(0.012, 0.20, 0.34);
  float g = smoothstep(-0.1, 1.1, uv.y * 0.7 + uv.x * 0.45);
  vec3 col = mix(deep, mid, g);

  float b1 = exp(-length(p - vec2(uAspect * 0.78 + sin(t * 0.2) * 0.10, 0.55 + cos(t * 0.17) * 0.08)) * 1.6);
  float b2 = exp(-length(p - vec2(uAspect * 0.20, 0.25 + sin(t * 0.13) * 0.10)) * 2.0);
  col += uTint * (b1 * 0.35 + b2 * 0.18);

  float c1 = sin(p.x * 7.0 + t * 0.9 + sin(p.y * 6.0 - t * 0.7) * 1.6);
  float c2 = sin(p.y * 8.0 - t * 0.8 + sin(p.x * 5.0 + t * 0.6) * 1.8);
  float caustic = pow(max(0.0, 1.0 - abs(c1 * c2)), 6.0);
  col += vec3(0.35, 0.80, 1.0) * caustic * 0.10 * (0.5 + g);

  vec3 n = normalize(vec3(-grad * 6.0, 1.0));
  vec3 L = normalize(vec3(-0.4, 0.6, 0.7));
  float spec = pow(max(dot(reflect(-L, n), vec3(0.0, 0.0, 1.0)), 0.0), 30.0);
  col += vec3(0.70, 0.95, 1.0) * spec * 0.9;
  col += uTint * abs(h) * 1.1;
  col += vec3(1.0) * clamp(h, 0.0, 1.0) * 0.15;

  float vig = smoothstep(1.3, 0.3, length(vUv - 0.5) * 1.4);
  col *= mix(0.7, 1.0, vig);
  gl_FragColor = vec4(col, 1.0);
}
`

// Burst particles (adapted from effects-lab / Effect04Particles).
const PART_VERT = /* glsl */ `
attribute float aSeed;
attribute float aAngle;
uniform float uProg;
uniform vec2 uOrigin;
uniform float uAspect;
uniform float uDpr;
varying float vAlpha;
void main() {
  float e = 1.0 - pow(1.0 - uProg, 3.0);
  float r = (0.10 + aSeed * 0.95) * e;
  vec2 d = vec2(cos(aAngle), sin(aAngle)) * r;
  d.x /= uAspect;
  d.y += e * aSeed * 0.28;
  gl_Position = vec4(uOrigin + d, 0.0, 1.0);
  gl_PointSize = (3.0 + aSeed * 7.0) * uDpr * (1.0 - uProg * 0.6);
  vAlpha = pow(1.0 - uProg, 1.4) * (0.45 + aSeed * 0.55);
}
`

const PART_FRAG = /* glsl */ `
precision highp float;
varying float vAlpha;
void main() {
  float d = length(gl_PointCoord - 0.5);
  float glow = 1.0 - smoothstep(0.05, 0.5, d);
  if (glow < 0.02) discard;
  gl_FragColor = vec4(vec3(0.62, 0.92, 1.0) * (0.8 + glow * 0.6), glow * vAlpha);
}
`

/**
 * Full-bleed interactive water: 60fps ripple simulation reacting to cursor + scroll, with
 * cycle bursts (wave + particles). Pauses off-screen / hidden tab, DPR capped at 2, static
 * (renders nothing, CSS fallback shows) for reduced motion or without WebGL.
 */
const FluidField = forwardRef<FluidHandle, { className?: string }>(function FluidField({ className }, ref) {
  const hostRef = useRef<HTMLDivElement>(null)
  const apiRef = useRef<FluidHandle>({ burst: () => {} })

  useImperativeHandle(ref, () => ({ burst: (x, y, s) => apiRef.current.burst(x, y, s) }), [])

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return

    let disposed = false
    let cleanup: (() => void) | undefined

    import("three").then((THREE) => {
      if (disposed) return

      let renderer: InstanceType<typeof THREE.WebGLRenderer>
      try {
        renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" })
      } catch {
        return // no WebGL: CSS fallback background stays
      }
      const dpr = Math.min(window.devicePixelRatio, 2)
      renderer.setPixelRatio(dpr)
      renderer.setClearColor(0x070b14)
      renderer.autoClear = false
      host.appendChild(renderer.domElement)
      renderer.domElement.style.cssText = "width:100%;height:100%;display:block"

      const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
      const quad = new THREE.PlaneGeometry(2, 2)
      const rtOpts = { type: THREE.HalfFloatType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false }
      let read = new THREE.WebGLRenderTarget(SIM, SIM, rtOpts)
      let write = new THREE.WebGLRenderTarget(SIM, SIM, rtOpts)

      const simMat = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: SIM_FRAG,
        uniforms: {
          uState: { value: read.texture },
          uTexel: { value: new THREE.Vector2(1 / SIM, 1 / SIM) },
          uMouse: { value: new THREE.Vector2(0.5, 0.5) },
          uPrev: { value: new THREE.Vector2(0.5, 0.5) },
          uAspect: { value: 1 },
          uForce: { value: 0 },
          uBurst: { value: new THREE.Vector3(0.5, 0.5, 0) },
        },
        depthTest: false,
        depthWrite: false,
      })
      const compMat = new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: COMP_FRAG,
        uniforms: {
          uState: { value: read.texture },
          uTexel: { value: new THREE.Vector2(1 / SIM, 1 / SIM) },
          uTime: { value: 0 },
          uAspect: { value: 1 },
          uTint: { value: new THREE.Color(0.008, 0.518, 0.78) },
        },
        depthTest: false,
        depthWrite: false,
      })
      const simScene = new THREE.Scene()
      simScene.add(new THREE.Mesh(quad, simMat))
      const compScene = new THREE.Scene()
      compScene.add(new THREE.Mesh(quad, compMat))

      // Burst particles
      const COUNT = 420
      const pGeo = new THREE.BufferGeometry()
      const seeds = new Float32Array(COUNT)
      const angles = new Float32Array(COUNT)
      for (let i = 0; i < COUNT; i++) {
        seeds[i] = (i * 0.61803398875) % 1
        angles[i] = Math.random() * Math.PI * 2
      }
      pGeo.setAttribute("position", new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3))
      pGeo.setAttribute("aSeed", new THREE.BufferAttribute(seeds, 1))
      pGeo.setAttribute("aAngle", new THREE.BufferAttribute(angles, 1))
      const pMat = new THREE.ShaderMaterial({
        vertexShader: PART_VERT,
        fragmentShader: PART_FRAG,
        uniforms: {
          uProg: { value: 1 },
          uOrigin: { value: new THREE.Vector2(0, 0) },
          uAspect: { value: 1 },
          uDpr: { value: dpr },
        },
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      const points = new THREE.Points(pGeo, pMat)
      points.frustumCulled = false
      const pScene = new THREE.Scene()
      pScene.add(points)

      const resize = () => {
        const w = host.clientWidth || 1
        const h = host.clientHeight || 1
        renderer.setSize(w, h, false)
        simMat.uniforms.uAspect.value = w / h
        compMat.uniforms.uAspect.value = w / h
        pMat.uniforms.uAspect.value = w / h
      }
      resize()
      const ro = new ResizeObserver(resize)
      ro.observe(host)

      // Pointer + scroll input
      const mouse = new THREE.Vector2(0.5, 0.5)
      const prev = new THREE.Vector2(0.5, 0.5)
      let lastPointer = -Infinity
      const burstState = { x: 0.5, y: 0.5, s: 0 }
      let scrollKick = 0
      let lastScroll = window.scrollY

      const onMove = (e: PointerEvent) => {
        const r = host.getBoundingClientRect()
        const nx = (e.clientX - r.left) / r.width
        const ny = 1 - (e.clientY - r.top) / r.height
        if (nx < -0.05 || nx > 1.05 || ny < -0.05 || ny > 1.05) return
        lastPointer = performance.now()
        mouse.set(nx, ny)
      }
      const onScroll = () => {
        const dy = Math.abs(window.scrollY - lastScroll)
        lastScroll = window.scrollY
        scrollKick = Math.min(1, scrollKick + dy / 70)
      }
      window.addEventListener("pointermove", onMove, { passive: true })
      window.addEventListener("scroll", onScroll, { passive: true })

      apiRef.current.burst = (x, y, strength = 1) => {
        burstState.x = x
        burstState.y = y
        burstState.s = 0.9 * strength
        pMat.uniforms.uOrigin.value.set(x * 2 - 1, y * 2 - 1)
        gsap.fromTo(pMat.uniforms.uProg, { value: 0 }, { value: 1, duration: 1.8, ease: "power1.out", overwrite: true })
        gsap.to(compMat.uniforms.uTint.value, { r: 0.2, g: 0.78, b: 0.95, duration: 0.25, yoyo: true, repeat: 1, ease: "power1.out", overwrite: "auto" })
      }

      // Run loop, only while visible
      let startedAt = performance.now()
      const elapsed = () => (performance.now() - startedAt) / 1000
      let raf = 0
      let running = false
      let visible = true

      const tick = () => {
        raf = requestAnimationFrame(tick)
        const t = elapsed()

        const idle = performance.now() - lastPointer > 2500
        if (idle) {
          mouse.set(0.5 + Math.sin(t * 0.9) * 0.3, 0.5 + Math.sin(t * 1.3 + 1) * 0.22)
        }
        scrollKick *= 0.92

        const speed = mouse.distanceTo(prev)
        simMat.uniforms.uPrev.value.copy(prev)
        simMat.uniforms.uMouse.value.copy(mouse)
        simMat.uniforms.uForce.value = Math.min(speed * 45 + scrollKick * 0.6, 1) * (idle ? 0.5 : 1)
        prev.copy(mouse)

        simMat.uniforms.uBurst.value.set(burstState.x, burstState.y, burstState.s)
        burstState.s *= 0.55

        simMat.uniforms.uState.value = read.texture
        renderer.setRenderTarget(write)
        renderer.render(simScene, cam)
        ;[read, write] = [write, read]

        compMat.uniforms.uState.value = read.texture
        compMat.uniforms.uTime.value = t
        renderer.setRenderTarget(null)
        renderer.render(compScene, cam)
        if (pMat.uniforms.uProg.value < 1) renderer.render(pScene, cam)
      }
      const sync = () => {
        const should = visible && !document.hidden
        if (should && !running) {
          running = true
          startedAt = performance.now()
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
        window.removeEventListener("pointermove", onMove)
        window.removeEventListener("scroll", onScroll)
        gsap.killTweensOf([pMat.uniforms.uProg, compMat.uniforms.uTint.value])
        apiRef.current.burst = () => {}
        read.dispose()
        write.dispose()
        quad.dispose()
        pGeo.dispose()
        simMat.dispose()
        compMat.dispose()
        pMat.dispose()
        renderer.dispose()
        renderer.forceContextLoss()
        renderer.domElement.remove()
      }
    })

    return () => {
      disposed = true
      cleanup?.()
    }
  }, [])

  return <div ref={hostRef} aria-hidden className={className} />
})

export default FluidField
