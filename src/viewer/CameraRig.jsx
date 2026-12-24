// Camera styles. Orbit: free rotation around the target (the selection once a part is picked).
// Capsule: the camera stays level and moves up and down the body's long axis like a lift.
import { useCallback, useEffect, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Box3, MathUtils, Sphere, Vector3 } from 'three'
import { useViewer } from './store.js'

const { ACTION } = CameraControlsImpl
const LEVEL = Math.PI / 2
const FIT_MARGIN = 1.1
const LOWER_CONTROLS_PX = 26

const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

/** The angle equal to `target` (mod 2π) closest to `current`, so the camera takes the short way. */
function nearestAngle(current, target) {
  const turn = Math.PI * 2
  return target + Math.round((current - target) / turn) * turn
}

function partsSphere(parts) {
  const box = new Box3()
  for (const part of parts) for (const mesh of part.meshes) box.expandByObject(mesh)
  return box.getBoundingSphere(new Sphere())
}

/** Puts the camera where a link says: looking at `target` from the given angles and distance. */
function applyCamera(controls, { target, azimuth, polar, distance }, smooth) {
  const [x, y, z] = target
  const ring = Math.sin(polar) * distance
  controls.setFocalOffset(0, 0, 0, smooth)
  controls.setLookAt(
    x + ring * Math.sin(azimuth),
    y + Math.cos(polar) * distance,
    z + ring * Math.cos(azimuth),
    x,
    y,
    z,
    smooth,
  )
}

/** Where the camera looks from and at, for the link. */
function cameraView(controls, camera) {
  const direction = camera.getWorldDirection(new Vector3())
  const target = camera.position.clone().addScaledVector(direction, controls.distance)
  const offset = camera.position.clone().sub(target)
  const distance = offset.length()
  return {
    target: target.toArray(),
    azimuth: Math.atan2(offset.x, offset.z),
    polar: Math.acos(MathUtils.clamp(offset.y / distance, -1, 1)),
    distance,
  }
}

/**
 * Front view of the whole body. The controls floating over the canvas take some of its
 * height (more on phones, where the toolbar and peel slider sit at the bottom), so the body is fitted
 * into what is left, a little above the middle since the toolbar is at the bottom.
 */
function frontView(controls, box, smooth, canvas) {
  const center = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  // The phone layout depends on the window width; from 768 px the icon rail takes 64 px of it.
  const covered = window.matchMedia('(min-width: 768px)').matches ? 150 : 250
  const margin = canvas.clientHeight / Math.max(canvas.clientHeight - covered, 1)
  const distance = controls.getDistanceToFitBox(size.x, size.y, size.z) * margin
  // World height of one pixel at the body's distance; the view is moved down by half of what
  // the bottom controls take beyond the top ones.
  const perPixel = size.y / Math.max(canvas.clientHeight - covered, 1)
  const y = center.y - LOWER_CONTROLS_PX * perPixel
  controls.setFocalOffset(0, 0, 0, smooth)
  controls.setLookAt(center.x, y, center.z + distance, center.x, y, center.z, smooth)
}

function applyOrbitStyle(controls) {
  controls.mouseButtons.left = ACTION.ROTATE
  controls.mouseButtons.right = ACTION.TRUCK
  controls.touches.one = ACTION.TOUCH_ROTATE
  controls.touches.two = ACTION.TOUCH_DOLLY_TRUCK
  controls.touches.three = ACTION.TOUCH_TRUCK
  controls.dollyToCursor = true
  controls.minPolarAngle = 0
  controls.maxPolarAngle = Math.PI
  controls.setBoundary()
}

function applyCapsuleStyle(controls, box, smooth) {
  const center = box.getCenter(new Vector3())
  controls.mouseButtons.left = ACTION.ROTATE
  controls.mouseButtons.right = ACTION.NONE
  controls.touches.one = ACTION.TOUCH_ROTATE
  controls.touches.two = ACTION.TOUCH_DOLLY
  controls.touches.three = ACTION.NONE
  controls.dollyToCursor = false
  controls.minPolarAngle = LEVEL
  controls.maxPolarAngle = LEVEL
  controls.setFocalOffset(0, 0, 0, smooth)
  // The target can only slide along the body's vertical axis, from the feet to the head.
  controls.setBoundary(
    new Box3(
      new Vector3(center.x, box.min.y, center.z),
      new Vector3(center.x, box.max.y, center.z),
    ),
  )
  controls.rotatePolarTo(LEVEL, smooth)
}

