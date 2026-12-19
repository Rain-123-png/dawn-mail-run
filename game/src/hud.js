// hud.js — the pilot's instruments drawn over the 3D view: lit round
// dials for airspeed and altitude, an artificial horizon, a compass strip,
// throttle and fuel bars, the mission card, and the objective diamond.
export function createHud(canvas) {
  const g = canvas.getContext('2d');
  let W = 0, H = 0, dpr = 1;
  const toasts = [];

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
  }
  resize();
  window.addEventListener('resize', resize);

  function toast(text, sticky = false) {
    toasts.push({ text, born: performance.now(), sticky });
    if (toasts.length > 3) toasts.shift();
  }

  function dial(cx, cy, r, label, value01, ticks, redFrom, digital, unit) {
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    g.fillStyle = 'rgba(13,19,29,0.82)'; g.fill();
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,205,150,0.75)'; g.stroke();
    const start = Math.PI * 0.75, sweep = Math.PI * 1.5;
    for (let i = 0; i <= ticks; i++) {
      const a = start + (i / ticks) * sweep;
      const inner = i % 2 === 0 ? r * 0.76 : r * 0.85;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
      g.lineTo(cx + Math.cos(a) * r * 0.93, cy + Math.sin(a) * r * 0.93);
      g.lineWidth = i % 2 === 0 ? 2.6 : 1.4;
      g.strokeStyle = redFrom >= 0 && i / ticks >= redFrom ? '#ff6a4d' : '#e8dcc0';
      g.stroke();
    }
    const na = start + Math.min(1, Math.max(0, value01)) * sweep;
    g.beginPath();
    g.moveTo(cx - Math.cos(na) * r * 0.16, cy - Math.sin(na) * r * 0.16);
    g.lineTo(cx + Math.cos(na) * r * 0.82, cy + Math.sin(na) * r * 0.82);
    g.lineWidth = 3.6; g.strokeStyle = '#ffb45e'; g.lineCap = 'round'; g.stroke();
    g.beginPath(); g.arc(cx, cy, r * 0.09, 0, Math.PI * 2);
    g.fillStyle = '#c8b490'; g.fill();
    g.textAlign = 'center';
    g.font = `700 ${Math.round(r * 0.26)}px sans-serif`;
    g.fillStyle = '#e8dcc0';
    g.fillText(label, cx, cy + r * 0.58);
    g.font = `800 ${Math.round(r * 0.34)}px sans-serif`;
    g.fillStyle = '#ffe2b0';
    g.fillText(digital, cx, cy + r * 1.32);
    g.font = `600 ${Math.round(r * 0.2)}px sans-serif`;
    g.fillStyle = 'rgba(232,220,192,0.75)';
    g.fillText(unit, cx, cy + r * 1.56);
    g.restore();
  }

  function horizon(cx, cy, r, pitch, bank) {
    g.save();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.translate(cx, cy);
    g.rotate(-bank);
    g.translate(0, pitch * r * 1.5);
    g.fillStyle = 'rgba(77,127,184,0.9)';
    g.fillRect(-r * 1.6, -r * 1.9, r * 3.2, r * 1.9);
    g.fillStyle = 'rgba(138,104,68,0.92)';
    g.fillRect(-r * 1.6, 0, r * 3.2, r * 1.9);
    g.fillStyle = '#fdf6e9';
    g.fillRect(-r * 1.6, -1.4, r * 3.2, 2.8);
    g.restore();
    g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2);
    g.lineWidth = 2.5; g.strokeStyle = 'rgba(255,205,150,0.75)'; g.stroke();
    g.strokeStyle = '#ffb45e'; g.lineWidth = 3.4; g.lineCap = 'round';
    g.beginPath();
    g.moveTo(cx - r * 0.62, cy); g.lineTo(cx - r * 0.18, cy);
    g.lineTo(cx, cy + r * 0.16); g.lineTo(cx + r * 0.18, cy); g.lineTo(cx + r * 0.62, cy);
    g.stroke();
  }

  function compass(headingDeg, objectiveBearingDeg) {
    const w = Math.min(430, W * 0.44), x0 = W / 2 - w / 2, y = 26;
    g.save();
    g.fillStyle = 'rgba(13,19,29,0.62)';
    g.beginPath(); g.roundRect(x0, y - 16, w, 44, 10); g.fill();
    g.strokeStyle = 'rgba(255,205,150,0.4)'; g.lineWidth = 1.4; g.stroke();
    g.beginPath(); g.rect(x0 + 4, y - 16, w - 8, 44); g.clip();
    const pxPerDeg = w / 110;
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    g.textAlign = 'center';
    for (let d = -60; d <= 60; d += 5) {
      const heading = ((Math.round(headingDeg / 5) * 5 + d) % 360 + 360) % 360;
      const x = W / 2 + (headingDeg - Math.round(headingDeg / 5) * 5) * -pxPerDeg + d * pxPerDeg;
      if (heading % 45 === 0) {
        g.font = '800 17px sans-serif';
        g.fillStyle = heading === 0 ? '#ffb45e' : '#fdf6e9';
        g.fillText(names[heading], x, y + 8);
      } else if (heading % 15 === 0) {
        g.fillStyle = 'rgba(232,220,192,0.85)';
        g.fillRect(x - 1, y - 4, 2, 11);
      } else {
        g.fillStyle = 'rgba(232,220,192,0.45)';
        g.fillRect(x - 0.75, y - 1, 1.5, 7);
      }
    }
    if (objectiveBearingDeg !== null && objectiveBearingDeg !== undefined) {
      let rel = ((objectiveBearingDeg - headingDeg + 540) % 360) - 180;
      rel = Math.max(-54, Math.min(54, rel));
      const x = W / 2 + rel * pxPerDeg;
      g.fillStyle = '#ffd166';
      g.beginPath();
      g.moveTo(x, y + 14); g.lineTo(x - 7, y + 24); g.lineTo(x + 7, y + 24);
      g.closePath(); g.fill();
    }
    g.restore();
    // Centre caret + digital heading.
    g.fillStyle = '#ffb45e';
    g.beginPath();
    g.moveTo(W / 2, y - 20); g.lineTo(W / 2 - 7, y - 30); g.lineTo(W / 2 + 7, y - 30);
    g.closePath(); g.fill();
    g.font = '800 15px sans-serif'; g.textAlign = 'center'; g.fillStyle = '#ffe2b0';
    g.fillText(String(Math.round(headingDeg)).padStart(3, '0') + '°', W / 2, y + 46);
  }

  function bar(x, y, w, label, value01, color, warn) {
    g.save();
    g.font = '700 12px sans-serif'; g.textAlign = 'left';
    g.fillStyle = 'rgba(232,220,192,0.9)';
    g.fillText(label, x, y - 5);
    g.fillStyle = 'rgba(13,19,29,0.72)';
    g.beginPath(); g.roundRect(x, y, w, 13, 6); g.fill();
    g.strokeStyle = 'rgba(255,205,150,0.4)'; g.lineWidth = 1.2; g.stroke();
    const fillW = Math.max(0, Math.min(1, value01)) * (w - 4);
    if (fillW > 2) {
      g.fillStyle = warn ? '#ff6a4d' : color;
      g.beginPath(); g.roundRect(x + 2, y + 2, fillW, 9, 4); g.fill();
    }
    g.restore();
  }

  function missionCard(view) {
    const x = 22, y = 22, w = 268;
    g.save();
    g.fillStyle = 'rgba(13,19,29,0.66)';
    g.beginPath(); g.roundRect(x, y, w, 104, 12); g.fill();
    g.strokeStyle = 'rgba(255,205,150,0.4)'; g.lineWidth = 1.4; g.stroke();
    g.textAlign = 'left';
    g.font = '800 18px sans-serif'; g.fillStyle = '#ffe2b0';
    g.fillText(view.stageTitle, x + 16, y + 30);
    g.font = '500 13.5px sans-serif'; g.fillStyle = 'rgba(243,231,211,0.92)';
    wrapText(view.stageHint, x + 16, y + 52, w - 32, 17);
    const mins = Math.floor(view.elapsed / 60);
    const secs = String(Math.floor(view.elapsed % 60)).padStart(2, '0');
    g.font = '700 14px sans-serif'; g.fillStyle = '#fdf6e9';
    g.fillText(`Score ${view.score}`, x + 16, y + 92);
    g.textAlign = 'right';
    g.fillText(`${mins}:${secs}`, x + w - 16, y + 92);
    g.restore();
  }

  function wrapText(text, x, y, maxWidth, lineHeight) {
    const words = text.split(' ');
    let line = '', yy = y;
    for (const word of words) {
      const trial = line ? `${line} ${word}` : word;
      if (g.measureText(trial).width > maxWidth && line) {
        g.fillText(line, x, yy);
        line = word; yy += lineHeight;
      } else line = trial;
    }
    if (line) g.fillText(line, x, yy);
  }

  function objectiveMarker(view) {
    const o = view.objective;
    if (!o) return;
    const x = Math.max(46, Math.min(W - 46, o.x));
    const y = Math.max(86, Math.min(H - 150, o.y));
    const pulse = 1 + Math.sin(performance.now() / 240) * 0.12;
    g.save();
    g.translate(x, y);
    g.rotate(Math.PI / 4);
    g.scale(pulse, pulse);
    g.strokeStyle = '#ffd166'; g.lineWidth = 3;
    g.shadowColor = 'rgba(255,170,60,0.9)'; g.shadowBlur = 12;
    g.strokeRect(-11, -11, 22, 22);
    g.restore();
    g.save();
    g.textAlign = 'center';
    g.font = '800 14px sans-serif'; g.fillStyle = '#ffe9c4';
    g.shadowColor = 'rgba(0,0,0,0.75)'; g.shadowBlur = 6;
    const dist = o.dist >= 1000 ? `${(o.dist / 1000).toFixed(1)} km` : `${Math.round(o.dist)} m`;
    g.fillText(`${o.label} · ${dist}`, x, y + 38);
    g.restore();
  }

  function warnings(view) {
    const active = [];
    if (view.stalled) active.push(['STALL', '#ff5a3c']);
    if (view.pullUp) active.push(['PULL UP', '#ff5a3c']);
    if (view.fuel01 < 0.22 && view.fuel01 > 0) active.push(['LOW FUEL', '#ffb45e']);
    if (view.fuel01 <= 0) active.push(['ENGINE OUT — GLIDE!', '#ff5a3c']);
    if (view.damage01 > 0.62) active.push(['AIRFRAME HURTING', '#ffb45e']);
    const blink = Math.floor(performance.now() / 420) % 2 === 0;
    active.forEach(([text, color], i) => {
      if (!blink && color === '#ff5a3c') return;
      g.save();
      g.textAlign = 'center';
      g.font = '800 25px sans-serif';
      g.fillStyle = color;
      g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 8;
      g.fillText(text, W / 2, H * 0.3 + i * 34);
      g.restore();
    });
  }

  function drawToasts() {
    const now = performance.now();
    toasts.forEach((t, i) => {
      const age = t.sticky ? 0.5 : (now - t.born) / 1000;
      if (age > 3.4) return;
      const alpha = age < 0.25 ? age / 0.25 : age > 2.7 ? 1 - (age - 2.7) / 0.7 : 1;
      g.save();
      g.globalAlpha = alpha;
      g.textAlign = 'center';
      g.font = '800 21px sans-serif';
      g.fillStyle = '#ffe9c4';
      g.shadowColor = 'rgba(0,0,0,0.85)'; g.shadowBlur = 9;
      g.fillText(t.text, W / 2, H - 196 - i * 30);
      g.restore();
    });
    while (toasts.length && !toasts[0].sticky && (now - toasts[0].born) / 1000 > 3.4) toasts.shift();
  }

  // view: everything the instruments need, assembled by main each frame.
  function draw(view) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    compass(view.headingDeg, view.objectiveBearingDeg);
    missionCard(view);
    objectiveMarker(view);
    warnings(view);
    drawToasts();

    if (!view.cockpit) {
      const baseY = H - 108;
      dial(96, baseY, 62, 'KNOTS', view.speedKt / 160, 16, 0.82,
        String(Math.round(view.speedKt)), 'airspeed');
      dial(238, baseY, 62, 'FEET', (view.altFt % 1000) / 1000, 10, -1,
        String(Math.round(view.altFt)), 'altitude');
      horizon(380, baseY, 54, view.pitch, view.bank);
      g.save();
      g.textAlign = 'center';
      g.font = '700 13px sans-serif'; g.fillStyle = 'rgba(232,220,192,0.9)';
      const vsi = Math.round(view.vsiFpm / 50) * 50;
      g.fillText(`VSI ${vsi > 0 ? '+' : ''}${vsi} ft/min`, 380, baseY + 84);
      g.restore();
    }
    const bx = W - 216;
    bar(bx, H - 128, 178, 'THROTTLE', view.throttle, '#ffb45e', false);
    bar(bx, H - 92, 178, 'FUEL', view.fuel01, '#7fd08a', view.fuel01 < 0.22);
    bar(bx, H - 56, 178, 'AIRFRAME', 1 - view.damage01, '#8ec9e8', view.damage01 > 0.62);
    if (view.mailAboard) {
      g.save();
      g.textAlign = 'right';
      g.font = '800 14px sans-serif'; g.fillStyle = '#ffe9c4';
      g.shadowColor = 'rgba(0,0,0,0.8)'; g.shadowBlur = 6;
      g.fillText('✉ mail aboard — Space to drop', W - 38, H - 152);
      g.restore();
    }
  }

  return { draw, toast, resize };
}
