"use client"

import { OrbitControls } from "@react-three/drei"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"
import type { RowResult } from "../src/evaluate"
import { pieceExtent } from "../src/profile"
import { flatChainPaths, flatStitchPlacements, roundOneIsOpen, roundStitchPlacements, roundYarnPaths, stitchSpacing } from "../src/stitchPlacements"
import type { StitchPlacement, Vec3 } from "../src/stitchPlacements"
import type { Construction } from "../src/types"
import { YARN_RADIUS_FRACTION } from "../src/yarnPath"

const MAX_INSTANCES = 3000
const STITCH_COLOR = "#d98b5f"
// A flat piece's chains lie along x with their V's spreading in y, so
// their front faces +z, toward the default camera.
const CHAIN_FRONT: Vec3 = { x: 0, y: 0, z: 1 }
// A round piece's magic ring and round 1 lie flat with their right side up.
const RING_FRONT: Vec3 = { x: 0, y: 1, z: 0 }

// How far the loop's hole-axis leans from pointing straight outward
// toward pointing straight up, giving each stitch a diagonal, "crossing
// over itself" look rather than lying flat or standing bolt upright.
const TILT_RADIANS = (55 * Math.PI) / 180
// A real stitch's visible top is an open V of two strands, not a closed
// ring, so the loop is built as a partial arc rather than a full torus.
// Leaving roughly a third of the circle open is what reads as a V instead
// of an O.
const ARC_RADIANS = Math.PI * 1.45
// Three.js sweeps a torus's arc starting from its local +X axis, so the
// midpoint of the swept material sits at ARC_RADIANS / 2, not pointing
// up. This spins it so that midpoint, the visible "top" of the V, faces
// local +Y instead, with the open gap facing down toward the post.
const ARC_SPIN_RADIANS = Math.PI / 2 - ARC_RADIANS / 2

function loopMatrix(p: StitchPlacement): THREE.Matrix4 {
  const outward = new THREE.Vector3(p.outward.x, p.outward.y, p.outward.z)
  const along = new THREE.Vector3(p.along.x, p.along.y, p.along.z)
  const up = new THREE.Vector3(p.up.x, p.up.y, p.up.z)

  const holeAxis = outward
    .clone()
    .multiplyScalar(Math.cos(TILT_RADIANS))
    .add(up.clone().multiplyScalar(Math.sin(TILT_RADIANS)))
    .normalize()
  const localY = new THREE.Vector3().crossVectors(holeAxis, along).normalize()
  const localX = new THREE.Vector3().crossVectors(localY, holeAxis).normalize()

  const basis = new THREE.Matrix4().makeBasis(localX, localY, holeAxis)
  const spin = new THREE.Matrix4().makeRotationZ(ARC_SPIN_RADIANS)
  const matrix = basis.multiply(spin)
  matrix.setPosition(p.position.x, p.position.y, p.position.z)
  return matrix
}

// A post connects a stitch down to wherever it was worked into: the row
// below, the magic circle center, or a foundation chain link. Built from
// a unit-height cylinder stretched and rotated to span the two points,
// rather than a separate geometry per segment.
function postMatrix(from: THREE.Vector3, to: THREE.Vector3): THREE.Matrix4 {
  const diff = new THREE.Vector3().subVectors(to, from)
  const length = Math.max(diff.length(), 0.001)
  const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5)
  const direction = diff.clone().normalize()
  const quaternion = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction)
  return new THREE.Matrix4().compose(mid, quaternion, new THREE.Vector3(1, length, 1))
}

function useInstances(count: number, build: (i: number) => THREE.Matrix4, deps: unknown[]) {
  const meshRef = useRef<THREE.InstancedMesh>(null)

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const shown = Math.min(count, MAX_INSTANCES)
    const matrix = new THREE.Matrix4()
    for (let i = 0; i < shown; i++) {
      matrix.copy(build(i))
      mesh.setMatrixAt(i, matrix)
    }
    mesh.count = shown
    mesh.instanceMatrix.needsUpdate = true
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps)

  return meshRef
}

function StitchLoops({ placements }: { placements: StitchPlacement[] }) {
  const spacing = stitchSpacing()
  // Sized to noticeably overlap neighboring stitches both ways, which is
  // what makes the loops nest into a tight, interlocked fabric instead of
  // sitting apart from each other like separate beads.
  const mainRadius = spacing * 0.62
  const tubeRadius = mainRadius * 0.4
  const meshRef = useInstances(placements.length, (i) => loopMatrix(placements[i]), [placements])

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_INSTANCES]} frustumCulled={false}>
      <torusGeometry args={[mainRadius, tubeRadius, 8, 14, ARC_RADIANS]} />
      <meshStandardMaterial color={STITCH_COLOR} roughness={0.85} metalness={0} />
    </instancedMesh>
  )
}

