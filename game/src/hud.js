// hud.js — the canvas head-up display: lit airspeed and altimeter dials,
// artificial horizon, compass strip with objective tick, mission card,
// throttle/fuel/airframe bars, objective diamond, warnings and toasts.
// Drawn fresh every frame over the 3D view; sized to the window.

import { knots, feetAboveSea, headingDegrees } from './flight-model.js';

const CREAM = '#f6ead2';
const AMBER = '#ffd98a';
const PANEL = 'rgba(18, 26, 34, 0.72)';
const PANEL_EDGE = 'rgba(255, 217, 138, 0.35)';

function panel(g, x, y, w, h, r = 14) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  g.fillStyle = PANEL;
  g.fill();
  g.lineWidth = 1.5;
  g.strokeStyle = PANEL_EDGE;
  g.stroke();
}

function dial(g, x, y, r) {
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = 'rgba(12, 18, 24, 0.82)';
  g.fill();
  g.lineWidth = 2.5;
  g.strokeStyle = '#c8b490';
  g.stroke();
}

function needle(g, x, y, r, angle, colour = AMBER, width = 4) {
  g.beginPath();
  g.moveTo(x - Math.sin(angle) * r * 0.16, y + Math.cos(angle) * r * 0.16);
  g.lineTo(x + Math.sin(angle) * r * 0.8, y - Math.cos(angle) * r * 0.8);
  g.lineWidth = width;
  g.strokeStyle = colour;
  g.lineCap = 'round';
  g.stroke();
  g.beginPath();
  g.arc(x, y, 5, 0, Math.PI * 2);
  g.fillStyle = CREAM;
  g.fill();
}

function drawAirspeed(g, x, y, r, s) {
  dial(g, x, y, r);
  const kt = knots(s);
  for (let v = 0; v <= 140; v += 10) {
    const a = -2.35 + (v / 140) * 4.7;
    const major = v % 20 === 0;
    g.beginPath();
    g.moveTo(x + Math.sin(a) * r * (major ? 0.8 : 0.86),
      y - Math.cos(a) * r * (major ? 0.8 : 0.86));
    g.lineTo(x + Math.sin(a) * r * 0.94, y - Math.cos(a) * r * 0.94);
    g.lineWidth = major ? 2.5 : 1.2;
    g.strokeStyle = v >= 45 && v <= 110 ? '#9fd4a8' : CREAM;
    g.stroke();
    if (major) {
      g.fillStyle = CREAM;
      g.font = `bold ${r * 0.24}px sans-serif`;
      g.textAlign = 'center';
      g.fillText(String(v), x + Math.sin(a) * r * 0.64,
        y - Math.cos(a) * r * 0.64 + r * 0.08);
    }
  }
  // Stall arc in red.
  g.beginPath();
  g.arc(x, y, r * 0.9, Math.PI / 2 - 2.35, Math.PI / 2 - 2.35 + (45 / 140) * 4.7);
  g.lineWidth = 4;
  g.strokeStyle = '#ff6a55';
  g.stroke();
  needle(g, x, y, r, -2.35 + Math.min(kt, 140) / 140 * 4.7);
  g.fillStyle = CREAM;
  g.font = `bold ${r * 0.26}px sans-serif`;
  g.textAlign = 'center';
  g.fillText('KNOTS', x, y + r * 0.52);
  g.font = `bold ${r * 0.42}px sans-serif`;
  g.fillText(String(Math.round(kt)), x, y + r * 1.32);
  g.font = `${r * 0.22}px sans-serif`;
  g.fillStyle = 'rgba(246,234,210,0.75)';
  g.fillText('airspeed', x, y + r * 1.58);
}

function drawAltimeter(g, x, y, r, s) {
  dial(g, x, y, r);
  const feet = Math.max(0, feetAboveSea(s));
  for (let v = 0; v < 10; v++) {
    const a = (v / 10) * Math.PI * 2;
    g.fillStyle = CREAM;
    g.font = `bold ${r * 0.26}px sans-serif`;
    g.textAlign = 'center';
    g.fillText(String(v), x + Math.sin(a) * r * 0.72,
      y - Math.cos(a) * r * 0.72 + r * 0.09);
  }
  needle(g, x, y, r * 0.6, (feet / 10000) * Math.PI * 2, CREAM, 6);
  needle(g, x, y, r, ((feet % 1000) / 1000) * Math.PI * 2);
  g.fillStyle = CREAM;
  g.font = `bold ${r * 0.26}px sans-serif`;
  g.textAlign = 'center';
  g.fillText('FEET', x, y + r * 0.52);
  g.font = `bold ${r * 0.42}px sans-serif`;
  g.fillText(String(Math.round(feet)), x, y + r * 1.32);
  g.font = `${r * 0.22}px sans-serif`;
  g.fillStyle = 'rgba(246,234,210,0.75)';
  g.fillText('altitude', x, y + r * 1.58);
}

