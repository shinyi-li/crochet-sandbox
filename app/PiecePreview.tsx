"use client"

import { OrbitControls } from "@react-three/drei"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"
import type { RowResult } from "../src/evaluate"
import { pieceExtent } from "../src/profile"
import { flatStitchPlacements, foundationChainPath, roundStitchPlacements, stitchSpacing } from "../src/stitchPlacements"
import type { StitchPlacement, Vec3 } from "../src/stitchPlacements"
import type { Construction } from "../src/types"
import { YARN_RADIUS_FRACTION } from "../src/yarnPath"

const MAX_INSTANCES = 3000
const STITCH_COLOR = "#d98b5f"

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
  const up = new THREE.Vector3(0, 1, 0)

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

// One continuous tube swept along the yarn's actual path, rather than a
// row of separate primitives: this is what reads as a single piece of
// yarn pulled through itself instead of beads with seams between them.
// The path already encodes the chain's real topology (each loop's legs
// pass through the loop before it), so the tube only has to follow it.
function YarnStrand({ points }: { points: Vec3[] }) {
  const spacing = stitchSpacing()
  const radius = YARN_RADIUS_FRACTION * spacing

  const geometry = useMemo(() => {
    if (points.length < 2) return null
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, p.y, p.z)))
    return new THREE.TubeGeometry(curve, points.length * 4, radius, 12, false)
  }, [points, radius])

  if (!geometry) return null

  // A swept tube is open at both ends, which shows as a hollow ring where
  // the yarn's loose tails stop. Capping each end with a ball of the same
  // radius rounds it off like a cut strand of yarn.
  const ends = [points[0], points[points.length - 1]]

  return (
    <>
      <mesh geometry={geometry}>
        <meshStandardMaterial color={STITCH_COLOR} roughness={0.85} metalness={0} />
      </mesh>
      {ends.map((p, i) => (
        <mesh key={i} position={[p.x, p.y, p.z]}>
          <sphereGeometry args={[radius, 12, 8]} />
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
function CameraRig({ extent }: { extent: { across: number; height: number } }) {
  const { camera } = useThree()
  const controlsRef = useRef<OrbitControlsImpl>(null)

  useEffect(() => {
    const size = Math.max(extent.across, extent.height, 0.5)
    const distance = size * 2.2
    camera.position.set(distance * 0.8, size * 0.6, distance * 0.8)
    camera.updateProjectionMatrix()
    const controls = controlsRef.current
    if (controls) {
      controls.target.set(0, extent.height / 2, 0)
      controls.update()
    }
  }, [camera, extent.across, extent.height])

  return <OrbitControls ref={controlsRef} enablePan={false} minDistance={0.3} />
}

export function PiecePreview({ results, construction }: { results: RowResult[]; construction: Construction }) {
  const extent = useMemo(() => pieceExtent(results, construction), [results, construction])
  const placements = useMemo(
    () => (construction === "round" ? roundStitchPlacements(results) : flatStitchPlacements(results)),
    [results, construction]
  )
  const chainPath = useMemo(() => (construction === "flat" ? foundationChainPath(results) : []), [results, construction])

  return (
    <div className="preview-canvas">
      <Canvas camera={{ fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 5, 2]} intensity={0.9} />
        <directionalLight position={[-3, 2, -2]} intensity={0.3} />
        <StitchLoops placements={placements} />
        <Posts placements={placements} />
        <YarnStrand points={chainPath} />
        <CameraRig extent={extent} />
      </Canvas>
    </div>
  )
}
