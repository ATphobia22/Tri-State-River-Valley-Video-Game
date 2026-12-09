/**
 * Self-hosted decoders (Row 12 + Row 15): Draco, meshopt and KTX2/Basis
 * decoders served from the Pages bundle — never a CDN. All decoder
 * files ship inside the pinned npm packages, so Vite bundles them as
 * local assets (?url) under the game's base path:
 *
 *   Draco   @babylonjs/core/assets/Draco/*        (Apache-2.0, Babylon)
 *   meshopt @babylonjs/core/assets/meshopt/*      (Apache-2.0, Babylon)
 *   KTX2    babylonjs-ktx2decoder@9.37.2         (Apache-2.0, Babylon)
 *           + @babylonjs/core/assets/Basis/*      (Basis Universal, BSD)
 *
 * Call configureLocalDecoders() once, before any GLB/KTX2 load. The
 * configuration is idempotent and returns what was set, for qa + tests.
 * Draco OR meshopt per primitive (never both) is enforced by the
 * `npm run assets` pipeline, not here.
 */
import {DracoCompression} from '@babylonjs/core/Meshes/Compression/dracoCompression.js';
import {MeshoptCompression} from '@babylonjs/core/Meshes/Compression/meshoptCompression.js';
import {KhronosTextureContainer2} from '@babylonjs/core/Misc/khronosTextureContainer2.js';
import dracoWasmUrl from '@babylonjs/core/assets/Draco/draco_wasm_wrapper_gltf.js?url';
import dracoWasmBinaryUrl from '@babylonjs/core/assets/Draco/draco_decoder_gltf.wasm?url';
import dracoFallbackUrl from '@babylonjs/core/assets/Draco/draco_decoder_gltf.js?url';
import meshoptDecoderUrl from '@babylonjs/core/assets/meshopt/meshopt_decoder.js?url';
import ktx2DecoderUrl from 'babylonjs-ktx2decoder/babylon.ktx2Decoder.js?url';
import basisTranscoderJsUrl from '@babylonjs/core/assets/Basis/basis_transcoder.js?url';
import basisTranscoderWasmUrl from '@babylonjs/core/assets/Basis/basis_transcoder.wasm?url';

export const DECODER_URLS = Object.freeze({
  dracoWasmUrl, dracoWasmBinaryUrl, dracoFallbackUrl,
  meshoptDecoderUrl, ktx2DecoderUrl,
  basisTranscoderJsUrl, basisTranscoderWasmUrl,
});

let configured = false;

export function configureLocalDecoders() {
  DracoCompression.Configuration = {
    decoder: {wasmUrl: dracoWasmUrl, wasmBinaryUrl: dracoWasmBinaryUrl, fallbackUrl: dracoFallbackUrl},
  };
  MeshoptCompression.Configuration = {decoder: {url: meshoptDecoderUrl}};
  KhronosTextureContainer2.URLConfig.jsDecoderModule = ktx2DecoderUrl;
  KhronosTextureContainer2.URLConfig.jsMSCTranscoder = basisTranscoderJsUrl;
  KhronosTextureContainer2.URLConfig.wasmMSCTranscoder = basisTranscoderWasmUrl;
  configured = true;
  return Object.freeze({
    configured,
    draco: !!(dracoWasmUrl && dracoWasmBinaryUrl),
    meshopt: !!meshoptDecoderUrl,
    ktx2: !!(ktx2DecoderUrl && basisTranscoderWasmUrl),
    cdn: 'none',
  });
}

export function decodersConfigured() { return configured; }
