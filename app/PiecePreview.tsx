"use client"

import { OrbitControls } from "@react-three/drei"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useMemo, useRef } from "react"
import * as THREE from "three"
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib"
import type { RowResult } from "../src/evaluate"
import { pieceExtent } from "../src/profile"
import { flatStitchPlacements, roundStitchPlacements, stitchSpacing } from "../src/stitchPlacements"
import type { StitchPlacement } from "../src/stitchPlacements"
import type { Construction } from "../src/types"

const MAX_STITCH_INSTANCES = 3000
// How far the loop's hole-axis leans from pointing straight outward
// toward pointing straight up, giving each stitch a diagonal, "crossing
// over itself" look rather than lying flat or standing bolt upright.
const TILT_RADIANS = (55 * Math.PI) / 180

function placementMatrix(p: StitchPlacement): THREE.Matrix4 {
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

  const matrix = new THREE.Matrix4().makeBasis(localX, localY, holeAxis)
  matrix.setPosition(p.position.x, p.position.y, p.position.z)
  return matrix
}

function StitchLoops({ placements, color }: { placements: StitchPlacement[]; color: string }) {
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const spacing = stitchSpacing()
  const mainRadius = spacing * 0.42
  const tubeRadius = mainRadius * 0.4

  useEffect(() => {
    const mesh = meshRef.current
    if (!mesh) return
    const matrix = new THREE.Matrix4()
    const count = Math.min(placements.length, MAX_STITCH_INSTANCES)
    for (let i = 0; i < count; i++) {
      matrix.copy(placementMatrix(placements[i]))
      mesh.setMatrixAt(i, matrix)
    }
    mesh.count = count
    mesh.instanceMatrix.needsUpdate = true
  }, [placements])

  return (
    <instancedMesh ref={meshRef} args={[undefined, undefined, MAX_STITCH_INSTANCES]} frustumCulled={false}>
      <torusGeometry args={[mainRadius, tubeRadius, 8, 12]} />
      <meshStandardMaterial color={color} roughness={0.85} metalness={0} />
    </instancedMesh>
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

  return (
    <div className="preview-canvas">
      <Canvas camera={{ fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 5, 2]} intensity={0.9} />
        <directionalLight position={[-3, 2, -2]} intensity={0.3} />
        <StitchLoops placements={placements} color="#d98b5f" />
        <CameraRig extent={extent} />
      </Canvas>
    </div>
  )
}
