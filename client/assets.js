import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// The single-file build creates one Blob URL per asset for the page's lifetime.
export const asset = (path) => import.meta.offline ? globalThis.gameAssets[path] : path
export const portrait = (type) => asset(`/art/${type}.webp`)
export const itemArt = (type) => asset(`/art/i${type}.webp`)

export const models = new GLTFLoader()
if (import.meta.offline) models.setMeshoptDecoder(MeshoptDecoder)
