// SPDX-License-Identifier: Apache-2.0
export function link(renderer, vertexSource, fragmentSource) {
  const {gl} = renderer;
  const program = gl.createProgram();
  if (!program) throw Error('WebGL program allocation failed');
  try {
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]]) {
      const shader = gl.createShader(type);
      if (!shader) throw Error('WebGL shader allocation failed');
      try {
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
      } finally {
        gl.deleteShader(shader);
      }
    }
    // Both programs draw the very same XYZ/RGB mesh via the pinned Renderer.
    gl.bindAttribLocation(program, renderer.position, 'position');
    gl.bindAttribLocation(program, renderer.color, 'color');
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    return program;
  } catch (error) {
    gl.deleteProgram(program);
    throw error;
  }
}