function drawHorizon(g, x, y, r, s) {
  dial(g, x, y, r);
  g.save();
  g.beginPath();
  g.arc(x, y, r - 3, 0, Math.PI * 2);
  g.clip();
  g.translate(x, y);
  g.rotate(-s.bank);
  g.translate(0, s.pitch * r * 1.6);
  g.fillStyle = '#6fa8cf';
  g.fillRect(-r * 1.6, -r * 2.2, r * 3.2, r * 2.2);
  g.fillStyle = '#9a6b38';
  g.fillRect(-r * 1.6, 0, r * 3.2, r * 2.2);
  g.fillStyle = '#ffffff';
  g.fillRect(-r * 1.6, -1.5, r * 3.2, 3);
  for (const deg of [-20, -10, 10, 20]) {
    const yy = -deg * r * 0.028;
    g.fillRect(-r * 0.28, yy - 1, r * 0.56, 2);
  }
  g.restore();
  // Fixed aircraft symbol.
  g.strokeStyle = AMBER;
  g.lineWidth = 4;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(x - r * 0.55, y);
  g.lineTo(x - r * 0.16, y);
  g.lineTo(x, y + r * 0.14);
  g.lineTo(x + r * 0.16, y);
  g.lineTo(x + r * 0.55, y);
  g.stroke();
  const fpm = Math.round(s.vy * 196.85 / 50) * 50;
  g.fillStyle = CREAM;
  g.font = `bold ${r * 0.3}px sans-serif`;
  g.textAlign = 'center';
  g.fillText(`VSI ${fpm > 0 ? '+' : ''}${fpm} ft/min`, x, y + r * 1.42);
}

function drawCompass(g, cx, y, w, s, objectiveBearing) {
  panel(g, cx - w / 2, y, w, 44, 12);
  const hdg = headingDegrees(s);
  const pxPerDeg = w / 110;
  g.save();
  g.beginPath();
  g.roundRect(cx - w / 2, y, w, 44, 12);
  g.clip();
  const firstDeg = Math.floor((hdg - 60) / 5) * 5;
  for (let abs = firstDeg; abs <= hdg + 60; abs += 5) {
    const deg = ((abs % 360) + 360) % 360;
    const x = cx + (abs - hdg) * pxPerDeg;
    const cardinal = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' }[deg];
    if (cardinal) {
      g.fillStyle = cardinal === 'N' ? '#ff9a7a' : CREAM;
      g.font = 'bold 19px sans-serif';
      g.textAlign = 'center';
      g.fillText(cardinal, x, y + 29);
    } else if (deg % 15 === 0) {
      g.fillStyle = 'rgba(246,234,210,0.85)';
      g.fillRect(x - 1, y + 12, 2, 13);
    } else {
      g.fillStyle = 'rgba(246,234,210,0.4)';
      g.fillRect(x - 0.5, y + 17, 1, 8);
    }
  }
  if (objectiveBearing !== null) {
    let rel = objectiveBearing - hdg;
    rel = ((rel + 540) % 360) - 180;
    if (Math.abs(rel) <= 55) {
      const x = cx + rel * pxPerDeg;
      g.fillStyle = AMBER;
      g.beginPath();
      g.moveTo(x, y + 40);
      g.lineTo(x - 7, y + 30);
      g.lineTo(x + 7, y + 30);
      g.closePath();
      g.fill();
    }
  }
  g.restore();
  // Centre caret + numeric heading.
  g.fillStyle = AMBER;
  g.beginPath();
  g.moveTo(cx, y - 2);
  g.lineTo(cx - 8, y - 13);
  g.lineTo(cx + 8, y - 13);
  g.closePath();
  g.fill();
  g.font = 'bold 19px sans-serif';
  g.textAlign = 'center';
  g.fillText(`${String(hdg).padStart(3, '0')}°`, cx, y + 66);
}

function drawMissionCard(g, x, y, missions) {
  const info = missions.stageInfo;
  panel(g, x, y, 292, 104);
  g.textAlign = 'left';
  g.fillStyle = AMBER;
  g.font = 'bold 21px sans-serif';
  g.fillText(info ? info.title : 'Mail delivered', x + 18, y + 34);
  g.fillStyle = CREAM;
  g.font = '16px sans-serif';
  g.fillText(info ? info.objective : 'The archipelago thanks you', x + 18, y + 60);
  const mins = Math.floor(missions.state.elapsed / 60);
  const secs = Math.floor(missions.state.elapsed % 60);
  g.font = 'bold 17px sans-serif';
  g.fillText(`Score ${missions.state.score}`, x + 18, y + 88);
  g.textAlign = 'right';
  g.fillText(`${mins}:${String(secs).padStart(2, '0')}`, x + 292 - 18, y + 88);
}

