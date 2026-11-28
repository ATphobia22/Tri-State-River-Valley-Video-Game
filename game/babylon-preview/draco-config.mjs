/** Use the Draco decoder shipped by the exact pinned @babylonjs/core dependency.
 * Vite emits these package assets into the preview bundle; no runtime CDN fallback is used.
 */
import {DracoDecoder} from '@babylonjs/core/Meshes/Compression/dracoDecoder.js';
import wasmWrapperUrl from '@babylonjs/core/assets/Draco/draco_wasm_wrapper_gltf.js?url';
import wasmBinaryUrl from '@babylonjs/core/assets/Draco/draco_decoder_gltf.wasm?url';
import fallbackUrl from '@babylonjs/core/assets/Draco/draco_decoder_gltf.js?url';

if (![wasmWrapperUrl,wasmBinaryUrl,fallbackUrl].every(url=>typeof url==='string'&&url.length>0)) {
 throw new Error('Pinned local Babylon Draco decoder assets were not bundled');
}
DracoDecoder.DefaultConfiguration = {
 ...DracoDecoder.DefaultConfiguration,
 wasmUrl:wasmWrapperUrl,
 wasmBinaryUrl,
 fallbackUrl
};
