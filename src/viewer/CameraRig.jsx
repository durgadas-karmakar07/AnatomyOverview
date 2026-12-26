// Camera styles. Orbit: free rotation around the target (the selection once a part is picked).
// Capsule: the camera stays level and moves up and down the body's long axis like a lift.
import { useCallback, useEffect, useMemo, useRef } from 'react'
import { useThree } from '@react-three/fiber'
import { CameraControls, CameraControlsImpl } from '@react-three/drei'
import { Box3, MathUtils, Sphere, Vector3 } from 'three'
import { lessMotion } from '../lib/settings.js'
import { isLoading, useViewer } from './store.js'

const { ACTION } = CameraControlsImpl
const LEVEL = Math.PI / 2
const FIT_MARGIN = 1.1

/** The angle equal to `target` (mod 2π) closest to `current`, so the camera takes the short way. */
function nearestAngle(current, target) {
  const turn = Math.PI * 2
  return target + Math.round((current - target) / turn) * turn
}

function partsBox(parts) {
  const box = new Box3()
  for (const part of parts) for (const mesh of part.meshes) box.expandByObject(mesh)
  return box
}

const partsSphere = (parts) => partsBox(parts).getBoundingSphere(new Sphere())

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

/** What the controls floating over the canvas take of its height, in pixels: [above, below]. */
const COVERED = { wide: [49, 101], phone: [99, 151] }

/**
 * Front view of a box: the whole body, or the parts an activity is about. It is fitted into what
 * the controls over the canvas leave free (less on phones, where the toolbar and peel slider sit
 * at the bottom). `turn` looks from another side, in degrees; `lift` and `aside` are the shares
 * of the view that a card covers from below and from the right.
 */
function frontView(controls, box, smooth, canvas, { turn = 0, lift = 0, aside = 0 } = {}) {
  const center = box.getCenter(new Vector3())
  const size = box.getSize(new Vector3())
  const angle = MathUtils.degToRad(turn)
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)]
  const width = Math.abs(size.x * cos) + Math.abs(size.z * sin)
  // The phone layout depends on the window width; from 768 px the icon rail takes 64 px of it.
  const wide = window.matchMedia('(min-width: 768px)').matches
  const [above, controlsBelow] = wide ? COVERED.wide : COVERED.phone
  const below = Math.max(controlsBelow, lift * canvas.clientHeight)
  const tall = Math.max(canvas.clientHeight - above - below, 1)
  const broad = canvas.clientWidth * (1 - aside)
  const margin = canvas.clientHeight / tall
  const distance = controls.getDistanceToFitBox(
    width / (1 - aside),
    size.y * margin,
    size.z * margin,
  )
  // The world size of one pixel at this distance: the middle of the box goes to the middle of
  // what is free.
  const perPixel = Math.max(size.y / tall, width / broad)
  const right = ((canvas.clientWidth - broad) / 2) * perPixel
  const x = center.x + right * cos
  const y = center.y - ((below - above) / 2) * perPixel
  const z = center.z - right * sin
  controls.setFocalOffset(0, 0, 0, smooth)
  controls.setLookAt(x + distance * sin, y, z + distance * cos, x, y, z, smooth)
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
  const shownBody = useViewer((state) => state.shownBody)
  const framed = useRef(false)
  const handled = useRef(0)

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
  // Without it (a body can be opened with other layers) everything that is loaded does.
  const box = useMemo(() => {
    if (models.skeletal) return models.skeletal.box
    const boxes = Object.values(models).map((model) => model.box)
    return boxes.length ? boxes.reduce((all, each) => all.union(each), new Box3()) : null
  }, [models])

  // The opening view. Without the skeleton the body is only as tall as the models that are
  // there, so it is framed again as they arrive, until all are there or the camera is moved.
  useEffect(() => {
    if (!box || framed.current || !ref.current) return
    const state = useViewer.getState()
    // A link may bring its own camera; otherwise the whole body is framed from the front.
    const linked = state.takePendingCamera()
    framed.current = Boolean(linked || state.models.skeletal) || !isLoading(state)
    if (linked) applyCamera(ref.current, linked, false)
    else frontView(ref.current, box, false, gl.domElement)
    saveView()
    invalidate()
  }, [box, gl, invalidate, saveView])

  useEffect(() => {
    const controls = ref.current
    if (!controls) return
    if (mode === 'capsule' && box) applyCapsuleStyle(controls, box, !lessMotion())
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

  // Orbit: once a part is selected, the camera turns around it without jumping. The same part
  // of the other body has its own place.
  useEffect(() => {
    const controls = ref.current
    const part = selectedId ? useViewer.getState().parts.get(selectedId) : null
    if (mode !== 'orbit' || !controls || !part) return
    const { center } = partsSphere([part])
    controls.setOrbitPoint(center.x, center.y, center.z)
  }, [selectedId, mode, shownBody])

  useEffect(() => {
    const controls = ref.current
    // Each request moves the camera once, not again when the models change.
    if (!command || !controls || !box || handled.current === command.count) return
    handled.current = command.count
    framed.current = true
    const smooth = !lessMotion()
    const { cameraMode, parts, setCameraMode } = useViewer.getState()

    if (command.type === 'reset') {
      frontView(controls, box, smooth, gl.domElement, { turn: command.turn })
    } else if (command.type === 'frame') {
      const framed = command.ids.map((id) => parts.get(id)).filter(Boolean)
      frontView(controls, framed.length ? partsBox(framed) : box, smooth, gl.domElement, command)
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
      const near = controls.getDistanceToFitSphere(sphere.radius) * (command.margin ?? FIT_MARGIN)
      const fit = Math.max(near, command.least ?? 0)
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
        // `lift` is the share of the view that something covers from below.
        // `aside` is the share something covers from the right.
        const halfHeight = fit * Math.tan(MathUtils.degToRad(camera.fov) / 2)
        const turns = command.turn !== undefined
        const azimuth = turns
          ? nearestAngle(controls.azimuthAngle, MathUtils.degToRad(command.turn))
          : controls.azimuthAngle
        const right = (command.aside ?? 0) * halfHeight * camera.aspect
        controls.moveTo(
          sphere.center.x + right * Math.cos(azimuth),
          sphere.center.y - (command.lift ?? 0) * halfHeight,
          sphere.center.z - right * Math.sin(azimuth),
          smooth,
        )
        controls.dollyTo(fit, smooth)
        if (turns) controls.rotateTo(azimuth, LEVEL - 0.1, smooth)
      }
    }
    // Instant moves (reduced motion) never come to rest, so they are saved right away.
    if (!smooth) saveView()
    invalidate()
  }, [command, box, camera, gl, invalidate, saveView])

  return (
    <CameraControls
      ref={ref}
      onControlStart={() => {
        framed.current = true
      }}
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
