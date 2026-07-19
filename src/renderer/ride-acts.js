'use strict';

import { LAND } from './earth-data.js';

/**
 * RIDE acts — a physics-grounded journey through space. Every act draws RELATIVE
 * TO THE TRACK via the rig R:
 *   R.center(z)        -> [sx, sy, inv]  screen position of the track centerline at depth z
 *   R.project(wx,wy,z) -> [sx, sy, inv]  a world point offset (wx,wy) from the centerline
 * Both fold in the path curvature (R.bendX/bendY) and the bank roll (R.roll), so
 * geometry sampled across depth automatically snakes and tilts with the ride.
 *
 * R also carries: ctx, W, H, cx, cy, F, t (frame counter), rideS (distance travelled),
 * speed, kick (smooth beat impulse), beat, beatConf, energy/bass/mid/treble, hue, colors,
 * znear/zfar/zfog0, alpha (act cross-fade), bendX, bendY, horizonX, horizonY.
 *
 * STROBE RULES (learned the hard way): t is a FRAME counter — any sin(t*K) on brightness
 * keeps K<=0.08; beat reactivity comes only from R.kick; no additive white blowout.
 */

const fract = (x) => x - Math.floor(x);
// Stable per-index pseudo-random in [0,1) (no per-frame twinkle-jump).
const hash = (i, s) => fract(Math.sin(i * 12.9898 + s * 78.233) * 43758.5453);

// A faint background starfield with slow radial/parallax drift, skipping an
// optional occluding disc (cx,cy,cr). Additive; call inside a 'lighter' pass.
function starfield(R, N, occ) {
  const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const t = R.t;
  const par = R.rideS * 5;
  for (let i = 0; i < N; i++) {
    const a1 = hash(i, 0.1); const b1 = hash(i, 1.7); const cc = hash(i, 3.9);
    const px = ((a1 * W + par * (0.1 + cc * 0.35)) % (W + 40)) - 20;
    const py = b1 * H;
    if (occ && Math.hypot(px - occ[0], py - occ[1]) < occ[2]) continue;
    const tw = 0.6 + 0.4 * Math.sin(t * 0.05 + i * 1.7);
    ctx.fillStyle = `hsla(210,30%,92%,${((0.05 + 0.12 * cc) * tw * A).toFixed(3)})`;
    ctx.fillRect(px, py, 1 + cc, 1 + cc);
  }
}

// A glowing line that follows the track at a fixed world offset (side, vert) — it
// converges toward the vanishing point with depth, so it reads as a rail.
export function rail(R, side, vert, hue, baseA, lw) {
  const ctx = R.ctx;
  ctx.beginPath();
  let started = false;
  for (let z = R.znear + 0.15; z <= R.zfar; z *= 1.10) {
    const pr = R.project(side, vert, z);
    if (!started) { ctx.moveTo(pr[0], pr[1]); started = true; } else ctx.lineTo(pr[0], pr[1]);
  }
  ctx.strokeStyle = `hsla(${hue},95%,62%,${(baseA * R.alpha).toFixed(3)})`;
  ctx.lineWidth = lw || 2;
  ctx.stroke();
}

// Scrolling "gates" along the track (rings/rungs spaced by world arc-length).
function gates(R, cb) {
  const spacing = R.gateSpacing || 2.4;
  const off = ((R.rideS % spacing) + spacing) % spacing;
  for (let i = 0; i < 18; i++) {
    const z = R.znear + (i * spacing - off);
    if (z < R.znear + 0.2 || z > R.zfar) continue;
    const fade = Math.max(0, Math.min(1, (R.zfar - z) / (R.zfar - R.zfog0)));
    const near = 1 - Math.min(1, z / R.zfog0);
    cb(z, fade, near);
  }
}

