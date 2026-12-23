/**
 * A small box renderer. Everything in the office is a coloured box, drawn at a
 * low resolution with outlines so that it reads as pixel art.
 */

// Matrices hold the first three rows of an affine transform.
export const origin = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];

function multiply(a, b) {
  const result = Array.from({ length: 12 });
  for (let row = 0; row < 12; row += 4) {
    for (let column = 0; column < 4; column += 1) {
      result[row + column] =
        a[row] * b[column] +
        a[row + 1] * b[column + 4] +
        a[row + 2] * b[column + 8] +
        (column === 3 ? a[row + 3] : 0);
    }
  }
  return result;
}

export const move = (m, x, y, z) =>
  multiply(m, [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]);
export function turnX(m, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return multiply(m, [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]);
}
export function turnY(m, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return multiply(m, [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]);
}
export function turnZ(m, angle) {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return multiply(m, [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]);
}

// An aura is see-through, so it belongs in the group of that name.
export const material = {
  plain: 0,
  glow: 1,
  tiles: 2,
  carpet: 3,
  wood: 4,
  aura: 5,
};

const colors = new Map();
function rgb(hex) {
  let color = colors.get(hex);
  if (!color) {
    const value = Number.parseInt(hex.slice(1), 16);
    color = [
      (value >> 16) / 255,
      ((value >> 8) & 255) / 255,
      (value & 255) / 255,
    ];
    colors.set(hex, color);
  }
  return color;
}

const floatsPerBox = 18;

export class Boxes {
  data = new Float32Array(floatsPerBox * 256);
  count = 0;
  /** Which clickable thing the next boxes belong to. Zero is scenery. */
  id = 0;
  faded = 0;

  clear() {
    this.count = 0;
    this.id = 0;
    this.faded = 0;
  }

  /** Adds a box centred on x, y, z in the space of the matrix. */
  add(m, [x, y, z], [width, height, depth], color, finish = material.plain) {
    let at = this.count * floatsPerBox;
    if (at === this.data.length) {
      const larger = new Float32Array(this.data.length * 2);
      larger.set(this.data);
      this.data = larger;
    }
    const { data } = this;
    for (let row = 0; row < 12; row += 4) {
      data[at] = m[row] * width;
      data[at + 1] = m[row + 1] * height;
      data[at + 2] = m[row + 2] * depth;
      data[at + 3] = m[row] * x + m[row + 1] * y + m[row + 2] * z + m[row + 3];
      at += 4;
    }
    data.set(rgb(color), at);
    data[at + 3] = finish;
    data[at + 4] = this.id;
    data[at + 5] = this.faded;
    this.count += 1;
  }
}

const vertexInputs = `#version 300 es
layout(location=0) in vec3 corner;
layout(location=1) in vec3 normal;
layout(location=2) in vec4 rowX;
layout(location=3) in vec4 rowY;
layout(location=4) in vec4 rowZ;
layout(location=5) in vec4 color;
layout(location=6) in vec2 tag;
uniform mat4 view;
vec3 place() { vec4 p = vec4(corner, 1.); return vec3(dot(rowX, p), dot(rowY, p), dot(rowZ, p)); }
`;

const shadowVertex = `${vertexInputs}
void main() { gl_Position = view * vec4(place(), 1.); }`;
const shadowFragment = `#version 300 es
precision mediump float;
void main() {}`;

const boxVertex = `${vertexInputs}
uniform mat4 sunView;
out vec3 world;
out vec3 facing;
out vec4 sunSpot;
flat out vec4 paint;
flat out vec2 mark;
void main() {
  world = place();
  facing = normalize(vec3(dot(rowX.xyz, normal), dot(rowY.xyz, normal), dot(rowZ.xyz, normal)));
  sunSpot = sunView * vec4(world + facing * .03, 1.);
  paint = color;
  mark = tag;
  gl_Position = view * vec4(world, 1.);
}`;
const boxFragment = `#version 300 es
precision highp float;
precision highp sampler2DShadow;
in vec3 world;
in vec3 facing;
in vec4 sunSpot;
flat in vec4 paint;
flat in vec2 mark;
uniform sampler2DShadow shadows;
uniform vec3 sun;
uniform vec3 sunColor;
uniform vec3 ambient;
layout(location=0) out vec4 shade;
layout(location=1) out vec4 surface;
float noise(vec2 p) { return fract(sin(dot(floor(p), vec2(12.99, 78.23))) * 43758.5); }
void main() {
  vec3 color = paint.rgb;
  int finish = int(paint.a + .5);
  if (finish == 2) {
    vec2 tile = fract(world.xz);
    float grout = step(tile.x, .05) + step(tile.y, .05);
    color *= .965 + .05 * noise(world.xz);
    if (grout > 0.) color *= .86;
  } else if (finish == 3) {
    color *= .95 + .08 * noise(world.xz * 9.);
  } else if (finish == 4) {
    color *= .93 + .1 * noise(vec2(world.x * 2., world.z * 14.));
  }
  if (finish != 1 && finish != 5) {
    vec3 spot = sunSpot.xyz * .5 + .5;
    float open = texture(shadows, vec3(spot.xy, spot.z - .0006));
    float lit = max(dot(normalize(facing), sun), 0.) * open;
    color *= ambient * (.86 + .14 * facing.y) + sunColor * lit;
  }
  float grey = dot(color, vec3(.3, .55, .15));
  color = mix(color, vec3(grey) * .75 + .06, mark.y * .8);
  shade = vec4(color, finish == 5 ? .3 : 1.);
  surface = vec4(facing * .5 + .5, mark.x / 255.);
}`;

