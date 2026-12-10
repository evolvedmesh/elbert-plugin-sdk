// Nebula: clouds of the cover's colours drifting over the theme's surface, breathing with the bass and
// flaring on the beat. `params[0]` is the drift's speed, `params[1]` how strongly it follows the music.
//
// Elbert declares `elbert` (the uniforms), `cover`, `previous` and `smooth_sampler` after this file.

fn hash(p: vec2<f32>) -> f32 {
    return fract(sin(dot(p, vec2<f32>(127.1, 311.7))) * 43758.5453);
}

fn noise(p: vec2<f32>) -> f32 {
    let i = floor(p);
    let f = fract(p);
    let u = f * f * (3.0 - 2.0 * f);
    let a = hash(i);
    let b = hash(i + vec2<f32>(1.0, 0.0));
    let c = hash(i + vec2<f32>(0.0, 1.0));
    let d = hash(i + vec2<f32>(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

fn fbm(p0: vec2<f32>) -> f32 {
    var p = p0;
    var v = 0.0;
    var a = 0.5;
    for (var i = 0; i < 5; i++) {
        v += a * noise(p);
        p = p * 2.03 + vec2<f32>(1.7, 9.2);
        a *= 0.5;
    }
    return v;
}

fn shade(uv: vec2<f32>, frag: vec2<f32>) -> vec4<f32> {
    let speed = elbert.params[0].x;
    let follow = elbert.params[0].y;
    let aspect = elbert.resolution.x / max(elbert.resolution.y, 1.0);
    let p = vec2<f32>(uv.x * aspect, uv.y) * 2.2;
    let t = elbert.time * 0.05 * speed;

    // Domain-warped clouds; the bass pushes them outwards.
    let warp = vec2<f32>(fbm(p + vec2<f32>(t, -t)), fbm(p + vec2<f32>(-t * 0.7, t * 1.3) + 4.0));
    let breath = 1.0 + 0.35 * follow * elbert.bass;
    let n = fbm(p * breath + warp * 1.6 + vec2<f32>(t * 2.0, 0.0));

    let ground = elbert.colors[3].rgb;
    let a1 = elbert.colors[5].rgb;
    let a2 = elbert.colors[6].rgb;
    let a3 = elbert.colors[7].rgb;
    var col = ground;
    col = mix(col, a1, smoothstep(0.35, 0.75, n) * 0.75);
    col = mix(col, a2, smoothstep(0.55, 0.95, warp.x) * 0.5);
    col += a3 * pow(max(n - 0.45, 0.0), 2.0) * (1.5 + 4.0 * follow * elbert.beat);

    // Stars that twinkle with the treble: soft dots, one in a few hundred cells.
    let cell = floor(frag / 6.0);
    let local = fract(frag / 6.0) - vec2<f32>(0.5);
    let star = step(0.996, hash(cell)) * smoothstep(0.45, 0.0, length(local));
    col += vec3<f32>(star * (0.3 + 0.7 * follow * elbert.treble));

    // A vignette towards the surface.
    let v = smoothstep(1.25, 0.35, length(uv - vec2<f32>(0.5)) * 1.6);
    col = mix(ground, col, v);
    return vec4<f32>(clamp(col, vec3<f32>(0.0), vec3<f32>(1.0)), 1.0);
}
