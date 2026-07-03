'use strict';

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

export const RIDE_ACTS = [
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
];
