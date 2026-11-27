function makeMaterials(THREE, renderer, bark, spray, mask) {
  const aniso = Math.min(4, renderer?.capabilities.getMaxAnisotropy() ?? 1);
  for (const map of [bark, spray, mask]) {
    map.anisotropy = aniso;
    map.minFilter = THREE.LinearMipmapLinearFilter;
    map.magFilter = THREE.LinearFilter;
  }
  bark.wrapS = bark.wrapT = THREE.RepeatWrapping;
  bark.colorSpace = spray.colorSpace = THREE.SRGBColorSpace;
  mask.colorSpace = THREE.NoColorSpace;
  const wood = new THREE.MeshStandardMaterial({map: bark, roughness: .92, metalness: 0});
  const foliage = new THREE.MeshStandardMaterial({
    map: spray, alphaMap: mask, alphaTest: .31, transparent: false,
    side: THREE.DoubleSide, roughness: .93, metalness: 0,
    emissive: 0x17230e, emissiveIntensity: .22,
    alphaToCoverage: !!renderer?.getContext().getContextAttributes()?.antialias
  });
  // These normals already describe the canopy volume on both sides of a spray.
  // The standard double-sided sign flip would turn a sunlit crown black from behind.
  foliage.onBeforeCompile = shader => {
    const include = '#include <normal_fragment_begin>';
    shader.fragmentShader = shader.fragmentShader.replace(include,
      include + '\nif (!gl_FrontFacing) normal = -normal;\n');
  };
  foliage.customProgramCacheKey = () => 'canopy-volume-normal-v1';
  wood.name = 'Tree_Bark';
  foliage.name = 'Tree_Leaves';
  return {Tree_Bark: wood, Tree_Leaves: foliage};
}

/** Use on the fully expanded OBJ from OBJLoader + MTLLoader for the same two-sided cutouts. */
export function configureCampusTreeOBJ(THREE, object, renderer) {
  const materials = {};
  object.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [].concat(node.material)) materials[material.name] = material;
  });
  const bark = materials.Tree_Bark, leaves = materials.Tree_Leaves;
  if (!bark?.map || !leaves?.map || !leaves?.alphaMap) {
    throw new Error('Load Vegetation.mtl with MTLLoader before Vegetation.obj.');
  }
  const updated = makeMaterials(THREE, renderer, bark.map, leaves.map, leaves.alphaMap);
  object.traverse(node => {
    if (!node.isMesh) return;
    node.material = Array.isArray(node.material) ? node.material.map(m => updated[m.name] || m)
      : updated[node.material.name] || node.material;
  });
  return object;
}

/** Shared for the urban scene and the mobile/standalone views. Uses only supplied Three. */
export async function createCampusTrees(THREE, assetBase, renderer) {
  const base = new URL(assetBase, document.baseURI);
  if (!base.pathname.endsWith('/')) base.pathname += '/';
  const file = name => new URL(name, base).href;
  const checked = async name => {
    const response = await fetch(file(name));
    if (!response.ok) throw new Error('Vegetation: ' + name + ' (HTTP ' + response.status + ')');
    return response;
  };
  const forest = await (await checked('forest.json')).json();
  const loader = new THREE.TextureLoader();
  const [buffer, bark, spray, mask] = await Promise.all([
    checked(forest.binary).then(response => response.arrayBuffer()),
    loader.loadAsync(file(forest.textures.bark)),
    loader.loadAsync(file(forest.textures.leaves)),
    loader.loadAsync(file(forest.textures.mask))
  ]);
  const materials = makeMaterials(THREE, renderer, bark, spray, mask);
  const group = new THREE.Group();
  group.name = 'Existing_Vegetation';
  group.userData.treeCount = forest.instances.length;
  group.userData.prototypeCount = forest.prototypes.length;
  const dummy = new THREE.Object3D();
  for (const [id, proto] of forest.prototypes.entries()) {
    const rows = forest.instances.filter(row => row[0] === id);
    for (const part of proto.parts) {
      const geometry = new THREE.BufferGeometry();
      const vertices = new Float32Array(buffer, part.vertexOffset, part.vertexCount * 8);
      const data = new THREE.InterleavedBuffer(vertices, 8);
      for (const [name, dimension, offset] of [['position',3,0],['normal',3,3],['uv',2,6]]) {
        geometry.setAttribute(name, new THREE.InterleavedBufferAttribute(data, dimension, offset));
      }
      geometry.setIndex(new THREE.BufferAttribute(new Uint16Array(buffer, part.indexOffset, part.indexCount), 1));
      geometry.computeBoundingBox();
      geometry.computeBoundingSphere();
      const isBark = part.material === 'Tree_Bark';
      const mesh = new THREE.InstancedMesh(geometry, materials[part.material], rows.length);
      mesh.name = proto.name + '_' + part.material;
      mesh.castShadow = true;
      mesh.receiveShadow = isBark;
      for (const [i, row] of rows.entries()) {
        const [, x, y, z, angle, radius, height] = row;
        dummy.position.set(x, y, z);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(radius, height, radius);
        dummy.updateMatrix();
        mesh.setMatrixAt(i, dummy.matrix);
      }
      mesh.instanceMatrix.needsUpdate = true;
      mesh.computeBoundingBox();
      mesh.computeBoundingSphere();
      group.add(mesh);
    }
  }
  return group;
}
