/** 0 low, 1 medium, 2 high. "static" means no 3D at all. */
export type Tier = 0 | 1 | 2;
export type Mode = Tier | 'static';

interface Hints { deviceMemory?: number; connection?: { saveData?: boolean; effectiveType?: string } }

export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * A starting point from what the device reports about itself. The engine then measures real frame times and lowers
 * the quality if needed, so a wrong guess corrects itself. Screen size alone never decides.
 */
export function detectMode(): Mode {
  const forced = new URLSearchParams(window.location.search).get('venue');
  if (forced === 'static') return 'static';
  if (reducedMotion()) return 'static';
  const nav = navigator as Navigator & Hints;
  if (nav.connection?.saveData || /(^|-)2g$/.test(nav.connection?.effectiveType ?? '')) return 'static';
  if (nav.deviceMemory !== undefined && nav.deviceMemory <= 1) return 'static';

  let gpu = '';
  let maxTexture = 0;
  try {
    const gl = document.createElement('canvas').getContext('webgl2', { failIfMajorPerformanceCaveat: false });
    if (!gl) return 'static';
    maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE);
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    gpu = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).toLowerCase();
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  } catch {
    return 'static';
  }
  if (forced === 'low') return 0;
  if (forced === 'medium') return 1;
  if (forced === 'high') return 2;
  // Software rendering would take the processor away from the rest of the page.
  if (/swiftshader|llvmpipe|softpipe|basic render|software/.test(gpu)) return 'static';
  if (maxTexture < 4096) return 0;

  const cores = navigator.hardwareConcurrency || 4;
  const memory = nav.deviceMemory ?? 8; // Safari and Firefox do not report it
  if (cores <= 2 || memory <= 2 || nav.connection?.effectiveType === '3g') return 0;
  const strongGpu = /nvidia|geforce|rtx|radeon (rx|pro)|apple (m\d|gpu)|arc|adreno \(tm\) (7[3-9]|8)|mali-g7[1-9]\d|immortalis/.test(gpu);
  return strongGpu && cores >= 6 && memory >= 6 ? 2 : 1;
}