function Posts({ placements }: { placements: StitchPlacement[] }) {
  const spacing = stitchSpacing()
  const radius = spacing * 0.22
  const withPosts = useMemo(() => placements.filter((p) => p.postTo !== null), [placements])
  const meshRef = useInstances(
    withPosts.length,
    (i) => {
      const p = withPosts[i]
      const from = new THREE.Vector3(p.position.x, p.position.y, p.position.z)
      const to = new THREE.Vector3(p.postTo!.x, p.postTo!.y, p.postTo!.z)
      return postMatrix(from, to)
    },
    [withPosts]
  )

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_INSTANCES]} frustumCulled={false}>
      <cylinderGeometry args={[radius, radius, 1, 6]} />
      <meshStandardMaterial color={STITCH_COLOR} roughness={0.85} metalness={0} />
    </instancedMesh>
  )
}

// How much a strand of yarn spreads across the chain's face, and thins
// front to back, when it's pulled snug against the strands around it.
// Real yarn is soft and squashes flat where it presses on itself, which
// is what makes a chain read as one dense braid; perfectly round tubes
// leave a groove between neighboring strands that reads as separate
// ropes instead.
const YARN_SPREAD = 1.45
const YARN_THIN = 0.75

// A tube swept along `curve` with an oval cross-section: wider along the
// chain's face, thinner along `front`. Three.js's TubeGeometry only does
// round ones, and lets its cross-section twist freely along the curve,
// which would turn an oval's wide side every which way.
function yarnTubeGeometry(curve: THREE.Curve<THREE.Vector3>, segments: number, radius: number, front: THREE.Vector3) {
  const radial = 14
  const across = radius * YARN_SPREAD
  const depth = radius * YARN_THIN
  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  let depthAxis = front.clone()

  for (let i = 0; i <= segments; i++) {
    const center = curve.getPointAt(i / segments)
    const tangent = curve.getTangentAt(i / segments)
    // The thin side faces `front`, kept perpendicular to the strand. Where
    // the strand itself points nearly along `front` (a leg passing through
    // a loop front to back), that direction is undefined, so the previous
    // ring's orientation carries on and only eases toward `front` as fast
    // as the strand allows, rather than snapping and kinking the tube.
    const carried = depthAxis.clone().sub(tangent.clone().multiplyScalar(depthAxis.dot(tangent))).normalize()
    const projected = front.clone().sub(tangent.clone().multiplyScalar(front.dot(tangent)))
    const weight = Math.min(1, projected.lengthSq()) * 0.5
    depthAxis = projected.lengthSq() > 1e-8 ? carried.lerp(projected.normalize(), weight).normalize() : carried
    const acrossAxis = new THREE.Vector3().crossVectors(tangent, depthAxis).normalize()

    for (let j = 0; j <= radial; j++) {
      const theta = (j / radial) * Math.PI * 2
      const c = Math.cos(theta)
      const s = Math.sin(theta)
      positions.push(
        center.x + acrossAxis.x * across * c + depthAxis.x * depth * s,
        center.y + acrossAxis.y * across * c + depthAxis.y * depth * s,
        center.z + acrossAxis.z * across * c + depthAxis.z * depth * s
      )
      const n = acrossAxis
        .clone()
        .multiplyScalar(c / across)
        .add(depthAxis.clone().multiplyScalar(s / depth))
        .normalize()
      normals.push(n.x, n.y, n.z)
    }
  }

  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < radial; j++) {
      const a = i * (radial + 1) + j
      const b = a + radial + 1
      indices.push(a, b, a + 1, b, b + 1, a + 1)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute("normal", new THREE.Float32BufferAttribute(normals, 3))
  geometry.setIndex(indices)
  return geometry
}

