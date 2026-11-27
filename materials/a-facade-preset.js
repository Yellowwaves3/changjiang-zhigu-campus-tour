// A-zone finishes, same deterministic pixels as A/textures/*.png. Three.js r180.
export const A_FACADE_SURFACES = Object.freeze({
  wall_white:{color:[227,229,226],noise:3,roughness:.72,metalness:0,bump:.0012},
  frame_dark:{color:[62,73,83],noise:0,roughness:.32,metalness:.35},
  c_aluminium_satin:{color:[103,115,125],noise:0,roughness:.38,metalness:.44},
  metal_light:{color:[181,191,199],noise:0,roughness:.38,metalness:.45},
  facade_slate:{color:[82,96,109],noise:2,roughness:.61,metalness:.12},
  office_terracotta:{color:[198,82,50],noise:2,roughness:.73,metalness:0},
  a_reveal:{color:[101,110,118],noise:1,roughness:.8,metalness:0},
  a_solar:{color:[139,155,167],noise:0,roughness:.43,metalness:.16,pattern:'solar'},
  a_shutter:{color:[127,137,145],noise:0,roughness:.54,metalness:.24,pattern:'shutter'},
  a_liner:{color:[191,181,163],noise:1,roughness:.82,metalness:0},
  a_oxide:{color:[182,77,55],noise:1,roughness:.84,metalness:.02}
});
export function createAFacadeLook(THREE,renderer){
  const textures={},materials=[];
  function texture(name,bump=false){
    const key=name+(bump?'_bump':'');if(textures[key])return textures[key];
    const spec=A_FACADE_SURFACES[name],size=128,data=new Uint8Array(size*size*4);let seed=170916;
    for(let i=0;i<size*size;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const n=(seed>>>24)/255-.5;
      let shade=n*spec.noise*2;
      const u=(i%size+.5)/size,v=(Math.floor(i/size)+.5)/size;
      if(spec.pattern==='solar'){
        const x=(u*4)%1,y=(v*2)%1;
        const edge=Math.min(x,1-x,y*2,(1-y)*2);
        shade=edge<.028?13:edge<.052?-7:3*(x-.5)+2*Math.cos(v*2*Math.PI);
      }else if(spec.pattern==='shutter'){
        const f=(u*36)%1;
        shade=6*Math.cos(f*2*Math.PI)+(f<.20?-5:0);
      }
      for(let c=0;c<3;c++)data[i*4+c]=Math.round(bump?128+n*34:spec.color[c]+shade);
      data[i*4+3]=255;
    }
    const tex=new THREE.DataTexture(data,size,size);tex.colorSpace=bump?THREE.NoColorSpace:THREE.SRGBColorSpace;
    tex.wrapS=tex.wrapT=THREE.RepeatWrapping;tex.magFilter=THREE.LinearFilter;
    tex.minFilter=THREE.LinearMipmapLinearFilter;tex.generateMipmaps=true;tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());tex.needsUpdate=true;
    return textures[key]=tex;
  }
  return {
    material(name,options={}){
      const spec=A_FACADE_SURFACES[name];
      const material=new THREE.MeshStandardMaterial({name,side:THREE.DoubleSide,
        color:spec?0xffffff:(options.color??0xffffff),map:options.map||(spec?texture(name):null),
        vertexColors:!spec&&!!options.vertexColors,roughness:spec?.roughness??.76,metalness:spec?.metalness??.06,
        bumpMap:spec?.bump?texture(name,true):null,bumpScale:spec?.bump||0,envMapIntensity:.6,
        depthWrite:true,depthTest:true});
      material.userData.architectureRevision='20261116_A_architecture';materials.push(material);return material;
    },
    environment(map){for(const m of materials)if(m.metalness>0){m.envMap=map;m.needsUpdate=true;}}
  };
}
