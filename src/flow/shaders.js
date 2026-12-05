// GLSL for the shared post-hero canvas.
//
// One fullscreen quad, one fragment shader, two modes:
//   0 = STILL  a photograph, cover-fitted, slow drift, graded
//   1 = REEL   the same treatment as the room, with the clip presented in a
//              framed 9:16 panel - the supplied footage is portrait, so it is
//              shown as a screen in the dark rather than cropped into a thin
//              letterbox strip and blown up.
//
// Everything is premultiplied. Nothing here is a gradient standing in for a
// photograph: the only input is one real image or real video frame.

export const VERT = `#version 300 es
precision highp float;
layout(location=0) in vec2 aPos;
out vec2 vUV;
void main(){
  vUV = aPos;
  vec2 c = aPos * 2.0 - 1.0;
  gl_Position = vec4(c.x, -c.y, 0.0, 1.0);
}`;

export const FRAG_PLATE = `#version 300 es
precision highp float;

in vec2 vUV;
out vec4 frag;

uniform sampler2D uTex;
uniform sampler2D uGrain;
uniform vec2  uRes;        // drawing buffer size
uniform vec2  uMedia;      // source size
uniform float uTime;
uniform float uProgress;   // 0..1 through the section
uniform float uFade;       // crossfade / loop-seam opacity
uniform float uMode;       // 0 still, 1 reel
uniform float uZoom;
uniform float uGrade;      // 0..1.5
uniform float uVignette;
uniform vec2  uDrift;      // drift amplitude in uv units
uniform vec2  uFocus;      // uv offset: parks the subject clear of the copy
uniform float uScroll;     // multiplier on the scroll travel
uniform vec3  uTintA;      // shadow tint
uniform vec3  uTintB;      // highlight tint
uniform vec4  uPanel;      // x, y, w, h of the reel panel in screen space

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

float noise(vec2 p){
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}

// cover-fit: fill the frame, crop the overflow, never stretch
vec2 coverUV(vec2 uv, float frameA, float mediaA){
  vec2 p = uv - 0.5;
  if (frameA > mediaA) p.y *= mediaA / frameA;
  else p.x *= frameA / mediaA;
  return p + 0.5;
}

// contain-fit inside the panel: the whole clip stays visible
vec2 containUV(vec2 uv, float frameA, float mediaA){
  vec2 p = uv - 0.5;
  if (frameA > mediaA) p.x *= frameA / mediaA;
  else p.y *= mediaA / frameA;
  return p + 0.5;
}

vec3 grade(vec3 c, vec2 uv, float amt){
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  // crush the floor and lift the highlights toward the paper tint
  float g = pow(clamp(l, 0.0, 1.0), 1.16);
  vec3 flat_ = mix(c, vec3(g), 0.58 * amt);
  vec3 duo = mix(uTintA, uTintB, smoothstep(0.04, 0.86, g));
  vec3 outc = mix(flat_, duo * (0.30 + g * 1.25), 0.66 * amt);
  // a crimson breath in the midtones, strongest away from the subject
  float mid = smoothstep(0.22, 0.62, g) * (1.0 - smoothstep(0.62, 0.95, g));
  outc += vec3(1.0, 0.10, 0.22) * mid * 0.075 * amt;
  // ember warmth low in the frame
  outc += vec3(1.0, 0.42, 0.10) * smoothstep(0.55, 1.0, uv.y) * 0.045 * amt;
  return outc;
}

void main(){
  vec2 uv = vUV;
  float frameA = uRes.x / max(uRes.y, 1.0);
  float mediaA = max(uMedia.x, 1.0) / max(uMedia.y, 1.0);

  // slow drift + breathing zoom: the frame is never dead still. Scroll adds a
  // little travel of its own, so the plate answers the page as it moves.
  vec2 drift = vec2(sin(uTime * 0.07), cos(uTime * 0.055)) * uDrift;
  drift += (uv - 0.5) * 0.012 * sin(uTime * 0.11 + 1.3);
  drift += vec2(0.0, (uProgress - 0.5) * -0.030 * uScroll);
  float zoom = uZoom + 0.014 * sin(uTime * 0.09);
  vec2 suv = coverUV(uv, frameA, mediaA);
  suv = (suv - 0.5) / zoom + 0.5 + drift + uFocus;

  vec3 col = texture(uTex, clamp(suv, 0.001, 0.999)).rgb;
  col = grade(col, uv, uGrade);

  // ---- reel: the clip's panel, sharp, over a darkened room --------------
  if (uMode > 0.5) {
    // the room falls away so the framed clip is the only bright surface
    col *= 0.44;
    vec2 p = (uv - uPanel.xy) / max(uPanel.zw, vec2(1e-4));
    if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) {
      float panelA = (uPanel.z * uRes.x) / max(uPanel.w * uRes.y, 1e-4);
      vec2 puv = containUV(p, panelA, mediaA);
      vec3 sharp = texture(uTex, clamp(puv + drift * 0.25, 0.001, 0.999)).rgb;
      sharp = grade(sharp, puv, uGrade * 0.72) * 1.10;
      // soft inner shading so the panel reads as a lit surface, not a sticker
      vec2 e = min(p, 1.0 - p);
      float inset = smoothstep(0.0, 0.055, min(e.x, e.y));
      sharp *= 0.72 + 0.28 * inset;
      // outside the media's aspect there is nothing to show
      float inside = step(0.0, puv.x) * step(puv.x, 1.0) * step(0.0, puv.y) * step(puv.y, 1.0);
      col = mix(col, sharp, inside);
    }
    // a thin ember rule just inside the panel - the only drawn line on the
    // canvas. Guarded to the panel's neighbourhood: unguarded, "distance from
    // the centre" is large everywhere else and would draw a bright band across
    // the whole frame.
    vec2 q = (uv - uPanel.xy) / max(uPanel.zw, vec2(1e-4));
    float edge = 0.0;
    if (q.x > -0.03 && q.x < 1.03 && q.y > -0.03 && q.y < 1.03) {
      float m = max(abs(q.x - 0.5), abs(q.y - 0.5));
      edge = smoothstep(0.492, 0.5, m) * (1.0 - smoothstep(0.5, 0.515, m));
    }
    col += vec3(1.0, 0.62, 0.24) * edge * 0.45;
  }

  // ---- light the frame --------------------------------------------------
  vec2 c = (uv - 0.5) * vec2(frameA, 1.0);
  float vig = 1.0 - smoothstep(0.28, 0.92, length(c) * 0.92);
  col *= mix(1.0, vig, uVignette);
  // a faint top glow, like a softbox off frame
  col += vec3(0.9, 0.55, 0.40) * 0.02 * smoothstep(0.55, 0.0, uv.y);

  // ---- grain ------------------------------------------------------------
  float g = noise(uv * uRes.xy * 0.5 + vec2(uTime * 37.0, uTime * 61.0));
  col += (g - 0.5) * 0.043;
  col += (texture(uGrain, uv * vec2(frameA, 1.0) * 1.7 + vec2(uTime * 0.004, 0.0)).r - 0.5) * 0.035;

  frag = vec4(max(col, 0.0) * uFade, uFade);
}`;
