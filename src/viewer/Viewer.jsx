// The 3D canvas. Loaded as its own chunk so the page shell appears before three.js arrives.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { GizmoHelper, GizmoViewcube } from '@react-three/drei'
import { EffectComposer, Outline } from '@react-three/postprocessing'
import { DirectionalLight, PMREMGenerator } from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { lessMotion } from '../lib/settings.js'
import { useMediaQuery } from '../lib/useMediaQuery.js'
import Body from './Body.jsx'
import CameraRig from './CameraRig.jsx'
import DiseaseScene from './DiseaseScene.jsx'
import MotionScene from './MotionScene.jsx'
import LabelRig from './LabelRig.jsx'
import { layerOpacity } from './layers.js'
import { partMeshes } from './models.js'
import { pixelRatioRange } from './quality.js'
import { stage } from './stage.js'
import { useViewer } from './store.js'
import { partTest } from './visibility.js'

const ACCENT = '#5ee6d6'

// The models face +Z, and their left side is on +X: the +X face of the cube is the
// view of the body's left side.
const CUBE_FACES = ['Left', 'Right', 'Top', 'Bottom', 'Front', 'Back']

/**
 * Soft reflections: a small room drawn by code and blurred into a light map, which wet and
 * smooth tissue mirrors.
 */
function Reflections() {
  const gl = useThree((state) => state.gl)
  const map = useMemo(() => {
    const generator = new PMREMGenerator(gl)
    const room = new RoomEnvironment()
    const target = generator.fromScene(room, 0.04)
    room.dispose()
    generator.dispose()
    return target
  }, [gl])
  useEffect(() => () => map.dispose(), [map])

  const attach = useCallback((scene, texture) => {
    scene.environment = texture
    scene.environmentIntensity = 0.3
    return () => {
      scene.environment = null
    }
  }, [])
  return <primitive object={map.texture} attach={attach} />
}

/** A little sky light, a warm key light from the upper left and a cool rim from behind. */
function Lights() {
  const camera = useThree((state) => state.camera)
  const scene = useThree((state) => state.scene)

  useEffect(() => {
    // Attached to the camera, so the body stays lit the same way from every side.
    const key = new DirectionalLight('#fff3e3', 1.95)
    key.position.set(-1.4, 1.6, 0.6)
    key.target.position.set(0, 0, -3)
    const rim = new DirectionalLight('#d3deee', 1.15)
    rim.position.set(2.6, 1.4, -6)
    rim.target.position.set(0, 0, -3)
    camera.add(key, key.target, rim, rim.target)
    scene.add(camera)
    return () => {
      camera.remove(key, key.target, rim, rim.target)
      scene.remove(camera)
    }
  }, [camera, scene])

  return <hemisphereLight args={['#dfe7f0', '#1b222b', 0.45]} />
}

/**
 * Frame-rate guard: lowers the pixel ratio when frames come too slowly and raises it again
 * when there is room. Only back-to-back frames count, since the canvas renders on demand.
 */
function FrameGuard({ min, max, slowFps, fastFps }) {
  const setDpr = useThree((state) => state.setDpr)
  const samples = useRef({ count: 0, time: 0 })
  const dpr = useRef(max)

  useEffect(() => {
    dpr.current = max
    setDpr(max)
  }, [max, setDpr])

  useFrame((_, delta) => {
    if (delta > 0.1) return
    const sample = samples.current
    sample.count += 1
    sample.time += delta
    if (sample.count < 40) return
    const fps = sample.count / sample.time
    sample.count = 0
    sample.time = 0
    let next = dpr.current
    if (fps < slowFps) next = Math.max(min, dpr.current - 0.25)
    else if (fps > fastFps) next = Math.min(max, dpr.current + 0.25)
    if (next !== dpr.current) {
      dpr.current = next
      setDpr(next)
    }
  })

  return null
}

/** Lends the running view to the diagram, which draws its picture with it. */
function StageHandle() {
  const get = useThree((state) => state.get)
  useEffect(() => {
    stage.get = get
    return () => {
      stage.get = null
    }
  }, [get])
  return null
}

function ViewCube({ compact, renderPriority }) {
  const onClick = (event) => {
    event.stopPropagation()
    const { position } = event.eventObject
    const direction = position.lengthSq() > 0 ? position.clone() : event.face.normal.clone()
    useViewer.getState().sendCamera('view', { direction: direction.toArray() })
  }

  return (
    <GizmoHelper
      alignment="top-right"
      margin={compact ? [46, 46] : [64, 64]}
      renderPriority={renderPriority}
    >
      <group scale={compact ? 0.6 : 0.78}>
        <GizmoViewcube
          faces={CUBE_FACES}
          font="600 22px 'Inter Variable', sans-serif"
          color="#283341"
          textColor="#e7edf3"
          strokeColor="#5d6b7a"
          hoverColor={ACCENT}
          opacity={0.96}
          onClick={onClick}
        />
      </group>
    </GizmoHelper>
  )
}