export default function CameraRig() {
  const ref = useRef(null)
  const camera = useThree((state) => state.camera)
  const gl = useThree((state) => state.gl)
  const invalidate = useThree((state) => state.invalidate)
  const models = useViewer((state) => state.models)
  const mode = useViewer((state) => state.cameraMode)
  const command = useViewer((state) => state.command)
  const selectedId = useViewer((state) => state.selectedId)
  const framed = useRef(false)

  // Saves where the camera ends up, for the link. After an instant move the controls are
  // updated first, so the move is saved where it lands; at rest they already are.
  const saveView = useCallback(
    (applyMove = true) => {
      const controls = ref.current
      if (!controls) return
      if (applyMove) controls.update(0)
      useViewer.getState().setCameraView(cameraView(controls, camera))
    },
    [camera],
  )

  // The skeleton spans the whole body, so its bounds set the framing and the capsule axis.
  const bodyModel = models.skeletal ?? Object.values(models)[0]
  const box = bodyModel?.box ?? null

  useEffect(() => {
    if (!box || framed.current || !ref.current) return
    framed.current = true
    // A link may bring its own camera; otherwise the whole body is framed from the front.
    const linked = useViewer.getState().takePendingCamera()
    if (linked) applyCamera(ref.current, linked, false)
    else frontView(ref.current, box, false, gl.domElement)
    saveView()
    invalidate()
  }, [box, gl, invalidate, saveView])

  useEffect(() => {
    const controls = ref.current
    if (!controls) return
    if (mode === 'capsule' && box) applyCapsuleStyle(controls, box, !prefersReducedMotion())
    else applyOrbitStyle(controls)
    invalidate()
  }, [mode, box, invalidate])

  // Capsule: a vertical drag moves the camera along the body; the horizontal part turns it.
  useEffect(() => {
    if (mode !== 'capsule') return
    const element = gl.domElement
    const pointers = new Map()
    const onDown = (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return
      pointers.set(event.pointerId, event.clientY)
    }
    const onMove = (event) => {
      if (!pointers.has(event.pointerId)) return
      const lastY = pointers.get(event.pointerId)
      pointers.set(event.pointerId, event.clientY)
      const controls = ref.current
      if (pointers.size !== 1 || !controls) return
      const halfHeight = controls.distance * Math.tan(MathUtils.degToRad(camera.fov) / 2)
      controls.elevate(((event.clientY - lastY) * 2 * halfHeight) / element.clientHeight, false)
      invalidate()
    }
    const onUp = (event) => pointers.delete(event.pointerId)
    element.addEventListener('pointerdown', onDown)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      element.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [mode, gl, camera, invalidate])

  // Orbit: once a part is selected, the camera turns around it without jumping.
  useEffect(() => {
    const controls = ref.current
    const part = selectedId ? useViewer.getState().parts.get(selectedId) : null
    if (mode !== 'orbit' || !controls || !part) return
    const { center } = partsSphere([part])
    controls.setOrbitPoint(center.x, center.y, center.z)
  }, [selectedId, mode])

  useEffect(() => {
    const controls = ref.current
    if (!command || !controls || !box) return
    const smooth = !prefersReducedMotion()
    const { cameraMode, parts, setCameraMode } = useViewer.getState()

    if (command.type === 'reset') {
      frontView(controls, box, smooth, gl.domElement)
    } else if (command.type === 'restore') {
      const linked = useViewer.getState().takePendingCamera()
      if (linked) applyCamera(controls, linked, smooth)
    } else if (command.type === 'zoom') {
      controls.dollyTo(controls.distance * command.factor, smooth)
    } else if (command.type === 'view') {
      const direction = new Vector3(...command.direction).normalize()
      const polar = Math.acos(MathUtils.clamp(direction.y, -1, 1))
      // Top and bottom views need free rotation, so they switch the capsule to orbit.
      if (cameraMode === 'capsule' && Math.abs(polar - LEVEL) > 0.3) {
        applyOrbitStyle(controls)
        setCameraMode('orbit')
      }
      const azimuth = nearestAngle(controls.azimuthAngle, Math.atan2(direction.x, direction.z))
      controls.rotateTo(azimuth, polar, smooth)
    } else if (command.type === 'fly') {
      const flown = command.ids.map((id) => parts.get(id)).filter(Boolean)
      if (!flown.length) return
      const sphere = partsSphere(flown)
      const fit = controls.getDistanceToFitSphere(sphere.radius) * FIT_MARGIN
      if (cameraMode === 'capsule') {
        // Stay on the body's axis: rise to the part's height and turn to face its side.
        const center = box.getCenter(new Vector3())
        const dx = sphere.center.x - center.x
        const dz = sphere.center.z - center.z
        const offAxis = Math.hypot(dx, dz)
        if (offAxis > 0.04) {
          controls.rotateAzimuthTo(nearestAngle(controls.azimuthAngle, Math.atan2(dx, dz)), smooth)
        }
        controls.moveTo(center.x, sphere.center.y, center.z, smooth)
        controls.dollyTo(offAxis + fit, smooth)
      } else {
        controls.setFocalOffset(0, 0, 0, smooth)
        controls.moveTo(sphere.center.x, sphere.center.y, sphere.center.z, smooth)
        controls.dollyTo(fit, smooth)
      }
    }
    // Instant moves (reduced motion) never come to rest, so they are saved right away.
    if (!smooth) saveView()
    invalidate()
  }, [command, box, gl, invalidate, saveView])

  return (
    <CameraControls
      ref={ref}
      onRest={() => {
        if (framed.current) saveView(false)
      }}
      smoothTime={0.2}
      draggingSmoothTime={0.06}
      minDistance={0.03}
      maxDistance={8}
    />
  )
}
