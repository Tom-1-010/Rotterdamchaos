// Metrische verdeling op donkere fotogevels. Filter de stijlen over een pixel
// zodat ze op afstand verdwijnen zonder extra geometrie of atlas.
export function glazing(shader, evening, building) {
  shader.uniforms.evening = evening;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>
      varying vec3 wallPoint;
      varying vec3 wallNormal;`)
    .replace('#include <begin_vertex>', `#include <begin_vertex>
      wallPoint = position;
      wallNormal = normal;`);
  shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
    varying vec3 wallPoint;
    varying vec3 wallNormal;
    uniform float evening;
    vec3 roomLight = vec3(0.);
    void applyGlazing(inout vec3 base, inout float glass) {
      ${building ? '' : 'return;'}
      vec2 axis = wallNormal.xz / max(.001, length(wallNormal.xz));
      vec2 bay = vec2(dot(wallPoint.xz, vec2(axis.y,-axis.x))/1.62, (wallPoint.y-4.)/3.45);
      vec2 pixel = max(fwidth(bay), vec2(.001));
      float coverage = glass * smoothstep(5.,10.,wallPoint.y)
        * (1.-smoothstep(.48,1.3,max(pixel.x,pixel.y)));
      vec2 cell = floor(bay);
      vec3 h = fract(vec3(cell.xyx)*vec3(.1031,.103,.0973));
      h += dot(h,h.yzx+33.33);
      float tenant = fract((h.x+h.y)*h.z);
      vec2 edge = abs(fract(bay)-.5);
      vec2 bar = smoothstep(vec2(.47,.395)-pixel*.5,vec2(.49,.43)+pixel*.5,edge);
      float frame = max(bar.x,bar.y);
      float blind = smoothstep(.5,.83,tenant) * smoothstep(.53-pixel.y,.54+pixel.y,fract(bay.y)+tenant*.32);
      base = mix(base, mix(base*(.68+tenant*.44)+blind*vec3(.08,.071,.056),
        vec3(.105,.12,.13),frame),coverage);
      glass *= 1.-coverage*(frame*.93+blind*.36);
      roomLight = evening * coverage * (1.-frame) * smoothstep(.76,.87,tenant)
        * mix(vec3(.58,.32,.13),vec3(.39,.42,.4),step(.94,tenant));
    }`);
}