const NO_MESHES = []

/** Thin white outline at 40% on hover, accent outline with one soft pulse on select. */
function Outlines({ active }) {
  const parts = useViewer((state) => state.parts)
  const hoveredId = useViewer((state) => state.hoveredId)
  const selectedIds = useViewer((state) => state.selectedIds)
  const selectedId = useViewer((state) => state.selectedId)
  const layers = useViewer((state) => state.layers)
  const peel = useViewer((state) => state.peel)
  const peelStyle = useViewer((state) => state.peelStyle)
  const side = useViewer((state) => state.side)
  const hidden = useViewer((state) => state.hidden)
  const focus = useViewer((state) => state.focus)
  const invalidate = useThree((state) => state.invalidate)
  const selectedOutline = useRef(null)
  const hoverOutline = useRef(null)
  const pulseStart = useRef(-1)
  const hoverStart = useRef(-1)

  // The outline goes on the meshes that draw a highlighted part (see Body.jsx). The lists
  // keep their identity between renders, so the outline effect is not reset needlessly.
  const [selected, hovered] = useMemo(() => {
    const allowed = partTest({ side, hidden, focus })
    const meshesOf = (id) => {
      const part = parts.get(id)
      if (!part || !allowed(id, part.side)) return NO_MESHES
      if (layerOpacity(layers[part.layer], peel, peelStyle) < 0.002) return NO_MESHES
      return partMeshes(part)
    }
    const chosen = selectedIds.flatMap(meshesOf)
    const pointed = hoveredId && !selectedIds.includes(hoveredId) ? meshesOf(hoveredId) : NO_MESHES
    return [chosen.length ? chosen : NO_MESHES, pointed]
  }, [parts, selectedIds, hoveredId, layers, peel, peelStyle, side, hidden, focus])

  useEffect(() => {
    if (!selectedId) return
    pulseStart.current = lessMotion() ? -1 : performance.now()
    invalidate()
  }, [selectedId, invalidate])

  useEffect(() => {
    hoverStart.current = lessMotion() ? -1 : performance.now()
    invalidate()
  }, [hoveredId, invalidate])

  useFrame(() => {
    const now = performance.now()
    const effect = selectedOutline.current
    if (effect) {
      const elapsed = pulseStart.current < 0 ? 1 : (now - pulseStart.current) / 600
      effect.edgeStrength = elapsed < 1 ? 3 + 5 * Math.sin(Math.PI * elapsed) : 3
      if (elapsed < 1) invalidate()
    }
    // The hover outline fades in over 120 ms.
    const hover = hoverOutline.current
    if (hover) {
      const shown = hoverStart.current < 0 ? 1 : Math.min(1, (now - hoverStart.current) / 120)
      hover.blendMode.opacity.value = 0.4 * shown
      if (shown < 1) invalidate()
    }
  })

  return (
    // The composer costs extra full-screen passes, so it only runs while an outline shows.
    <EffectComposer enabled={active} autoClear={false} multisampling={4}>
      <Outline
        ref={selectedOutline}
        selection={selected}
        selectionLayer={10}
        visibleEdgeColor={ACCENT}
        hiddenEdgeColor="#2b8a80"
        edgeStrength={3}
        xRay
      />
      <Outline
        ref={hoverOutline}
        selection={hovered}
        selectionLayer={11}
        visibleEdgeColor="#ffffff"
        hiddenEdgeColor="#ffffff"
        edgeStrength={2.5}
        xRay={false}
      />
    </EffectComposer>
  )
}

export default function Viewer() {
  const quality = useViewer((state) => state.quality)
  const outlines = useViewer((state) => state.outlines)
  const outlining = useViewer(
    (state) => state.outlines && Boolean(state.selectedIds.length || state.hoveredId),
  )
  const phoneLike = useViewer((state) => state.phoneLike)
  const wide = useMediaQuery('(min-width: 768px)')
  const [minDpr, maxDpr] = pixelRatioRange(quality, window.devicePixelRatio)

  return (
    <Canvas
      frameloop="demand"
      flat
      dpr={maxDpr}
      camera={{ fov: 35, near: 0.01, far: 50, position: [0, 1, 4] }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      raycaster={{ firstHitOnly: true }}
      onPointerMissed={() => useViewer.getState().select(null)}
      onPointerLeave={() => useViewer.getState().hover(null)}
    >
      <Reflections />
      <Lights />
      <Body />
      <DiseaseScene />
      <MotionScene />
      <LabelRig />
      <CameraRig />
      <StageHandle />
      <FrameGuard
        min={minDpr}
        max={maxDpr}
        slowFps={phoneLike ? 28 : 45}
        fastFps={phoneLike ? 50 : 57}
      />
      {outlines && <Outlines active={outlining} />}
      {/* The cube is drawn after the composer when it runs, otherwise it draws the scene. */}
      <ViewCube compact={!wide} renderPriority={outlining ? 2 : 1} />
    </Canvas>
  )
}
