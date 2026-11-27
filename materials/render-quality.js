// Hardware depth avoids gl_FragDepth/MSAA seams on thin architectural surfaces.
// Three.js r180 falls back to ordinary depth if EXT_clip_control is unavailable.
export function createCampusRenderer(THREE, options = {}) {
  return new THREE.WebGLRenderer({ ...options, logarithmicDepthBuffer: false, reversedDepthBuffer: true });
}

// r180 adds bias to the receiver depth. Its comparison direction reverses with EXT_clip_control.
export function configureCampusSun(THREE, renderer, sun) {
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  sun.castShadow = true;
  const resolution = Math.min(4096, renderer.capabilities.maxTextureSize);
  sun.shadow.mapSize.set(resolution, resolution);
  Object.assign(sun.shadow.camera, { left:-280, right:280, top:280, bottom:-280, near:1, far:800 });
  sun.shadow.bias = (renderer.capabilities.reversedDepthBuffer ? 1 : -1) * .00026;
  // The source has two-sided architectural sheets; a normal offset pushes opposite
  // windings in opposite directions. A small receiver-depth offset works for both.
  sun.shadow.normalBias = 0;
}

// Cache geometry bounds once; evaluate visible bounds in camera space when moving.
export function createCampusDepthController(THREE, camera, objects) {
  const entries = objects.map(object => {
    const box = object.userData.worldBounds || new THREE.Box3().setFromObject(object), corners = [];
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y])
      for (const z of [box.min.z, box.max.z]) corners.push(new THREE.Vector3(x, y, z));
    return { object, box, corners };
  });
  const point = new THREE.Vector3(), eye = new THREE.Vector3();
  return function updateDepth() {
    camera.updateMatrixWorld();
    camera.getWorldPosition(eye);
    // For a perspective ray inside the view, depth >= distance * cos(frustum corner).
    // This remains conservative when a large floor box crosses the eye plane;
    // such an off-screen box corner must not force near down to 8 cm campus-wide.
    let viewCos = 1;
    if (camera.isPerspectiveCamera) for (const x of [-1, 1]) for (const y of [-1, 1]) {
      point.set(x, y, .5).applyMatrix4(camera.projectionMatrixInverse);
      viewCos = Math.min(viewCos, Math.abs(point.z) / point.length());
    }
    let nearest = Infinity, farthest = 0;
    for (const { object, box, corners } of entries) {
      let visible = true;
      for (let p = object; p; p = p.parent) if (!p.visible) { visible = false; break; }
      if (!visible) continue;
      let low = Infinity, high = -Infinity;
      for (const corner of corners) {
        const depth = -point.copy(corner).applyMatrix4(camera.matrixWorldInverse).z;
        low = Math.min(low, depth); high = Math.max(high, depth);
      }
      if (high > 0) {
        const radialBound = camera.isPerspectiveCamera ? box.distanceToPoint(eye) * viewCos : 0;
        nearest = Math.min(nearest, Math.max(0, low, radialBound));
        farthest = Math.max(farthest, high);
      }
    }
    const near = Number.isFinite(nearest) ? Math.max(.08, nearest * .75) : .08;
    const far = Math.max(near + 1, farthest * 1.12);
    if (Math.abs(camera.near - near) > .0001 || Math.abs(camera.far - far) > .001) {
      camera.near = near; camera.far = far; camera.updateProjectionMatrix();
    }
  };
}

// Slight supersampling for fine architectural edges, with a 2 MP budget.
export function setCampusResolution(renderer, width, height, deviceRatio = devicePixelRatio) {
  const ratio = Math.min(2, Math.max(1.5, deviceRatio), Math.max(1, Math.sqrt(2000000 / Math.max(1, width * height))));
  renderer.setPixelRatio(ratio);
  renderer.setSize(width, height);
  return ratio;
}
