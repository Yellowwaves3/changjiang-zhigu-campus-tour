// Shared by the exported Three.js viewer and the in-chat preview (Three.js r180).
// Thin coated architectural glass: a modest transmission lobe, without alpha blending.
export const GLASS_STYLE = Object.freeze({
  color: '#7c95a9', transmission: 0.14, roughness: 0.12, ior: 1.5,
  metalness: 0, clearcoat: 0.75, clearcoatRoughness: 0.10, envMapIntensity: 2.2,
  mtlOpacity: 0.90
});
export const A_GLASS_STYLE = Object.freeze({
  ...GLASS_STYLE, color: '#849dae', transmission: 0.24, roughness: 0.105,
  clearcoat: 0.65, envMapIntensity: 1.85, mtlOpacity: 0.84
});

export function createGlassLook(THREE, renderer) {
  // Small, seamless directional sky used only for reflections. No network assets.
  const width = 512, height = 256, pixels = new Uint8Array(width * height * 4);
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let j = 0; j < height; j++) {
    const elevation = Math.PI * ((j + 0.5) / height - 0.5), y = Math.sin(elevation), r = Math.cos(elevation);
    for (let i = 0; i < width; i++) {
      const a = 2 * Math.PI * (i + 0.5) / width, x = r * Math.cos(a), z = r * Math.sin(a);
      const horizon = Math.exp(-Math.abs(y) * 4), sky = smooth(-0.08, 0.04, y);
      const base = [90 + 83 * horizon, 128 + 64 * horizon, 175 + 35 * horizon];
      const ground = [77 + 28 * horizon, 89 + 32 * horizon, 83 + 38 * horizon];
      const noise = Math.sin(6 * x + 2 * z) * Math.sin(9 * z - 3 * y) + 0.42 * Math.sin(17 * x + 9 * z + 4 * y);
      const cloud = smooth(0.15, 1.10, noise) * smooth(0.02, 0.18, y) * (1 - smooth(0.8, 1, y)) * 0.62;
      const glow = Math.pow(Math.max(0, x * -0.49 + y * 0.77 + z * 0.40), 48) * 28;
      const p = (j * width + i) * 4;
      for (let k = 0; k < 3; k++) pixels[p + k] = Math.min(255, Math.round(ground[k] * (1 - sky) + (base[k] * (1 - cloud) + [233, 239, 244][k] * cloud + glow) * sky));
      pixels[p + 3] = 255;
    }
  }
  const sky = new THREE.DataTexture(pixels, width, height, THREE.RGBAFormat);
  sky.colorSpace = THREE.SRGBColorSpace;
  sky.mapping = THREE.EquirectangularReflectionMapping;
  sky.minFilter = sky.magFilter = THREE.LinearFilter;
  sky.needsUpdate = true;
  const pmrem = new THREE.PMREMGenerator(renderer);let target = pmrem.fromEquirectangular(sky);
  pmrem.dispose();const materials=[];
  return {
    environment: target.texture,
    material(options = {}) {
      const name = options.name || 'glass_blue';
      let style = ['A','C'].includes(options.zone) ? A_GLASS_STYLE : GLASS_STYLE;
      if (name === 'a_feature_glass' || name === 'a_lobby_glass') {
        const lobby = name === 'a_lobby_glass';
        style = { ...style, color: lobby ? '#aebfc5' : '#a8bcc9',
          transmission: lobby ? .76 : .81, roughness: lobby ? .105 : .078,
          envMapIntensity: lobby ? 1.24 : 1.42, clearcoat: .54 };
      }
      const material = new THREE.MeshPhysicalMaterial({
        name, color: options.vertexColors || options.map ? 0xffffff : style.color,
        map: options.map || null, vertexColors: !!options.vertexColors,
        roughness: style.roughness, metalness: style.metalness,
        transmission: style.transmission, thickness: 0, ior: style.ior,
        clearcoat: style.clearcoat, clearcoatRoughness: style.clearcoatRoughness,
        envMap: target.texture, envMapIntensity: style.envMapIntensity,
        // Show the outward face of the reoriented panes in the feature bays and foyers.
        // Keep depth writes; opacity=1 is required for the transmission path.
        side: name === 'a_feature_glass' || name === 'a_lobby_glass' ? THREE.FrontSide : THREE.DoubleSide,
        opacity: 1, transparent: false,
        depthWrite: true, depthTest: true, forceSinglePass: true
      });
      material.userData.glassRevision = ['A','C'].includes(options.zone) ? '20261126_'+options.zone+'_facade' : '20261113_glass_refinement';
      materials.push(material);
      return material;
    },
    capture(scene) {
      // One small, static reflection probe at the central crossroads. Reuse it
      // for all panes; no per-frame cube rendering and no duplicate facade layers.
      const background=scene.background,shadows=renderer.shadowMap.enabled;
      const saved=materials.map(m=>({transmission:m.transmission,roughness:m.roughness,envMap:m.envMap}));
      for(const m of materials){m.transmission=0;m.roughness=.6;m.envMap=null;m.needsUpdate=true;}
      scene.background=sky;renderer.shadowMap.enabled=false;
      const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType});
      const camera=new THREE.CubeCamera(.5,1000,cube);camera.position.set(0,14,0);camera.update(renderer,scene);
      const generator=new THREE.PMREMGenerator(renderer),next=generator.fromCubemap(cube.texture);
      for(let i=0;i<materials.length;i++){Object.assign(materials[i],saved[i]);materials[i].envMap=next.texture;materials[i].needsUpdate=true;}
      scene.background=background;renderer.shadowMap.enabled=shadows;
      target.dispose();target=next;cube.dispose();generator.dispose();this.environment=next.texture;
    },
    dispose() { target.dispose();sky.dispose(); }
  };
}