function drawBars(g, x, y, w, s, missions) {
  const rows = [
    ['THROTTLE', s.throttle, '#e8a13a'],
    ['FUEL', s.fuel, s.fuel < 0.18 ? '#ff6a55' : '#7fc97f'],
    ['AIRFRAME', s.airframe, s.airframe < 0.55 ? '#ff6a55' : '#8fc3dd'],
  ];
  g.textAlign = 'right';
  if (missions.state.mailAboard) {
    g.fillStyle = AMBER;
    g.font = 'bold 15px sans-serif';
    g.fillText('✉ mail aboard — Space to drop', x + w, y - 12);
  }
  rows.forEach(([label, value, colour], i) => {
    const ry = y + i * 34;
    g.fillStyle = 'rgba(246,234,210,0.85)';
    g.font = 'bold 12px sans-serif';
    g.textAlign = 'left';
    g.fillText(label, x, ry + 4);
    g.beginPath();
    g.roundRect(x, ry + 9, w, 11, 5);
    g.fillStyle = 'rgba(12,18,24,0.75)';
    g.fill();
    g.beginPath();
    g.roundRect(x, ry + 9, Math.max(10, w * value), 11, 5);
    g.fillStyle = colour;
    g.fill();
  });
}

export function createHud(canvas) {
  const g = canvas.getContext('2d');
  let toasts = [];
  let stickyToast = null;

  return {
    resize(w, h, dpr) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
    },
    toast(text, sticky = false) {
      if (sticky) stickyToast = text;
      else toasts.push({ text, until: performance.now() + 3400 });
      if (toasts.length > 3) toasts.shift();
    },
    clearSticky() { stickyToast = null; },
    // view: { objectiveScreen: {x, y, behind, dist, label} | null,
    //         objectiveBearing: degrees | null, groundAlt: metres }
    draw(w, h, s, missions, view, t) {
      g.setTransform(canvas.width / w, 0, 0, canvas.height / h, 0, 0);
      g.clearRect(0, 0, w, h);

      drawMissionCard(g, 22, 22, missions);
      drawCompass(g, w / 2, 30, Math.min(460, w * 0.42), s, view.objectiveBearing);

      const r = Math.max(52, Math.min(68, h * 0.095));
      const baseY = h - r - 64;
      drawAirspeed(g, 22 + r, baseY, r, s);
      drawAltimeter(g, 22 + r * 3.25, baseY, r, s);
      drawHorizon(g, 22 + r * 5.5, baseY, r, s);
      drawBars(g, w - 232, h - 128, 210, s, missions);

      // Objective diamond over the world.
      const obj = view.objectiveScreen;
      if (obj && !obj.behind) {
        const x = clampNum(obj.x, 60, w - 60);
        const y = clampNum(obj.y, 110, h - 150);
        g.save();
        g.translate(x, y);
        g.rotate(Math.PI / 4);
        g.lineWidth = 3;
        g.strokeStyle = AMBER;
        g.strokeRect(-13, -13, 26, 26);
        g.restore();
        g.fillStyle = CREAM;
        g.font = 'bold 15px sans-serif';
        g.textAlign = 'center';
        g.shadowColor = 'rgba(0,0,0,0.7)';
        g.shadowBlur = 5;
        g.fillText(`${obj.label} · ${obj.dist >= 1000
          ? `${(obj.dist / 1000).toFixed(1)} km`
          : `${Math.round(obj.dist)} m`}`, x, y + 42);
        g.shadowBlur = 0;
      }

      // Warnings, centre screen, flashing like they mean it.
      const warnings = [];
      if (s.stalled) warnings.push(['STALL — nose down, add power', '#ff6a55']);
      if (!s.onGround && s.pos.y - view.groundAlt < 26 && s.vy < -6) {
        warnings.push(['PULL UP', '#ff6a55']);
      }
      if (s.fuel < 0.18 && s.engineOn) warnings.push(['LOW FUEL', '#ffb03a']);
      if (!s.engineOn && !s.onGround) warnings.push(['ENGINE OUT — glide her in', '#ff6a55']);
      warnings.forEach(([text, colour], i) => {
        if (Math.sin(t * 7) < -0.25) return;
        g.font = 'bold 27px sans-serif';
        g.textAlign = 'center';
        g.fillStyle = colour;
        g.shadowColor = 'rgba(0,0,0,0.8)';
        g.shadowBlur = 8;
        g.fillText(text, w / 2, h * 0.3 + i * 36);
        g.shadowBlur = 0;
      });

      // Toasts above the dials, newest lowest.
      const now = performance.now();
      toasts = toasts.filter((toast) => toast.until > now);
      const lines = [...toasts.map((toast) => toast.text)];
      if (stickyToast) lines.push(stickyToast);
      lines.forEach((text, i) => {
        g.font = 'bold 24px sans-serif';
        g.textAlign = 'center';
        g.fillStyle = CREAM;
        g.shadowColor = 'rgba(0,0,0,0.85)';
        g.shadowBlur = 7;
        g.fillText(text, w / 2, h - 168 - (lines.length - 1 - i) * 34);
        g.shadowBlur = 0;
      });
    },
  };
}

function clampNum(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}
