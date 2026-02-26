export const vertexShader = `
  uniform float uTime;
  uniform vec3 uHandPosition;
  uniform float uProgress;
  uniform float uScatterProgress;
  uniform int uMode; // 0=sphere, 1=scatter, 2=heart, 3=text
  
  attribute vec3 aTarget;
  attribute vec3 aHeartTarget;
  attribute vec3 aTextTarget;
  attribute float aRandom;

  void main() {
    vec3 pos;

    if (uMode == 1) {
      // Scatter: hạt bay ra màn hình
      vec3 scattered = position + normalize(position + vec3(aRandom * 10.0, aRandom * 7.0, aRandom * 5.0)) * uScatterProgress * 20.0;
      pos = scattered;
    } else if (uMode == 2) {
      // Heart shape
      pos = mix(position, aHeartTarget, uProgress);
    } else if (uMode == 3) {
      // Text I LOVE YOU
      pos = mix(position, aTextTarget, uProgress);
    } else {
      // Sphere morph
      pos = mix(position, aTarget, uProgress);
    }

    // Hand repulsion
    float dist = distance(pos, uHandPosition);
    if(dist < 2.5) {
      vec3 dir = normalize(pos - uHandPosition);
      pos += dir * (2.5 - dist) * 0.4;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_PointSize = (uMode == 1) ? max(1.0, 3.0 * (1.0 / -mvPosition.z)) : 4.0 * (1.0 / -mvPosition.z);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

export const fragmentShader = `
  uniform vec3 uColor;
  uniform int uMode;
  void main() {
    float dist = distance(gl_PointCoord, vec2(0.5));
    if (dist > 0.5) discard;
    float alpha = uMode == 1 ? max(0.0, 1.0 - dist * 2.5) : 1.0;
    gl_FragColor = vec4(uColor, alpha);
  }
`;
