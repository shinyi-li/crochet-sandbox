"use client"

import { OrbitControls } from "@react-three/drei"
import { Canvas, useThree } from "@react-three/fiber"
import { useEffect, useMemo } from "react"
import * as THREE from "three"
import type { RowResult } from "../src/evaluate"
import { flatSlabs, latheProfile, pieceExtent } from "../src/profile"
import type { Construction } from "../src/types"

const LATHE_SEGMENTS = 40

function RoundMesh({ results }: { results: RowResult[] }) {
  const geometry = useMemo(() => {
    const points = latheProfile(results).map((p) => new THREE.Vector2(p.x, p.y))
    return new THREE.LatheGeometry(points, LATHE_SEGMENTS)
  }, [results])

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial color="#d98b5f" roughness={0.85} metalness={0} side={THREE.DoubleSide} />
    </mesh>
  )
}

function FlatMesh({ results }: { results: RowResult[] }) {
  const slabs = useMemo(() => flatSlabs(results), [results])

  return (
    <>
      {slabs.map((slab, i) => (
        <mesh key={i} position={[0, slab.centerY, 0]}>
          <boxGeometry args={[slab.width, Math.max(slab.height, 0.001), 0.12]} />
          <meshStandardMaterial color="#d98b5f" roughness={0.85} metalness={0} />
        </mesh>
      ))}
    </>
  )
}

// Keeps the camera at a sensible distance for however big the piece has
// grown, rather than a fixed distance that would swallow a small piece or
// clip through a big one.
function CameraRig({ extent }: { extent: { across: number; height: number } }) {
  const { camera } = useThree()

  useEffect(() => {
    const size = Math.max(extent.across, extent.height, 0.5)
    const distance = size * 2.2
    camera.position.set(distance * 0.8, size * 0.6, distance * 0.8)
    camera.lookAt(0, extent.height / 2, 0)
    camera.updateProjectionMatrix()
  }, [camera, extent.across, extent.height])

  return null
}

export function PiecePreview({ results, construction }: { results: RowResult[]; construction: Construction }) {
  const extent = useMemo(() => pieceExtent(results, construction), [results, construction])

  return (
    <div className="preview-canvas">
      <Canvas camera={{ fov: 45 }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[3, 5, 2]} intensity={0.9} />
        <directionalLight position={[-3, 2, -2]} intensity={0.3} />
        {construction === "round" ? <RoundMesh results={results} /> : <FlatMesh results={results} />}
        <CameraRig extent={extent} />
        <OrbitControls target={[0, extent.height / 2, 0]} enablePan={false} minDistance={0.3} />
      </Canvas>
    </div>
  )
}