// One continuous tube swept along the yarn's actual path, rather than a
// row of separate primitives: this is what reads as a single piece of
// yarn pulled through itself instead of beads with seams between them.
// The path already encodes the chain's real topology (each loop's legs
// pass through the loop before it), so the tube only has to follow it.
function YarnStrand({ points, front }: { points: Vec3[]; front: Vec3 }) {
  const spacing = stitchSpacing()
  const radius = YARN_RADIUS_FRACTION * spacing

  const geometry = useMemo(() => {
    if (points.length < 2) return null
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)))
    // Even spacing along the tube needs an arc length table finer than
    // three.js's default of 200 steps, which on a whole piece's strand
    // would bunch the tube's rings in some places and stretch them out
    // in others.
    curve.arcLengthDivisions = points.length * 8
    const segments = points.length * 4
    return yarnTubeGeometry(curve, segments, radius, new THREE.Vector3(front.x, front.y, front.z))
  }, [points, radius, front])

  if (!geometry) return null

  // A swept tube is open at both ends, which shows as a hollow ring where
  // the yarn's loose tails stop. Capping each end with a ball of the same
  // size rounds it off like a cut strand of yarn.
  const ends = [points[0], points[points.length - 1]]

  return (
    <>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={STITCH_COLOR} roughness={0.85} metalness={0} />
      </mesh>
      {ends.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, p.z]}>
          <sphereGeometry args={[radius * YARN_SPREAD * 0.9, 12, 8]} />
          <meshStandardMaterial color={STITCH_COLOR} roughness={0.85} metalness={0} />
        </mesh>
      ))}
    </>
  )
}

// Orbit controls recompute the camera's position from their own internal
// spherical state every frame, so setting camera.position directly here
// gets silently overwritten on the very next frame unless the controls'
// own state is updated too. Owning both the camera and the controls ref
// in one place is what makes that possible.
// The extent's `bottom` is how far below the first row the piece reaches
// (a flat piece's chain, a round piece's hanging tails), so a lone chain
// or magic ring is framed in the middle of the view instead of sitting at
// an edge with its tail cut off.
// A round piece is looked down on from higher up, since it starts out
// lying flat (a ring and round 1 seen edge-on would be a thin line).
function CameraRig({ extent, fromAbove }: { extent: { across: number; height: number; bottom: number }; fromAbove: boolean }) {
  const { camera } = useThree()
  const controlsRef = useRef<OrbitControlsImpl>(null)

  useEffect(() => {
    const size = Math.max(extent.across, extent.height, 0.5)
    const distance = size * 2.2
    const centerY = extent.bottom + extent.height / 2
    if (fromAbove) camera.position.set(distance * 0.36, centerY + distance * 0.85, distance * 0.36)
    else camera.position.set(distance * 0.8, centerY + size * 0.45, distance * 0.8)
    camera.updateProjectionMatrix()
    const controls = controlsRef.current
    if (controls) {
      controls.target.set(0, centerY, 0)
      controls.update()
    }
  }, [camera, extent.across, extent.height, extent.bottom, fromAbove])

  return <OrbitControls ref={controlsRef} enablePan={false} minDistance={0.3} />
}

// Day is soft window light; night is the desk lamp: one warm key light
// from above the front, with a dim mossy fill so the shadows stay green.
function RoomLights({ night }: { night: boolean }) {
  return night ? (
    <>
      <ambientLight intensity={0.28} color="#b9c9a8" />
      <directionalLight position={[1.5, 5, 3]} intensity={1.6} color="#ffd29a" />
      <directionalLight position={[-3, 1.5, -2]} intensity={0.25} color="#7fa38a" />
    </>
  ) : (
    <>
      <ambientLight intensity={0.7} color="#fffaf0" />
      <directionalLight position={[3, 5, 2]} intensity={0.9} color="#fff6e4" />
      <directionalLight position={[-3, 2, -2]} intensity={0.3} color="#e4eed8" />
    </>
  )
}

export function PiecePreview({
  results,
  construction,
  night = false,
}: {
  results: RowResult[]
  construction: Construction
  night?: boolean
}) {
  const extent = useMemo(
    () => pieceExtent(results, construction, construction === "round" && roundOneIsOpen(results)),
    [results, construction]
  )
  const placements = useMemo(
    () => (construction === "round" ? roundStitchPlacements(results) : flatStitchPlacements(results)),
    [results, construction]
  )
  const chainPaths = useMemo(() => (construction === "flat" ? flatChainPaths(results) : roundYarnPaths(results)), [results, construction])
  const front = construction === "flat" ? CHAIN_FRONT : RING_FRONT

  return (
    <div className="preview-canvas">
      <Canvas camera={{ fov: 45 }}>
        <RoomLights night={night} />
        <StitchLoops placements={placements} />
        <Posts placements={placements} />
        {chainPaths.map((points, i) => (
          <YarnStrand key={i} points={points} front={front} />
        ))}
        <CameraRig extent={extent} fromAbove={construction === "round"} />
      </Canvas>
    </div>
  )
}
