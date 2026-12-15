import { Color, ShaderMaterial } from 'three'
import { createHero } from '../heroes.js'

// Use the same rig and accessories as the actor. The rim follows skinned normals,
// including the trailing scarf, without a second outline pass.
export function silhouette(scene, type) {
  const actor = createHero(type)
  const material = new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      fade: { value: 1 },
      phase: { value: 0 },
      base: { value: type === 7 ? new Color(.30, .13, .91) : new Color(0x00a695) },
      gleam: { value: type === 7 ? new Color(.74, .43, 1) : new Color(0xffe29b) },
    },
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      varying vec2 light;
      void main() {
        #include <beginnormal_vertex>
        #include <skinbase_vertex>
        #include <skinnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        #include <project_vertex>
        light.x = 1.0 - abs(dot(normalize(transformedNormal), normalize(mvPosition.xyz)));
        light.y = (modelMatrix * vec4(transformed, 1.)).y;
      }
    `,
    fragmentShader: `
      varying vec2 light;
      uniform float fade, phase;
      uniform vec3 base, gleam;
      void main() {
        float rim = smoothstep(.36, .86, light.x);
        float glint = smoothstep(.65, 1., cos(light.y * 4. - phase));
        vec3 tint = mix(base, gleam, glint);
        vec3 color = mix(tint, vec3(.93, .97, 1.), rim);
        gl_FragColor = vec4(color, fade * (.49 + .38 * rim + .13 * glint));
        #include <colorspace_fragment>
      }
    `,
  })
  actor.root.traverse(part => {
    if (part.isSprite) part.visible = false
    if (part.isMesh) {
      part.material = material
      part.renderOrder = 12 // Above foliage, below the moving line of light.
    }
  })
  scene.add(actor.root)
  return { actor, material }
}
