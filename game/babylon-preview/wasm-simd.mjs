/**
 * WebAssembly SIMD feature detection for the Havok physics gate.
 *
 * Methodology follows GoogleChromeLabs/wasm-feature-detect (MIT):
 * validate a minimal module that uses fixed-width SIMD opcodes. If
 * WebAssembly.validate rejects the bytes, the runtime cannot execute
 * Havok's SIMD WASM (Babylon docs: iOS < 16.4 and some desktop builds).
 *
 * We deliberately keep a tiny inlined probe (no network, no npm dep) so
 * the production bundle never pulls CDN detectors. The binary matches the
 * public `simd` detector shape: module with a v128-producing instruction.
 *
 * Refs:
 * - https://github.com/GoogleChromeLabs/wasm-feature-detect
 * - https://doc.babylonjs.com/features/featuresDeepDive/physics/havokPlugin/
 * - MDN WebAssembly.validate
 */

/** Minimal WASM binary with i8x16.splat (SIMD opcode fd 0c family). */
const SIMD_MODULE_BYTES = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, // magic
  0x01, 0x00, 0x00, 0x00, // version
  0x01, 0x05, 0x01, 0x60, 0x00, 0x01, 0x7b, // type: () -> v128
  0x03, 0x02, 0x01, 0x00, // function section
  0x0a, 0x16, 0x01, 0x14, 0x00, // code section header
  0xfd, 0x0c, // i8x16.splat (SIMD)
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
  0x0b, // end
]);

export const WASM_SIMD_POLICY = Object.freeze({
  method: 'WebAssembly.validate(SIMD module bytes)',
  reference: 'GoogleChromeLabs/wasm-feature-detect simd detector methodology',
  havokRequirement: 'Havok npm WASM requires fixed-width SIMD',
  iosMinimum: '16.4',
  fallbackWhenMissing: 'deterministic-gameplay-collision',
});

/**
 * Synchronous SIMD support probe. Injectable `wasm` for unit tests.
 * Never sniffs user-agent; never loads network resources.
 */
export function supportsWasmSimd(wasm = globalThis.WebAssembly) {
  try {
    if (typeof wasm?.validate !== 'function') return false;
    return wasm.validate(SIMD_MODULE_BYTES);
  } catch {
    return false;
  }
}

/**
 * Optional compile probe used when validate alone is insufficient on odd
 * hosts (some Windows Chrome builds reported compile-time SIMD failures
 * after validate passed). Safe no-op when compile is missing.
 */
export async function supportsWasmSimdCompile(wasm = globalThis.WebAssembly) {
  if (!supportsWasmSimd(wasm)) return false;
  try {
    if (typeof wasm?.compile !== 'function') return true;
    await wasm.compile(SIMD_MODULE_BYTES);
    return true;
  } catch {
    return false;
  }
}

export function simdProbeBytes() {
  return SIMD_MODULE_BYTES.slice();
}
