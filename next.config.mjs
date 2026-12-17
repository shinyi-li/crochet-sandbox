import { fileURLToPath } from "node:url"
import path from "node:path"

const __dirname = path.dirname(fileURLToPath(import.meta.url))

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Pins the workspace root to this project. Without this, Next.js finds an
  // unrelated package-lock.json up in the home directory and infers the
  // wrong root, which is harmless but produces a warning on every start.
  outputFileTracingRoot: __dirname,
}

export default nextConfig
