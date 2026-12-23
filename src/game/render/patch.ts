import * as THREE from "three";

/**
 * متغيرات بيئية مشتركة بين كل المواد. المصفوفات تمرَّر بالمرجع إلى برامج التظليل،
 * فيكفي تعديل القيم هنا مرة واحدة في الإطار ليتغير الضباب والبلل والرياح في كل مكان.
 */
export const ENV = {
  /** لون الضباب (خطي) + الكثافة */
  a: new Float32Array([0.62, 0.72, 0.86, 0.0035]),
  /** لون الضباب باتجاه الشمس + سرعة تلاشيه مع الارتفاع */
  b: new Float32Array([1, 0.8, 0.5, 0.045]),
  /** اتجاه الشمس + نسبة البلل */
  c: new Float32Array([0.4, 0.8, 0.3, 0]),
  /** الزمن، شدة الرياح، إضاءة الجسيمات، نسبة الليل */
  d: new Float32Array([0, 0.3, 1, 0]),
};

export const envUniforms = () => ({
  uEnvA: { value: ENV.a },
  uEnvB: { value: ENV.b },
  uEnvC: { value: ENV.c },
  uEnvD: { value: ENV.d },
});

export const ENV_GLSL = /* glsl */ `
uniform vec4 uEnvA;
uniform vec4 uEnvB;
uniform vec4 uEnvC;
uniform vec4 uEnvD;
`;

export const AIR_GLSL = /* glsl */ `
vec3 applyAir( vec3 col, vec3 ray ) {
  float dist = length( ray );
  vec3 dir = ray / max( dist, 0.001 );
  float dy = ray.y * uEnvB.w;
  float integ = abs( dy ) > 0.001 ? ( 1.0 - exp( - dy ) ) / dy : 1.0;
  float low = exp( - max( cameraPosition.y, 0.0 ) * uEnvB.w ) * integ;
  float f = 1.0 - exp( - uEnvA.w * dist * ( 0.4 + 1.1 * low ) );
  float s = pow( max( dot( dir, uEnvC.xyz ), 0.0 ), 8.0 );
  return mix( col, mix( uEnvA.rgb, uEnvB.rgb, s * 0.7 ), clamp( f, 0.0, 1.0 ) );
}
`;

let patched = false;

/** يعدّل أجزاء التظليل القياسية مرة واحدة قبل إنشاء أول مادة. */
export function patchShaders(): void {
  if (patched) return;
  patched = true;

  const chunk = THREE.ShaderChunk as unknown as Record<string, string>;
  const lib = THREE.ShaderLib as unknown as Record<string, { uniforms: Record<string, { value: unknown }> }>;

  for (const key of ["basic", "lambert", "phong", "standard", "physical", "points", "sprite"]) {
    Object.assign(lib[key].uniforms, envUniforms());
  }

  chunk.common = ENV_GLSL + chunk.common;

  // 1) ضباب جوي يعتمد على الارتفاع واتجاه الشمس، ويُحسب قبل ضبط الألوان.
  chunk.fog_pars_vertex = `
#ifdef USE_FOG
  varying vec3 vFogDir;
#endif
`;
  chunk.fog_vertex = `
#ifdef USE_FOG
  vFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;
#endif
`;
  chunk.fog_pars_fragment = `
#ifdef USE_FOG
  varying vec3 vFogDir;
${AIR_GLSL}
#endif
`;
  chunk.tonemapping_fragment =
    `
#ifdef USE_FOG
  gl_FragColor.rgb = applyAir( gl_FragColor.rgb, vFogDir );
#endif
` + chunk.tonemapping_fragment;
  chunk.fog_fragment = "";

  // 2) ظل قريب دقيق يتحدث كل إطار + ظل بعيد ثابت لكامل الخريطة، ممزوجان عند الحواف.
  const src = chunk.lights_fragment_begin;
  const start = src.indexOf("#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )");
  const end = src.indexOf("#if ( NUM_RECT_AREA_LIGHTS > 0 )");
  const shadow = (i: number) =>
    `getShadow( directionalShadowMap[ ${i} ], directionalLightShadows[ ${i} ].shadowMapSize, directionalLightShadows[ ${i} ].shadowIntensity, directionalLightShadows[ ${i} ].shadowBias, directionalLightShadows[ ${i} ].shadowRadius, vDirectionalShadowCoord[ ${i} ] )`;
  chunk.lights_fragment_begin =
    src.slice(0, start) +
    `
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )
  DirectionalLight directionalLight = directionalLights[ 0 ];
  getDirectionalLightInfo( directionalLight, directLight );
  #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  if ( receiveShadow ) {
    #if NUM_DIR_LIGHT_SHADOWS > 1
      vec2 nearUv = abs( vDirectionalShadowCoord[ 0 ].xy / vDirectionalShadowCoord[ 0 ].w - 0.5 ) * 2.0;
      float nearW = 1.0 - smoothstep( 0.76, 0.95, max( nearUv.x, nearUv.y ) );
      float litNear = 1.0;
      float litFar = 1.0;
      if ( nearW > 0.0 ) litNear = ${shadow(0)};
      if ( nearW < 1.0 ) litFar = ${shadow(1)};
      directLight.color *= mix( litFar, litNear, nearW );
    #else
      directLight.color *= ${shadow(0)};
    #endif
  }
  #endif
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#endif

` +
    src.slice(end);

  // 3) قناة ألفا في لون الرأس = انسداد الضوء المحيط (داخل البيوت وأسفل الجدران).
  chunk.aomap_fragment += `
#ifdef USE_COLOR_ALPHA
  reflectedLight.indirectDiffuse *= vColor.a;
  reflectedLight.indirectSpecular *= vColor.a;
#endif
`;

  // 4) الأسطح المكشوفة تغمق وتلمع مع المطر.
  chunk.emissivemap_fragment += `
#ifdef STANDARD
  if ( uEnvC.w > 0.01 ) {
    float wet = uEnvC.w * smoothstep( 0.1, 0.9, inverseTransformDirection( normal, viewMatrix ).y );
    #ifdef USE_COLOR_ALPHA
      wet *= smoothstep( 0.5, 0.75, vColor.a );
    #endif
    roughnessFactor = mix( roughnessFactor, 0.2, wet * 0.75 );
    diffuseColor.rgb *= 1.0 - 0.38 * wet;
  }
#endif
`;

  // 5) ضبط الألوان: منحنى سينمائي مع ظلال مائلة للأزرق وإضاءات دافئة.
  chunk.tonemapping_pars_fragment = chunk.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }",
    `vec3 CustomToneMapping( vec3 color ) {
  color = ACESFilmicToneMapping( color );
  float l = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
  color = mix( vec3( l ), color, 1.1 );
  color *= mix( vec3( 0.97, 1.0, 1.05 ), vec3( 1.03, 1.0, 0.96 ), smoothstep( 0.08, 0.75, l ) );
  return clamp( color, 0.0, 1.0 );
}`,
  );
}
