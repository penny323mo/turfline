// Metre coordinates measured on the standing Ayan mesh, before skinning.
// The shading travels with the jaw, including the held pose in a photo finish.
export const faceDetail = `
  vec3 facialShading(vec3 p, vec3 diffuse, float breath) {
    if (p.x < .79 || p.y < 1.56) return diffuse;
    vec2 eye = p.xy - vec2(1.066, 1.975);
    float brow = length(vec2(eye.x + .21 * eye.y, eye.y * 1.34));
    float orbit = 1. - smoothstep(.029, .067, brow);
    float ridge = exp(-16000. * pow(abs(brow - .055), 2.)) * smoothstep(-.004, .024, eye.y);
    diffuse *= 1. - orbit * .71 + ridge * .36;
    // The cheekbone catches light above the hollow leading into the muzzle.
    vec2 cheek = p.xy - vec2(1.048, 1.886);
    float bone = cheek.y + .48 * cheek.x;
    float width = 1. - smoothstep(.025, .115, abs(cheek.x));
    diffuse *= 1. + width * (.25 * exp(-1470. * bone * bone)
      - .21 * exp(-850. * (bone + .046) * (bone + .046)));
    vec2 muzzle = p.xy - vec2(1.268, 1.749);
    // Flared soft rim around a tapered opening, on both sides of the nose.
    float h = .79 * muzzle.y - .61 * muzzle.x;
    float w = .61 * muzzle.y + .79 * muzzle.x;
    float naris = length(vec2(w / max(.009, .019 + .003 * breath + .14 * h), h / (.031 + .003 * breath)));
    float side = smoothstep(.044, .069, abs(p.z));
    float lip = exp(-23. * (naris - 1.10) * (naris - 1.10));
    float nose = smoothstep(1.09, 1.27, p.x) * (1. - smoothstep(1.76, 1.84, p.y));
    diffuse = mix(diffuse, diffuse * vec3(.47, .63, .78), nose);
    diffuse *= 1. + side * lip * (.72 + 8. * h);
    return mix(diffuse, vec3(.004, .002, .002), side * (1. - smoothstep(.54, 1., naris)));
  }
`;

// The source eyes are two spheres in the same skinned mesh. Keep the cornea
// wet, with a dark lid, amber iris and horizontal pupil in head coordinates.
export function fitEyes(eyes) {
  const material = eyes.material.clone();
  material.map = null;
  material.roughness = .18;
  material.onBeforeCompile = shader => {
    const header = "varying vec2 iris;\n";
    shader.vertexShader = header + shader.vertexShader.replace("#include <begin_vertex>", `
      #include <begin_vertex>
      iris = vec2(-position.x - 2.418, position.y - 2.228) / .075;
    `);
    shader.fragmentShader = header + shader.fragmentShader
      .replace("#include <color_fragment>", `
        #include <color_fragment>
        float border = length(iris * vec2(1., 1.32));
        float pupil = smoothstep(.42, .54, length(iris * vec2(1., 2.24)));
        diffuseColor.rgb = vec3(.006, .004, .004)
          + vec3(.19, .081, .033) * pupil * (1. - smoothstep(.56, .91, border));
      `)
      .replace("#include <opaque_fragment>", `
        vec3 ray = reflect(-normalize(vViewPosition), normal);
        float sky = smoothstep(-.12, .08, ray.y) * (1. - smoothstep(.2, .85, ray.y));
        float glint = pow(max(0., dot(ray, normalize(vec3(.29,.5,.82)))), 150.);
        outgoingLight += vec3(.063,.096,.135) * sky + vec3(1.1) * glint;
        outgoingLight *= (1. - .76 * smoothstep(.54, .87, border));
        #include <opaque_fragment>
      `);
  };
  eyes.material = material;
}
