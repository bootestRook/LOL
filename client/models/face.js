import { TextureLoader, SRGBColorSpace, Vector2, Vector4 } from 'three'
import { portrait } from '../assets.js'

// Bind-space eye centre (mesh units x 1000) and half-separation.
// The less foreshortened eye is mirrored from the existing splash art.
// Art stores pupil pixels, roll and pixels per unit. Lip anchors pair
// bind XY with art XY. Each face is calibrated against the rigged GLB.
const faces = [
  {
    eye: [-20, 2183, 110, 36],
    art: [1034, 241, -15, 1.2],
    tilt: 0.045,
    size: [32, 25],
    lip: [-17.5, 2107, 1022, 334],
    scale: 0.96,
    shade: [1, 1, 1],
  },
  {
    eye: [-8, 2166.5, 179, 42],
    art: [991, 234, -24, 1.11],
    tilt: 0.102,
    size: [34, 24],
    lip: [-1.5, 2092.4, 975, 320],
    scale: 0.95,
    shade: [1, 1.14, 1.24],
  },
  {
    eye: [-3, 2201, 251, 45],
    art: [1090.5, 224, -14, 1.18],
    tilt: 0.012,
    size: [37, 24],
    lip: [-1, 2124, 1046, 331],
    scale: 1.03,
    skew: 0.42,
    smirk: 0.13,
    strength: 0.72,
    shade: [1, 1.08, 1.12],
  },
  {
    eye: [-2, 2239, 7, 37],
    art: [970, 213, -12, 1.28],
    tilt: 0.008,
    size: [34, 28],
    lip: [-1.5, 2177, 932, 302],
    scale: 1.04,
    skew: 0.33,
    strength: 0.8,
    shade: [1.05, 1.08, 1.15],
  },
  {
    eye: [0.5, 2219, 137, 46],
    art: [1079, 243, -19, 1.31],
    tilt: 0.003,
    size: [35, 24],
    lip: [2, 2142, 1054, 342],
    scale: 1.14,
    skew: 0.06,
    strength: 0.98,
    shade: [0.92, 0.91, 0.95],
  },
  {
    eye: [-20, 2183, 110, 36],
    art: [1120, 267, -29, 1.04],
    tilt: 0.045,
    size: [29, 20],
    lip: [-17.5, 2107, 1115, 356],
    scale: 1.13,
    skew: 0.21,
    strength: 0.86,
    shade: [1, 1.2, 1.31],
  },
  {
    eye: [-20, 2183, 110, 36],
    art: [1125, 258, -24, 1.03],
    tilt: 0.045,
    size: [31, 23],
    lip: [-17.5, 2107, 1115, 351],
    scale: 1,
    skew: 0.21,
    smirk: 0.1,
    strength: 0.9,
    shade: [1.02, 1.15, 1.2],
  },
  {
    eye: [-20, 2183, 110, 36],
    art: [1121, 217, -24, 1],
    tilt: 0.045,
    size: [31, 24],
    lip: [-17.5, 2107, 1109, 301],
    scale: 1.13,
    skew: 0.36,
    smirk: 0.24,
    strength: 0.8,
    shade: [1.08, 1.23, 1.32],
  },
  {
    eye: [-8, 2166.5, 179, 42],
    art: [1093, 241, -12, 1.54],
    tilt: 0.102,
    size: [34, 24],
    lip: [-1.5, 2092.4, 1049, 383],
    scale: 0.79,
    skew: 0.16,
    smirk: 0.16,
    shade: [1.04, 1.10, 1.17],
  },
  {
    eye: [-20, 2183, 110, 36],
    art: [1124, 212, -25, 1.03],
    tilt: 0.045,
    size: [31, 23],
    lip: [-17.5, 2107, 1113, 302],
    scale: 1.14,
    skew: 0.33,
    smirk: 0.18,
    strength: 0.83,
    shade: [1.05, 1.16, 1.24],
  },
]
const loader = new TextureLoader()
// Use the original skinned surface and its lighting. Limiting projection
// depth excludes hair in front, and the back and sides of the head.

export async function addFaceDetail(root, type) {
  const {
    eye,
    art: [u, v, angle, s],
    tilt,
    size,
    lip,
    scale,
    shade,
    skew = 0.1,
    smirk = 0,
    strength = 0.96,
  } = faces[type]
  const a = (angle * Math.PI) / 180
  const texture = await loader.loadAsync(portrait(type))
  texture.colorSpace = SRGBColorSpace
  texture.flipY = false
  texture.anisotropy = 4
  root.traverse((node) => {
    if (!node.isSkinnedMesh) return
    node.material.needsUpdate = true
    node.material.addEventListener('dispose', () => texture.dispose())
    node.material.onBeforeCompile = (shader) => {
      shader.uniforms.faceArt = { value: texture }
      shader.uniforms.facePos = { value: new Vector4(...eye) }
      shader.uniforms.eyeArt = { value: new Vector4(u, v, Math.cos(a) * s, Math.sin(a) * s) }
      shader.uniforms.faceFit = { value: new Vector4(...size, tilt, smirk) }
      shader.uniforms.faceLip = { value: new Vector4(...lip) }
      shader.uniforms.faceTint = { value: new Vector4(...shade, strength) }
      shader.uniforms.lipScale = { value: new Vector2(scale / s, skew) }
      shader.vertexShader =
        'varying vec3 vBind;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvBind = position * 1000.;',
        )
      shader.fragmentShader =
        `
        varying vec3 vBind;
        uniform sampler2D faceArt;
        uniform vec4 facePos;
        uniform vec4 eyeArt;
        uniform vec4 faceFit;
        uniform vec4 faceLip;
        uniform vec4 faceTint;
        uniform vec2 lipScale;
      ` +
        shader.fragmentShader.replace(
          '#include <map_fragment>',
          `
         #include <map_fragment>
         vec3 dp = vBind - facePos.xyz;
         bool lip = dp.y < -40.;
         mat2 rot = mat2(eyeArt.z,eyeArt.w,-eyeArt.w,eyeArt.z);
         vec2 eye = vec2(abs(dp.x) - facePos.w, dp.x*faceFit.z-dp.y);
         vec2 mouth = vec2(vBind.x-faceLip.x,faceLip.y-vBind.y+(vBind.x-faceLip.x)*faceFit.z);
         float edge = lip ? length(mouth / vec2(36.,17.)) : length((eye+vec2(3.,4.))/faceFit.xy);
         float depth = smoothstep(-32., -20., dp.z) * (1. - smoothstep(22., 26., dp.z));
         float mask = (1. - smoothstep(lip ? .52 : .65, 1., edge)) * depth;
         mouth += vec2(lipScale.y * abs(mouth.x), mouth.x * faceFit.w);
         vec2 uv = lip ? faceLip.zw + rot * mouth * lipScale.x : eyeArt.xy + rot * eye;
         // Eye and lip anchors are calibrated in the original portrait's pixel space.
         vec3 paint = texture2D(faceArt,uv/vec2(1672.,941.)).rgb * faceTint.xyz;
         vec2 glint = vec2(eye.x*sign(dp.x)+4.,eye.y+1.);
         paint += smoothstep(0.,1.,1.-length(glint)/2.)*.7;
         diffuseColor.rgb = mix(diffuseColor.rgb,paint,mask*(lip?faceTint.w:1.));
      `,
        )
    }
  })
}