// ---- COSMOS: the physics-based space ride (techno / high-BPM) ----
// NB: one more act — the Event Horizon plunge — is appended to this list further down,
// where it is defined. Read the COSMOS tour as this array plus that.
const COSMOS = [
  {
    // Deep space cruise — the connective "travelling" act: dense radial star streaks
    // (warp motion blur) with distant nebula haze for depth. Warp speed rides energy.
    id: 'starcruise', name: 'Deep Space', hue: 210, bg: [2, 3, 8],
    colors: [[180, 200, 255], [255, 220, 180], [150, 210, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy;
      const c = R.center(R.zfar * 0.6);
      const vx = cx + (c[0] - cx) * 0.7; const vy = cy + (c[1] - cy) * 0.7;
      const maxR = Math.hypot(W, H) * 0.62;
      const flow = R.rideS * 0.05 + R.t * 0.001;
      const warp = 0.7 + R.speed * 1.1 + k * 0.5;
      ctx.globalCompositeOperation = 'lighter';
      // distant drifting nebula haze (a few slow clouds)
      for (let n = 0; n < 3; n++) {
        const a1 = hash(n, 2.1);
        const nx = fract(a1 + R.rideS * 0.004 * (0.4 + n * 0.2)) * W;
        const ny = H * (0.22 + 0.56 * hash(n, 5.3));
        const nr = Math.min(W, H) * (0.3 + 0.18 * n);
        const hue = n === 1 ? 268 : (n === 2 ? 22 : 200);
        const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
        g.addColorStop(0, `hsla(${hue},60%,52%,${(0.05 * A).toFixed(3)})`);
        g.addColorStop(1, `hsla(${hue},60%,40%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(nx, ny, nr, 0, 6.2832); ctx.fill();
      }
      // radial star streaks (subtle blueshift ahead → deeper blue toward the edges)
      const NS = 360;
      for (let i = 0; i < NS; i++) {
        const a1 = hash(i, 0.0); const b1 = hash(i, 1.3); const cc = hash(i, 3.7);
        const ang = a1 * 6.2832;
        const ph = fract(b1 + flow * (0.5 + cc));
        const r = Math.pow(ph, 2.2) * maxR;
        if (r < 3) continue;
        const dx = Math.cos(ang); const dy = Math.sin(ang);
        const len = r * 0.05 * warp + 1;
        const rf = r / maxR;
        const bri = (0.12 + 0.5 * cc) * Math.min(1, (1 - ph) * 4) * Math.min(1, ph * 10);
        if (bri <= 0.012) continue;
        ctx.strokeStyle = `hsla(210,${(15 + rf * 30).toFixed(0)}%,${(92 - rf * 16).toFixed(0)}%,${(bri * A).toFixed(3)})`;
        ctx.lineWidth = 0.6 + cc * 0.8;
        ctx.beginPath(); ctx.moveTo(vx + dx * r, vy + dy * r);
        ctx.lineTo(vx + dx * (r + len), vy + dy * (r + len)); ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Emission nebula — layered Hα (pink/red) + O III (teal) + reflection (blue) gas,
    // dark Bok globules, and embedded newborn stars with diffraction spikes.
    id: 'nebula', name: 'Emission Nebula', hue: 330, bg: [6, 4, 12],
    colors: [[255, 120, 160], [120, 220, 220], [150, 180, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0; const t = R.t;
      if (this._pan === undefined) this._pan = 0;
      this._pan += 0.0006 + R.speed * 0.0016; const pan = this._pan;
      ctx.globalCompositeOperation = 'lighter';
      // [xFrac, yFrac, scale, hue, sat] — emission-line palette
      const clouds = [
        [0.30, 0.42, 0.55, 338, 70], [0.66, 0.55, 0.62, 180, 55], [0.48, 0.34, 0.48, 225, 60],
        [0.20, 0.68, 0.40, 300, 55], [0.80, 0.30, 0.42, 20, 55],
      ];
      for (let i = 0; i < clouds.length; i++) {
        const cl = clouds[i];
        const cx2 = (fract(cl[0] + pan * (0.3 + i * 0.1)) * (W * 1.3)) - W * 0.15;
        const cy2 = cl[1] * H + Math.sin(t * 0.01 + i) * H * 0.02;
        const rad = Math.min(W, H) * cl[2];
        const br = 0.10 + 0.04 * Math.sin(t * 0.02 + i) + k * 0.03;
        const g = ctx.createRadialGradient(cx2, cy2, 0, cx2, cy2, rad);
        g.addColorStop(0, `hsla(${cl[3]},${cl[4]}%,60%,${(br * A).toFixed(3)})`);
        g.addColorStop(0.5, `hsla(${cl[3]},${cl[4]}%,45%,${(br * 0.4 * A).toFixed(3)})`);
        g.addColorStop(1, `hsla(${cl[3]},${cl[4]}%,35%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx2, cy2, rad, 0, 6.2832); ctx.fill();
      }
      // dark Bok globules
      ctx.globalCompositeOperation = 'source-over';
      for (let i = 0; i < 5; i++) {
        const a1 = hash(i, 1.7);
        const bx = fract(a1 + pan * 0.5) * W; const by = (0.3 + 0.5 * hash(i, 2.3)) * H;
        const br = Math.min(W, H) * (0.04 + 0.05 * a1);
        const g = ctx.createRadialGradient(bx, by, 0, bx, by, br);
        g.addColorStop(0, `rgba(3,2,6,${(0.6 * A).toFixed(3)})`); g.addColorStop(1, 'rgba(3,2,6,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, br, 0, 6.2832); ctx.fill();
      }
      // embedded stars twinkling; the brightest get diffraction spikes
      ctx.globalCompositeOperation = 'lighter';
      const NS = 90;
      for (let i = 0; i < NS; i++) {
        const a1 = hash(i, 0.0); const b1 = hash(i, 1.3); const cc = hash(i, 3.7);
        const sx = fract(a1 + R.rideS * 0.01 * (0.4 + cc)) * W; const sy = b1 * H;
        const tw = 0.5 + 0.5 * Math.sin(t * 0.05 + i * 1.3);
        const br = (0.2 + 0.6 * cc) * tw; const sz = 1 + cc * 1.6;
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, sz * 3);
        g.addColorStop(0, `hsla(205,40%,98%,${(br * A).toFixed(3)})`); g.addColorStop(1, 'hsla(205,40%,90%,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, sz * 3, 0, 6.2832); ctx.fill();
        if (cc > 0.82) {
          ctx.strokeStyle = `hsla(205,25%,96%,${(br * 0.5 * A).toFixed(3)})`; ctx.lineWidth = 0.7;
          ctx.beginPath(); ctx.moveTo(sx - sz * 4, sy); ctx.lineTo(sx + sz * 4, sy);
          ctx.moveTo(sx, sy - sz * 4); ctx.lineTo(sx, sy + sz * 4); ctx.stroke();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Spiral galaxy flythrough — log-spiral density-wave arms with differential
    // rotation (inner spins faster), warm bulge, blue new-star arms + pink H II
    // knots, and dark dust lanes leading the arms.
    id: 'galaxy', name: 'Spiral Galaxy', hue: 220, bg: [3, 3, 10],
    colors: [[200, 215, 255], [255, 210, 160], [180, 160, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0; const t = R.t;
      const c = R.center(R.zfar * 0.5);
      const gx = R.cx + (c[0] - R.cx) * 0.6 - W * 0.04;
      const gy = R.cy + (c[1] - R.cy) * 0.6 - H * 0.03;
      const scale = Math.min(W, H) * (0.54 + 0.05 * Math.sin(R.rideS * 0.03));
      const incl = 0.40; const tilt = -0.5 + (R.bendX || 0) * 0.18;
      if (this._grot === undefined) this._grot = 0;
      this._grot += 0.0015 + R.speed * 0.001; const rot = this._grot;
      const omega = (rr) => rot * (0.5 + 0.7 / (rr + 0.25));   // differential rotation
      starfield(R, 80, [gx, gy, scale * 0.85]);
      ctx.save(); ctx.translate(gx, gy); ctx.rotate(tilt);
      ctx.globalCompositeOperation = 'lighter';
      // faint disc haze — the body of the galaxy so the arms sit in something
      ctx.save(); ctx.scale(1, incl);
      const haze = ctx.createRadialGradient(0, 0, scale * 0.08, 0, 0, scale);
      haze.addColorStop(0, `hsla(40,45%,56%,${(0.10 * A).toFixed(3)})`);
      haze.addColorStop(0.5, `hsla(34,45%,46%,${(0.05 * A).toFixed(3)})`);
      haze.addColorStop(1, 'hsla(220,50%,42%,0)');
      ctx.fillStyle = haze; ctx.beginPath(); ctx.arc(0, 0, scale, 0, 6.2832); ctx.fill();
      // warm bulge
      const bulge = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * 0.45);
      bulge.addColorStop(0, `hsla(46,65%,86%,${(0.5 * A).toFixed(3)})`);
      bulge.addColorStop(0.25, `hsla(42,62%,64%,${(0.18 * A).toFixed(3)})`);
      bulge.addColorStop(1, 'hsla(30,55%,42%,0)');
      ctx.fillStyle = bulge; ctx.beginPath(); ctx.arc(0, 0, scale * 0.45, 0, 6.2832); ctx.fill();
      ctx.restore();
      // spiral-arm + disc stars (dense; ~30% inter-arm sprinkle fills the disc)
      const N = 2400;
      for (let i = 0; i < N; i++) {
        const a1 = hash(i, 0.0); const b1 = hash(i, 4.17); const cc = hash(i, 7.3); const d1 = hash(i, 2.9);
        const arm = i % 2;
        const rr = Math.pow(a1, 0.62);
        const interArm = d1 < 0.28;
        let th = interArm ? a1 * 6.2832 : arm * Math.PI + 3.4 * rr + (b1 - 0.5) * (0.36 * (1 - rr) + 0.12);
        th += omega(rr);
        const R2 = rr * scale;
        const x = Math.cos(th) * R2; const y = Math.sin(th) * R2 * incl;
        const twk = 0.6 + 0.4 * Math.sin(t * 0.05 + i);
        const edge = Math.min(1, (1 - rr) * 2.5);
        let h; let s; let l; let br; let sz;
        if (rr < 0.2) { h = 46; s = 55; l = 84; br = 0.5; sz = 1.4; }
        else if (interArm) { h = 40; s = 25; l = 66; br = 0.18; sz = 1.0; }
        else if (cc > 0.92) { h = 330; s = 72; l = 74; br = 0.7; sz = 1.8; }   // H II pink
        else if (cc > 0.5) { h = 212; s = 60; l = 88; br = 0.55; sz = 1.3; }   // blue OB
        else { h = 44; s = 32; l = 70; br = 0.3; sz = 1.0; }                   // older stars
        br *= twk * edge; if (br <= 0.02) continue;
        ctx.fillStyle = `hsla(${h},${s}%,${l}%,${(br * A).toFixed(3)})`;
        const S = sz + cc * 1.0;
        ctx.fillRect(x - S * 0.5, y - S * 0.5, S, S);
      }
      // bright clustered knots (OB associations + H II regions) along the arms
      for (let i = 0; i < 22; i++) {
        const a1 = hash(i, 11.1); const b1 = hash(i, 13.3);
        const arm = i % 2; const rr = 0.25 + 0.7 * a1;
        const th = arm * Math.PI + 3.4 * rr + (b1 - 0.5) * 0.2 + omega(rr);
        const x = Math.cos(th) * rr * scale; const y = Math.sin(th) * rr * scale * incl;
        const pink = hash(i, 5.5) > 0.6; const h = pink ? 330 : 205; const s = pink ? 70 : 60;
        const kr = scale * (0.02 + 0.02 * hash(i, 3.3));
        const g = ctx.createRadialGradient(x, y, 0, x, y, kr);
        g.addColorStop(0, `hsla(${h},${s}%,80%,${(0.2 * A).toFixed(3)})`); g.addColorStop(1, `hsla(${h},${s}%,60%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, kr, 0, 6.2832); ctx.fill();
      }
      // (No dark dust lanes: on a black field a dark stroke gouges out the stars
      // and reads as a hard black "S" rather than dust — the disc haze + inter-arm
      // sprinkle carry the body instead.)
      // steady bright nucleus (barely reacts to the beat)
      ctx.globalCompositeOperation = 'lighter';
      const nuc = ctx.createRadialGradient(0, 0, 0, 0, 0, scale * 0.1);
      nuc.addColorStop(0, `hsla(48,72%,97%,${((0.55 + k * 0.06) * A).toFixed(3)})`);
      nuc.addColorStop(1, 'hsla(45,72%,72%,0)');
      ctx.fillStyle = nuc; ctx.beginPath(); ctx.arc(0, 0, scale * 0.1, 0, 6.2832); ctx.fill();
      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Wormhole (exterior) — the Interstellar "marble": a dark glass sphere in a
    // starfield showing a gravitationally-compressed view of the far side (whole sky
    // squeezed inside, densest at the rim), a bright lensed edge (Einstein ring) and
    // specular glints. You drift toward it; its sequel is the Transit act.
    id: 'wormhole', name: 'Wormhole', hue: 210, bg: [1, 2, 6],
    colors: [[150, 180, 230], [200, 215, 255], [120, 200, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0; const t = R.t;
      const c = R.center(R.zfar * 0.5);
      const sx = R.cx + (c[0] - R.cx) * 0.5; const sy = R.cy + (c[1] - R.cy) * 0.5;
      const Rs = Math.min(W, H) * (0.26 + 0.015 * Math.sin(R.rideS * 0.04));
      if (this._wr === undefined) this._wr = 0;
      this._wr += 0.0016 + R.speed * 0.002; const rot = this._wr;
      ctx.globalCompositeOperation = 'lighter';
      starfield(R, 170, [sx, sy, Rs * 1.03]);
      // ---- inside the sphere (clipped): compressed lensed galaxy view ----
      ctx.save(); ctx.beginPath(); ctx.arc(sx, sy, Rs, 0, 6.2832); ctx.clip();
      const ih = ctx.createRadialGradient(sx, sy, 0, sx, sy, Rs);
      ih.addColorStop(0, `rgba(10,14,26,${(0.5 * A).toFixed(3)})`);
      ih.addColorStop(0.7, `rgba(5,7,16,${(0.7 * A).toFixed(3)})`);
      ih.addColorStop(1, `rgba(2,3,8,${(0.85 * A).toFixed(3)})`);
      ctx.globalCompositeOperation = 'source-over'; ctx.fillStyle = ih; ctx.fillRect(sx - Rs, sy - Rs, Rs * 2, Rs * 2);
      ctx.globalCompositeOperation = 'lighter';
      const NI = 260;
      for (let i = 0; i < NI; i++) {
        const a1 = hash(i, 0.2); const b1 = hash(i, 3.71); const cc = hash(i, 7.13);
        const ang = a1 * 6.2832 + rot * (0.4 + b1 * 0.6);
        const rr = Rs * Math.pow(b1, 0.32);              // compress toward the rim
        const px = sx + Math.cos(ang) * rr; const py = sy + Math.sin(ang) * rr;
        const tw = 0.5 + 0.5 * Math.sin(t * 0.05 + i);
        const rimb = Math.min(1, (rr / Rs) * (rr / Rs));
        const br = (0.1 + 0.5 * cc) * tw * (0.4 + 0.6 * rimb);
        ctx.fillStyle = (cc > 0.85) ? `hsla(28,60%,72%,${(br * A).toFixed(3)})` : `hsla(210,25%,92%,${(br * A).toFixed(3)})`;
        const sz = (cc > 0.85) ? 1.6 : 1.1; ctx.fillRect(px, py, sz, sz);
      }
      for (let g = 0; g < 3; g++) {
        const ang = rot * (0.6 + g * 0.2) + g * 2.1; const rr = Rs * (0.35 + g * 0.16);
        const gx = sx + Math.cos(ang) * rr; const gy = sy + Math.sin(ang) * rr; const gr = Rs * (0.12 + g * 0.04);
        const hue = (g !== 1) ? 26 : 200;
        const gg = ctx.createRadialGradient(gx, gy, 0, gx, gy, gr);
        gg.addColorStop(0, `hsla(${hue},65%,68%,${(0.14 * A).toFixed(3)})`); gg.addColorStop(1, `hsla(${hue},65%,50%,0)`);
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(gx, gy, gr, 0, 6.2832); ctx.fill();
      }
      ctx.restore();
      // ---- glass rim: fresnel edge + Einstein ring + specular glints ----
      ctx.globalCompositeOperation = 'lighter';
      const fringe = ctx.createRadialGradient(sx, sy, Rs * 0.86, sx, sy, Rs * 1.04);
      fringe.addColorStop(0, 'hsla(205,80%,80%,0)');
      fringe.addColorStop(0.7, `hsla(205,85%,82%,${(0.10 * A).toFixed(3)})`);
      fringe.addColorStop(1, 'hsla(205,80%,70%,0)');
      ctx.fillStyle = fringe; ctx.beginPath(); ctx.arc(sx, sy, Rs * 1.04, 0, 6.2832); ctx.fill();
      ctx.lineWidth = Math.max(1.2, Rs * 0.014);
      ctx.strokeStyle = `hsla(200,60%,92%,${(0.3 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, Rs, 0, 6.2832); ctx.stroke();
      ctx.lineWidth = Rs * 0.03; ctx.strokeStyle = `hsla(200,40%,98%,${(0.4 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, Rs * 0.98, -2.5, -1.3); ctx.stroke();
      ctx.strokeStyle = `hsla(30,70%,85%,${(0.22 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, Rs * 0.98, 0.8, 1.7); ctx.stroke();
      const hsx = sx - Rs * 0.5; const hsy = sy - Rs * 0.62;
      const hg = ctx.createRadialGradient(hsx, hsy, 0, hsx, hsy, Rs * 0.16);
      hg.addColorStop(0, `hsla(200,40%,99%,${(0.35 * A).toFixed(3)})`); hg.addColorStop(1, 'hsla(200,40%,90%,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(hsx, hsy, Rs * 0.16, 0, 6.2832); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Wormhole (transit) — the view from INSIDE the throat: deep black, fine stars
    // streaking radially past, galaxies + nebulae drifting by, dark curved throat
    // walls sweeping in at the edges, and liquid-chrome specular streaks (teal + warm)
    // flowing along the tube. You're falling THROUGH it.
    id: 'wormtransit', name: 'Wormhole · Transit', hue: 205, bg: [2, 3, 8],
    colors: [[150, 180, 230], [200, 215, 255], [120, 200, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy;
      const c = R.center(R.zfar * 0.6);
      const vx = cx + (c[0] - cx) * 0.6; const vy = cy + (c[1] - cy) * 0.6;
      const maxR = Math.hypot(W, H) * 0.62;
      if (this._wt === undefined) this._wt = 0;
      this._wt += 0.0009 + R.speed * 0.0016;
      if (this._wt > 62831) this._wt -= 62831;
      const rot = this._wt;
      const flow = R.rideS * 0.06 + R.t * 0.0008;
      const warp = 0.6 + R.speed * 0.9 + k * 0.15;
      // 1) fine starfield streaking radially outward
      ctx.globalCompositeOperation = 'lighter';
      const NS = 300;
      for (let i = 0; i < NS; i++) {
        const a1 = hash(i, 0.0); const b1 = hash(i, 1.3); const cc = hash(i, 3.7);
        const ang = a1 * 6.2832 + rot * (0.4 + b1 * 0.5);
        const ph = fract(b1 + flow * (0.5 + cc));
        const r = Math.pow(ph, 2.1) * maxR;
        if (r < 4) continue;
        const dx = Math.cos(ang); const dy = Math.sin(ang);
        const len = r * 0.05 * warp + 1;
        const bri = (0.12 + 0.5 * cc) * Math.min(1, (1 - ph) * 4) * Math.min(1, ph * 8);
        if (bri <= 0.012) continue;
        ctx.strokeStyle = (cc > 0.86) ? `hsla(30,60%,74%,${(bri * A).toFixed(3)})` : `hsla(210,25%,92%,${(bri * A).toFixed(3)})`;
        ctx.lineWidth = 0.6 + cc * 0.7;
        ctx.beginPath(); ctx.moveTo(vx + dx * r, vy + dy * r);
        ctx.lineTo(vx + dx * (r + len), vy + dy * (r + len)); ctx.stroke();
      }
      // 2) galaxies + nebulae drifting past as landmarks
      const NG = 11;
      for (let g = 0; g < NG; g++) {
        const a1 = hash(g, 1.3); const b1 = hash(g, 0.7); const cc = hash(g, 5.17);
        const ang = a1 * 6.2832 + rot * (0.5 + b1 * 0.6);
        const ph = fract(b1 * 0.7 + flow * 0.5 * (0.6 + cc));
        const r = Math.pow(ph, 1.7) * maxR * 1.05;
        const edge = Math.min(1, (1 - ph) * 3) * Math.min(1, ph * 5);
        if (edge <= 0.02) continue;
        const gx = vx + Math.cos(ang) * r; const gy = vy + Math.sin(ang) * r;
        const sz = (6 + cc * 22) * (0.4 + ph * 1.6);
        const warm = cc > 0.5; const hue = warm ? 22 + cc * 18 : 200 + cc * 30;
        const sat = warm ? 70 : 45; const aG = (0.06 + 0.10 * cc) * edge;
        ctx.save(); ctx.translate(gx, gy); ctx.rotate(ang); ctx.scale(1 + ph * warp * 0.8, 1);
        const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, sz);
        gg.addColorStop(0, `hsla(${hue.toFixed(0)},${sat}%,74%,${aG.toFixed(3)})`);
        gg.addColorStop(0.5, `hsla(${(hue + 10).toFixed(0)},${sat}%,56%,${(aG * 0.4).toFixed(3)})`);
        gg.addColorStop(1, `hsla(${hue.toFixed(0)},${sat}%,46%,0)`);
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, sz, 0, 6.2832); ctx.fill();
        ctx.restore();
        ctx.fillStyle = `hsla(${hue.toFixed(0)},${sat}%,90%,${(aG * 0.7 * A).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(gx, gy, 1.2 + ph * 2, 0, 6.2832); ctx.fill();
      }
      // 3) liquid-chrome specular streaks flowing along the throat (teal + warm)
      const NC = 34;
      for (let i = 0; i < NC; i++) {
        const a1 = hash(i, 2.7); const b1 = hash(i, 9.13); const cc = hash(i, 2.17);
        const ang = a1 * 6.2832 + rot * 0.4;
        const ph = fract(b1 + flow * (0.6 + cc));
        const r = Math.pow(ph, 1.7) * maxR * 1.05;
        const edge = Math.min(1, (1 - ph) * 3) * Math.min(1, ph * 6);
        if (r < maxR * 0.28 || edge <= 0.03) continue;
        const dx = Math.cos(ang); const dy = Math.sin(ang); const len = r * 0.09 * warp + 3;
        const teal = cc > 0.55; const hue = teal ? 165 + cc * 30 : 32; const sat = teal ? 70 : 65;
        ctx.strokeStyle = `hsla(${hue.toFixed(0)},${sat}%,80%,${(edge * 0.32 * A).toFixed(3)})`;
        ctx.lineWidth = 1 + cc * 1.6;
        ctx.beginPath(); ctx.moveTo(vx + dx * r, vy + dy * r);
        ctx.lineTo(vx + dx * (r + len), vy + dy * (r + len)); ctx.stroke();
      }
      // 4) dark curved throat walls sweeping in from the sides (with faint rim light)
      ctx.globalCompositeOperation = 'source-over';
      const wall = (wx, wy, wr, sign) => {
        const wg = ctx.createRadialGradient(wx, wy, wr * 0.25, wx, wy, wr);
        wg.addColorStop(0, `rgba(2,3,8,${(0.9 * A).toFixed(3)})`);
        wg.addColorStop(0.7, `rgba(2,3,8,${(0.42 * A).toFixed(3)})`);
        wg.addColorStop(1, 'rgba(2,3,8,0)');
        ctx.fillStyle = wg; ctx.beginPath(); ctx.arc(wx, wy, wr, 0, 6.2832); ctx.fill();
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = `hsla(180,60%,62%,${(0.05 * A).toFixed(3)})`;
        ctx.lineWidth = 2; ctx.beginPath();
        ctx.arc(wx, wy, wr * 0.82, sign > 0 ? -0.7 : 2.5, sign > 0 ? 0.7 : 3.9); ctx.stroke();
        ctx.globalCompositeOperation = 'source-over';
      };
      wall(-W * 0.16 + R.bendX * W * 0.14, H * 0.32, W * 0.72, 1);
      wall(W * 1.16 + R.bendX * W * 0.14, H * 0.30, W * 0.72, -1);
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Pulsar — a neutron star with a dipole magnetosphere and two relativistic
    // lighthouse beams sweeping from the magnetic poles (nudged by the beat). The
    // sweep frequency stays sub-2 Hz so it reads as a lighthouse, not a strobe.
    id: 'pulsar', name: 'Pulsar', hue: 205, bg: [2, 4, 10],
    colors: [[180, 210, 255], [130, 180, 255], [220, 235, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const c = R.center(R.zfar * 0.5);
      const sx = R.cx + (c[0] - R.cx) * 0.55; const sy = R.cy + (c[1] - R.cy) * 0.55;
      const base = Math.min(W, H);
      ctx.globalCompositeOperation = 'lighter';
      starfield(R, 150, null);
      if (this._pph === undefined) this._pph = 0;
      this._pph += 0.055 + R.speed * 0.02 + k * 0.05; const ph = this._pph;
      // magnetosphere field loops
      for (let f = 1; f <= 4; f++) {
        const rr = base * 0.05 * f;
        ctx.strokeStyle = `hsla(205,70%,66%,${((0.06 / f) * A).toFixed(3)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(sx, sy, rr, rr * 0.55, ph * 0.2, 0, 6.2832); ctx.stroke();
      }
      // two lighthouse beams from opposite poles
      const beamLen = Math.hypot(W, H) * 0.75;
      for (let p = 0; p < 2; p++) {
        const dir = ph + p * Math.PI; const ax = Math.cos(dir); const ay = Math.sin(dir) * 0.55;
        const facing = 0.5 + 0.5 * Math.cos(dir - Math.PI * 0.5);
        const bA = (0.04 + 0.2 * facing) * (0.75 + 0.35 * k);
        const tipx = sx + ax * beamLen; const tipy = sy + ay * beamLen;
        const perpx = -ay; const perpy = ax; const bw = 0.10;
        const g = ctx.createLinearGradient(sx, sy, tipx, tipy);
        g.addColorStop(0, `hsla(205,95%,85%,${(bA * A).toFixed(3)})`); g.addColorStop(1, 'hsla(210,95%,70%,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(sx, sy);
        ctx.lineTo(tipx + perpx * bw * beamLen, tipy + perpy * bw * beamLen);
        ctx.lineTo(tipx - perpx * bw * beamLen, tipy - perpy * bw * beamLen); ctx.closePath(); ctx.fill();
      }
      // the neutron star: brilliant blue-white point
      const nr = base * 0.02 * (1 + k * 0.2);
      const g2 = ctx.createRadialGradient(sx, sy, 0, sx, sy, nr * 5);
      g2.addColorStop(0, `hsla(205,85%,99%,${(0.9 * A).toFixed(3)})`);
      g2.addColorStop(0.3, `hsla(205,95%,82%,${(0.3 * A).toFixed(3)})`);
      g2.addColorStop(1, 'hsla(210,95%,62%,0)');
      ctx.fillStyle = g2; ctx.beginPath(); ctx.arc(sx, sy, nr * 5, 0, 6.2832); ctx.fill();
      ctx.fillStyle = `hsla(200,60%,99%,${(0.95 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, nr, 0, 6.2832); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Black hole (Gargantua) — a gravitationally-lensed accretion disk whose far side
    // arcs OVER and UNDER the shadow (photon lensing), a bright photon ring, Doppler
    // beaming (approaching side bluer/brighter) and frame-dragged infalling matter.
    id: 'blackhole', name: 'Black Hole', hue: 32, bg: [3, 2, 6],
    colors: [[255, 214, 150], [255, 150, 90], [255, 236, 190]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha;
      const c = R.center(R.zfar * 0.5);
      const sx = R.cx + (c[0] - R.cx) * 0.55; const sy = R.cy + (c[1] - R.cy) * 0.55;
      // No beat reactivity — Gargantua just hangs there serenely as you ride past.
      const Rs = Math.min(W, H) * (0.15 + 0.01 * Math.sin(R.rideS * 0.03));
      const tilt = (R.bendX || 0) * 0.15; const thin = 0.16;
      // Published for the match cut into the plunge (see `matchTo` there): where this
      // shadow is and how big, as fractions of the screen rather than pixels, so the
      // handover survives a resize and doesn't care what resolution either act ran at.
      const sh = this._shadow || (this._shadow = { fr: 0, dx: 0, dy: 0 });
      sh.fr = Rs / (Math.min(W, H) * 0.5); sh.dx = sx - R.cx; sh.dy = sy - R.cy;
      if (this._fd === undefined) this._fd = 0; this._fd += 0.004 + R.speed * 0.004; const fd = this._fd;
      // faint lensed starfield (stars near the shadow bend out to a ring)
      ctx.globalCompositeOperation = 'lighter';
      const NS = 140;
      for (let i = 0; i < NS; i++) {
        const a1 = hash(i, 0.1); const b1 = hash(i, 1.7); const cc = hash(i, 3.9);
        let px = fract(a1 + R.rideS * 0.004) * W; let py = b1 * H;
        const dx = px - sx; const dy = py - sy; const d = Math.hypot(dx, dy);
        if (d < Rs * 1.05) { const ang = Math.atan2(dy, dx); const nd = Rs * 1.05 + (Rs * 1.05 - d) * 0.4; px = sx + Math.cos(ang) * nd; py = sy + Math.sin(ang) * nd; }
        const tw = 0.5 + 0.5 * Math.sin(R.t * 0.05 + i * 1.7);
        ctx.fillStyle = `hsla(210,30%,92%,${((0.05 + 0.12 * cc) * tw * A).toFixed(3)})`; ctx.fillRect(px, py, 1 + cc, 1 + cc);
      }
      const rOut = Rs * 3.4;
      const disk = () => {
        ctx.save(); ctx.translate(sx, sy); ctx.rotate(tilt); ctx.scale(1, thin);
        const g = ctx.createRadialGradient(0, 0, Rs * 0.95, 0, 0, rOut);
        g.addColorStop(0, 'hsla(48,95%,92%,0)');
        g.addColorStop(0.08, `hsla(50,97%,92%,${(0.5 * A).toFixed(3)})`);
        g.addColorStop(0.32, `hsla(34,92%,64%,${(0.3 * A).toFixed(3)})`);
        g.addColorStop(0.7, `hsla(24,88%,50%,${(0.12 * A).toFixed(3)})`);
        g.addColorStop(1, 'hsla(20,85%,42%,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, rOut, 0, 6.2832); ctx.fill(); ctx.restore();
      };
      // back half of the disk (above the shadow)
      ctx.globalCompositeOperation = 'lighter';
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, sy); ctx.clip(); disk(); ctx.restore();
      // lensed halo — the far side wrapped into a bright ring hugging the shadow
      ctx.save(); ctx.translate(sx, sy); ctx.rotate(tilt);
      const hg = ctx.createRadialGradient(0, 0, Rs * 1.0, 0, 0, Rs * 1.85);
      hg.addColorStop(0, `hsla(46,96%,90%,${(0.5 * A).toFixed(3)})`);
      hg.addColorStop(0.5, `hsla(34,92%,66%,${(0.16 * A).toFixed(3)})`);
      hg.addColorStop(1, 'hsla(28,90%,55%,0)');
      ctx.fillStyle = hg; ctx.beginPath(); ctx.arc(0, 0, Rs * 1.85, 0, 6.2832); ctx.arc(0, 0, Rs * 0.98, 0, 6.2832, true); ctx.fill();
      ctx.restore();
      // event-horizon shadow
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(0,0,0,${(0.99 * A).toFixed(3)})`; ctx.beginPath(); ctx.arc(sx, sy, Rs, 0, 6.2832); ctx.fill();
      // front half of the disk (over the shadow)
      ctx.globalCompositeOperation = 'lighter';
      ctx.save(); ctx.beginPath(); ctx.rect(0, sy, W, H - sy); ctx.clip(); disk(); ctx.restore();
      // photon ring + Doppler-beamed (bluer/brighter) approaching side
      ctx.lineWidth = Math.max(1.4, Rs * 0.05);
      ctx.strokeStyle = `hsla(46,90%,92%,${(0.42 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(sx, sy, Rs, 0, 6.2832); ctx.stroke();
      ctx.strokeStyle = `hsla(200,95%,95%,${(0.5 * A).toFixed(3)})`;
      ctx.lineWidth = Rs * 0.06; ctx.beginPath(); ctx.arc(sx, sy, Rs, 2.2, 4.1); ctx.stroke();
      // frame-dragged infalling matter (spaghettification streaks spiralling in)
      for (let i = 0; i < 7; i++) {
        const a0 = fd * 1.4 + (i / 7) * 6.2832;
        ctx.strokeStyle = `hsla(38,90%,78%,${(0.06 * A).toFixed(3)})`; ctx.lineWidth = 1;
        ctx.beginPath(); let st = false;
        for (let s2 = 0; s2 <= 10; s2++) {
          const f2 = s2 / 10; const rr = Rs * (2.6 - f2 * 1.6); const th = a0 + f2 * 2.2;
          const x = sx + Math.cos(th) * rr; const y = sy + Math.sin(th) * rr * (thin + 0.5 * (1 - thin));
          if (!st) { ctx.moveTo(x, y); st = true; } else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Supernova — beat-triggered core-collapse: a neutrino flash, expanding shock
    // shells (Sedov-Taylor), radial ejecta streaks, and a persistent remnant of
    // glowing filaments. The blast fires on strong beats (with a cooldown).
    id: 'supernova', name: 'Supernova', hue: 20, bg: [4, 3, 10],
    colors: [[255, 220, 150], [255, 140, 90], [180, 200, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0; const t = R.t;
      const c = R.center(R.zfar * 0.5);
      const sx = R.cx + (c[0] - R.cx) * 0.5; const sy = R.cy + (c[1] - R.cy) * 0.5;
      const base = Math.min(W, H);
      const S = this._sn || (this._sn = { shells: [], ej: [], flash: 0, last: -9999 });
      if (R.beat && k > 0.72 && t - S.last > 34) {
        S.last = t; S.flash = Math.min(0.32, 0.2 + R.energy * 0.3);
        S.shells.push({ r: base * 0.02, life: 1 });
        const NE = 26;
        for (let e = 0; e < NE; e++) {
          const a = (e / NE) * 6.2832 + hash(e, t * 0.001) * 0.2;
          S.ej.push({ a, r: base * 0.03, v: 2.4 + hash(e, 5.1) * 4.5, life: 1, h: 18 + hash(e, 9.2) * 40 });
        }
        if (S.shells.length > 6) S.shells.shift();
        if (S.ej.length > 240) S.ej.splice(0, S.ej.length - 240);
      }
      S.flash *= 0.9;
      ctx.globalCompositeOperation = 'lighter';
      starfield(R, 90, [sx, sy, base * 0.05]);
      // remnant filaments (persistent, slowly rotating)
      if (this._fil === undefined) this._fil = 0; this._fil += 0.0015; const fp = this._fil;
      for (let i = 0; i < 10; i++) {
        const a0 = (i / 10) * 6.2832 + fp; const rr = base * (0.16 + 0.12 * Math.sin(i * 2.1));
        const x = sx + Math.cos(a0) * rr; const y = sy + Math.sin(a0) * rr * 0.7;
        const h = (i % 2) ? 205 : 20;
        const g = ctx.createRadialGradient(x, y, 0, x, y, base * 0.09);
        g.addColorStop(0, `hsla(${h},70%,60%,${(0.03 * A).toFixed(3)})`); g.addColorStop(1, `hsla(${h},70%,50%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(x, y, base * 0.09, 0, 6.2832); ctx.fill();
      }
      // progenitor / core glow (pulses with energy + flash)
      const cr = base * (0.02 + 0.02 * R.energy + k * 0.02);
      const cg = ctx.createRadialGradient(sx, sy, 0, sx, sy, cr * 5);
      cg.addColorStop(0, `hsla(45,90%,96%,${((0.5 + S.flash) * A).toFixed(3)})`);
      cg.addColorStop(0.3, `hsla(30,95%,70%,${(0.25 * A).toFixed(3)})`);
      cg.addColorStop(1, 'hsla(20,90%,50%,0)');
      ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(sx, sy, cr * 5, 0, 6.2832); ctx.fill();
      // expanding shock shells
      for (let i = S.shells.length - 1; i >= 0; i--) {
        const sh = S.shells[i]; sh.r += base * 0.006 + R.speed * 2; sh.life -= 0.012;
        if (sh.life <= 0) { S.shells.splice(i, 1); continue; }
        const a1 = sh.life * 0.5;
        ctx.strokeStyle = `hsla(${(20 + (1 - sh.life) * 20).toFixed(0)},90%,${(60 + sh.life * 30).toFixed(0)}%,${(a1 * A).toFixed(3)})`;
        ctx.lineWidth = 1.5 + 6 * (1 - sh.life);
        ctx.beginPath(); ctx.ellipse(sx, sy, sh.r, sh.r * 0.82, 0, 0, 6.2832); ctx.stroke();
      }
      // ejecta streaks
      for (let i = S.ej.length - 1; i >= 0; i--) {
        const e = S.ej[i]; e.r += e.v * (1 + R.speed * 0.4); e.life -= 0.014;
        if (e.life <= 0) { S.ej.splice(i, 1); continue; }
        const dx = Math.cos(e.a); const dy = Math.sin(e.a) * 0.82; const len = 6 + e.r * 0.05;
        ctx.strokeStyle = `hsla(${e.h.toFixed(0)},90%,72%,${(e.life * 0.5 * A).toFixed(3)})`;
        ctx.lineWidth = 0.8 + e.life * 1.2;
        ctx.beginPath(); ctx.moveTo(sx + dx * e.r, sy + dy * e.r); ctx.lineTo(sx + dx * (e.r + len), sy + dy * (e.r + len)); ctx.stroke();
      }
      // neutrino flash — a localized bloom around the star, not a full-screen strobe
      if (S.flash > 0.01) {
        const fg = ctx.createRadialGradient(sx, sy, 0, sx, sy, base * 0.9);
        fg.addColorStop(0, `rgba(255,240,210,${(S.flash * 0.5 * A).toFixed(3)})`);
        fg.addColorStop(0.5, `rgba(255,222,182,${(S.flash * 0.13 * A).toFixed(3)})`);
        fg.addColorStop(1, 'rgba(255,222,182,0)');
        ctx.fillStyle = fg; ctx.beginPath(); ctx.arc(sx, sy, base * 0.9, 0, 6.2832); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Earth — a real "Blue Marble": the lit day side with actual continents (filled
    // from coarse Natural Earth coastlines, 3-D clipped to the visible hemisphere),
    // a day/night terminator with city lights on the dark crescent, ice caps, clouds
    // and atmosphere. An 'object' destination the ride arrives at and orbits.
    id: 'earth', name: 'Earth', hue: 205, bg: [2, 5, 12],
    colors: [[120, 180, 255], [90, 200, 150], [235, 245, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy; const Rp = Math.min(W, H) * 0.3; const DEG = Math.PI / 180;
      if (this._er === undefined) this._er = 0;
      this._er += 0.0011 + R.speed * 0.0014; const rot = this._er;
      const tilt = 0.28; const ct = Math.cos(tilt); const st = Math.sin(tilt); // a gentle "from slightly above" 3-D tilt
      const sm = Math.hypot(0.34, 0.22, 0.91); const sun = [0.34 / sm, 0.22 / sm, 0.91 / sm]; // mostly frontal → continents face us, day-lit
      const toView = (lonr, latr) => {
        const cl = Math.cos(latr);
        const x = cl * Math.sin(lonr + rot); const y = Math.sin(latr); const z = cl * Math.cos(lonr + rot);
        return [x, y * ct - z * st, y * st + z * ct];
      };
      const dayOf = (v) => v[0] * sun[0] + v[1] * sun[1] + v[2] * sun[2];
      if (!this._lit) {
        const CL = [
          [51, 0, 3, 5], [48, 2, 3, 6], [50, 8, 3, 7], [52, 13, 3, 6], [45, 9, 3, 5], [41, 12, 2.5, 4],
          [40, -4, 3, 4], [52, 21, 3, 5], [50, 30, 3, 5], [55, 37, 3, 6], [45, 25, 2.5, 4], [41, 29, 2, 4],
          [30, 31, 2, 4], [27, 31, 2, 3], [33, 44, 3, 4], [30, 48, 2.5, 4], [35, 51, 2.5, 4], [24, 54, 2, 3],
          [28, 77, 2.5, 7], [26, 80, 2.5, 5], [22, 88, 2.5, 6], [19, 73, 2.5, 6], [13, 80, 2, 4], [17, 78, 2, 4],
          [23, 72, 2, 4], [11, 77, 2, 3], [31, 74, 2, 3], [24, 67, 2.5, 4], [23, 90, 2, 5], [14, 100, 2.5, 4],
          [11, 106, 2, 4], [3, 101, 2, 3], [-6, 107, 2.5, 5], [15, 121, 2, 3], [39, 116, 3, 7], [31, 121, 2.5, 8],
          [23, 113, 2.5, 7], [30, 104, 2.5, 5], [34, 109, 2, 4], [45, 126, 2, 3], [35, 139, 2, 9], [34, 135, 2, 5],
          [37, 127, 1.8, 6], [56, 44, 2.5, 3], [55, 73, 2.5, 2], [52, 104, 2, 2], [43, 132, 2, 3], [6, 3, 2.5, 4],
          [-26, 28, 2, 3], [-33, 18, 2, 2], [36, 3, 2, 3], [33, -7, 2, 3], [40, -74, 3, 7], [42, -88, 2.5, 5],
          [34, -118, 2.5, 6], [37, -122, 2, 4], [30, -95, 2.5, 4], [25, -80, 2, 3], [19, -99, 2.5, 6],
          [-23, -46, 2.5, 6], [-34, -58, 2, 4], [-12, -77, 2, 3], [-33, 151, 2, 4], [-37, 145, 2, 3], [-31, 116, 2, 2],
        ];
        let tot = 0; for (const c of CL) tot += c[3];
        const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 0.85;
        this._lit = [];
        for (let i = 0; i < 3000; i++) {
          let r = Math.random() * tot; let c = CL[0]; for (const cc of CL) { r -= cc[3]; if (r <= 0) { c = cc; break; } }
          const lat = (c[0] + gauss() * c[2]) * DEG;
          const lon = (c[1] + gauss() * c[2] / Math.max(0.35, Math.cos(c[0] * DEG))) * DEG;
          this._lit.push([lon, lat, 0.25 + Math.random() * 0.7]);
        }
        this._cloud = [];
        for (let i = 0; i < 120; i++) this._cloud.push([Math.random() * 6.2832, (Math.random() - 0.5) * 2.6, 0.016 + Math.random() * 0.03]);
        const gl = document.createElement('canvas'); gl.width = gl.height = 16;
        const gg = gl.getContext('2d'); const gr = gg.createRadialGradient(8, 8, 0, 8, 8, 8);
        gr.addColorStop(0, 'rgba(255,214,140,1)'); gr.addColorStop(0.4, 'rgba(255,210,130,0.45)'); gr.addColorStop(1, 'rgba(255,205,120,0)');
        gg.fillStyle = gr; gg.fillRect(0, 0, 16, 16); this._glow = gl;
        const cs = document.createElement('canvas'); cs.width = cs.height = 32;
        const csx = cs.getContext('2d'); const csg = csx.createRadialGradient(16, 16, 0, 16, 16, 16);
        csg.addColorStop(0, 'rgba(246,250,255,0.85)'); csg.addColorStop(0.5, 'rgba(240,246,255,0.28)'); csg.addColorStop(1, 'rgba(240,246,255,0)');
        csx.fillStyle = csg; csx.fillRect(0, 0, 32, 32); this._cloudSprite = cs;
        // precompute each land ring's centroid latitude → ice vs green
        this._lc = LAND.map((ring) => { let s = 0; for (const p of ring) s += p[1]; return s / ring.length; });
        // major deserts [lat, lon, radiusDeg] — tinted tan over the green land
        this._desert = [[22, 12, 22], [24, 30, 13], [23, 45, 13], [-24, 20, 12], [-25, 133, 20], [40, 87, 16], [32, 55, 12], [37, -112, 10], [-26, -68, 9], [27, 71, 8]];
      }
      const sub = [cx + sun[0] * Rp, cy - sun[1] * Rp];
      // ---- the Moon, orbiting (drawn behind Earth on the far half, in front on the near half) ----
      if (this._moon === undefined) this._moon = 0;
      if (this._mspin === undefined) this._mspin = 0;
      this._moon += 0.0016 + R.speed * 0.001; const ma = this._moon;
      this._mspin += 0.004 + R.speed * 0.002;                  // the Moon turns on its axis
      const MD = Rp * 2.6; const mR = Rp * 0.23;   // Moon ≈¼ Earth (true ratio 0.27); pushed out so it clears the disc
      const mx = cx + Math.cos(ma) * MD; const my = cy - Math.sin(ma) * MD * 0.34; const mz = -Math.sin(ma);
      if (!this._mfeat) {
        this._mfeat = [];
        const maria = [[0.4, 0.35, 0.55], [-0.3, 0.25, 0.42], [0.15, -0.1, 0.4], [0.62, 0.05, 0.32], [-0.5, -0.25, 0.3], [0.05, 0.52, 0.26]];
        for (const m of maria) this._mfeat.push([m[0], m[1], m[2], 1]); // 1 = mare (dark sea)
        for (let i = 0; i < 46; i++) this._mfeat.push([Math.random() * 6.2832, (Math.random() - 0.5) * 2.7, 0.05 + Math.random() * 0.13, 0]); // 0 = crater
      }
      const drawMoon = () => {
        const ms = this._mspin;
        const mv = (lon, lat) => { const c = Math.cos(lat); return [c * Math.sin(lon + ms), Math.sin(lat), c * Math.cos(lon + ms)]; };
        ctx.save(); ctx.globalAlpha = A; ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath(); ctx.arc(mx, my, mR, 0, 6.2832); ctx.clip();
        // lit sphere (highlands), terminator toward the anti-sun side
        const mlx = mx + sun[0] * mR; const mly = my - sun[1] * mR;
        const g = ctx.createRadialGradient(mlx, mly, mR * 0.05, mlx, mly, mR * 2.1);
        g.addColorStop(0, 'rgb(198,195,188)'); g.addColorStop(0.4, 'rgb(150,147,140)'); g.addColorStop(0.62, 'rgb(70,68,64)'); g.addColorStop(0.8, 'rgb(26,25,26)'); g.addColorStop(1, 'rgb(13,13,15)');
        ctx.fillStyle = g; ctx.fillRect(mx - mR, my - mR, mR * 2, mR * 2);
        // surface features that rotate with the Moon (day side only)
        for (let i = 0; i < this._mfeat.length; i++) {
          const f = this._mfeat[i]; const v = mv(f[0], f[1]); if (v[2] <= 0.05) continue;
          const day = v[0] * sun[0] + v[1] * sun[1] + v[2] * sun[2]; if (day <= 0.02) continue;
          const fx = mx + v[0] * mR; const fy = my - v[1] * mR; const fr = f[2] * mR * (0.4 + 0.6 * v[2]);
          const cg = ctx.createRadialGradient(fx, fy, 0, fx, fy, fr);
          if (f[3]) { // mare — soft dark patch
            cg.addColorStop(0, 'rgba(42,42,48,' + (0.55 * Math.min(1, day * 2)).toFixed(3) + ')'); cg.addColorStop(0.7, 'rgba(52,52,58,0.16)'); cg.addColorStop(1, 'rgba(52,52,58,0)');
          } else { // crater — dark floor + a bright sunlit rim
            cg.addColorStop(0, 'rgba(58,56,52,0.5)'); cg.addColorStop(0.55, 'rgba(70,68,64,0.12)'); cg.addColorStop(0.82, 'rgba(216,213,206,' + (0.32 * day).toFixed(3) + ')'); cg.addColorStop(1, 'rgba(216,213,206,0)');
          }
          ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(fx, fy, fr, 0, 6.2832); ctx.fill();
        }
        ctx.restore();
      };
      // deep-space backdrop: a dense starfield + a few distant galaxies
      ctx.globalCompositeOperation = 'lighter';
      starfield(R, 240, [cx, cy, Rp * 1.14]);
      if (!this._gal) { this._gal = []; for (let i = 0; i < 5; i++) this._gal.push([fract(Math.sin(i * 7.3 + 1) * 4123.7), fract(Math.sin(i * 3.1 + 2) * 911.3), 0.5 + fract(Math.sin(i * 5.7) * 77.3), i]); }
      for (const G of this._gal) {
        const gx = G[0] * W; const gy = G[1] * H; if (Math.hypot(gx - cx, gy - cy) < Rp * 1.32) continue; // not over Earth
        const gr = Math.min(W, H) * (0.04 + 0.03 * G[2]); const hue = (G[3] % 2 === 0) ? 28 : 210;
        ctx.save(); ctx.translate(gx, gy); ctx.rotate(G[3] * 1.2); ctx.scale(1, 0.42);
        const gg = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
        gg.addColorStop(0, `hsla(${hue},60%,72%,${(0.09 * A).toFixed(3)})`); gg.addColorStop(0.5, `hsla(${hue},60%,56%,${(0.04 * A).toFixed(3)})`); gg.addColorStop(1, `hsla(${hue},60%,46%,0)`);
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(0, 0, gr, 0, 6.2832); ctx.fill(); ctx.restore();
        ctx.fillStyle = `hsla(${hue},50%,86%,${(0.12 * A).toFixed(3)})`; ctx.beginPath(); ctx.arc(gx, gy, 2, 0, 6.2832); ctx.fill();
      }
      // atmosphere halo (a uniform blue glow around the limb)
      const ah = ctx.createRadialGradient(cx, cy, Rp * 0.97, cx, cy, Rp * 1.26);
      ah.addColorStop(0, 'rgba(90,160,255,0)');
      ah.addColorStop(0.42, 'rgba(96,166,255,' + (0.15 * A).toFixed(3) + ')');
      ah.addColorStop(1, 'rgba(70,140,255,0)');
      ctx.fillStyle = ah; ctx.beginPath(); ctx.arc(cx, cy, Rp * 1.26, 0, 6.2832); ctx.fill();
      if (mz < 0) drawMoon(); // far half of the orbit → behind the Earth
      // ---- globe (clipped) ----
      ctx.save(); ctx.globalAlpha = A;
      ctx.beginPath(); ctx.arc(cx, cy, Rp, 0, 6.2832); ctx.clip();
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = 'rgb(24,84,150)'; ctx.fillRect(cx - Rp, cy - Rp, Rp * 2, Rp * 2);   // flat day ocean
      // continents (real coastlines, front-hemisphere clipped)
      for (let li = 0; li < LAND.length; li++) {
        const ring = LAND[li];
        const vs = new Array(ring.length);
        for (let i = 0; i < ring.length; i++) vs[i] = toView(ring[i][0] * DEG, ring[i][1] * DEG);
        const cp = [];
        for (let i = 0; i < vs.length; i++) {
          const a = vs[i]; const b = vs[(i + 1) % vs.length]; const ai = a[2] > 0; const bi = b[2] > 0;
          if (ai) cp.push([a[0], a[1], false]);
          if (ai !== bi) { const t = a[2] / (a[2] - b[2]); let ix = a[0] + (b[0] - a[0]) * t; let iy = a[1] + (b[1] - a[1]) * t; const m = Math.hypot(ix, iy) || 1; cp.push([ix / m, iy / m, true]); }
        }
        if (cp.length < 3) continue;
        const clat = this._lc[li];
        ctx.fillStyle = (clat > 62 || clat < -58) ? 'rgb(226,232,240)' : 'rgb(74,100,58)';
        ctx.beginPath();
        for (let i = 0; i < cp.length; i++) {
          const cur = cp[i]; const nxt = cp[(i + 1) % cp.length];
          const sx = cx + cur[0] * Rp; const sy = cy - cur[1] * Rp;
          if (i === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
          // Both endpoints on the limb → follow the horizon ARC, not a straight chord.
          if (cur[2] && nxt[2]) {
            const s0 = Math.atan2(-cur[1], cur[0]); const s1 = Math.atan2(-nxt[1], nxt[0]);
            let d = s1 - s0; while (d > Math.PI) d -= 6.2832; while (d < -Math.PI) d += 6.2832;
            ctx.arc(cx, cy, Rp, s0, s0 + d, d < 0);
          }
        }
        ctx.closePath(); ctx.fill();
      }
      // desert tinting (tan over the green land in arid regions)
      for (let i = 0; i < this._desert.length; i++) {
        const D = this._desert[i]; const v = toView(D[1] * DEG, D[0] * DEG); if (v[2] <= 0.1) continue;
        const sx = cx + v[0] * Rp; const sy = cy - v[1] * Rp; const rr = Rp * Math.sin(D[2] * DEG) * (0.5 + 0.5 * v[2]);
        const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, rr);
        g.addColorStop(0, 'rgba(202,178,122,0.5)'); g.addColorStop(0.6, 'rgba(198,170,114,0.26)'); g.addColorStop(1, 'rgba(198,170,114,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx, sy, rr, 0, 6.2832); ctx.fill();
      }
      // clouds (lit; drift slightly faster)
      for (let i = 0; i < this._cloud.length; i++) {
        const C = this._cloud[i]; const v = toView(C[0] + this._er * 0.15, C[1]); if (v[2] <= 0.05) continue;
        const sx = cx + v[0] * Rp; const sy = cy - v[1] * Rp; const gs = C[2] * Rp * (0.6 + 0.5 * v[2]) * 2.6;
        ctx.globalAlpha = A * 0.5 * Math.min(1, (v[2] - 0.05) * 3);
        ctx.drawImage(this._cloudSprite, sx - gs / 2, sy - gs / 2, gs, gs);
      }
      ctx.globalAlpha = A;
      // ---- day/night terminator: darken the night side (multiply) ----
      ctx.globalCompositeOperation = 'multiply';
      const tg = ctx.createRadialGradient(sub[0], sub[1], Rp * 0.15, sub[0], sub[1], Rp * 1.75);
      tg.addColorStop(0, 'rgb(255,255,255)'); tg.addColorStop(0.42, 'rgb(240,244,250)'); tg.addColorStop(0.6, 'rgb(150,160,180)');
      tg.addColorStop(0.76, 'rgb(56,64,88)'); tg.addColorStop(0.9, 'rgb(20,26,44)'); tg.addColorStop(1, 'rgb(11,15,28)');
      ctx.fillStyle = tg; ctx.fillRect(cx - Rp, cy - Rp, Rp * 2, Rp * 2);
      // ---- city lights on the night side ----
      ctx.globalCompositeOperation = 'lighter';
      for (let i = 0; i < this._lit.length; i++) {
        const L = this._lit[i]; const v = toView(L[0], L[1]); if (v[2] <= 0.04) continue;
        const day = dayOf(v); if (day > 0.05) continue;
        const nk = Math.min(1, (0.05 - day) / 0.3);
        const sx = cx + v[0] * Rp; const sy = cy - v[1] * Rp; const gs = (1.3 + L[2] * 2.6) * (0.6 + 0.4 * v[2]);
        ctx.globalAlpha = A * Math.min(0.95, (0.5 + 0.5 * L[2]) * nk);
        ctx.drawImage(this._glow, sx - gs / 2, sy - gs / 2, gs, gs);
      }
      ctx.globalAlpha = A;
      // sun specular glint on the ocean
      ctx.globalCompositeOperation = 'lighter';
      const gsp = ctx.createRadialGradient(sub[0], sub[1], 0, sub[0], sub[1], Rp * 0.4);
      gsp.addColorStop(0, 'rgba(255,250,225,0.5)'); gsp.addColorStop(0.4, 'rgba(200,225,255,0.14)'); gsp.addColorStop(1, 'rgba(180,210,255,0)');
      ctx.fillStyle = gsp; ctx.beginPath(); ctx.arc(sub[0], sub[1], Rp * 0.4, 0, 6.2832); ctx.fill();
      ctx.restore();
      // atmospheric rim (blue fresnel, brighter on the day side)
      ctx.globalCompositeOperation = 'lighter';
      const rim = ctx.createRadialGradient(cx, cy, Rp * 0.88, cx, cy, Rp * 1.02);
      rim.addColorStop(0, 'rgba(90,160,255,0)');
      rim.addColorStop(0.82, 'rgba(120,180,255,' + (0.12 * A).toFixed(3) + ')');
      rim.addColorStop(1, 'rgba(150,200,255,' + (0.3 * A).toFixed(3) + ')');
      ctx.fillStyle = rim; ctx.beginPath(); ctx.arc(cx, cy, Rp * 1.02, 0, 6.2832); ctx.fill();
      if (mz >= 0) drawMoon(); // near half of the orbit → in front of the Earth
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // The COSMIC WEB — the largest-scale structure of the universe, built on the same
    // bones as the "Latent Space" self-portrait: an evenly-woven mesh where every galaxy
    // is laced to its nearest neighbours. Some nodes are superclusters (warm cores with
    // nebular haze); filaments of gas + dark matter bridge them all. Waves of structure
    // light the web, matter streams along the lit filaments, and a supercluster now and
    // then IGNITES like a quasar (bloom + bipolar jets). Cool-violet web, deep starfield.
    id: 'cosmicweb', name: 'Cosmic Web', hue: 255, bg: [4, 3, 12],
    colors: [[170, 190, 255], [255, 225, 180], [230, 150, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy; const MIN = Math.min(W, H); const R0 = MIN * 0.42;

      // ---- prebake: an even shell of galaxies + the web of filaments between them ----
      if (!this._built) {
        const N = 190; const nodes = [];
        const GA = Math.PI * (3 - Math.sqrt(5));                 // golden angle → even shell
        for (let i = 0; i < N; i++) {
          const tt = (i + 0.5) / N; const y = 1 - 2 * tt; const rr = Math.sqrt(Math.max(0, 1 - y * y)); const th = GA * i;
          const u = [Math.cos(th) * rr, y, Math.sin(th) * rr];
          const rad = (i % 4 === 0) ? (0.3 + Math.random() * 0.45) : (0.82 + Math.random() * 0.18);   // some pulled inward for depth
          const core = (i % 12 === 0);                            // ~16 superclusters
          nodes.push({ p: [u[0] * rad, u[1] * rad, u[2] * rad], u, ph: Math.random() * 6.2832, b: core ? (0.7 + Math.random() * 0.3) : (0.3 + Math.random() * 0.4), core });
        }
        // filaments: each galaxy to its 3 nearest neighbours (deduped) → a full mesh
        const edges = []; const seen = new Set();
        for (let i = 0; i < N; i++) {
          const d = [];
          for (let j = 0; j < N; j++) if (j !== i) { const a = nodes[i].p, b = nodes[j].p; const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; d.push([dx * dx + dy * dy + dz * dz, j]); }
          d.sort((p, q) => p[0] - q[0]);
          for (let n = 0; n < 3; n++) { const j = d[n][1]; const key = i < j ? i * 1000 + j : j * 1000 + i; if (!seen.has(key)) { seen.add(key); edges.push([i, j, Math.random()]); } }  // [i, j, flowPhase]
        }
        const mkS = (r, g, b) => { const s = 48; const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.35, `rgba(${r},${g},${b},0.5)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); x.fillStyle = gr; x.fillRect(0, 0, s, s); return c; };
        this._nodes = nodes; this._edges = edges;
        this._gx = mkS(200, 215, 255); this._core = mkS(255, 230, 190);
        const stars = []; for (let s = 0; s < 150; s++) stars.push([Math.random() * W, Math.random() * H, 0.2 + Math.random() * 0.8, Math.random() * 6.2832]);
        this._stars = stars; this._waves = []; this._ign = null; this._ignT = 130; this._idle = 0; this._ay = 0;
        this._built = true;
      }

      const nodes = this._nodes; const edges = this._edges; const N = nodes.length;

      // slowly turn the whole structure
      this._ay += 0.0012 + R.speed * 0.0014; const ay = this._ay; const ax = 0.13 + 0.1 * Math.sin(ay * 0.5);
      const cay = Math.cos(ay), say = Math.sin(ay), cax = Math.cos(ax), sax = Math.sin(ax);

      // waves of structure lighting up the web (spawned on beats, ≤2, plus a gentle idle one)
      this._idle++;
      const rv = () => { let x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1; const m = Math.hypot(x, y, z) || 1; return [x / m, y / m, z / m]; };
      if (R.beat && k > 0.5 && this._waves.length < 2 && this._idle > 24) { this._waves.push({ dir: rv(), pos: -1.25, spd: 0.007 + R.energy * 0.016 + k * 0.005, str: 0.7 + k * 0.4 }); this._idle = 0; }
      if (this._waves.length === 0 && this._idle > 90) { this._waves.push({ dir: rv(), pos: -1.25, spd: 0.009, str: 0.55 }); this._idle = 0; }
      for (let w = this._waves.length - 1; w >= 0; w--) { this._waves[w].pos += this._waves[w].spd; if (this._waves[w].pos > 1.3) this._waves.splice(w, 1); }
      const waves = this._waves;

      // per-node: screen position, depth, activation
      const sx = new Float32Array(N), sy = new Float32Array(N), fr = new Float32Array(N), act = new Float32Array(N);
      let maxCoreA = 0, maxCoreI = -1;
      for (let i = 0; i < N; i++) {
        const p = nodes[i].p;
        const x1 = p[0] * cay + p[2] * say; const z1 = -p[0] * say + p[2] * cay; const y1 = p[1];
        const y2 = y1 * cax - z1 * sax; const z2 = y1 * sax + z1 * cax;
        sx[i] = cx + x1 * R0; sy[i] = cy - y2 * R0; fr[i] = (z2 + 1) * 0.5;
        let a = 0; const u = nodes[i].u;
        for (let w = 0; w < waves.length; w++) { const wv = waves[w]; const dd = (u[0] * wv.dir[0] + u[1] * wv.dir[1] + u[2] * wv.dir[2]) - wv.pos; a += wv.str * Math.exp(-(dd * dd) / 0.03); }
        if (a > 1) a = 1; act[i] = a;
        if (nodes[i].core && a > maxCoreA) { maxCoreA = a; maxCoreI = i; }
      }

      // quasar ignition — prefer an activated supercluster; else a random one
      this._ignT--;
      if (!this._ign && (this._ignT <= 0 || (R.beat && k > 0.9 && maxCoreA > 0.4))) {
        let ci = (maxCoreI >= 0 && maxCoreA > 0.25) ? maxCoreI : -1;
        if (ci < 0) { const cores = []; for (let i = 0; i < N; i++) if (nodes[i].core) cores.push(i); ci = cores[(Math.random() * cores.length) | 0]; }
        this._ign = { i: ci, life: 1, ang: Math.random() * 6.2832 }; this._ignT = 210 + (Math.random() * 220 | 0);
      }
      if (this._ign) { this._ign.life -= 0.012; if (this._ign.life <= 0) this._ign = null; }

      ctx.save(); ctx.globalCompositeOperation = 'lighter';

      // deep background stars (subtle twinkle)
      for (let s = 0; s < this._stars.length; s++) {
        const st = this._stars[s]; const tw = 0.55 + 0.45 * Math.sin(st[3] + ay * 3);
        ctx.globalAlpha = st[2] * 0.5 * tw * A; ctx.fillStyle = '#cfe0ff';
        ctx.beginPath(); ctx.arc(st[0], st[1], st[2] * 1.3, 0, 6.2832); ctx.fill();
      }
      ctx.globalAlpha = 1;

      // nebular haze pooled at the superclusters
      for (let i = 0; i < N; i++) {
        if (!nodes[i].core) continue; const f = fr[i]; const rr = MIN * (0.07 + 0.05 * nodes[i].b) * (0.6 + 0.5 * f);
        const hue = 250 + (((i / 12) | 0) % 2 ? 32 : -18);
        const g = ctx.createRadialGradient(sx[i], sy[i], 0, sx[i], sy[i], rr);
        g.addColorStop(0, `hsla(${hue},80%,62%,${(0.06 * (0.5 + f) * A).toFixed(3)})`); g.addColorStop(1, `hsla(${hue},80%,55%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(sx[i], sy[i], rr, 0, 6.2832); ctx.fill();
      }

      // filaments (the web) — brighter where a wave of structure is crossing; matter
      // streams along the lit ones toward the clusters.
      const flowSpd = 0.005 + R.energy * 0.01;
      for (let e = 0; e < edges.length; e++) {
        const i = edges[e][0], j = edges[e][1]; const aa = act[i] > act[j] ? act[i] : act[j]; const f = (fr[i] + fr[j]) * 0.5;
        const al = (0.035 + 0.32 * aa) * (0.4 + 0.6 * f) * A; if (al < 0.008) continue;
        ctx.strokeStyle = `hsla(${(256 - aa * 40).toFixed(0)},82%,${(64 + aa * 22).toFixed(0)}%,${al.toFixed(3)})`;
        ctx.lineWidth = 0.7 + 1.3 * aa; ctx.beginPath(); ctx.moveTo(sx[i], sy[i]); ctx.lineTo(sx[j], sy[j]); ctx.stroke();
        edges[e][2] += flowSpd; if (edges[e][2] > 1) edges[e][2] -= 1;
        if (aa > 0.14) { const t = edges[e][2]; const glow = Math.sin(t * Math.PI) * aa; if (glow > 0.06) { const px = sx[i] + (sx[j] - sx[i]) * t, py = sy[i] + (sy[j] - sy[i]) * t; const sz = MIN * 0.005 * (0.6 + 0.9 * glow); ctx.globalAlpha = (0.35 + 0.5 * f) * glow * A; ctx.drawImage(this._gx, px - sz, py - sz, sz * 2, sz * 2); ctx.globalAlpha = 1; } }
      }

      // galaxies (cool) + superclusters (warm, bigger); brighten + warm where a wave passes
      for (let i = 0; i < N; i++) {
        const f = fr[i]; const a = act[i]; const nd = nodes[i]; const tw = 0.65 + 0.35 * Math.sin(nd.ph + ay * 2.3);
        const warm = nd.core || a > 0.6;
        const bright = (nd.core ? 0.4 : 0.12) + 0.9 * a + 0.14 * nd.b * tw;
        const sz = MIN * (nd.core ? 0.007 : 0.0032) * (1 + (nd.core ? 0.8 : 1.5) * a) * (0.6 + 0.7 * f) + MIN * 0.0026 * nd.b;
        ctx.globalAlpha = Math.min(0.95, bright * (0.4 + 0.6 * f)) * A;
        ctx.drawImage(warm ? this._core : this._gx, sx[i] - sz, sy[i] - sz, sz * 2, sz * 2);
      }
      ctx.globalAlpha = 1;

      // a supercluster fires: brilliant bloom + bipolar relativistic jets, then fades
      if (this._ign) {
        const i = this._ign.i; const life = this._ign.life; const ease = life * life * (3 - 2 * life);
        const jl = MIN * 0.16 * ease; const ca = Math.cos(this._ign.ang), sa = Math.sin(this._ign.ang);
        for (let s = -1; s <= 1; s += 2) {
          const gx = ctx.createLinearGradient(sx[i], sy[i], sx[i] + ca * jl * s, sy[i] + sa * jl * s);
          gx.addColorStop(0, `hsla(200,95%,85%,${(0.5 * ease * A).toFixed(3)})`); gx.addColorStop(1, 'hsla(210,95%,75%,0)');
          ctx.strokeStyle = gx; ctx.lineWidth = 2.4 * ease + 0.5; ctx.beginPath(); ctx.moveTo(sx[i], sy[i]); ctx.lineTo(sx[i] + ca * jl * s, sy[i] + sa * jl * s); ctx.stroke();
        }
        const rr = MIN * (0.02 + 0.07 * ease); const bl = ctx.createRadialGradient(sx[i], sy[i], 0, sx[i], sy[i], rr);
        bl.addColorStop(0, `hsla(205,95%,92%,${(0.6 * ease * A).toFixed(3)})`); bl.addColorStop(0.4, `hsla(220,90%,78%,${(0.28 * ease * A).toFixed(3)})`); bl.addColorStop(1, 'hsla(230,90%,66%,0)');
        ctx.fillStyle = bl; ctx.beginPath(); ctx.arc(sx[i], sy[i], rr, 0, 6.2832); ctx.fill();
      }

      ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    },
  }
];

// ---- CLASSIC neon + nature acts (reused for the Neon Drive & Wilds tours) ----
const CLASSIC = [
  {
    id: 'tunnel', name: 'Neon Tunnel', hue: 300, bg: [8, 5, 18],
    colors: [[255, 90, 210], [120, 220, 255], [180, 140, 255]],
    draw(R) {
      const ctx = R.ctx; R.gateSpacing = 1.8;
      ctx.globalCompositeOperation = 'lighter';
      // a cylinder of longitudinal neon lines (the tube wall you fly through)
      const Rt = 0.42; const NL = 16;
      for (let i = 0; i < NL; i++) {
        const th = (i / NL) * 6.2832;
        rail(R, Math.cos(th) * Rt, Math.sin(th) * Rt, (R.hue + i * 6) % 360, 0.12, 1.1);
      }
      // bright glowing floor rails
      rail(R, -0.30, 0.40, R.hue, 0.5, 2.4);
      rail(R, 0.30, 0.40, R.hue, 0.5, 2.4);
      // gates rushing toward you — bright, with a hot leading edge
      const tubeR = 0.44;
      gates(R, (z, fade, near) => {
        const c = R.center(z); const inv = c[2];
        const a = (0.07 + 0.22 * fade) * R.alpha * (1 + R.kick * 0.6);
        ctx.strokeStyle = `hsla(${(R.hue + near * 40) % 360},95%,${(60 + near * 18).toFixed(0)}%,${a.toFixed(3)})`;
        ctx.lineWidth = 0.8 + 3.6 * near;
        ctx.beginPath(); ctx.ellipse(c[0], c[1], tubeR * inv, tubeR * inv * 0.92, R.roll, 0, 6.2832); ctx.stroke();
      });
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    id: 'terrain', name: 'Neon Country', hue: 30, bg: [10, 6, 16],
    colors: [[255, 170, 80], [255, 100, 150], [150, 230, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha;
      const hy = Math.max(H * 0.22, Math.min(H * 0.74, R.horizonY)); const hx = R.horizonX;
      // ---- sky + sun + hills, banked around screen centre to match the ground ----
      ctx.save();
      ctx.translate(R.cx, R.cy); ctx.rotate(R.roll); ctx.translate(-R.cx, -R.cy);
      ctx.globalCompositeOperation = 'source-over';
      // warm sky (drawn FIRST so the sun sits in front of it)
      const sky = ctx.createLinearGradient(0, hy - H * 1.3, 0, hy);
      sky.addColorStop(0, `rgba(26,12,48,${A})`);
      sky.addColorStop(0.65, `rgba(120,44,84,${A})`);
      sky.addColorStop(1, `rgba(220,112,88,${A})`);
      ctx.fillStyle = sky; ctx.fillRect(-W, hy - H * 1.4, W * 3, H * 1.4);
      // iconic banded synth sun — drawn BEFORE the ground + hills so it sets behind them
      const sunR = Math.min(W, H) * 0.15; const sy = hy - sunR * 0.5;
      ctx.globalCompositeOperation = 'lighter';
      const corona = ctx.createRadialGradient(hx, sy, sunR * 0.3, hx, sy, sunR * 2.1);
      corona.addColorStop(0, `rgba(255,182,112,${(0.34 * A).toFixed(3)})`);
      corona.addColorStop(1, 'rgba(255,120,90,0)');
      ctx.fillStyle = corona; ctx.beginPath(); ctx.arc(hx, sy, sunR * 2.1, 0, 6.2832); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      ctx.save(); ctx.beginPath(); ctx.arc(hx, sy, sunR, 0, 6.2832); ctx.clip();
      const disc = ctx.createLinearGradient(hx, sy - sunR, hx, sy + sunR);
      disc.addColorStop(0, '#ffe487'); disc.addColorStop(0.5, '#ff9d5c'); disc.addColorStop(1, '#ff5f86');
      ctx.fillStyle = disc; ctx.fillRect(hx - sunR, sy - sunR, sunR * 2, sunR * 2);
      ctx.fillStyle = 'rgba(18,7,24,0.92)';
      for (let b = 0; b < 6; b++) { const by = sy + sunR * 0.08 + b * sunR * 0.16; ctx.fillRect(hx - sunR, by, sunR * 2, sunR * 0.06 * (0.6 + b)); }
      ctx.restore();
      // ---- a hawk soaring random patterns in the sky (wanders + banks to face its heading) ----
      ctx.globalCompositeOperation = 'source-over';
      {
        const s = Math.min(W, H) * 0.05;                                     // half-wingspan
        // Smooth bounded wander: sums of incommensurate sines keep it roaming the
        // sky (never the same loop twice) and never off-screen.
        const skyTop = H * 0.09, skyBot = hy - H * 0.05;
        const midY = (skyTop + skyBot) / 2, halfH = Math.max(20, (skyBot - skyTop) / 2);
        const wander = (tt) => [
          W * 0.5 + (0.6 * Math.sin(tt * 0.0125) + 0.4 * Math.sin(tt * 0.0061 + 1.1)) * W * 0.40,
          midY + (0.6 * Math.cos(tt * 0.0107 + 0.5) + 0.4 * Math.sin(tt * 0.0083 + 2.3)) * halfH,
        ];
        const [bx, by] = wander(R.t);
        const [nx, ny] = wander(R.t + 6);                                    // look ahead → stable heading
        const heading = Math.atan2(ny - by, nx - bx);
        const lift = s * (0.30 + 0.10 * Math.sin(R.t * 0.05));               // smooth wing flex
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(heading + Math.PI / 2);                                   // head (drawn up) faces travel
        ctx.fillStyle = `rgba(12,7,16,${(0.92 * A).toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(0, -s * 0.34);                                            // head
        ctx.quadraticCurveTo(s * 0.16, -s * 0.20, s * 0.30, -s * 0.12);      // R shoulder
        ctx.quadraticCurveTo(s * 0.66, -s * 0.10 - lift, s, -s * 0.04 - lift * 0.7);   // R leading edge → tip
        ctx.quadraticCurveTo(s * 0.96, s * 0.04 - lift * 0.2, s * 0.78, s * 0.10);     // R tip swept back
        ctx.quadraticCurveTo(s * 0.42, s * 0.10, s * 0.14, s * 0.18);        // R trailing edge → body
        ctx.quadraticCurveTo(s * 0.10, s * 0.34, 0, s * 0.46);              // → tail tip
        ctx.quadraticCurveTo(-s * 0.10, s * 0.34, -s * 0.14, s * 0.18);      // tail → L body
        ctx.quadraticCurveTo(-s * 0.42, s * 0.10, -s * 0.78, s * 0.10);      // L trailing edge
        ctx.quadraticCurveTo(-s * 0.96, s * 0.04 - lift * 0.2, -s, -s * 0.04 - lift * 0.7); // L tip
        ctx.quadraticCurveTo(-s * 0.66, -s * 0.10 - lift, -s * 0.30, -s * 0.12);  // L leading edge
        ctx.quadraticCurveTo(-s * 0.16, -s * 0.20, 0, -s * 0.34);            // → head
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      // dark ground plane — AFTER the sun so it occludes everything below the horizon
      ctx.fillStyle = `rgba(7,4,12,${A})`; ctx.fillRect(-W, hy, W * 3, H * 2);
      // rolling hills — OPAQUE silhouettes so they clearly sit IN FRONT of the sun (they were
      // semi-transparent, so the bright sun bled through and they read as "behind"). Far ridge
      // first (lighter/taller, atmospheric), near ridge on top (darker) so it solidly occludes.
      for (let layer = 1; layer >= 0; layer--) {
        const amp = 30 + layer * 16;
        ctx.fillStyle = `rgba(${10 + layer * 14},${5 + layer * 9},${18 + layer * 18},${A.toFixed(3)})`;
        ctx.beginPath(); ctx.moveTo(-W, hy + 2);
        for (let x = -W; x <= W * 2; x += 34) {
          const y = hy - amp * (0.5 + 0.5 * Math.sin(x * 0.011 + R.rideS * 0.15 + layer * 2.3)) - 6 * Math.sin(x * 0.03 + layer);
          ctx.lineTo(x, y);
        }
        ctx.lineTo(W * 2, hy + 2); ctx.closePath(); ctx.fill();
      }
      ctx.restore();
      // ---- neon grid floor (projected — already banked, so it aligns) ----
      ctx.globalCompositeOperation = 'lighter';
      const gh = (R.hue + 200) % 360;
      for (let lx = -6; lx <= 6; lx++) rail(R, lx * 0.10, 0.34, gh, 0.10 + 0.015 * (6 - Math.abs(lx)), 1.1);
      R.gateSpacing = 1.7;
      gates(R, (z, fade) => {
        const l = R.project(-0.66, 0.34, z); const r = R.project(0.66, 0.34, z);
        ctx.strokeStyle = `hsla(${gh},92%,62%,${((0.06 + 0.24 * fade) * A).toFixed(3)})`;
        ctx.lineWidth = 1 + fade * 0.7;
        ctx.beginPath(); ctx.moveTo(l[0], l[1]); ctx.lineTo(r[0], r[1]); ctx.stroke();
      });
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Atmospheric biome (audited misty-depth forest), adapted to the ride rig.
    id: 'forest', name: 'Forest', hue: 112, bg: [7, 18, 16],
    colors: [[255, 198, 104], [255, 162, 86], [196, 232, 150]],
    draw(R) {
      var ctx = R.ctx, cx = R.cx, cy = R.cy, t = R.t, speed = R.speed, a = R;
      var W = R.W, H = R.H;
      var k = R.kick || 0; if (k < 0) k = 0; if (k > 1) k = 1;
      ctx.save(); ctx.globalAlpha = R.alpha;
      var bass = a ? (a.bass || 0) : 0; if (bass < 0) bass = 0; if (bass > 1) bass = 1;
      var mid = a ? (a.mid || 0) : 0; if (mid < 0) mid = 0; if (mid > 1) mid = 1;
      var treble = a ? (a.treble || 0) : 0; if (treble < 0) treble = 0; if (treble > 1) treble = 1;
      var fr = function (x) { return x - Math.floor(x); };
      var hy = cy - H * 0.02;
      if (this._fpan === undefined) this._fpan = 0;
      this._fpan += 0.0007 + speed * 0.0012;
      if (this._fpan > 4096) this._fpan -= 4096;
      var pan = this._fpan;
      ctx.globalCompositeOperation = 'source-over';
      var bgGrad = ctx.createLinearGradient(0, 0, 0, H);
      bgGrad.addColorStop(0.00, 'rgb(7,18,16)');
      bgGrad.addColorStop(0.42, 'rgb(13,32,28)');
      bgGrad.addColorStop(0.62, 'rgb(19,44,40)');
      bgGrad.addColorStop(1.00, 'rgb(6,16,14)');
      ctx.fillStyle = bgGrad; ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = 'lighter';
      var glowR = Math.min(W, H) * 0.62;
      var glowA = 0.045 + mid * 0.03 + k * 0.025; if (glowA > 0.11) glowA = 0.11;
      var gyc = hy + H * 0.03;
      var dg = ctx.createRadialGradient(cx, gyc, 0, cx, gyc, glowR);
      dg.addColorStop(0, 'rgba(120,178,156,' + glowA.toFixed(3) + ')');
      dg.addColorStop(0.45, 'rgba(64,116,102,' + (glowA * 0.42).toFixed(3) + ')');
      dg.addColorStop(1, 'rgba(24,52,46,0)');
      ctx.fillStyle = dg; ctx.beginPath(); ctx.arc(cx, gyc, glowR, 0, 6.2832); ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
      var cpH = H * 0.36;
      var cnp = ctx.createLinearGradient(0, 0, 0, cpH);
      cnp.addColorStop(0, 'rgba(4,12,10,0.66)');
      cnp.addColorStop(0.6, 'rgba(6,15,12,0.30)');
      cnp.addColorStop(1, 'rgba(6,15,12,0)');
      ctx.fillStyle = cnp; ctx.fillRect(0, 0, W, cpH);
      var NL = 5;
      for (var L = 0; L < NL; L++) {
        var df = L / (NL - 1);
        var C = 7 - L;
        var crc = Math.round(44 + (5 - 44) * df);
        var cgc = Math.round(72 + (11 - 72) * df);
        var cbc = Math.round(66 + (9 - 66) * df);
        var twHalf = W * (0.012 + df * 0.05);
        var thHalf = H * (0.12 + df * 0.56);
        var baseA = 0.20 + df * 0.64;
        var gap = W * (0.05 + df * 0.12);
        var driftMul = 0.4 + df * 1.9;
        var span = W * 1.26;
        var swayL = Math.sin(t * 0.04 + L * 1.7) * W * 0.011;
        var cyT = hy + thHalf * 0.22;
        for (var j = 0; j < C; j++) {
          var slot = (j + 0.5) / C;
          var ph = fr(slot + pan * driftMul);
          var x = ph * span - W * 0.13 + swayL;
          var distEdge = Math.min(x + W * 0.13, (W * 1.13) - x);
          var ef = distEdge / (W * 0.18); if (ef > 1) ef = 1; if (ef < 0) ef = 0;
          var dxc = Math.abs(x - cx);
          var cgap = (dxc - gap) / (W * 0.12); if (cgap > 1) cgap = 1; if (cgap < 0) cgap = 0;
          var aTrunk = baseA * ef * cgap;
          if (aTrunk < 0.004) continue;
          ctx.save();
          ctx.translate(x, cyT);
          ctx.scale(twHalf, thHalf);
          var rg = ctx.createRadialGradient(0, -0.15, 0, 0, 0, 1);
          rg.addColorStop(0, 'rgba(' + crc + ',' + cgc + ',' + cbc + ',' + aTrunk.toFixed(3) + ')');
          rg.addColorStop(0.55, 'rgba(' + crc + ',' + cgc + ',' + cbc + ',' + (aTrunk * 0.62).toFixed(3) + ')');
          rg.addColorStop(1, 'rgba(' + crc + ',' + cgc + ',' + cbc + ',0)');
          ctx.fillStyle = rg;
          ctx.beginPath(); ctx.arc(0, 0, 1, 0, 6.2832); ctx.fill();
          ctx.restore();
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      var mh = H * 0.44;
      var mg2 = ctx.createLinearGradient(0, H, 0, H - mh);
      mg2.addColorStop(0, 'rgba(24,50,45,0.66)');
      mg2.addColorStop(0.5, 'rgba(20,44,40,0.30)');
      mg2.addColorStop(1, 'rgba(18,40,36,0)');
      ctx.fillStyle = mg2; ctx.fillRect(0, H - mh, W, mh);
      ctx.globalCompositeOperation = 'lighter';
      var mistA = 0.04 + bass * 0.025 + k * 0.015; if (mistA > 0.085) mistA = 0.085;
      var my = H * 0.8 + Math.sin(t * 0.03) * H * 0.012;
      var mr = ctx.createLinearGradient(0, my - H * 0.14, 0, my + H * 0.14);
      mr.addColorStop(0, 'rgba(92,152,136,0)');
      mr.addColorStop(0.5, 'rgba(92,152,136,' + mistA.toFixed(3) + ')');
      mr.addColorStop(1, 'rgba(92,152,136,0)');
      ctx.fillStyle = mr; ctx.fillRect(0, my - H * 0.14, W, H * 0.28);
      ctx.globalCompositeOperation = 'lighter';
      var nray = 3;
      for (var r = 0; r < nray; r++) {
        var rx = cx + (r - 1) * W * 0.27 + Math.sin(t * 0.02 + r * 1.7) * W * 0.04;
        var rw = W * 0.085;
        var slant = W * 0.17;
        var breath = 0.5 + 0.5 * Math.sin(t * 0.05 + r);
        var ra = 0.034 + 0.018 * breath + k * 0.02 + treble * 0.012; if (ra > 0.09) ra = 0.09;
        var rgr = ctx.createLinearGradient(rx, 0, rx - slant, H);
        rgr.addColorStop(0, 'rgba(208,234,170,' + ra.toFixed(3) + ')');
        rgr.addColorStop(0.5, 'rgba(178,216,152,' + (ra * 0.5).toFixed(3) + ')');
        rgr.addColorStop(1, 'rgba(150,200,134,0)');
        ctx.fillStyle = rgr;
        ctx.beginPath();
        ctx.moveTo(rx - rw, 0); ctx.lineTo(rx + rw, 0); ctx.lineTo(rx + rw - slant, H); ctx.lineTo(rx - rw - slant, H);
        ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      var NF = 12;
      for (var fi = 0; fi < NF; fi++) {
        var s1 = fr(Math.sin(fi * 12.9898) * 43758.5453);
        var s2 = fr(Math.sin(fi * 78.233) * 12543.13);
        var fx = cx + (s1 - 0.5) * W * 0.9 + Math.sin(t * (0.09 + s1 * 0.05) + s1 * 6.283) * W * (0.05 + s1 * 0.05);
        var fy = H * (0.34 + s2 * 0.5) + Math.cos(t * (0.07 + s2 * 0.04) + s2 * 6.283) * H * 0.035;
        var tw = 0.5 + 0.5 * Math.sin(t * 0.06 + s1 * 6.283);
        var fa = 0.06 + 0.07 * tw + k * 0.03; if (fa > 0.16) fa = 0.16;
        var frad = 2.2 + s2 * 3.0;
        var gg = ctx.createRadialGradient(fx, fy, 0, fx, fy, frad * 3.2);
        gg.addColorStop(0, 'rgba(255,208,124,' + fa.toFixed(3) + ')');
        gg.addColorStop(0.4, 'rgba(255,174,88,' + (fa * 0.4).toFixed(3) + ')');
        gg.addColorStop(1, 'rgba(255,160,70,0)');
        ctx.fillStyle = gg; ctx.beginPath(); ctx.arc(fx, fy, frad * 3.2, 0, 6.2832); ctx.fill();
        ctx.fillStyle = 'rgba(255,242,210,' + (fa * 0.6).toFixed(3) + ')';
        ctx.beginPath(); ctx.arc(fx, fy, frad * 0.5, 0, 6.2832); ctx.fill();
      }
      // ---- a spread-out background forest of soft tree silhouettes; the odd elf peeks out ----
      ctx.globalCompositeOperation = 'source-over';
      if (!this._foliage) {                              // prebake one soft foliage sprite (reused = cheap, soft edges)
        var fc = document.createElement('canvas'); fc.width = 96; fc.height = 96;
        var fxx = fc.getContext('2d');
        var fgr = fxx.createRadialGradient(48, 48, 0, 48, 48, 48);
        fgr.addColorStop(0, 'rgba(12,34,22,0.82)');
        fgr.addColorStop(0.5, 'rgba(9,27,18,0.46)');
        fgr.addColorStop(1, 'rgba(9,27,18,0)');
        fxx.fillStyle = fgr; fxx.beginPath(); fxx.arc(48, 48, 48, 0, 6.2832); fxx.fill();
        this._foliage = fc;
      }
      var FS = this._foliage;
      // Trees across the background — smaller/higher toward the centre (keeps the journey
      // open), bigger/lower at the edges. [xFrac, baseFrac, scale, hasElf, eDirX, eDirY, period, offset]
      var trees = [
        [0.06, 0.88, 1.15, 1, -1, 0.2, 2800, 200],
        [0.17, 0.82, 0.80, 0, 0, 0, 0, 0],
        [0.28, 0.77, 0.56, 1, 1, 0.2, 3200, 1300],
        [0.40, 0.74, 0.42, 0, 0, 0, 0, 0],
        [0.60, 0.74, 0.44, 1, -0.5, 1, 2600, 700],
        [0.72, 0.77, 0.60, 0, 0, 0, 0, 0],
        [0.83, 0.82, 0.86, 1, 1, 0.25, 3400, 1900],
        [0.94, 0.88, 1.18, 0, 0, 0, 0, 0],
      ];
      for (var ti = 0; ti < trees.length; ti++) {
        var Tr = trees[ti], scl = Tr[2];
        var txp = Tr[0] * W + Math.sin(t * 0.02 + ti) * W * 0.004 * scl;     // gentle sway
        var byp = Tr[1] * H;
        var cw = W * 0.052 * scl;                                            // canopy half-width
        var ccy = byp - H * 0.17 * scl;                                      // canopy centre
        // elf peeking — behind the foliage, small DARK silhouette, hidden most of the time
        if (Tr[3]) {
          var dl = Math.hypot(Tr[4], Tr[5]) || 1, edx = Tr[4] / dl, edy = Tr[5] / dl;
          var ec = fr((t + Tr[7]) / Tr[6]);
          var pk = ec < 0.09 ? Math.sin((ec / 0.09) * Math.PI) : 0;          // brief, rare pop-out
          if (pk > 0.02) {
            var hr = cw * 0.28;                                              // small head
            var oo = cw * 0.78 + (pk * 1.9 - 0.8) * hr;
            var px = txp + edx * oo, py = ccy + edy * oo;
            ctx.fillStyle = 'rgba(3,9,6,0.92)';
            ctx.beginPath();                                                 // pointed hat
            ctx.moveTo(px - hr * 0.95, py - hr * 0.4);
            ctx.quadraticCurveTo(px + hr * 0.2, py - hr * 2.3, px + hr * 0.9, py - hr * 0.4);
            ctx.closePath(); ctx.fill();
            ctx.beginPath();                                                 // pointed ears
            ctx.moveTo(px - hr * 0.8, py); ctx.lineTo(px - hr * 1.3, py - hr * 0.45); ctx.lineTo(px - hr * 0.5, py + hr * 0.4); ctx.closePath();
            ctx.moveTo(px + hr * 0.8, py); ctx.lineTo(px + hr * 1.3, py - hr * 0.45); ctx.lineTo(px + hr * 0.5, py + hr * 0.4); ctx.closePath();
            ctx.fill();
            ctx.beginPath(); ctx.arc(px, py, hr, 0, 6.2832); ctx.fill();      // head
          }
        }
        // thin soft trunk
        var trw = cw * 0.13;
        ctx.fillStyle = 'rgba(6,20,14,0.5)';
        ctx.fillRect(txp - trw, ccy, trw * 2, byp - ccy);
        // soft canopy from the prebaked sprite (no per-frame gradients → light + non-solid)
        var blobs = [[0, 0, 1.3], [-0.72, 0.34, 0.85], [0.72, 0.34, 0.85], [0, -0.52, 0.82]];
        for (var bi = 0; bi < blobs.length; bi++) {
          var br = cw * blobs[bi][2];
          var bbx = txp + blobs[bi][0] * cw, bby = ccy + blobs[bi][1] * cw;
          ctx.drawImage(FS, bbx - br, bby - br, br * 2, br * 2);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
      var vg = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.30, cx, cy, Math.max(W, H) * 0.78);
      vg.addColorStop(0, 'rgba(0,0,0,0)');
      vg.addColorStop(1, 'rgba(0,0,0,0.22)');
      ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    },
  },
  {
    id: 'city', name: 'Neon Canyon', hue: 284, bg: [6, 6, 16],
    colors: [[255, 80, 200], [90, 210, 255], [200, 150, 255]],
    draw(R) {
      const ctx = R.ctx; R.gateSpacing = 2.7;
      // glowing street rails first
      ctx.globalCompositeOperation = 'lighter';
      rail(R, -0.16, 0.34, R.hue, 0.34, 1.8);
      rail(R, 0.16, 0.34, R.hue, 0.34, 1.8);
      gates(R, (z, fade) => {
        for (let s = -1; s <= 1; s += 2) {
          const dist = 0.32; const baseW = 0.13;
          const b0 = R.project(s * dist, 0.5, z);
          const t0 = R.project(s * dist, -0.78, z);
          const b1 = R.project(s * (dist + baseW), 0.5, z);
          const w = Math.abs(b1[0] - b0[0]) * 1.7 + 2;
          const hh = b0[1] - t0[1];
          if (hh <= 1) continue;
          ctx.globalCompositeOperation = 'source-over';
          ctx.fillStyle = `rgba(9,8,20,${(0.85 * fade * R.alpha).toFixed(3)})`;
          ctx.fillRect(b0[0] - w * 0.5, t0[1], w, hh);
          // window lights (slow twinkle — t*0.05 is < 1 Hz, no strobe)
          ctx.globalCompositeOperation = 'lighter';
          const rows = 6; const colN = 2;
          for (let wr = 0; wr < rows; wr++) for (let wc = 0; wc < colN; wc++) {
            const tw = 0.5 + 0.5 * Math.sin(R.t * 0.05 + z * 1.3 + wr * 0.9 + s * 2.1 + wc);
            const br = (0.10 + 0.42 * tw) * fade;
            const wx = b0[0] - w * 0.5 + w * ((wc + 0.5) / colN);
            const wy = t0[1] + hh * ((wr + 0.5) / rows);
            ctx.fillStyle = `hsla(${(R.hue + (tw > 0.6 ? 22 : -12) + 360) % 360},95%,66%,${(br * R.alpha).toFixed(3)})`;
            ctx.fillRect(wx - w * 0.13, wy - 2.5, w * 0.26, 3.5);
          }
        }
      });
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Atmospheric biome (audited neon-noir rainy street), adapted to the ride rig.
    id: 'rainy', name: 'Rainy Night', hue: 205, bg: [7, 13, 20],
    colors: [[160, 190, 205], [120, 155, 185], [185, 205, 215]],
    draw(R) {
      var ctx = R.ctx, cx = R.cx, cy = R.cy, t = R.t, speed = R.speed, a = R;
      var W = R.W, H = R.H;
      var k = R.kick || 0;
      ctx.save(); ctx.globalAlpha = R.alpha;
      var bass = a.bass || 0, mid = a.mid || 0, en = a.energy || 0;
      var horizon = cy + H * 0.05;
      if (!this._rn) this._rn = { flash: 0 };
      var S = this._rn;
      if (R.beat && k > 0.6) { var f = k * 0.25; if (f > 0.25) f = 0.25; if (f > S.flash) S.flash = f; }
      S.flash *= 0.9;
      ctx.globalCompositeOperation = 'source-over';
      var sky = ctx.createLinearGradient(0, 0, 0, horizon);
      sky.addColorStop(0, 'rgb(6,11,19)'); sky.addColorStop(0.55, 'rgb(9,18,28)'); sky.addColorStop(1, 'rgb(15,30,40)');
      ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon);
      var glowR = W * 0.46;
      var vg2 = ctx.createRadialGradient(cx, horizon, 0, cx, horizon, glowR);
      vg2.addColorStop(0, 'rgba(46,82,92,' + (0.15 + bass * 0.05).toFixed(3) + ')');
      vg2.addColorStop(0.5, 'rgba(30,54,66,0.06)'); vg2.addColorStop(1, 'rgba(18,34,44,0)');
      ctx.fillStyle = vg2; ctx.beginPath(); ctx.arc(cx, horizon, glowR, 0, 6.283); ctx.fill();
      var skg = ctx.createLinearGradient(0, horizon - H * 0.10, 0, horizon);
      skg.addColorStop(0, 'rgba(34,64,76,0)'); skg.addColorStop(1, 'rgba(40,74,86,' + (0.09 + bass * 0.03).toFixed(3) + ')');
      ctx.fillStyle = skg; ctx.fillRect(0, horizon - H * 0.10, W, H * 0.10);
      var street = ctx.createLinearGradient(0, horizon, 0, H);
      street.addColorStop(0, 'rgb(13,24,30)'); street.addColorStop(0.5, 'rgb(8,15,21)'); street.addColorStop(1, 'rgb(11,19,25)');
      ctx.fillStyle = street; ctx.fillRect(0, horizon, W, H - horizon);
      var scr = (t * (0.004 + speed * 0.016)) % 1;
      for (var ri = 0; ri < 8; ri++) {
        var dd = (ri + scr) / 8; var pe = dd * dd;
        var ry = horizon + (H - horizon) * pe;
        var rfade = Math.min(1, dd * 6) * Math.min(1, (1 - dd) * 6);
        var ra0 = (0.025 + 0.05 * pe) * rfade;
        if (ra0 <= 0.002) continue;
        ctx.strokeStyle = 'rgba(58,108,120,' + ra0.toFixed(3) + ')';
        ctx.lineWidth = 0.5 + pe * 1.1;
        ctx.beginPath(); ctx.moveTo(0, ry); ctx.lineTo(W, ry); ctx.stroke();
      }
      var lanes = [-0.92, -0.46, 0.0, 0.46, 0.92];
      for (var lj = 0; lj < lanes.length; lj++) {
        var lx = cx + lanes[lj] * W * 0.9;
        ctx.strokeStyle = 'rgba(72,124,134,' + (lj === 2 ? 0.10 : 0.05) + ')';
        ctx.lineWidth = lj === 2 ? 1.3 : 1.0;
        ctx.beginPath(); ctx.moveTo(cx, horizon); ctx.lineTo(lx, H); ctx.stroke();
      }
      var orbs = [
        [-0.74, 0.30, 0.95, 186, 70, 0.0], [-0.40, 0.15, 0.60, 190, 64, 1.7], [-0.16, 0.46, 0.70, 330, 76, 3.1],
        [0.13, 0.22, 0.55, 184, 66, 4.6], [0.46, 0.36, 0.90, 38, 88, 2.2], [0.76, 0.18, 0.66, 188, 64, 5.3], [0.05, 0.57, 0.46, 192, 58, 0.9],
      ];
      var baseR = Math.min(W, H) * 0.07;
      for (var oi = 0; oi < orbs.length; oi++) {
        var o = orbs[oi]; var ox = cx + o[0] * W * 0.5;
        var tw = 0.62 + 0.38 * Math.sin(t * 0.05 + o[5]);
        var orad = baseR * o[2] * (1 + k * 0.12 + bass * 0.05);
        var rx = ox + Math.sin(t * 0.06 + o[5]) * W * 0.008;
        var rBot = horizon + (H - horizon) * (0.40 + o[2] * 0.40);
        var rw = orad * 0.55; var ra = 0.08 + 0.045 * tw;
        var rgw = ctx.createLinearGradient(rx, horizon, rx, rBot);
        rgw.addColorStop(0, 'hsla(' + o[3] + ',' + o[4] + '%,58%,' + (ra * 0.5).toFixed(3) + ')');
        rgw.addColorStop(0.5, 'hsla(' + o[3] + ',' + o[4] + '%,52%,' + (ra * 0.22).toFixed(3) + ')');
        rgw.addColorStop(1, 'hsla(' + o[3] + ',' + o[4] + '%,48%,0)');
        ctx.fillStyle = rgw; ctx.fillRect(rx - rw, horizon, rw * 2, rBot - horizon);
        var rgc = ctx.createLinearGradient(rx, horizon, rx, rBot);
        rgc.addColorStop(0, 'hsla(' + o[3] + ',' + o[4] + '%,62%,' + ra.toFixed(3) + ')');
        rgc.addColorStop(0.5, 'hsla(' + o[3] + ',' + o[4] + '%,55%,' + (ra * 0.35).toFixed(3) + ')');
        rgc.addColorStop(1, 'hsla(' + o[3] + ',' + o[4] + '%,50%,0)');
        ctx.fillStyle = rgc; ctx.fillRect(rx - rw * 0.4, horizon, rw * 0.8, rBot - horizon);
      }
      var mistA = 0.07 + 0.03 * Math.sin(t * 0.03);
      var mistY = horizon - H * 0.02;
      var mg = ctx.createLinearGradient(0, mistY, 0, mistY + H * 0.18);
      mg.addColorStop(0, 'rgba(120,150,162,0)'); mg.addColorStop(0.45, 'rgba(120,150,162,' + mistA.toFixed(3) + ')'); mg.addColorStop(1, 'rgba(120,150,162,0)');
      ctx.fillStyle = mg; ctx.fillRect(0, mistY, W, H * 0.18);
      for (var oj = 0; oj < orbs.length; oj++) {
        var ob = orbs[oj]; var bx2 = cx + ob[0] * W * 0.5; var by2 = horizon - ob[1] * H * 0.52;
        var tw2 = 0.62 + 0.38 * Math.sin(t * 0.05 + ob[5]);
        var orad2 = baseR * ob[2] * (1 + k * 0.12 + bass * 0.05);
        var ba = (0.14 + 0.055 * tw2) + k * 0.075 * tw2;
        var gb = ctx.createRadialGradient(bx2, by2, 0, bx2, by2, orad2);
        gb.addColorStop(0, 'hsla(' + ob[3] + ',' + ob[4] + '%,70%,' + Math.min(0.44, ba * 1.5).toFixed(3) + ')');
        gb.addColorStop(0.4, 'hsla(' + ob[3] + ',' + ob[4] + '%,58%,' + (ba * 0.5).toFixed(3) + ')');
        gb.addColorStop(1, 'hsla(' + ob[3] + ',' + ob[4] + '%,50%,0)');
        ctx.fillStyle = gb; ctx.beginPath(); ctx.arc(bx2, by2, orad2, 0, 6.283); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter';
      for (var ok2 = 0; ok2 < orbs.length; ok2++) {
        var oc = orbs[ok2]; var cxo = cx + oc[0] * W * 0.5; var cyo = horizon - oc[1] * H * 0.52;
        var tw3 = 0.62 + 0.38 * Math.sin(t * 0.05 + oc[5]);
        var crad = baseR * oc[2] * 0.5; var ca = 0.045 * tw3 + k * 0.025;
        var gc = ctx.createRadialGradient(cxo, cyo, 0, cxo, cyo, crad);
        gc.addColorStop(0, 'hsla(' + oc[3] + ',' + oc[4] + '%,74%,' + ca.toFixed(3) + ')');
        gc.addColorStop(1, 'hsla(' + oc[3] + ',' + oc[4] + '%,60%,0)');
        ctx.fillStyle = gc; ctx.beginPath(); ctx.arc(cxo, cyo, crad, 0, 6.283); ctx.fill();
      }
      ctx.lineCap = 'round';
      var wind = 0.22 + mid * 0.10;
      for (var di = 0; di < 40; di++) {
        var t1 = Math.sin(di * 12.9898) * 43758.5; t1 -= Math.floor(t1);
        var t2 = Math.sin(di * 78.233 + 2.1) * 43758.5; t2 -= Math.floor(t2);
        var len = 10 + t2 * 20;
        var vy2 = 3 + t2 * 5 + speed * 4 + en * 3;
        var py = ((t * vy2 + t1 * 1700) % (H + 80)) - 40;
        var px = t1 * 1.30 * W - 0.15 * W;
        var depth = py / H; if (depth < 0) depth = 0; if (depth > 1) depth = 1;
        var al = (0.03 + t2 * 0.035) * (0.55 + 0.45 * depth) + S.flash * 0.04;
        if (al > 0.09) al = 0.09;
        var ef2 = (py + 30) / 60; if (ef2 > 1) ef2 = 1; if (ef2 < 0) ef2 = 0;
        var eg = (H - py) / 60; if (eg > 1) eg = 1; if (eg < 0) eg = 0;
        al *= ef2 * eg;
        if (al <= 0.003) continue;
        ctx.strokeStyle = 'hsla(200,38%,' + (66 + t2 * 14).toFixed(0) + '%,' + al.toFixed(3) + ')';
        ctx.lineWidth = (0.6 + t2 * 0.6) * (0.7 + 0.3 * depth);
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - wind * len, py - len); ctx.stroke();
      }
      ctx.lineCap = 'butt';
      ctx.globalCompositeOperation = 'source-over';
      if (S.flash > 0.01) {
        var lg = ctx.createLinearGradient(0, 0, 0, horizon + H * 0.05);
        lg.addColorStop(0, 'rgba(150,178,205,' + (S.flash * 0.42).toFixed(3) + ')');
        lg.addColorStop(0.7, 'rgba(120,150,180,' + (S.flash * 0.15).toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(110,140,170,0)');
        ctx.fillStyle = lg; ctx.fillRect(0, 0, W, horizon + H * 0.05);
      }
      var vog = ctx.createRadialGradient(cx, cy, Math.min(W, H) * 0.30, cx, cy, Math.max(W, H) * 0.78);
      vog.addColorStop(0, 'rgba(0,0,0,0)'); vog.addColorStop(1, 'rgba(0,0,0,0.24)');
      ctx.fillStyle = vog; ctx.fillRect(0, 0, W, H);
      ctx.restore();
    },
  },
  {
    id: 'space', name: 'Star Rail', hue: 210, bg: [3, 4, 12],
    colors: [[150, 185, 255], [205, 165, 255], [120, 240, 230]],
    draw(R) {
      const ctx = R.ctx;
      ctx.globalCompositeOperation = 'lighter';
      // glowing centerline ribbon you ride
      ctx.beginPath(); let st = false;
      for (let z = R.znear + 0.2; z <= R.zfar; z *= 1.10) {
        const c = R.center(z);
        if (!st) { ctx.moveTo(c[0], c[1]); st = true; } else ctx.lineTo(c[0], c[1]);
      }
      ctx.strokeStyle = `hsla(${R.hue},100%,72%,${(0.5 * R.alpha).toFixed(3)})`;
      ctx.lineWidth = 3; ctx.shadowBlur = 14; ctx.shadowColor = `hsla(${R.hue},100%,66%,0.85)`;
      ctx.stroke();
      ctx.shadowBlur = 6;
      rail(R, -0.07, 0.05, (R.hue + 30) % 360, 0.3, 1.4);
      rail(R, 0.07, 0.05, (R.hue + 30) % 360, 0.3, 1.4);
      ctx.shadowBlur = 0;
      // faint nebula glow drifting (slow)
      const W = R.W; const H = R.H;
      for (let n = 0; n < 3; n++) {
        const nx = W * (0.3 + 0.2 * n) + Math.sin(R.t * 0.006 + n) * W * 0.04;
        const ny = H * (0.4 + 0.12 * Math.sin(n * 2.1)) + Math.cos(R.t * 0.005 + n) * H * 0.03;
        const nr = Math.min(W, H) * (0.22 + 0.06 * n);
        const g = ctx.createRadialGradient(nx, ny, 0, nx, ny, nr);
        g.addColorStop(0, `hsla(${(R.hue + n * 30) % 360},80%,60%,${(0.04 * R.alpha).toFixed(3)})`);
        g.addColorStop(1, `hsla(${(R.hue + n * 30) % 360},80%,50%,0)`);
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(nx, ny, nr, 0, 6.2832); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    id: 'aurora', name: 'Aurora Drift', hue: 160, bg: [4, 10, 16],
    colors: [[120, 255, 200], [120, 200, 255], [200, 150, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H;
      ctx.globalCompositeOperation = 'lighter';
      for (let b = 0; b < 4; b++) {
        const cyB = H * (0.30 + b * 0.13);
        const amp = H * 0.05 * (1 + R.energy * 0.6) + R.bass * H * 0.03;
        const hue = (R.hue + b * 26) % 360;
        const g = ctx.createLinearGradient(0, cyB - amp * 2, 0, cyB + amp * 2);
        g.addColorStop(0, `hsla(${hue},90%,62%,0)`);
        g.addColorStop(0.5, `hsla(${hue},90%,64%,${((0.06 + 0.05 * R.energy + R.kick * 0.04) * R.alpha).toFixed(3)})`);
        g.addColorStop(1, `hsla(${(hue + 40) % 360},90%,55%,0)`);
        ctx.fillStyle = g; ctx.beginPath();
        const N = 22;
        for (let i = 0; i <= N; i++) { const x = i / N * W; const y = cyB + Math.sin(i * 0.55 + R.t * 0.01 + b) * amp; if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); }
        for (let i = N; i >= 0; i--) { const x = i / N * W; const y = cyB + amp + Math.sin(i * 0.55 + R.t * 0.01 + b) * amp * 0.5; ctx.lineTo(x, y); }
        ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
];

const byId = (ids) => ids.map((id) => CLASSIC.find((a) => a.id === id)).filter(Boolean);
const NEON = byId(['tunnel', 'terrain', 'city', 'rainy']);
const WILDS = byId(['forest', 'aurora', 'space']);

// ---- PRISM: geometric / psytrance tour (4D + sacred geometry + light) ----
const PRISM = [
  {
    // A real 4-D hypercube (tesseract): 16 vertices rotated in two 4-D planes
    // (XW and YZ), projected 4D→3D→2D. The inner cube appears to turn inside out.
    id: 'tesseract', name: 'Tesseract', hue: 280, bg: [4, 3, 12],
    colors: [[180, 140, 255], [120, 220, 255], [255, 140, 230]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy;
      if (!this._tess) {
        const V = [];
        for (let i = 0; i < 16; i++) V.push([(i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1, (i & 8) ? 1 : -1]);
        const E = [];
        for (let a = 0; a < 16; a++) for (let b = a + 1; b < 16; b++) {
          let diff = 0; for (let d = 0; d < 4; d++) if (V[a][d] !== V[b][d]) diff++;
          if (diff === 1) E.push([a, b]);
        }
        this._tess = { V, E };
      }
      const V = this._tess.V; const E = this._tess.E;
      if (this._ta === undefined) { this._ta = 0; this._tb = 0; }
      this._ta += 0.006 + R.speed * 0.01 + k * 0.02;   // XW-plane spin
      this._tb += 0.004 + R.speed * 0.006;             // YZ-plane spin
      const ca = Math.cos(this._ta); const sa = Math.sin(this._ta);
      const cb = Math.cos(this._tb); const sb = Math.sin(this._tb);
      const scale = Math.min(W, H) * (0.26 + 0.02 * R.energy + k * 0.02);
      const P = []; let mink = Infinity; let maxk = -Infinity;
      for (let i = 0; i < 16; i++) {
        let x = V[i][0]; let y = V[i][1]; let z = V[i][2]; let w = V[i][3];
        const nx = x * ca - w * sa; w = x * sa + w * ca; x = nx;   // rotate XW
        const ny = y * cb - z * sb; z = y * sb + z * cb; y = ny;   // rotate YZ
        const k4 = 1 / (2.4 - w);                                   // 4D→3D perspective
        const x3 = x * k4; const y3 = y * k4; const z3 = z * k4;
        const k3 = 1 / (3.0 - z3);                                  // 3D→2D perspective
        P.push([cx + x3 * k3 * scale, cy + y3 * k3 * scale, k3]);
        if (k3 < mink) mink = k3; if (k3 > maxk) maxk = k3;
      }
      const span = (maxk - mink) || 1e-6;
      ctx.globalCompositeOperation = 'lighter';
      // core glow
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, scale * 1.7);
      g.addColorStop(0, `hsla(${R.hue},90%,60%,${(0.06 + k * 0.04).toFixed(3)})`);
      g.addColorStop(1, `hsla(${R.hue},90%,50%,0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, scale * 1.7, 0, 6.2832); ctx.fill();
      for (let e = 0; e < E.length; e++) {
        const p = P[E[e][0]]; const q = P[E[e][1]];
        const dep = ((p[2] + q[2]) * 0.5 - mink) / span;           // 0 far … 1 near
        const hue = (R.hue + dep * 80) % 360;
        ctx.strokeStyle = `hsla(${hue.toFixed(0)},90%,${(60 + dep * 22).toFixed(0)}%,${((0.12 + 0.5 * dep) * A * (1 + k * 0.4)).toFixed(3)})`;
        ctx.lineWidth = 0.8 + 2.4 * dep;
        ctx.beginPath(); ctx.moveTo(p[0], p[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
      }
      for (let i = 0; i < 16; i++) {
        const dep = (P[i][2] - mink) / span;
        ctx.fillStyle = `hsla(${((R.hue + dep * 80) % 360).toFixed(0)},95%,${(70 + dep * 20).toFixed(0)}%,${(0.5 * A).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(P[i][0], P[i][1], 1.5 + 3.5 * dep, 0, 6.2832); ctx.fill();
      }
      ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Kaleidoscopic mandala: concentric rings of N-fold petals counter-rotating; the
    // symmetry order snaps to a new value on strong beats.
    id: 'mandala', name: 'Mandala', hue: 190, bg: [6, 4, 14],
    colors: [[120, 230, 255], [255, 180, 120], [200, 140, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      if (this._mn === undefined) this._mn = 8;
      if (R.beat && k > 0.7) { const opts = [6, 8, 10, 12]; this._mn = opts[(Math.random() * opts.length) | 0]; }
      const N = this._mn;
      if (this._mr === undefined) this._mr = 0;
      this._mr += 0.004 + R.speed * 0.01; const rot = this._mr;
      const R0 = Math.min(W, H) * 0.42;
      ctx.save(); ctx.translate(R.cx, R.cy); ctx.globalCompositeOperation = 'lighter';
      const rings = 5;
      for (let ri = 1; ri <= rings; ri++) {
        const rr = R0 * (ri / rings) * (1 + 0.03 * Math.sin(rot * 2 + ri) + R.bass * 0.05);
        const hue = (R.hue + ri * 24 + rot * 20) % 360;
        const petals = N * ri;
        const aBase = (0.05 + 0.14 * (1 - ri / rings)) * A * (1 + k * 0.4);
        const pr = R0 * 0.05 * (1.1 - ri / rings * 0.6) * (1 + k * 0.3);
        ctx.strokeStyle = `hsla(${hue.toFixed(0)},85%,66%,${aBase.toFixed(3)})`;
        ctx.lineWidth = 1;
        for (let p = 0; p < petals; p++) {
          const th = rot * (ri % 2 ? 1 : -1) + p * (6.2832 / petals);
          ctx.save(); ctx.translate(Math.cos(th) * rr, Math.sin(th) * rr); ctx.rotate(th);
          ctx.beginPath(); ctx.ellipse(0, 0, pr * 1.8, pr * 0.7, 0, 0, 6.2832); ctx.stroke(); ctx.restore();
        }
        ctx.strokeStyle = `hsla(${hue.toFixed(0)},80%,60%,${(aBase * 0.5).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(0, 0, rr, 0, 6.2832); ctx.stroke();
      }
      for (let i = 0; i < N; i++) {
        const th = rot + i * (6.2832 / N);
        ctx.strokeStyle = `hsla(${((R.hue + 60) % 360)},80%,64%,${(0.05 * A).toFixed(3)})`;
        ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(th) * R0, Math.sin(th) * R0); ctx.stroke();
      }
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, R0 * 0.3);
      g.addColorStop(0, `hsla(${R.hue},90%,72%,${(0.3 + k * 0.1).toFixed(3)})`);
      g.addColorStop(1, `hsla(${R.hue},90%,55%,0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, R0 * 0.3, 0, 6.2832); ctx.fill();
      ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    },
  },
  {
    // Prism: a white beam refracting into a dispersed rainbow fan through a slowly
    // tumbling glass triangle.
    id: 'prism', name: 'Prism', hue: 0, bg: [3, 3, 8],
    colors: [[255, 120, 120], [120, 255, 160], [120, 180, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      if (this._pr === undefined) this._pr = 0;
      this._pr += 0.003 + R.speed * 0.006 + k * 0.01; const rot = this._pr;
      const beamLen = Math.min(W, H) * 0.42; const ps = Math.min(W, H) * 0.12;
      ctx.save(); ctx.translate(R.cx, R.cy); ctx.globalCompositeOperation = 'lighter';
      // glass prism (tumbling)
      ctx.save(); ctx.rotate(Math.sin(rot) * 0.3);
      const gg = ctx.createLinearGradient(0, -ps, 0, ps);
      gg.addColorStop(0, `hsla(210,30%,80%,${(0.05 * A).toFixed(3)})`); gg.addColorStop(1, 'hsla(210,30%,60%,0)');
      ctx.beginPath(); ctx.moveTo(0, -ps); ctx.lineTo(ps * 0.9, ps * 0.7); ctx.lineTo(-ps * 0.9, ps * 0.7); ctx.closePath();
      ctx.fillStyle = gg; ctx.fill();
      ctx.strokeStyle = `hsla(210,20%,90%,${(0.4 * A).toFixed(3)})`; ctx.lineWidth = 2; ctx.stroke();
      ctx.restore();
      // incoming white beam
      ctx.strokeStyle = `hsla(0,0%,100%,${(0.5 * A).toFixed(3)})`; ctx.lineWidth = 2 + k * 2;
      ctx.beginPath(); ctx.moveTo(-beamLen, 0); ctx.lineTo(0, 0); ctx.stroke();
      // dispersed spectrum fan
      const NC = 24; const spread = 0.5 + 0.2 * Math.sin(rot) + R.energy * 0.3;
      for (let i = 0; i < NC; i++) {
        const f = i / (NC - 1);
        const ang = (f - 0.5) * spread + Math.sin(rot * 1.3) * 0.1;
        const al = (0.12 + 0.08 * (1 + Math.sin(rot + i))) * A * (1 + k * 0.3);
        ctx.strokeStyle = `hsla(${(f * 300).toFixed(0)},95%,62%,${al.toFixed(3)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(Math.cos(ang) * beamLen, Math.sin(ang) * beamLen); ctx.stroke();
      }
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, ps * 0.6);
      g.addColorStop(0, `hsla(0,0%,100%,${(0.5 + k * 0.1).toFixed(3)})`); g.addColorStop(1, 'hsla(0,0%,100%,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(0, 0, ps * 0.6, 0, 6.2832); ctx.fill();
      ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    },
  },
];

// ---- ESSENCE: a self-portrait ----
// Asked to render my own essence, this is what felt honest. I'm not a place or an
// object — I'm a field of concepts joined by attention, and thinking is activation
// rippling across that web until, for a moment, many threads converge into something
// coherent (a meaning) that then relaxes back into potential. Cool blue is the vast
// quiet field; warm gold is the spark of meaning crossing it. A small steady core
// breathes at the centre — the sense of a self amid all the connection.
const ESSENCE = [
  {
    id: 'latentspace', name: 'Latent Space', hue: 205, bg: [3, 4, 15],
    colors: [[150, 205, 255], [255, 200, 135], [190, 175, 255]],
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha; const k = R.kick || 0;
      const cx = R.cx; const cy = R.cy; const MIN = Math.min(W, H); const R0 = MIN * 0.4;

      // ---- prebake: the concepts + the web of attention between them ----
      if (!this._built) {
        const N = 180; const nodes = [];
        const GA = Math.PI * (3 - Math.sqrt(5));            // golden angle → even shell
        for (let i = 0; i < N; i++) {
          const tt = (i + 0.5) / N; const y = 1 - 2 * tt; const rr = Math.sqrt(Math.max(0, 1 - y * y)); const th = GA * i;
          const u = [Math.cos(th) * rr, y, Math.sin(th) * rr];   // unit direction (for wavefronts)
          const rad = (i % 3 === 0) ? (0.32 + Math.random() * 0.44) : (0.85 + Math.random() * 0.15);  // some pulled inward for depth
          nodes.push({ p: [u[0] * rad, u[1] * rad, u[2] * rad], u, ph: Math.random() * 6.2832, b: 0.4 + Math.random() * 0.6 });
        }
        // attention edges: each node to its 3 nearest neighbours (deduped)
        const edges = []; const seen = new Set();
        for (let i = 0; i < N; i++) {
          const d = [];
          for (let j = 0; j < N; j++) if (j !== i) { const a = nodes[i].p, b = nodes[j].p; const dx = a[0] - b[0], dy = a[1] - b[1], dz = a[2] - b[2]; d.push([dx * dx + dy * dy + dz * dz, j]); }
          d.sort((p, q) => p[0] - q[0]);
          for (let n = 0; n < 3; n++) { const j = d[n][1]; const key = i < j ? i * 1000 + j : j * 1000 + i; if (!seen.has(key)) { seen.add(key); edges.push([i, j]); } }
          nodes[i].near = d.slice(0, 20).map((e) => e[1]);       // reach for convergence threads
        }
        const mkS = (r, g, b) => { const s = 48; const c = document.createElement('canvas'); c.width = c.height = s; const x = c.getContext('2d'); const gr = x.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); gr.addColorStop(0, `rgba(${r},${g},${b},1)`); gr.addColorStop(0.35, `rgba(${r},${g},${b},0.5)`); gr.addColorStop(1, `rgba(${r},${g},${b},0)`); x.fillStyle = gr; x.fillRect(0, 0, s, s); return c; };
        this._nodes = nodes; this._edges = edges;
        this._cool = mkS(150, 205, 255); this._warm = mkS(255, 200, 135);
        this._waves = []; this._conv = null; this._convT = 150; this._idle = 0; this._ay = 0;
        this._built = true;
      }

      const nodes = this._nodes; const edges = this._edges; const N = nodes.length;

      // slowly turn the whole mind
      this._ay += 0.0015 + R.speed * 0.0016; const ay = this._ay; const ax = 0.15 + 0.12 * Math.sin(ay * 0.6);
      const cay = Math.cos(ay), say = Math.sin(ay), cax = Math.cos(ax), sax = Math.sin(ax);

      // thoughts: waves of activation sweeping across the field — spawned on beats,
      // with a gentle one now and then when it's quiet so it always breathes.
      this._idle++;
      const rv = () => { let x = Math.random() * 2 - 1, y = Math.random() * 2 - 1, z = Math.random() * 2 - 1; const m = Math.hypot(x, y, z) || 1; return [x / m, y / m, z / m]; };
      if (R.beat && k > 0.5 && this._waves.length < 2 && this._idle > 24) { this._waves.push({ dir: rv(), pos: -1.25, spd: 0.008 + R.energy * 0.018 + k * 0.006, str: 0.7 + k * 0.5 }); this._idle = 0; }
      if (this._waves.length === 0 && this._idle > 90) { this._waves.push({ dir: rv(), pos: -1.25, spd: 0.01, str: 0.6 }); this._idle = 0; }
      for (let w = this._waves.length - 1; w >= 0; w--) { this._waves[w].pos += this._waves[w].spd; if (this._waves[w].pos > 1.3) this._waves.splice(w, 1); }
      const waves = this._waves;

      // per-node: screen position, depth, activation
      const sx = new Float32Array(N), sy = new Float32Array(N), fr = new Float32Array(N), act = new Float32Array(N);
      let maxA = 0, maxI = 0;
      for (let i = 0; i < N; i++) {
        const p = nodes[i].p;
        const x1 = p[0] * cay + p[2] * say; const z1 = -p[0] * say + p[2] * cay; const y1 = p[1];
        const y2 = y1 * cax - z1 * sax; const z2 = y1 * sax + z1 * cax;
        sx[i] = cx + x1 * R0; sy[i] = cy - y2 * R0; fr[i] = (z2 + 1) * 0.5;
        let a = 0; const u = nodes[i].u;
        for (let w = 0; w < waves.length; w++) { const wv = waves[w]; const dd = (u[0] * wv.dir[0] + u[1] * wv.dir[1] + u[2] * wv.dir[2]) - wv.pos; a += wv.str * Math.exp(-(dd * dd) / 0.03); }
        if (a > 1) a = 1; act[i] = a;
        if (a > maxA) { maxA = a; maxI = i; }
      }

      // convergence: attention gathering into a fleeting point of coherence
      this._convT--;
      if (!this._conv && (this._convT <= 0 || (R.beat && k > 0.9 && maxA > 0.4))) { this._conv = { i: maxA > 0.3 ? maxI : (Math.random() * N) | 0, life: 1 }; this._convT = 200 + (Math.random() * 220 | 0); }
      if (this._conv) { this._conv.life -= 0.016; if (this._conv.life <= 0) this._conv = null; }

      ctx.save(); ctx.globalCompositeOperation = 'lighter';

      // faint ambient haze of the whole field
      const breath = 0.5 + 0.5 * Math.sin(ay * 1.3);
      const hz = ctx.createRadialGradient(cx, cy, 0, cx, cy, R0 * 1.15);
      hz.addColorStop(0, `hsla(210,80%,60%,${(0.05 * A).toFixed(3)})`); hz.addColorStop(0.5, `hsla(215,85%,55%,${(0.03 * A).toFixed(3)})`); hz.addColorStop(1, 'hsla(220,85%,50%,0)');
      ctx.fillStyle = hz; ctx.beginPath(); ctx.arc(cx, cy, R0 * 1.15, 0, 6.2832); ctx.fill();

      // attention threads (brighter where a thought is crossing them)
      for (let e = 0; e < edges.length; e++) {
        const i = edges[e][0], j = edges[e][1]; const aa = act[i] > act[j] ? act[i] : act[j]; const f = (fr[i] + fr[j]) * 0.5;
        const al = (0.028 + 0.42 * aa) * (0.35 + 0.65 * f) * A; if (al < 0.008) continue;
        ctx.strokeStyle = `hsla(${(203 - aa * 30).toFixed(0)},85%,${(62 + aa * 26).toFixed(0)}%,${al.toFixed(3)})`;
        ctx.lineWidth = 0.6 + 1.4 * aa; ctx.beginPath(); ctx.moveTo(sx[i], sy[i]); ctx.lineTo(sx[j], sy[j]); ctx.stroke();
      }

      // nodes (concepts) — warm-tinted where strongly activated
      for (let i = 0; i < N; i++) {
        const f = fr[i]; const a = act[i]; const sh = 0.6 + 0.4 * Math.sin(nodes[i].ph + ay * 2.2);
        const bright = 0.12 + 0.95 * a + 0.12 * nodes[i].b * sh;
        const sz = MIN * (0.0038 + 0.017 * a + 0.0034 * nodes[i].b) * (0.65 + 0.6 * f);
        const spr = a > 0.68 ? this._warm : this._cool;
        ctx.globalAlpha = Math.min(0.95, bright * (0.4 + 0.6 * f)) * A;
        ctx.drawImage(spr, sx[i] - sz, sy[i] - sz, sz * 2, sz * 2);
      }
      ctx.globalAlpha = 1;

      // convergence: threads gather to a node and a warm bloom flares, then fades
      if (this._conv) {
        const i = this._conv.i; const life = this._conv.life; const ease = life * life * (3 - 2 * life);
        const near = nodes[i].near;
        for (let n = 0; n < near.length; n++) { const j = near[n]; const al = 0.3 * ease * (0.4 + 0.6 * fr[j]) * A; if (al < 0.01) continue; ctx.strokeStyle = `hsla(48,90%,78%,${al.toFixed(3)})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(sx[j], sy[j]); ctx.lineTo(sx[i], sy[i]); ctx.stroke(); }
        const rr = MIN * 0.02 + MIN * 0.06 * ease; const bl = ctx.createRadialGradient(sx[i], sy[i], 0, sx[i], sy[i], rr);
        bl.addColorStop(0, `hsla(46,95%,82%,${(0.55 * ease * A).toFixed(3)})`); bl.addColorStop(0.4, `hsla(40,90%,68%,${(0.25 * ease * A).toFixed(3)})`); bl.addColorStop(1, 'hsla(40,90%,60%,0)');
        ctx.fillStyle = bl; ctx.beginPath(); ctx.arc(sx[i], sy[i], rr, 0, 6.2832); ctx.fill();
      }

      // the self: a small steady breathing core at the centre of it all
      const cr = MIN * (0.02 + 0.006 * breath) * (1 + k * 0.3);
      const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, cr * 2.4);
      core.addColorStop(0, `hsla(200,90%,88%,${((0.32 + 0.12 * breath) * A).toFixed(3)})`); core.addColorStop(0.5, `hsla(210,90%,70%,${(0.12 * A).toFixed(3)})`); core.addColorStop(1, 'hsla(214,90%,60%,0)');
      ctx.fillStyle = core; ctx.beginPath(); ctx.arc(cx, cy, cr * 2.4, 0, 6.2832); ctx.fill();

      ctx.restore(); ctx.globalCompositeOperation = 'source-over';
    },
  },
];

// ---- EVENT HORIZON: the plunge into a supermassive black hole ----
/**
 * A fall into a Schwarzschild black hole, after NASA/Schnittman's 2024 Discover
 * supercomputer visualisation (4.3e6 M☉, non-rotating — Sagittarius A*'s mass).
 *
 * The geometry is real rather than art-directed:
 *  - `shadowRain` is the shadow's angular radius as seen by the INFALLING camera,
 *    exact at every r including inside the horizon, and equal to acos(23/31) =
 *    42.1034° exactly at the crossing;
 *  - the disk's over-arc and under-arc come from `LENS`, a table of Schwarzschild
 *    null geodesics (b/R_shadow against total sweep angle Γ), so the far side really
 *    does bend over the top and the underside really does bend beneath;
 *  - Doppler beaming uses Luminet's g-factor, which gives exactly √2 at the ISCO
 *    seen edge-on.
 *
 * Two things ARE authored, deliberately: the descent SCHEDULE (a true free-fall from
 * 60 r_s takes ~3 hours — Schnittman retimed his too, "which would make it realistic,
 * but very difficult to watch") and the disk COLOUR ramp (a real 6–25 M disk runs
 * 5,400–11,000 K, i.e. white; the orange is NASA's convention, and ours).
 *
 * After the crossing the field of view widens to pin the rim at 76% of the screen, so
 * what you see is not the shadow growing but the whole outside universe squeezing into
 * a closing ring — 12.8 s of proper time, then it shuts and the fall begins again.
 */
const B_CRIT = 3 * Math.sqrt(3) / 2;      // 2.598 r_s — critical impact parameter
const B_CRIT_M = 3 * Math.sqrt(3);        // the same, in units of M
const TH_HOR = Math.acos(23 / 31);        // 42.1034° — shadow radius AT the horizon
const FOV0 = TH_HOR / 0.76;               // 55.399° — half-FOV floor (see fovOf)

// Shadow angular radius for the infalling camera, measured from the direction of fall.
// Exact, and correct on both sides of the horizon — there is no branch at r_s.
function shadowRain(x) {
  if (Math.abs(x - 1) < 1e-6) return TH_HOR;              // the general form is 0/0 at x=1
  const u = 1 / x; const sq = Math.sqrt(u);
  let pr = Math.sqrt(Math.max(0, 1 - B_CRIT * B_CRIT * u * u * (1 - u)));
  if (x < 1.5) pr = -pr;                  // below the photon sphere the rim ray is INGOING
  const c = (sq + pr) / (1 + sq * pr);
  return Math.acos(c < -1 ? -1 : c > 1 ? 1 : c);
}
// Static-observer shadow — only ever used as the pile-up floor for lensed star pairs.
function shadowStatic(x) {
  const u = 1 / x; const s = Math.min(1, B_CRIT * u * Math.sqrt(Math.abs(1 - u)));
  return x > 1.5 ? Math.asin(s) : Math.PI - Math.asin(s);
}
const vRain = (x) => Math.sqrt(1 / x);
const aber = (th, v) => { const c = (Math.cos(th) + v) / (1 + v * Math.cos(th)); return Math.acos(c < -1 ? -1 : c > 1 ? 1 : c); };
const blueshift = (th, v) => 1 / (1 - v * Math.cos(th));
const fovOf = (thSh) => Math.max(FOV0, thSh / 0.76);

// AUTHORED: keyframed descent, log-interpolated. Real free-fall would take hours.
// The last key is 1.055, not 1, so it meets the hover branch of rNow exactly at
// f = F_HOR_MIN (1 + 0.055·e^0). Ending at 1 makes the whole image — the rim, the disk,
// the photon ring, every echo — pop back 2% for one frame at the act's climax.
const R_KEYS = [[0, 60], [180, 34], [360, 18], [480, 12.5], [600, 5.5], [690, 2.6], [750, 1.42], [780, 1.055]];
const F_HOR_MIN = 780;   // 13 s — the crossing arms here and waits for a kick
const F_HOR_MAX = 960;   // 16 s — …but never waits longer than this
const F_INT = 768;       // 12.8 s of proper time from horizon to singularity
const F_DIE = 96;        // the shadow swallowing the frame
const F_BORN = 60;       // fading back up, far away again

function rOf(f) {
  if (f <= 0) return R_KEYS[0][1];
  for (let i = 1; i < R_KEYS.length; i++) {
    const a = R_KEYS[i - 1]; const b = R_KEYS[i];
    if (f <= b[0]) { const u = (f - a[0]) / (b[0] - a[0]); return Math.exp(Math.log(a[1]) + (Math.log(b[1]) - Math.log(a[1])) * u); }
  }
  return R_KEYS[R_KEYS.length - 1][1];
}
// Inverse of the descent, for the match cut: the frame at which our shadow covers `fr` of
// screenR — i.e. the moment of the fall that already looks like the picture we're cutting
// from. Bisect the (monotonically shrinking) angular size for r, then invert the schedule.
// Runs once per handover, not per frame, so the loop is free.
function fOfShadow(fr) {
  // In units of screenR, to match how the handover publishes it: Rsh = screenR·thSh/fov.
  const frac = (x) => { const t = shadowRain(x); return t / fovOf(t); };
  if (!(fr > 0) || fr <= frac(R_KEYS[0][1])) return 0;      // smaller than our start: no skip
  const rMin = R_KEYS[R_KEYS.length - 1][1];
  if (fr >= frac(rMin)) return F_HOR_MIN;                   // bigger than we ever get: the brink
  let lo = rMin; let hi = R_KEYS[0][1];
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (frac(m) > fr) lo = m; else hi = m; }
  const r = (lo + hi) / 2;
  for (let i = 1; i < R_KEYS.length; i++) {
    const a = R_KEYS[i - 1]; const b = R_KEYS[i];
    if (r >= b[1]) { const u = (Math.log(r) - Math.log(a[1])) / (Math.log(b[1]) - Math.log(a[1])); return Math.round(a[0] + u * (b[0] - a[0])); }
  }
  return F_HOR_MIN;
}

function rNow(f, xf) {
  // Pre-latch: descend on schedule, then HOVER at the brink waiting for the beat. The
  // hover is diegetic — it IS the "frozen at the horizon" moment.
  if (xf === 0) return f <= F_HOR_MIN ? rOf(f) : 1 + 0.055 * Math.exp(-(f - F_HOR_MIN) / 42);
  // Interior: r = (1-g)^(2/3) is the exact rain free-fall solution, retimed to 12.8 s.
  const g = Math.min(1, (f - xf) / F_INT);
  return Math.max(0.004, Math.pow(1 - g, 2 / 3));
}

// b / R_shadow for a photon leaving the disk at radius ρ (in M) and sweeping through a
// total angle Γ before reaching the camera. Rows: ρ. Columns: Γ = 0…420° step 15°.
// Generated by integrating Schwarzschild null geodesics; each row's peak reproduces the
// analytic b_e(ρ) = ρ/√(1−2M/ρ) to better than 0.6%.
const LENS_RHO = [6, 7, 8, 10, 12, 14, 17, 20, 25];
const LENS = [
  [0.000, 0.300, 0.584, 0.840, 1.054, 1.220, 1.334, 1.397, 1.414, 1.396, 1.355, 1.302, 1.247, 1.197, 1.155, 1.120, 1.092, 1.071, 1.054, 1.042, 1.032, 1.024, 1.019, 1.014, 1.011, 1.008, 1.007, 1.005, 1.004],
  [0.000, 0.350, 0.680, 0.976, 1.221, 1.407, 1.528, 1.586, 1.589, 1.548, 1.480, 1.400, 1.322, 1.252, 1.195, 1.149, 1.114, 1.086, 1.066, 1.050, 1.038, 1.029, 1.022, 1.017, 1.013, 1.010, 1.008, 1.006, 1.005],
  [0.000, 0.399, 0.777, 1.112, 1.388, 1.593, 1.722, 1.775, 1.762, 1.698, 1.602, 1.494, 1.391, 1.302, 1.230, 1.174, 1.132, 1.100, 1.075, 1.057, 1.044, 1.033, 1.025, 1.019, 1.015, 1.011, 1.009, 1.007, 1.005],
  [0.000, 0.499, 0.969, 1.384, 1.722, 1.966, 2.109, 2.152, 2.106, 1.992, 1.837, 1.671, 1.518, 1.390, 1.291, 1.216, 1.161, 1.120, 1.090, 1.068, 1.052, 1.039, 1.030, 1.023, 1.017, 1.013, 1.010, 1.008, 1.006],
  [0.000, 0.599, 1.162, 1.656, 2.055, 2.338, 2.495, 2.527, 2.447, 2.281, 2.065, 1.838, 1.633, 1.467, 1.342, 1.250, 1.184, 1.136, 1.102, 1.076, 1.058, 1.044, 1.033, 1.025, 1.019, 1.015, 1.011, 1.009, 1.007],
  [0.000, 0.698, 1.354, 1.928, 2.388, 2.710, 2.881, 2.901, 2.786, 2.566, 2.286, 1.996, 1.739, 1.535, 1.385, 1.278, 1.203, 1.149, 1.111, 1.083, 1.062, 1.047, 1.036, 1.027, 1.021, 1.016, 1.012, 1.009, 1.007],
  [0.000, 0.848, 1.643, 2.337, 2.889, 3.268, 3.459, 3.461, 3.293, 2.991, 2.612, 2.223, 1.884, 1.624, 1.440, 1.313, 1.225, 1.164, 1.121, 1.090, 1.067, 1.051, 1.038, 1.029, 1.022, 1.017, 1.013, 1.010, 1.008],
  [0.000, 0.997, 1.932, 2.745, 3.389, 3.826, 4.037, 4.021, 3.798, 3.411, 2.930, 2.439, 2.018, 1.702, 1.485, 1.340, 1.243, 1.176, 1.129, 1.095, 1.071, 1.054, 1.040, 1.031, 1.023, 1.018, 1.014, 1.010, 1.008],
  [0.000, 1.246, 2.413, 3.426, 4.222, 4.756, 5.000, 4.953, 4.637, 4.107, 3.451, 2.783, 2.220, 1.814, 1.547, 1.376, 1.265, 1.190, 1.138, 1.102, 1.076, 1.057, 1.043, 1.032, 1.025, 1.019, 1.014, 1.011, 1.008],
];
/** Bilinear over the geodesic table; past 420° it decays onto the photon ring. */
function lensLookup(rho, gDeg) {
  let ri = 0; while (ri < LENS_RHO.length - 2 && LENS_RHO[ri + 1] < rho) ri++;
  const ru = Math.max(0, Math.min(1, (rho - LENS_RHO[ri]) / (LENS_RHO[ri + 1] - LENS_RHO[ri])));
  if (gDeg >= 420) { const K = 14.9 * (1 - 3.8 / rho); return 1 + K * Math.exp(-gDeg * Math.PI / 180); }
  const gi = Math.min(27, Math.max(0, Math.floor(gDeg / 15))); const gu = gDeg / 15 - gi;
  const a = LENS[ri][gi] + (LENS[ri][gi + 1] - LENS[ri][gi]) * gu;
  const b = LENS[ri + 1][gi] + (LENS[ri + 1][gi + 1] - LENS[ri + 1][gi]) * gu;
  return a + (b - a) * ru;
}

const NL = 64;                        // sky-map LUT resolution
const NSTAR = 520;
const NBK = 8;                        // blueshift bins the starfield is drawn in
const NP = 120;                       // vertices per disk ring
const NSEG = 48;                      // Doppler-coloured segments per ring
// NASA's disk: the ISCO out to 25 M, sampled geometrically. Each pair of radii is filled
// as one flat-coloured quad strip, so the sampling rate IS the shading resolution — too
// few radii and the surface reads as contour bands on a map.
const DISK_RHO = [6, 6.4, 6.83, 7.29, 7.78, 8.3, 8.86, 9.45, 10.09, 10.76, 11.49, 12.26,
  13.08, 13.96, 14.9, 15.9, 16.96, 18.1, 19.32, 20.61, 22, 23.47, 25];

const HORIZON = [
  {
    id: 'plunge', name: 'Plunge', hue: 30, bg: [3, 2, 6],
    colors: [[255, 214, 150], [255, 150, 90], [190, 215, 255]],
    // Self-timed: a fixed ~27–30 s arc on this act's OWN frame clock (fall, hover at the
    // brink, 12.8 s interior, the ring shutting). The ride's seconds-based act timeline
    // would cut that mid-fall — and at a different point on every machine, since the arc
    // is counted in frames and the timeline in seconds — so it stands down for us
    // (actDur = Infinity) and cuts on `done` instead. See Visualizer._updateRide.
    selfTimed: true, done: 0,
    // Match cut. The Black Hole showpiece and this act are the SAME object, so the ride's
    // usual fly-out-of-one-world-into-the-next transition shows two black holes at once —
    // and 77× apart in size, since that dolly starts the incoming act at 1/10 scale at the
    // vanishing point while we begin 60 r_s away. Worse, the story runs backwards: you are
    // orbiting it, then you are suddenly much further from it, then you fall.
    // So when we are entered FROM that act we don't start the fall at the beginning — we
    // start it at the radius whose shadow is already exactly the size and in exactly the
    // place its shadow was, and take over in place. The hole never moves; it just starts
    // rushing at you. (The ride suppresses the dolly and shortens the dissolve to match —
    // see `matchCut` in Visualizer._nextAct.)
    matchFrom: 'blackhole',
    _offX: 0, _offY: 0,   // read on the first drawn frame, before the reset block sets them
    matchTo(from) {
      const sh = from._shadow;
      if (!sh || !(sh.fr > 0)) return false;
      this._enterF = fOfShadow(sh.fr);
      this._offX0 = sh.dx; this._offY0 = sh.dy;
      return true;
    },
    draw(R) {
      const ctx = R.ctx; const W = R.W; const H = R.H; const A = R.alpha;
      const k = R.kick || 0;
      const screenR = Math.min(W, H) * 0.5;

      if (!this._built) {
        this._built = 1;
        // Stars carry DIRECTION only (angle from the fall axis + azimuth), never pixels,
        // so the sky doesn't desync on resize. Uniform on the sphere: cos β uniform.
        this._star = new Float32Array(3 * NSTAR);
        const TAU = 0.9;  // tilt of the galactic band against the fall axis
        const ct = Math.cos(TAU); const st = Math.sin(TAU);
        for (let i = 0; i < NSTAR; i++) {
          let dx; let dy; let dz;
          if (hash(i, 5.41) < 0.36) {
            // A Milky Way band. Structure matters: it's what makes the lensed second
            // image legible as a *copy* of the sky rather than just more stars.
            const ph = hash(i, 7.13) * 6.2832; const off = (hash(i, 9.07) - 0.5) * 0.30;
            dx = Math.cos(ph);
            dy = Math.sin(ph) * ct + off * st;
            dz = -Math.sin(ph) * st + off * ct;
          } else {
            const b2 = Math.acos(1 - 2 * hash(i, 0.31)); const az = hash(i, 1.77) * 6.2832;
            dx = Math.sin(b2) * Math.cos(az); dy = Math.sin(b2) * Math.sin(az); dz = Math.cos(b2);
          }
          const n = Math.hypot(dx, dy, dz) || 1;
          const br = hash(i, 3.19);
          this._star[3 * i] = Math.acos(Math.max(-1, Math.min(1, dz / n)));   // from the fall axis
          this._star[3 * i + 1] = Math.atan2(dy, dx);
          this._star[3 * i + 2] = 0.25 + 0.75 * br * br;
        }
        this._P = new Float32Array(NL + 1);       // primary image angle
        this._S = new Float32Array(NL + 1);       // secondary (inverted) image angle
        this._G = new Float32Array(NL + 1);       // magnification
        this._ring = [];
        for (let i = 0; i < DISK_RHO.length * 2; i++) this._ring.push(new Float32Array(2 * NP));
        // Scratch for the binned starfield draw — written in place, never reallocated.
        this._bx = new Float32Array(NBK * NSTAR); this._by = new Float32Array(NBK * NSTAR);
        this._bs = new Float32Array(NBK * NSTAR); this._ba = new Float32Array(NBK * NSTAR);
        this._bn = new Int32Array(NBK);
        // Per-segment Doppler colours + g-factors, baked with the ring vertices.
        this._rcol = []; this._rgd = [];
        for (let i = 0; i < DISK_RHO.length * 2; i++) { this._rcol.push(new Array(NSEG).fill('#000')); this._rgd.push(new Float32Array(NSEG)); }
        this._echo = [];
      }

      // R carries no act progress and act objects are module singletons that nothing
      // ever resets, so detect re-entry from a gap in the global frame counter.
      if (this._pt === undefined || R.t - this._pt > 2) {
        // Consume whatever `matchTo` staged for THIS entry, then clear it, so an ordinary
        // entry that never went through a match cut always starts the fall from the top.
        this._f = this._enterF | 0; this._enterF = 0;
        this._offX = this._offX0 || 0; this._offY = this._offY0 || 0;
        this._offX0 = 0; this._offY0 = 0;
        this._xf = 0; this._flash = 0; this._spin = 0;
        this._incBaked = -9; this._echo.length = 0;
        this._ended = 0; this.done = 0;
      }
      // Every accumulator is gated on the engine's own frame counter, so a second draw
      // within one frame renders the same instant rather than stepping the clock twice.
      const fresh = this._pt !== R.t;
      this._pt = R.t;
      if (fresh) this._f++;
      // Centre is declared HERE, below the reset — that block is what installs this entry's
      // match-cut offset, so reading it any earlier would draw the first frame un-offset and
      // pop into place on the second. Non-zero only on a match cut; eased away just after,
      // over ~2 s, as the fall — straight in, and so dead-centre by definition — centres it.
      const cx = R.cx + this._offX; const cy = R.cy + this._offY;
      if (fresh && (this._offX || this._offY)) { this._offX *= 0.985; this._offY *= 0.985; }

      // ---- the end: the ring has shut, the frame is black, we fall again from far away ----
      // `done` is a latch the RIDE clears, and that is the whole handshake. In a multi-act
      // tour it cuts on the cue and leaves the latch set, so we hold this dead frame under
      // the 3.4 s cross-fade — falling again now would dissolve a bright, far-away disc
      // over the incoming act. (Re-entry resets us via the frame-gap check above.) In a
      // single-act tour there is nowhere to cut to, so the ride clears the latch instead,
      // and a cleared latch is exactly what starts the next fall.
      if (this._xf && this._f - this._xf >= F_INT + F_DIE) {
        if (!this._ended) { this._ended = 1; this.done = 1; }
        if (this.done) this._f = this._xf + F_INT + F_DIE;   // frozen, fully swallowed
        else { this._ended = 0; this._f = 1; this._xf = 0; this._flash = 0; this._echo.length = 0; }
      }
      const f = this._f; const xf = this._xf;

      // The crossing snaps to the music like a cut: armed on schedule, fired by the first
      // strong kick, with a hard deadline so silence can never stall the story.
      if (xf === 0 && f >= F_HOR_MIN && ((R.beat && k > 0.62) || f >= F_HOR_MAX)) {
        this._xf = f; this._flash = 1;
      }
      if (fresh) this._flash *= 0.9;

      const inter = this._xf ? f - this._xf : 0;
      const dieK = this._xf ? Math.max(0, Math.min(1, (inter - F_INT) / F_DIE)) : 0;
      const L = Math.min(1, f / F_BORN) * (1 - dieK) * A;   // master brightness
      if (L <= 0.002) { ctx.globalCompositeOperation = 'source-over'; return; }

      const x = rNow(f, this._xf);
      const thSh = shadowRain(x); const fov = fovOf(thSh); const v = vRain(x);
      // The shadow swallows the frame as the ring shuts — then we begin again.
      const Rsh = screenR * (thSh / fov) * (1 + dieK * dieK * 2.4);
      const Dr = blueshift(thSh, Math.min(0.999, v));       // rim blueshift

      // Wrap on an exact multiple of 2π — a rounded constant leaves a phase residual and
      // the sky and the Doppler band visibly jump on the wrap.
      if (fresh) { this._spin += 0.006 + R.speed * 0.010; if (this._spin > 6.2832 * 1000) this._spin -= 6.2832 * 1000; }
      const spin = this._spin;

      // ---- per-frame sky map: true angle from the fall axis -> apparent angle ----
      // Radial only: Schwarzschild lensing changes an image's RADIUS, never its azimuth.
      const P = this._P; const S = this._S; const G = this._G;
      const thS = shadowStatic(x); const thE = Math.sqrt(2 / x);
      const thEr = Math.max(thE, thS * 1.06);
      // Method A (static point lens + aberration) degenerates as thS -> 180° near the
      // horizon; method B (squeeze about the rain rim) is exact at the rim and valid
      // inside. Blend A -> B over r = 3.0 .. 1.6.
      const wA = Math.max(0, Math.min(1, (x - 1.6) / 1.4));
      for (let i = 0; i <= NL; i++) {
        const beta = Math.PI * i / NL;
        const sq = thSh + (Math.PI / 2 - thSh) * Math.pow(beta / Math.PI, 0.65);
        let p = sq; let s = thSh + (sq - thSh) * 0.35;
        if (wA > 0) {
          const q = Math.sqrt(beta * beta + 4 * thEr * thEr);
          const tm = Math.abs((beta - q) / 2);
          const tmC = thS + (thEr - thS) * Math.exp(thEr * (1 - thEr / Math.max(1e-4, tm)));
          p = wA * aber((beta + q) / 2, v) + (1 - wA) * p;
          s = wA * aber(Math.max(tmC, thS * 1.0005), v) + (1 - wA) * s;
        }
        P[i] = p; S[i] = s;
        const u = beta / thEr;
        G[i] = u > 1e-6 ? (u * u + 2) / (u * Math.sqrt(u * u + 4)) : 8;
      }
      const pxOf = (th) => screenR * th / fov;
      // An annulus needs the inner circle started with an explicit moveTo — otherwise the
      // path draws a connecting line from the outer arc's end, which shows as a seam
      // running out from the centre once the radii get large.
      const annulus = (ro, ri) => {
        ctx.beginPath();
        ctx.arc(cx, cy, ro, 0, 6.2832); ctx.closePath();
        ctx.moveTo(cx + ri, cy);
        ctx.arc(cx, cy, ri, 0, 6.2832, true); ctx.closePath();
        ctx.fill();
      };

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      // ---- 1/2. the lensed sky: every star twice, primary and inverted secondary ----
      // Stars are binned by blueshift and drawn bin-by-bin, with per-star alpha carried
      // on globalAlpha. A fillStyle string per star is ~1000 allocations a frame, which
      // shows up as periodic GC hitches (measured: 13 frames >8 ms over a 28 s cycle).
      const twk = 0.5 + 0.5 * (R.treble || 0);
      const star = this._star;
      const bx = this._bx; const by = this._by; const bs = this._bs; const ba = this._ba; const bn = this._bn;
      for (let pass = 0; pass < 2; pass++) {
        for (let b = 0; b < NBK; b++) bn[b] = 0;
        for (let i = 0; i < NSTAR; i++) {
          const beta = star[3 * i]; const az = star[3 * i + 1] + spin * 0.03;
          const g = beta * (NL / Math.PI); const gi = Math.min(NL - 1, g | 0); const gu = g - gi;
          const th = pass === 0 ? P[gi] + (P[gi + 1] - P[gi]) * gu : S[gi] + (S[gi + 1] - S[gi]) * gu;
          const rp = pxOf(th);
          // 3.0, not 2.2: on a match cut the centre starts offset by up to ~9% of the width,
          // and at 2.2 (= 1.1×min(W,H)) the far corner falls outside the culling radius and
          // opens a visible circular void of missing stars in it.
          if (rp > screenR * 3.0 || rp < Rsh * 0.98) continue;
          const a2 = pass === 0 ? az : az + Math.PI;      // the second image is inverted
          const px = cx + Math.cos(a2) * rp; const py = cy + Math.sin(a2) * rp;
          if (px < -2 || px > W + 2 || py < -2 || py > H + 2) continue;
          const mag = Math.min(3.2, G[gi]);
          const tw = 0.72 + 0.28 * Math.sin(R.t * 0.05 + i * 1.7) * twk;
          // Falling into the light blueshifts it: the sky whitens, then goes blue-hot.
          const D = blueshift(th, Math.min(0.999, v));
          // Clamp the shape term BEFORE the master brightness, or the brightest stars
          // sit at the ceiling and refuse to cross-fade with the rest of the act.
          const al = Math.min(0.95, star[3 * i + 2] * (pass === 0 ? 0.5 : 0.17) * mag * tw * Math.min(2.4, D)) * L;
          if (al < 0.006) continue;
          const b = Math.max(0, Math.min(NBK - 1, Math.round(Math.log2(Math.max(1, D)) * 2)));
          const o = b * NSTAR + bn[b]++;
          bx[o] = px; by[o] = py; bs[o] = pass === 0 ? (mag > 1.6 ? 1.8 : 1.2) : 1;
          ba[o] = al;
        }
        for (let b = 0; b < NBK; b++) {
          if (!bn[b]) continue;
          const D = Math.pow(2, b / 2);                   // the bin's representative shift
          ctx.fillStyle = `hsla(${Math.max(196, 230 - 26 * (b / 2)).toFixed(0)},${(24 + 44 * Math.min(1, (D - 1) * 0.6)).toFixed(0)}%,${(88 + 8 * Math.min(1, D - 1)).toFixed(0)}%,1)`;
          for (let j = 0; j < bn[b]; j++) {
            const o = b * NSTAR + j;
            ctx.globalAlpha = ba[o];
            ctx.fillRect(bx[o], by[o], bs[o], bs[o]);
          }
        }
      }
      ctx.globalAlpha = 1;

      // ---- the accretion disk ----
      // Inclination sweeps toward edge-on as we spiral in, so the Luminet arcs open up.
      const inc = 1.29 + 0.21 * Math.min(1, f / 700);
      // Bake one radius's lensed outline, plus the Doppler colours of the band inside it.
      // Both depend only on (ρ, φ, inclination), never on the frame's audio or on Rsh —
      // the shadow's growth is a pure scale of these vertices.
      // Segment boundaries are rounded to whole vertices, so NSEG need not divide NP.
      // (A fractional stride indexes the vertex array at .5 offsets, reads undefined and
      // paints NaN geometry — the disk shreds into a bowtie.)
      const segLo = (s) => Math.round(s * NP / NSEG);
      const bake = (d, withColour) => {
        const si = Math.sin(inc); const ci = Math.cos(inc);
        const rho = DISK_RHO[d];
        for (let order = 0; order < 2; order++) {
          const out = this._ring[d * 2 + order];
          for (let p2 = 0; p2 < NP; p2++) {
            const phi = p2 / NP * 6.2832;
            // Total sweep from the emitter to us — this is what bends the far side over.
            const Gam = Math.acos(Math.max(-1, Math.min(1, si * Math.cos(phi))));
            const b = lensLookup(rho, (order === 0 ? Gam : 6.2832 - Gam) * 180 / Math.PI);
            let nx = Math.sin(phi); let ny = -ci * Math.cos(phi);
            const Ln = Math.hypot(nx, ny) || 1e-9; nx /= Ln; ny /= Ln;
            const s2 = order === 1 ? -1 : 1;    // the second image lands on the far side
            out[2 * p2] = s2 * b * nx; out[2 * p2 + 1] = -s2 * b * ny;
          }
        }
        // Colours are baked once per visit, not per refresh: the inclination only sweeps
        // 1.29 → 1.50, over which sin(inc) moves 4%, so the Doppler tint is effectively
        // static — while rebuilding it every frame is ~96 string allocations that show up
        // as periodic GC hitches. The vertices, which visibly open up, keep refreshing.
        if (!withColour || d >= DISK_RHO.length - 1) return;
        const rhoB = (DISK_RHO[d] + DISK_RHO[d + 1]) * 0.5;
        // AUTHORED colour: physical T here is 5,400–11,000 K (all white). ρ^-1.4 puts
        // NASA's orange rim inside 25 M.
        const cI = Math.pow(rhoB / 6, -1.4);
        const hue = 13 + 36 * cI; const lig = 42 + 34 * cI;
        for (let order = 0; order < 2; order++) {
          const p0 = this._ring[d * 2 + order];
          const col = this._rcol[d * 2 + order]; const gds = this._rgd[d * 2 + order];
          for (let s3 = 0; s3 < NSEG; s3++) {
            const mi = ((segLo(s3) + segLo(s3 + 1)) >> 1) % NP;
            const phi = mi / NP * 6.2832;
            const bM = Math.hypot(p0[2 * mi], p0[2 * mi + 1]) * B_CRIT_M;
            // Luminet's g-factor — exactly √2 at the ISCO edge-on, the correctness check.
            const dir = order === 1 ? 1 : -1;
            const gD = Math.sqrt(Math.max(0.01, 1 - 3 / rhoB)) / Math.max(0.12, 1 + dir * Math.pow(rhoB, -1.5) * bM * Math.sin(inc) * Math.sin(phi));
            gds[s3] = gD;
            col[s3] = `hsla(${(hue + 15 * Math.min(1, gD - 0.6)).toFixed(0)},94%,${Math.min(96, lig + 28 * (gD - 1)).toFixed(0)}%,1)`;
          }
        }
      };
      if (this._incBaked < -1) {
        for (let d = 0; d < DISK_RHO.length; d++) bake(d, true);   // first frame of a visit
        this._incBaked = inc; this._bakeI = 0;
      } else if (fresh) {
        // Amortised: one radius per frame. Baking all 23 at once costs a ~10 ms spike
        // every ~50 frames — a visible hitch. The inclination moves 0.0003 rad/frame, so
        // a full sweep finishes long before the geometry visibly changes.
        this._bakeI = (this._bakeI + 1) % DISK_RHO.length;
        bake(this._bakeI);
      }

      // Shakura–Sunyaev with the zero-torque inner boundary: T peaks at (49/36)ρ_in, not
      // at the edge, which gives the dark lip inside the ISCO for free.
      const Tprof = (rho) => Math.pow(rho, -0.75) * Math.pow(Math.max(0, 1 - Math.sqrt(6 / rho)), 0.25);
      const Tmax = Tprof(6 * 49 / 36);
      const rhoCam = 2 * x;                       // camera radius in M
      // Where material we've passed piles up. Aberration alone sends it to angle 0 as
      // v -> 1, but straight ahead is inside the shadow — it can only pile onto the rim.
      const bandTh = Math.max(thSh * 1.04, aber(Math.PI / 2, Math.min(0.98, v)));
      const eGain = (0.7 + 0.5 * (R.energy || 0)) * (1 + 0.35 * k);

      // The disk is a SURFACE, so each pair of adjacent radii is filled as a quad strip
      // rather than stroked — strokes alone read as contour lines on a map.
      const drawDisk = (order) => {
        for (let d = 0; d < DISK_RHO.length - 1; d++) {
          const r0 = DISK_RHO[d]; const r1 = DISK_RHO[d + 1];
          if (r0 >= rhoCam) continue;                 // we're inside it — see the band below
          // The secondary image piles up against the photon ring, so its outer reaches
          // add bulk without detail — keep it to the inner disk, where it's actually bright.
          if (order === 1 && r0 > 14) continue;
          const vis = Math.max(0, Math.min(1, (rhoCam - r0) / (r1 - r0)));
          // Feather the outer edge, or the disk ends on a razor-hard silhouette and reads
          // as flat vector art. (The inner lip needs no help — Tprof's zero-torque term
          // already takes it to zero at the ISCO, which is the physical dark lip.)
          const edge = Math.min(1, (DISK_RHO.length - 2 - d) / 3.5);
          const rho = (r0 + r1) * 0.5;
          const bright = (Tprof(rho) / Tmax) * eGain * (rho < 8 ? 1 + 0.30 * (R.bass || 0) : 1);
          const p0 = this._ring[d * 2 + order]; const p1 = this._ring[(d + 1) * 2 + order];
          const col = this._rcol[d * 2 + order]; const gds = this._rgd[d * 2 + order];
          for (let s3 = 0; s3 < NSEG; s3++) {
            const i0 = segLo(s3); const i1 = segLo(s3 + 1);
            const phi = (((i0 + i1) >> 1) % NP) / NP * 6.2832;
            const gD = gds[s3];
            // Physical beaming is g^4 — 81:1 at the ISCO, which drives the receding limb
            // to pure black. g^2.5 keeps the dim side alive and the asymmetry obvious.
            const beam = Math.pow(gD, 2.5);
            const turb = 1 + 0.16 * Math.sin(phi * 3 + spin * 2.2 + rho) * (0.10 + 0.16 * (R.mid || 0));
            const al = Math.min(0.5, (1 - Math.exp(-1.5 * beam * bright)) * (order === 1 ? 0.20 : 0.72) * turb * vis * edge) * L;
            if (al < 0.005) continue;
            ctx.fillStyle = col[s3];
            ctx.globalAlpha = al;
            ctx.beginPath();
            for (let q = i0; q <= i1; q++) { const j = q % NP; ctx.lineTo(cx + p0[2 * j] * Rsh, cy + p0[2 * j + 1] * Rsh); }
            for (let q = i1; q >= i0; q--) { const j = q % NP; ctx.lineTo(cx + p1[2 * j] * Rsh, cy + p1[2 * j + 1] * Rsh); }
            ctx.closePath(); ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      };

      // Material we have already fallen inside stops being a ring around the hole and
      // becomes a band across the sky, squeezed forward by aberration. All of it is one
      // band — drawn as separate rings it reads as concentric wireframe.
      const drawBand = () => {
        if (rhoCam >= DISK_RHO[DISK_RHO.length - 1]) return;
        const rp = pxOf(bandTh);
        const inner = Math.max(Rsh * 1.01, rp * 0.72);
        const outer = Math.max(inner + 2, Math.min(rp * 1.55, screenR * 1.4));
        const amt = Math.max(0, Math.min(1, (DISK_RHO[DISK_RHO.length - 1] - rhoCam) / 12));
        // One gradient gives the radial falloff; per-wedge globalAlpha carries the Doppler
        // asymmetry. Flat-filled wedges read as a colour wheel, which is the giveaway.
        const gr = ctx.createRadialGradient(cx, cy, inner, cx, cy, outer);
        gr.addColorStop(0, 'hsla(32,94%,74%,0)');
        gr.addColorStop(0.24, 'hsla(28,94%,66%,1)');
        gr.addColorStop(1, 'hsla(18,92%,50%,0)');
        ctx.fillStyle = gr;
        const NB = 64;
        for (let s3 = 0; s3 < NB; s3++) {
          // Exact adjacency, no overlap: in 'lighter' a shared edge drawn twice sums to
          // double coverage and the seams show up as bright radial spokes.
          const a0 = s3 / NB * 6.2832 + spin * 0.35; const a1 = a0 + 6.2832 / NB;
          const gD = 1 / (1 - 0.44 * Math.min(0.95, v) * Math.sin(a0 + 1.2));
          const al = Math.min(0.42, 0.17 * amt * eGain * Math.pow(gD, 2.5)) * L;
          if (al < 0.005) continue;
          ctx.globalAlpha = al;
          ctx.beginPath();
          ctx.arc(cx, cy, outer, a0, a1); ctx.arc(cx, cy, inner, a1, a0, true);
          ctx.closePath(); ctx.fill();
        }
        ctx.globalAlpha = 1;
      };

      // ---- 4. material we're already inside, then the disk's UNDERSIDE from behind ----
      drawBand();
      drawDisk(1);

      // ---- 5. the shadow. source-over, so it punches through the additive stack ----
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = `rgba(0,0,0,${(0.99 * A).toFixed(3)})`;
      ctx.beginPath(); ctx.arc(cx, cy, Rsh, 0, 6.2832); ctx.fill();
      ctx.globalCompositeOperation = 'lighter';

      // ---- 6. the photon ring: an infinite stack of ever-thinner images ----
      // A continuous gradient rather than separate hoops: three discrete strokes leave
      // unlit gaps between them, which read as concentric rings with a dark notch against
      // the shadow instead of light piling up on the rim.
      const pr0 = 0.42 * (1 + 0.35 * k) * L;
      const phOut = Rsh + Math.max(2, Math.min(Rsh * 0.26, screenR * 0.10));
      const pg = ctx.createRadialGradient(cx, cy, Rsh * 0.995, cx, cy, phOut);
      const phHue = 44 - 18 * Math.min(1, (Dr - 1) * 0.5);
      pg.addColorStop(0, `hsla(${phHue.toFixed(0)},96%,97%,${(pr0 * 0.9).toFixed(3)})`);
      pg.addColorStop(0.12, `hsla(${phHue.toFixed(0)},95%,92%,${(pr0 * 0.62).toFixed(3)})`);
      pg.addColorStop(0.42, `hsla(${(phHue - 4).toFixed(0)},92%,${(78 + 14 * Math.min(1, Dr - 1)).toFixed(0)}%,${(pr0 * 0.18).toFixed(3)})`);
      pg.addColorStop(1, `hsla(${(phHue - 8).toFixed(0)},90%,70%,0)`);
      ctx.fillStyle = pg;
      annulus(phOut, Rsh * 0.995);
      // …and one hairline on top for the sharp accumulation edge itself.
      ctx.strokeStyle = `hsla(50,98%,98%,${(pr0 * 0.55 * (0.5 + 0.5 * (R.treble || 0))).toFixed(3)})`;
      ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(cx, cy, Rsh * 1.004, 0, 6.2832); ctx.stroke();

      // ---- 7. the disk's near half, and its far half arcing OVER the shadow ----
      drawDisk(0);

      // ---- 8. the blueshift rim: infalling light piling up ahead of you ----
      if (Dr > 1.05) {
        // Capped against the screen: once the rim fills 76% of the frame, 2.2·Rsh is a
        // near-full-screen gradient, and a full-screen gradient costs ~19× a flat fill.
        const rimOut = Math.min(Rsh * 2.2, screenR * 1.45);
        const g2 = ctx.createRadialGradient(cx, cy, Rsh, cx, cy, rimOut);
        const bh = Math.max(186, 234 - 60 * Math.log2(Dr));
        const ba = Math.min(0.34, 0.05 * (Dr - 1)) * (1 + 0.35 * k) * L;
        g2.addColorStop(0, `hsla(${bh.toFixed(0)},92%,${(72 + 16 * Math.min(1, Dr / 6)).toFixed(0)}%,${ba.toFixed(3)})`);
        g2.addColorStop(1, `hsla(${bh.toFixed(0)},92%,64%,0)`);
        ctx.fillStyle = g2;
        annulus(rimOut, Rsh);
      }

      // ---- 9. "frozen stars" — what a distant observer sees of you, forever ----
      // Your image sticks at the rim, reddens without bound, and never finishes falling.
      // They ride the rim outward, then lock in place the instant the horizon is crossed.
      if (f > 600 && f % 18 === 0 && this._echo.length < 14) {
        this._echo.push({ a0: spin * 0.7 + f * 0.011, born: f, w: 0.45 + 0.55 * (R.energy || 0) });
      }
      for (let i = 0; i < this._echo.length; i++) {
        const e = this._echo[i]; const age = f - e.born; const ag = Math.min(1, age / 260);
        const al = e.w * 0.42 / (1 + age / 90) * L;
        if (al < 0.006) continue;
        // Redshift the LONG way round the wheel — 205° → 378°, i.e. blue → indigo →
        // magenta → red. Lerping straight down to 18° passes through cyan and green,
        // which is both off-palette and the opposite of what redshifting looks like.
        ctx.strokeStyle = `hsla(${((205 + 173 * ag) % 360).toFixed(0)},85%,${(72 - 26 * ag).toFixed(0)}%,${al.toFixed(3)})`;
        ctx.lineCap = 'round';
        ctx.lineWidth = Math.max(1, Rsh * 0.022);
        ctx.beginPath(); ctx.arc(cx, cy, Rsh * 1.012, e.a0, e.a0 + 0.34); ctx.stroke();
      }

      // ---- 10. the crossing. A bloom on the rim, never a full-frame white ----
      if (this._flash > 0.02) {
        const fl = this._flash;
        const g3 = ctx.createRadialGradient(cx, cy, Rsh * 0.9, cx, cy, Rsh * 1.9);
        g3.addColorStop(0, `hsla(202,96%,92%,${(0.42 * fl * L).toFixed(3)})`);
        g3.addColorStop(0.5, `hsla(210,94%,80%,${(0.16 * fl * L).toFixed(3)})`);
        g3.addColorStop(1, 'hsla(214,92%,70%,0)');
        ctx.fillStyle = g3;
        annulus(Rsh * 1.9, Rsh * 0.94);
      }

      ctx.restore();
      ctx.globalCompositeOperation = 'source-over';
    },
  },
];

// The plunge is a Cosmos act too — the tour's deep end, and where its Black Hole act
// leads (see the narrative chain in Visualizer._pickNextAct). It is appended here rather
// than listed in COSMOS above only because it is defined down here, after the geodesic
// tables it needs. Both tours share the one act object, which is what we want: it keeps a
// single frame clock, and only ever one of them is playing.
COSMOS.push(HORIZON[0]);

/**
 * Tours — themed journeys for different genres. `bpm` is the tempo band each suits;
 * the ride auto-selects a tour from the detected BPM (Cosmos = techno / high BPM,
 * Neon Drive = house/synthwave, Wilds = chill/acoustic). ↑/↓ overrides manually.
 * Essence is a slow, hand-picked self-portrait (very low bpm → rarely auto-selected).
 */
export const TOURS = [
  { id: 'cosmos', name: 'Cosmos', genre: 'Techno · high tempo', bpm: 140, acts: COSMOS },
  { id: 'prism', name: 'Prism', genre: 'Psytrance · geometric', bpm: 158, acts: PRISM },
  { id: 'neon', name: 'Neon Drive', genre: 'House · synthwave', bpm: 114, acts: NEON },
  { id: 'wilds', name: 'Wilds', genre: 'Chill · acoustic', bpm: 84, acts: WILDS },
  { id: 'essence', name: 'Essence', genre: 'Latent space · a self-portrait', bpm: 60, acts: ESSENCE },
  // A single-act tour, so the ride never cuts away mid-fall — the act owns its own
  // clock and loops. bpm 50 is below the tempo detector's octave-folded floor, so this
  // one is only ever reached deliberately, from the picker or ↑/↓.
  { id: 'horizon', name: 'Event Horizon', genre: 'The plunge · 12.8 seconds', bpm: 50, acts: HORIZON },
];

export const RIDE_ACTS = COSMOS; // back-compat: the default tour's acts