const inkVertex = `#version 300 es
void main() { gl_Position = vec4(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1., 0., 1.); }`;
const inkFragment = `#version 300 es
precision highp float;
uniform sampler2D shades;
uniform sampler2D surfaces;
uniform highp sampler2D depths;
uniform float hovered;
out vec4 pixel;
void main() {
  ivec2 at = ivec2(gl_FragCoord.xy);
  ivec2 last = textureSize(shades, 0) - 1;
  vec3 color = texelFetch(shades, at, 0).rgb;
  vec4 here = texelFetch(surfaces, at, 0);
  float depth = texelFetch(depths, at, 0).r;
  float edge = 0., crease = 0., glow = 0.;
  for (int i = 0; i < 4; i++) {
    ivec2 step = i == 0 ? ivec2(1, 0) : i == 1 ? ivec2(-1, 0) : i == 2 ? ivec2(0, 1) : ivec2(0, -1);
    ivec2 next = clamp(at + step, ivec2(0), last);
    vec4 there = texelFetch(surfaces, next, 0);
    float gap = (texelFetch(depths, next, 0).r - depth) * 200.;
    if (gap > .32) edge = 1.;
    else if (i % 2 == 0 && distance(here.xyz, there.xyz) > .4) crease = 1.;
    if (hovered > 0. && abs(there.a * 255. - hovered) < .5 && abs(here.a * 255. - hovered) > .5) glow = 1.;
  }
  color = mix(color, color * color * .5, edge * .8);
  color *= 1. + crease * .1;
  pixel = vec4(mix(color, vec3(1., .79, .2), glow), 1.);
}`;

const cube = (() => {
  const vertices = [];
  for (const axis of [0, 1, 2]) {
    for (const side of [-1, 1]) {
      const corners = [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, -1],
        [1, 1],
        [-1, 1],
      ];
      for (const [u, v] of side > 0 ? corners : corners.toReversed()) {
        const corner = [0, 0, 0];
        corner[axis] = side / 2;
        corner[(axis + 1) % 3] = u / 2;
        corner[(axis + 2) % 3] = v / 2;
        const normal = [0, 0, 0];
        normal[axis] = side;
        vertices.push(...corner, ...normal);
      }
    }
  }
  return new Float32Array(vertices);
})();

const shadowSize = 2048;

export class Renderer {
  constructor(canvas) {
    const gl = canvas.getContext('webgl2', { antialias: false, alpha: false });
    if (!gl) throw new Error('This browser has no WebGL 2.');
    this.gl = gl;
    this.canvas = canvas;
    this.shadowProgram = this.program(shadowVertex, shadowFragment);
    this.boxProgram = this.program(boxVertex, boxFragment);
    this.inkProgram = this.program(inkVertex, inkFragment);
    this.cube = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.cube);
    gl.bufferData(gl.ARRAY_BUFFER, cube, gl.STATIC_DRAW);
    this.empty = gl.createVertexArray();
    this.groups = new Map();

