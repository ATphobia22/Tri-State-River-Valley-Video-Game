/**
 * Coordinated environment controls for the River Valley Babylon production runtime.
 *
 * Single write path for time-of-day, season, weather and quality so lighting,
 * vegetation, fog/exposure and QA state stay consistent. Terrain sculpting,
 * flood overlays, crowd density and traffic AI remain backlog modules that
 * can subscribe to the same `river-valley-environment-change` event.
 */
const SEASONS = Object.freeze(['spring', 'summer', 'autumn', 'winter']);
const WEATHER = Object.freeze(['clear', 'clouds', 'rain', 'fog', 'storm']);
/** v57 weather kinds map onto the coordinator's kinds: cloudy -> clouds,
 * mist -> fog; rain/clear/storm pass through unchanged. */
export const WEATHER_ALIASES = Object.freeze({cloudy: 'clouds', mist: 'fog'});
export function normalizeWeatherKind(kind) {
  return WEATHER_ALIASES[kind] || (WEATHER.includes(kind) ? kind : 'clear');
}

function normalizeHour(value) {
  const hour = Number(value);
  return Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 16;
}

/**
 * @param {object} options
 * @param {import('@babylonjs/core/scene.js').Scene} options.scene
 * @param {{ update:(hour:number)=>unknown, setQuality:(name:string)=>unknown, snapshot?: unknown }} options.lighting
 * @param {{ setSeason?:(season:string)=>boolean, setDensity?:(density:number)=>number, metadata?: object }|null} [options.vegetation]
 * @param {(name:string)=>unknown} [options.applyQuality]
 * @param {object} [options.qa]
 */
export function installEnvironmentCoordinator({
  scene,
  lighting,
  vegetation = null,
  applyQuality = null,
  qa = null,
} = {}) {
  if (!scene || !lighting?.update || !lighting?.setQuality) {
    throw new TypeError('scene and cinematic lighting controller are required');
  }

  let state = Object.freeze({
    hour: 16,
    season: 'summer',
    weather: 'clear',
    quality: 'high',
    fogBias: 1,
    exposureBias: 1,
    vegetationDensity: 1,
  });

  function weatherBias(weather) {
    switch (weather) {
      case 'clouds':
        return { fog: 1.15, exposure: 0.96, density: 1 };
      case 'rain':
        return { fog: 1.45, exposure: 0.9, density: 0.95 };
      case 'fog':
        return { fog: 2.1, exposure: 0.86, density: 0.9 };
      case 'storm':
        return { fog: 1.85, exposure: 0.82, density: 0.85 };
      default:
        return { fog: 1, exposure: 1, density: 1 };
    }
  }

  function publish(detail) {
    if (qa) {
      qa.environmentCoordinator = Object.freeze({ ...detail });
      qa.environment = Object.freeze({
        season: detail.season,
        weather: detail.weather,
        time: detail.hour,
        quality: detail.quality,
      });
    }
    window.dispatchEvent(new CustomEvent('river-valley-environment-change', { detail }));
    return detail;
  }

  function applyLightingAndVegetation() {
    const bias = weatherBias(state.weather);
    const lightingState = lighting.update(state.hour);
    if (vegetation?.setSeason) vegetation.setSeason(state.season);
    if (vegetation?.setDensity) {
      const density = Math.max(0, Math.min(1, state.vegetationDensity * bias.density));
      vegetation.setDensity(density);
    }
    // Weather modulates fog density after the quality profile is applied.
    if (scene.fogMode && scene.fogMode !== 0) {
      const base = Number(lightingState?.fogDensity ?? scene.fogDensity) || scene.fogDensity;
      if (Number.isFinite(base)) scene.fogDensity = base * bias.fog * state.fogBias;
    }
    const image = scene.imageProcessingConfiguration;
    if (image && Number.isFinite(image.exposure)) {
      image.exposure = image.exposure * bias.exposure * state.exposureBias;
    }
    return lightingState;
  }

  function setState(partial = {}) {
    const nextHour = partial.hour !== undefined ? normalizeHour(partial.hour) : state.hour;
    const nextSeason = SEASONS.includes(partial.season) ? partial.season : state.season;
    const nextWeather = WEATHER.includes(partial.weather) ? partial.weather
      : WEATHER_ALIASES[partial.weather] || state.weather;
    const nextQuality = partial.quality || state.quality;
    const nextFogBias = Number.isFinite(partial.fogBias) ? Math.max(0.25, Math.min(3, partial.fogBias)) : state.fogBias;
    const nextExposureBias = Number.isFinite(partial.exposureBias)
      ? Math.max(0.5, Math.min(1.5, partial.exposureBias))
      : state.exposureBias;
    const nextDensity = Number.isFinite(partial.vegetationDensity)
      ? Math.max(0, Math.min(1, partial.vegetationDensity))
      : state.vegetationDensity;

    if (nextQuality !== state.quality) {
      lighting.setQuality(nextQuality);
      if (typeof applyQuality === 'function') applyQuality(nextQuality);
    }

    state = Object.freeze({
      hour: nextHour,
      season: nextSeason,
      weather: nextWeather,
      quality: nextQuality,
      fogBias: nextFogBias,
      exposureBias: nextExposureBias,
      vegetationDensity: nextDensity,
    });

    const lightingState = applyLightingAndVegetation();
    return publish({
      ...state,
      lighting: lightingState,
      vegetation: vegetation?.metadata ?? null,
      coordinated: true,
    });
  }

  const onExternal = (event) => {
    const detail = event?.detail || {};
    // Avoid feedback loops from our own publishes.
    if (detail.coordinated) return;
    setState({
      hour: detail.time ?? detail.hour,
      season: detail.season,
      weather: detail.weather,
    });
  };
  window.addEventListener('river-valley-environment-change', onExternal);

  // Seed from current QA hour if present.
  setState({ hour: qa?.hour ?? 16, season: 'summer', weather: 'clear', quality: qa?.qualityPreset || 'high' });

  return Object.freeze({
    setState,
    get snapshot() {
      return state;
    },
    dispose() {
      window.removeEventListener('river-valley-environment-change', onExternal);
    },
  });
}

export const ENVIRONMENT_SEASONS = SEASONS;
export const ENVIRONMENT_WEATHER = WEATHER;
