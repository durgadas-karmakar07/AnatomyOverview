// The slowly turning skeleton on the Home page. Loaded as its own chunk once the page is
// on screen. It downloads the same model file the atlas starts with, so opening the atlas
// afterwards reuses the download.
import { useEffect, useRef, useState } from 'react'
import { Canvas, useFrame, useThree } from '@react-three/fiber'
import { Box3, MathUtils, MeshStandardMaterial, Vector3 } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { MATERIAL_COLOURS } from '../viewer/colours.js'
import { DATA_URL } from '../viewer/data.js'
import { browserEnv, loadQuality, modelVariant } from '../viewer/quality.js'

/** One full turn takes this long. */
const TURN_SECONDS = 48

async function loadSkeleton(signal) {
  const variant = modelVariant(loadQuality(), browserEnv())
  const response = await fetch(`${DATA_URL}models/skeletal-${variant}.glb`, { signal })
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const { scene } = await loader.parseAsync(await response.arrayBuffer(), '')

  const material = new MeshStandardMaterial({
    color: MATERIAL_COLOURS.bone,
    roughness: 0.55,
    metalness: 0,
  })
  scene.traverse((object) => {
    if (object.isMesh) object.material = material
  })
  const box = new Box3().setFromObject(scene)
  scene.position.sub(box.getCenter(new Vector3()))
  return { scene, height: box.getSize(new Vector3()).y }
}

function Skeleton({ model, turning }) {
  const group = useRef(null)
  const camera = useThree((state) => state.camera)

  useEffect(() => {
    // Fits the body's height into the view with a little room above and below.
    const distance = (model.height * 0.56) / Math.tan(MathUtils.degToRad(camera.fov / 2))
    camera.position.set(0, 0, distance)
    camera.lookAt(0, 0, 0)
  }, [camera, model])

  useFrame((_, delta) => {
    if (turning) group.current.rotation.y += (Math.min(delta, 0.1) * Math.PI * 2) / TURN_SECONDS
  })

  return (
    <group ref={group} rotation-y={-0.6}>
      <primitive object={model.scene} />
    </group>
  )
}

export default function HeroBody() {
  const wrapper = useRef(null)
  const [model, setModel] = useState(null)
  const [onScreen, setOnScreen] = useState(true)
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const controller = new AbortController()
    loadSkeleton(controller.signal).then(setModel, () => {
      // The body is decoration here: if it can't load, the page reads well without it.
    })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    // No drawing while the hero is scrolled out of view.
    const observer = new IntersectionObserver(([entry]) => setOnScreen(entry.isIntersecting))
    observer.observe(wrapper.current)
    return () => observer.disconnect()
  }, [])

  const turning = !still && onScreen

  return (
    <div
      ref={wrapper}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 transition-opacity duration-(--duration-slow) ease-standard ${model ? 'opacity-100' : 'opacity-0'}`}
    >
      {model && (
        <Canvas
          frameloop={turning ? 'always' : 'demand'}
          flat
          dpr={[1, 2]}
          camera={{ fov: 30, near: 0.1, far: 20, position: [0, 0, 4] }}
          gl={{ antialias: true, alpha: true, powerPreference: 'low-power' }}
        >
          <hemisphereLight args={['#dfe7f0', '#1b222b', 1.1]} />
          <directionalLight position={[-1.4, 1.6, 2.6]} intensity={2.4} color="#fff3e3" />
          <directionalLight position={[2.6, 1.4, -3]} intensity={1.6} color="#a9c6ff" />
          <Skeleton model={model} turning={turning} />
        </Canvas>
      )}
    </div>
  )
}