    this.shadowMap = this.texture(gl.DEPTH_COMPONENT24, shadowSize, shadowSize);
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_COMPARE_MODE,
      gl.COMPARE_REF_TO_TEXTURE
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.shadowTarget = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
    gl.framebufferTexture2D(
      gl.FRAMEBUFFER,
      gl.DEPTH_ATTACHMENT,
      gl.TEXTURE_2D,
      this.shadowMap,
      0
    );
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.CULL_FACE);
  }

  program(vertex, fragment) {
    const { gl } = this;
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      const logs = gl
        .getAttachedShaders(program)
        .map((shader) => gl.getShaderInfoLog(shader));
      throw new Error(
        `Shader failed: ${logs.join(' ')} ${gl.getProgramInfoLog(program)}`
      );
    }
    const uniforms = {};
    for (
      let index = 0;
      index < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS);
      index += 1
    ) {
      const { name } = gl.getActiveUniform(program, index);
      uniforms[name] = gl.getUniformLocation(program, name);
    }
    return { program, uniforms };
  }

  texture(format, width, height) {
    const { gl } = this;
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return texture;
  }

  resize(width, height) {
    const { gl, canvas } = this;
    if (canvas.width === width && canvas.height === height && this.target)
      return;
    canvas.width = width;
    canvas.height = height;
    for (const texture of this.targetTextures ?? []) gl.deleteTexture(texture);
    this.target ??= gl.createFramebuffer();
    this.targetTextures = [
      this.texture(gl.RGBA8, width, height),
      this.texture(gl.RGBA8, width, height),
      this.texture(gl.DEPTH_COMPONENT24, width, height),
    ];
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    const slots = [
      gl.COLOR_ATTACHMENT0,
      gl.COLOR_ATTACHMENT1,
      gl.DEPTH_ATTACHMENT,
    ];
    for (const [index, slot] of slots.entries()) {
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        slot,
        gl.TEXTURE_2D,
        this.targetTextures[index],
        0
      );
    }
    gl.drawBuffers(slots.slice(0, 2));
  }

  /** Sends boxes to the graphics card under a name used by draw. */
  upload(name, boxes) {
    const { gl } = this;
    let group = this.groups.get(name);
    if (!group) {
      group = {
        array: gl.createVertexArray(),
        buffer: gl.createBuffer(),
        count: 0,
      };
      this.groups.set(name, group);
      gl.bindVertexArray(group.array);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.cube);
      for (const index of [0, 1]) {
        gl.enableVertexAttribArray(index);
        gl.vertexAttribPointer(index, 3, gl.FLOAT, false, 24, index * 12);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, group.buffer);
      for (const [index, size] of [4, 4, 4, 4, 2].entries()) {
        gl.enableVertexAttribArray(index + 2);
        gl.vertexAttribPointer(
          index + 2,
          size,
          gl.FLOAT,
          false,
          floatsPerBox * 4,
          index * 16
        );
        gl.vertexAttribDivisor(index + 2, 1);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, group.buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      boxes.data.subarray(0, boxes.count * floatsPerBox),
      gl.DYNAMIC_DRAW
    );
    group.count = boxes.count;
  }

  drawGroups(names) {
    const { gl } = this;
    for (const name of names) {
      const group = this.groups.get(name);
      if (!group?.count) continue;
      gl.bindVertexArray(group.array);
      gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, group.count);
    }
  }

  draw({ groups, view, sunView, sun, sunColor, ambient, background, hovered }) {
    const { gl } = this;
    gl.enable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowTarget);
    gl.viewport(0, 0, shadowSize, shadowSize);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.useProgram(this.shadowProgram.program);
    gl.uniformMatrix4fv(this.shadowProgram.uniforms.view, false, sunView);
    this.drawGroups(groups.filter((name) => !name.startsWith('wall')));

    gl.bindFramebuffer(gl.FRAMEBUFFER, this.target);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.clearBufferfv(gl.COLOR, 0, [...background, 1]);
    gl.clearBufferfv(gl.COLOR, 1, [0.5, 0.5, 0.5, 0]);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    const { program, uniforms } = this.boxProgram;
    gl.useProgram(program);
    gl.uniformMatrix4fv(uniforms.view, false, view);
    gl.uniformMatrix4fv(uniforms.sunView, false, sunView);
    gl.uniform3fv(uniforms.sun, sun);
    gl.uniform3fv(uniforms.sunColor, sunColor);
    gl.uniform3fv(uniforms.ambient, ambient);
    gl.uniform1i(uniforms.shadows, 0);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.shadowMap);
    this.drawGroups(groups);

    // Auras mix with the colors behind them, and get no outline or shadow.
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.NONE]);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    this.drawGroups(['aura']);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);

    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST);
    gl.useProgram(this.inkProgram.program);
    for (const [index, name] of ['shades', 'surfaces', 'depths'].entries()) {
      gl.activeTexture(gl.TEXTURE0 + index);
      gl.bindTexture(gl.TEXTURE_2D, this.targetTextures[index]);
      gl.uniform1i(this.inkProgram.uniforms[name], index);
    }
    gl.uniform1f(this.inkProgram.uniforms.hovered, hovered);
    gl.bindVertexArray(this.empty);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  /** The id of the thing drawn at a canvas pixel in the last frame. */
  pick(x, y) {
    const { gl } = this;
    if (!this.target) return 0;
    const pixel = new Uint8Array(4);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.target);
    gl.readBuffer(gl.COLOR_ATTACHMENT1);
    gl.readPixels(
      x,
      this.canvas.height - 1 - y,
      1,
      1,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      pixel
    );
    return pixel[3];
  }
}
