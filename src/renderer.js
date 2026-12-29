(function () {
  window.ChuyenCuoi = window.ChuyenCuoi || {};

  class GameRenderer {
    constructor(canvas, ecgCanvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      this.ecgCanvas = ecgCanvas;
      this.ecgCtx = ecgCanvas ? ecgCanvas.getContext("2d") : null;
      this.w = 1280;
      this.h = 720;
      this.dpr = 1;
      this.time = 0;

      // Procedural grain tile
      this.grainCanvas = document.createElement("canvas");
      this.grainCanvas.width = 160;
      this.grainCanvas.height = 160;
      this.buildGrain();

      // Weather particle pool
      this.particles = [];
      for (let i = 0; i < 95; i++) {
        this.particles.push({
          x: Math.random(),
          y: Math.random(),
          speed: 0.4 + Math.random() * 0.9,
          len: 0.02 + Math.random() * 0.05,
          drift: (Math.random() - 0.5) * 0.06,
          size: 1 + Math.random() * 2.1,
          phase: Math.random() * Math.PI * 2,
        });
      }

      // ECG waveform history
      this.ecgPhase = 0;
      this.ecgPoints = new Array(56).fill(0);

      this.resize();
    }

    buildGrain() {
      const g = this.grainCanvas.getContext("2d");
      const img = g.createImageData(160, 160);
      for (let i = 0; i < img.data.length; i += 4) {
        const v = Math.random() * 255;
        img.data[i] = v;
        img.data[i + 1] = v;
        img.data[i + 2] = v;
        img.data[i + 3] = 28;
      }
      g.putImageData(img, 0, 0);
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.w = window.innerWidth;
      this.h = window.innerHeight;
      this.canvas.width = Math.floor(this.w * this.dpr);
      this.canvas.height = Math.floor(this.h * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    }

    updateEcg(dt, bpm) {
      if (!this.ecgCtx) return;
      const beatsPerSec = bpm / 60;
      this.ecgPhase = (this.ecgPhase + dt * beatsPerSec) % 1;
      const p = this.ecgPhase;
      let val = 0;
      if (p > 0.1 && p < 0.16) val = -0.25;
      else if (p >= 0.16 && p < 0.2) val = 0.95;
      else if (p >= 0.2 && p < 0.24) val = -0.55;
      else if (p >= 0.34 && p < 0.44) val = 0.32 * Math.sin(((p - 0.34) / 0.1) * Math.PI);
      else val = (Math.random() - 0.5) * 0.04;

      this.ecgPoints.shift();
      this.ecgPoints.push(val);

      const c = this.ecgCtx;
      const cw = this.ecgCanvas.width;
      const ch = this.ecgCanvas.height;
      c.clearRect(0, 0, cw, ch);
      c.strokeStyle = bpm > 125 ? "#ff4e4e" : bpm > 100 ? "#e2a22a" : "#3cd08a";
      c.lineWidth = 1.6;
      c.beginPath();
      for (let i = 0; i < this.ecgPoints.length; i++) {
        const x = (i / (this.ecgPoints.length - 1)) * cw;
        const y = ch * 0.55 - this.ecgPoints[i] * (ch * 0.42);
        if (i === 0) c.moveTo(x, y);
        else c.lineTo(x, y);
      }
      c.stroke();
    }

    render(state, dt) {
      this.time += dt;
      const ctx = this.ctx;
      const w = this.w;
      const h = this.h;

      const car = state.cars[state.activeCar];
      const zone = state.zone;
      const isTravel = state.phase === "travel";
      const isTitle = state.mode === "title";

      // Camera shake & subtle breathing / heartbeat tremor
      const bpmStress = Math.max(0, (state.bpm - 80) / 85);
      const shakeMag = state.shake * 16 + (isTravel ? 2.4 : 0.35) + bpmStress * 1.4;
      const sx = (Math.random() - 0.5) * shakeMag * 2;
      const sy = (Math.random() - 0.5) * shakeMag * 2 + Math.sin(this.time * 1.7) * 1.6;

      // Mouse parallax offset
      const px = (state.mouseX - 0.5) * -32;
      const py = (state.mouseY - 0.5) * -18;

      ctx.save();
      ctx.fillStyle = "#06090c";
      ctx.fillRect(0, 0, w, h);

      ctx.translate(sx, sy);

      // Doorway opening frame dimensions (centered, slightly left of phone panel)
      const frameOffsetX = w > 900 ? -24 : 0;
      const doorW = Math.min(w * 0.58, 660);
      const doorH = Math.min(h * 0.72, 540);
      const doorX = (w - doorW) * 0.5 + frameOffsetX;
      const doorY = (h - doorH) * 0.5 + 8;

      // 1) Draw exterior corridor/platform behind the doorway aperture
      ctx.save();
      ctx.beginPath();
      ctx.rect(doorX, doorY, doorW, doorH);
      ctx.clip();

      if (isTravel) {
        this.drawTunnelMotion(ctx, doorX, doorY, doorW, doorH, zone, state.isRedAlert, px, py);
      } else {
        this.drawHallway(ctx, doorX, doorY, doorW, doorH, zone, state.floor, state.isRedAlert, state.blackout, px, py, state.power, car);

        // Draw entities in active car
        if (car && car.breached) {
          this.drawBreachedCorridor(ctx, doorX, doorY, doorW, doorH);
        } else if (car && car.entity && !isTitle) {
          const ent = car.entity;
          // Draw chaser behind fleeing human first
          if (ent.hasChaser && ent.chaserDepth > 0 && !ent.repelled) {
            this.drawChaser(ctx, ent, doorX, doorY, doorW, doorH, px, py, state.thermalActive > 0);
          }
          // Draw main figure (unless already boarded or ceiling lurker handled above)
          if (!ent.boarded) {
            if (ent.anomalyType === "lurker_ceiling") {
              this.drawCeilingLurker(ctx, ent, doorX, doorY, doorW, doorH, px, py, state.thermalActive > 0, state.highBeam, state.mouseX, state.mouseY, w, h);
            } else {
              this.drawFigure(ctx, ent, zone, doorX, doorY, doorW, doorH, px, py, state.isRedAlert, state.thermalActive > 0, state.highBeam, state.power);
            }
          }
        } else if (isTitle) {
          this.drawTitleSilhouette(ctx, doorX, doorY, doorW, doorH, px, py);
        }

        // Weather particles inside exterior frame
        this.drawWeather(ctx, doorX, doorY, doorW, doorH, zone.weather, state.isRedAlert);
      }

      // Red emergency threshold line on platform sill
      this.drawThresholdLine(ctx, doorX, doorY, doorW, doorH);

      // Subtle atmospheric light flicker wash
      const flicker = this.getFlickerFactor(state.blackout, state.power, state.isRedAlert);
      if (flicker < 0.99) {
        ctx.fillStyle = `rgba(0,0,0,${(1 - flicker) * 0.72})`;
        ctx.fillRect(doorX, doorY, doorW, doorH);
      }

      ctx.restore();

      // 2) Draw heavy sliding steel doors (with reinforced glass!)
      const openAmt = isTitle ? 0.14 + Math.sin(this.time * 0.35) * 0.04 : (car ? car.doorOpen : 0);
      this.drawSlidingDoors(ctx, doorX, doorY, doorW, doorH, openAmt, car, state.thermalActive > 0, state.isRedAlert);

      // 3) Draw elevator interior cabin surround
      this.drawCabinFrame(ctx, w, h, doorX, doorY, doorW, doorH, state.floor, state.activeCar, state.isRedAlert, state.power, state.blackout, car);

      // 4) Flashlight cone (soft ambient or intense high beam)
      if (!isTitle) {
        this.drawFlashlight(ctx, state.mouseX * w, state.mouseY * h, state.highBeam, state.power, state.thermalActive > 0);
      }

      // 5) Thermal CRT scan overlay
      if (state.thermalActive > 0) {
        this.drawThermalOverlay(ctx, doorX, doorY, doorW, doorH, state.thermalActive, car);
      }

      // 6) Jumpscare lunge overlay!
      if (state.jumpscareTimer > 0) {
        this.drawJumpscare(ctx, w, h, state.jumpscareTimer, state.jumpscareType);
      }

      // 7) Subtle procedural film grain
      ctx.save();
      ctx.globalAlpha = 0.28;
      const gx = (Math.random() * 160) | 0;
      const gy = (Math.random() * 160) | 0;
      const pattern = ctx.createPattern(this.grainCanvas, "repeat");
      if (pattern) {
        ctx.translate(-gx, -gy);
        ctx.fillStyle = pattern;
        ctx.fillRect(gx, gy, w + 160, h + 160);
      }
      ctx.restore();

      ctx.restore();
    }

    getFlickerFactor(blackout, power, isRedAlert) {
      let f = 1.0;
      const wave = Math.sin(this.time * 19.3) * Math.sin(this.time * 43.1);
      if (blackout) {
        f = wave > 0.35 ? 0.85 : 0.25;
      } else if (power < 22) {
        f = wave > 0.5 ? 0.42 : 0.92;
      } else if (isRedAlert) {
        f = 0.78 + Math.sin(this.time * 5.2) * 0.16;
      } else if (Math.sin(this.time * 2.7) > 0.96) {
        f = 0.65;
      }
      return Math.max(0.18, Math.min(1, f));
    }

    drawTunnelMotion(ctx, x, y, w, h, zone, isRedAlert, px, py) {
      const grad = ctx.createLinearGradient(x, y, x, y + h);
      grad.addColorStop(0, "#050709");
      grad.addColorStop(0.5, isRedAlert ? "#25090b" : "#0b1116");
      grad.addColorStop(1, "#040608");
      ctx.fillStyle = grad;
      ctx.fillRect(x, y, w, h);

      // Rushing vertical concrete ribs & passing station cables/lights
      const speed = 780;
      const offset = (this.time * speed) % 140;
      ctx.strokeStyle = isRedAlert ? "rgba(255,60,60,0.28)" : "rgba(180,205,220,0.16)";
      ctx.lineWidth = 3;
      for (let ly = -140 + offset; ly < h + 140; ly += 140) {
        ctx.fillStyle = isRedAlert ? "rgba(220,30,30,0.18)" : "rgba(225,180,85,0.12)";
        ctx.fillRect(x, y + ly, w, 10);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(x, y + ly + 10, w, 26);

        // Side passing lamps
        ctx.fillStyle = isRedAlert ? "#ff4c44" : "#f0cb75";
        ctx.globalAlpha = 0.65;
        ctx.fillRect(x + 28 + px * 0.2, y + ly + 4, 14, 24);
        ctx.fillRect(x + w - 42 + px * 0.2, y + ly + 4, 14, 24);
        ctx.globalAlpha = 1;
      }

      // Vertical elevator guide rails streaking past
      ctx.fillStyle = "rgba(255,255,255,0.08)";
      ctx.fillRect(x + w * 0.14 + px * 0.3, y, 5, h);
      ctx.fillRect(x + w * 0.86 + px * 0.3, y, 5, h);

      // Soft central glow
      const mg = ctx.createRadialGradient(x + w * 0.5, y + h * 0.45, 20, x + w * 0.5, y + h * 0.45, w * 0.55);
      mg.addColorStop(0, "rgba(0,0,0,0)");
      mg.addColorStop(1, "rgba(0,0,0,0.72)");
      ctx.fillStyle = mg;
      ctx.fillRect(x, y, w, h);
    }

    drawHallway(ctx, x, y, w, h, zone, floor, isRedAlert, blackout, px, py, power, car) {
      const vpX = x + w * 0.5 + px * 0.9;
      const vpY = y + h * 0.46 + py * 0.7;
      const farW = w * 0.24;
      const farH = h * 0.28;
      const fx = vpX - farW * 0.5;
      const fy = vpY - farH * 0.5;

      // Sky/background depth fill
      const bg = ctx.createLinearGradient(x, y, x, y + h);
      bg.addColorStop(0, zone.bgTop);
      bg.addColorStop(0.5, zone.bgMid);
      bg.addColorStop(1, zone.bgBot);
      ctx.fillStyle = bg;
      ctx.fillRect(x, y, w, h);

      // Left wall
      ctx.fillStyle = zone.wallLeft;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(fx, fy);
      ctx.lineTo(fx, fy + farH);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();

      // Right wall
      ctx.fillStyle = zone.wallRight;
      ctx.beginPath();
      ctx.moveTo(x + w, y);
      ctx.lineTo(fx + farW, fy);
      ctx.lineTo(fx + farW, fy + farH);
      ctx.lineTo(x + w, y + h);
      ctx.closePath();
      ctx.fill();

      // Floor
      const floorGrad = ctx.createLinearGradient(x, fy + farH, x, y + h);
      floorGrad.addColorStop(0, "#090c10");
      floorGrad.addColorStop(0.5, zone.floor);
      floorGrad.addColorStop(1, "#1e262d");
      ctx.fillStyle = floorGrad;
      ctx.beginPath();
      ctx.moveTo(fx, fy + farH);
      ctx.lineTo(fx + farW, fy + farH);
      ctx.lineTo(x + w, y + h);
      ctx.lineTo(x, y + h);
      ctx.closePath();
      ctx.fill();

      // Perspective floor tile grid (crucial for reading depth & shadows!)
      ctx.strokeStyle = zone.tileColor;
      ctx.lineWidth = 1;
      for (let i = 1; i <= 5; i++) {
        const t = i / 6;
        ctx.beginPath();
        ctx.moveTo(fx + farW * t, fy + farH);
        ctx.lineTo(x + w * t, y + h);
        ctx.stroke();
      }
      for (let r = 1; r <= 7; r++) {
        const t = Math.pow(r / 8, 1.55);
        const ry = fy + farH + (y + h - (fy + farH)) * t;
        const lx = fx + (x - fx) * t;
        const rx = fx + farW + (x + w - (fx + farW)) * t;
        ctx.beginPath();
        ctx.moveTo(lx, ry);
        ctx.lineTo(rx, ry);
        ctx.stroke();
      }

      // Ceiling panels & fluorescent tubes
      ctx.fillStyle = "#0e1216";
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + w, y);
      ctx.lineTo(fx + farW, fy);
      ctx.lineTo(fx, fy);
      ctx.closePath();
      ctx.fill();

      // Wall columns / pipes / Japanese-inspired station pillars
      for (let p = 1; p <= 4; p++) {
        const t = Math.pow(p / 5, 1.4);
        const lw = fx + (x - fx) * t;
        const rw = fx + farW + (x + w - (fx + farW)) * t;
        const ty = fy + (y - fy) * t;
        const by = fy + farH + (y + h - (fy + farH)) * t;
        const pw = 6 + t * 18;
        ctx.fillStyle = "rgba(0,0,0,0.34)";
        ctx.fillRect(lw - pw * 0.5, ty, pw, by - ty);
        ctx.fillRect(rw - pw * 0.5, ty, pw, by - ty);

        // Overhead lamp bar
        const lampColor = isRedAlert ? "#ff4e42" : zone.lamp;
        const lampAlpha = blackout ? 0.14 : (0.55 + (p === 3 ? Math.sin(this.time * 13) * 0.12 : 0));
        const lampW = (rw - lw) * 0.34;
        ctx.save();
        ctx.globalAlpha = Math.max(0.08, lampAlpha);
        ctx.fillStyle = lampColor;
        ctx.fillRect(vpX - lampW * 0.5, ty + 4, lampW, 4 + t * 5);

        // Light cone pool onto floor
        const poolGrad = ctx.createRadialGradient(vpX, by - (by - ty) * 0.12, 8, vpX, by - (by - ty) * 0.08, (rw - lw) * 0.42);
        poolGrad.addColorStop(0, isRedAlert ? "rgba(255,48,40,0.28)" : zone.lampGlow);
        poolGrad.addColorStop(1, "rgba(0,0,0,0)");
        ctx.fillStyle = poolGrad;
        ctx.fillRect(lw, ty, rw - lw, by - ty);
        ctx.restore();
      }

      // Red shrine torii crossbar detail on red_shrine zone
      if (zone.id === "red_shrine") {
        ctx.fillStyle = "rgba(130, 18, 22, 0.58)";
        ctx.fillRect(fx - 12, fy + farH * 0.08, farW + 24, 12);
        ctx.fillRect(fx - 4, fy + farH * 0.2, farW + 8, 7);
      }

      // Painted floor number on right corridor wall
      ctx.save();
      ctx.translate(x + w * 0.8 + px * 0.55, y + h * 0.36 + py * 0.4);
      ctx.transform(1, -0.18, 0, 1, 0, 0);
      ctx.font = "bold 24px Consolas, monospace";
      ctx.fillStyle = isRedAlert ? "rgba(255,90,90,0.62)" : "rgba(215,225,210,0.34)";
      ctx.fillText(`T${floor}`, 0, 0);
      ctx.restore();

      // Atmospheric far corridor fog
      const fog = ctx.createRadialGradient(vpX, vpY, farW * 0.22, vpX, vpY, w * 0.56);
      fog.addColorStop(0, isRedAlert ? "rgba(70,8,10,0.9)" : zone.fog);
      fog.addColorStop(0.5, isRedAlert ? "rgba(50,8,10,0.35)" : "rgba(10,14,18,0.22)");
      fog.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = fog;
      ctx.fillRect(x, y, w, h);

      // Subtle door-banger smear/vibration tint
      if (car && car.entity && car.entity.anomalyType === "door_banger" && car.doorOpen < 0.08) {
        const pulse = Math.max(0, Math.sin(this.time * 16));
        ctx.fillStyle = `rgba(180,25,25,${0.12 * pulse})`;
        ctx.fillRect(x, y, w, h);
      }
    }

    drawThresholdLine(ctx, x, y, w, h) {
      const sy = y + h - 24;
      ctx.save();
      ctx.fillStyle = "rgba(14, 18, 22, 0.9)";
      ctx.fillRect(x, sy, w, 24);
      // Hazard diagonal stripe
      ctx.beginPath();
      ctx.rect(x, sy, w, 7);
      ctx.clip();
      ctx.fillStyle = "#c98b1e";
      ctx.fillRect(x, sy, w, 7);
      ctx.fillStyle = "#17140d";
      for (let sx = x - 20; sx < x + w + 20; sx += 24) {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + 11, sy);
        ctx.lineTo(sx + 4, sy + 7);
        ctx.lineTo(sx - 7, sy + 7);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
    }

    drawTitleSilhouette(ctx, x, y, w, h, px, py) {
      const sway = Math.sin(this.time * 1.1) * 4;
      const cx = x + w * 0.5 + px * 0.6 + sway;
      const footY = y + h * 0.72 + py * 0.4;
      const s = 0.62;
      ctx.save();
      ctx.fillStyle = "rgba(6, 9, 12, 0.92)";
      // Tall eerie distant figure
      ctx.beginPath();
      ctx.ellipse(cx, footY - 190 * s, 20 * s, 24 * s, 0.14, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx - 26 * s, footY - 160 * s);
      ctx.lineTo(cx + 26 * s, footY - 160 * s);
      ctx.lineTo(cx + 38 * s, footY);
      ctx.lineTo(cx - 38 * s, footY);
      ctx.closePath();
      ctx.fill();

      // Tiny pale unblinking eyes
      if (Math.sin(this.time * 0.9) > -0.3) {
        ctx.fillStyle = "rgba(255, 232, 185, 0.75)";
        ctx.beginPath();
        ctx.arc(cx - 7 * s, footY - 192 * s, 2.3, 0, Math.PI * 2);
        ctx.arc(cx + 7 * s, footY - 194 * s, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawBreachedCorridor(ctx, x, y, w, h) {
      ctx.fillStyle = "rgba(85, 4, 8, 0.55)";
      ctx.fillRect(x, y, w, h);
      ctx.font = "bold 28px Consolas, monospace";
      ctx.fillStyle = "#ff5b5b";
      ctx.textAlign = "center";
      ctx.fillText("MẤT KẾT NỐI KHOANG", x + w * 0.5, y + h * 0.45);
      ctx.font = "14px Consolas, monospace";
      ctx.fillStyle = "#ffaeae";
      ctx.fillText("TÍN HIỆU BỊ XÂM NHẬP", x + w * 0.5, y + h * 0.52);
      ctx.textAlign = "left";
    }

    drawFigure(ctx, ent, zone, x, y, w, h, px, py, isRedAlert, isThermal, highBeam, power) {
      const depth = Math.max(0.05, Math.min(1.08, ent.depth));
      const pFactor = Math.pow(depth, 1.38);
      const scale = (0.36 + pFactor * 0.96) * ent.scale * (h / 520);

      const vpX = x + w * 0.5 + px * (0.95 - pFactor * 0.42);
      const footY = y + h * (0.54 + pFactor * 0.43) + py * (0.55 - pFactor * 0.25);

      const isMoving = depth < ent.targetDepth - 0.015;
      const walkBob = isMoving ? Math.abs(Math.sin(this.time * (ent.hasChaser ? 15 : 8.5))) * 8 * scale : Math.sin(this.time * 1.9 + ent.swayPhase) * 2.2 * scale;
      const swayX = Math.sin(this.time * 1.5 + ent.swayPhase) * 3.5 * scale;
      const jitterX = (ent.aggravated || ent.anomalyType === "door_banger" || (ent.jawMode === "split_on_open" && ent.jawOpenAmount > 0.1))
        ? (Math.random() - 0.5) * 6 * scale
        : 0;
      const cx = vpX + swayX + jitterX;
      const fy = footY - walkBob;

      // 1) Cast shadow on floor (critical anomaly clue!)
      if (!isThermal) {
        this.drawEntityShadow(ctx, ent, cx, footY, scale);
      }

      // Apply thermal tint override if scanning
      const coatColor = isThermal ? this.getThermalColor(ent, "body") : ent.role.coat;
      const skinColor = isThermal ? this.getThermalColor(ent, "head") : ent.skin;
      const darkColor = isThermal ? this.getThermalColor(ent, "limb") : "#161a1f";

      ctx.save();
      ctx.translate(cx, fy);

      // Feet / legs
      const stride = isMoving ? Math.sin(this.time * (ent.hasChaser ? 15 : 8.5)) * 14 * scale : 0;
      ctx.fillStyle = darkColor;
      ctx.fillRect(-20 * scale, -108 * scale, 16 * scale, 108 * scale + stride * 0.25);
      ctx.fillRect(4 * scale, -108 * scale, 16 * scale, 108 * scale - stride * 0.25);
      // Shoes
      ctx.fillStyle = isThermal ? coatColor : "#0d0f12";
      ctx.fillRect(-23 * scale, -10 * scale + stride * 0.25, 22 * scale, 10 * scale);
      ctx.fillRect(2 * scale, -10 * scale - stride * 0.25, 22 * scale, 10 * scale);

      // Torso / Coat
      ctx.fillStyle = coatColor;
      ctx.beginPath();
      ctx.moveTo(-36 * scale, -218 * scale);
      ctx.lineTo(36 * scale, -218 * scale);
      ctx.lineTo(44 * scale, -90 * scale);
      ctx.lineTo(-44 * scale, -90 * scale);
      ctx.closePath();
      ctx.fill();

      // Coat lapel & ID badge detail
      if (!isThermal) {
        ctx.fillStyle = ent.role.accent;
        ctx.beginPath();
        ctx.moveTo(-11 * scale, -218 * scale);
        ctx.lineTo(0, -172 * scale);
        ctx.lineTo(11 * scale, -218 * scale);
        ctx.closePath();
        ctx.fill();

        // Small shirt/button strip
        ctx.fillStyle = "rgba(0,0,0,0.28)";
        ctx.fillRect(-2 * scale, -176 * scale, 4 * scale, 82 * scale);

        // Staff badge
        ctx.fillStyle = "#e7edf0";
        ctx.fillRect(14 * scale, -178 * scale, 12 * scale, 8 * scale);
        ctx.fillStyle = "#2d6a88";
        ctx.fillRect(14 * scale, -178 * scale, 12 * scale, 2.5 * scale);
      }

      // Arms (banger raises fists against glass; chased human waves arms!)
      const armWave = ent.hasChaser
        ? Math.sin(this.time * 17) * 28 * scale
        : ent.anomalyType === "door_banger"
        ? Math.sin(this.time * 24) * 14 * scale
        : Math.sin(this.time * 2.2 + ent.swayPhase) * 4 * scale;
      ctx.fillStyle = coatColor;
      if (ent.anomalyType === "door_banger" || ent.aggravated) {
        ctx.fillRect(-52 * scale, -214 * scale + armWave, 18 * scale, 72 * scale);
        ctx.fillRect(34 * scale, -214 * scale - armWave, 18 * scale, 72 * scale);
      } else {
        ctx.fillRect(-51 * scale, -212 * scale + armWave * 0.25, 16 * scale, 96 * scale);
        ctx.fillRect(35 * scale, -212 * scale - armWave * 0.25, 16 * scale, 96 * scale);
      }
      // Hands
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.arc(-43 * scale, (ent.anomalyType === "door_banger" ? -146 : -114) * scale + armWave * 0.25, 8 * scale, 0, Math.PI * 2);
      ctx.arc(43 * scale, (ent.anomalyType === "door_banger" ? -146 : -114) * scale - armWave * 0.25, 8 * scale, 0, Math.PI * 2);
      ctx.fill();

      // Role prop
      if (!isThermal) {
        if (ent.role.prop === "briefcase") {
          ctx.fillStyle = "#261a12";
          ctx.fillRect(-62 * scale, -116 * scale, 26 * scale, 19 * scale);
        } else if (ent.role.prop === "clipboard") {
          ctx.fillStyle = "#d9d4c6";
          ctx.fillRect(32 * scale, -142 * scale, 16 * scale, 22 * scale);
        } else if (ent.role.prop === "umbrella") {
          ctx.strokeStyle = "#3a4048";
          ctx.lineWidth = 4 * scale;
          ctx.beginPath();
          ctx.moveTo(43 * scale, -118 * scale);
          ctx.lineTo(50 * scale, -28 * scale);
          ctx.stroke();
        }
      }

      // Neck (elongated if broken_neck!)
      const neckH = ent.anomalyType === "broken_neck" ? 32 * scale : 16 * scale;
      const twitch = ent.neckTwitch && Math.sin(this.time * 9.5) > 0.88 ? (Math.random() - 0.5) * 0.22 : 0;
      const headTilt = ent.neckTilt + twitch + (ent.aggravated ? Math.sin(this.time * 22) * 0.16 : 0);

      ctx.save();
      ctx.translate(0, -218 * scale);
      ctx.rotate(headTilt);

      ctx.fillStyle = skinColor;
      ctx.fillRect(-9 * scale, -neckH, 18 * scale, neckH + 4 * scale);

      // Head
      const headY = -neckH - 24 * scale;
      ctx.fillStyle = skinColor;
      ctx.beginPath();
      ctx.ellipse(0, headY, 24 * scale, 30 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Hair / Hat
      if (!isThermal) {
        ctx.fillStyle = ent.role.hair;
        ctx.beginPath();
        ctx.ellipse(0, headY - 12 * scale, 25 * scale, 19 * scale, 0, Math.PI, Math.PI * 2);
        ctx.fill();
        if (ent.role.prop === "helmet") {
          ctx.fillStyle = "#e2a22a";
          ctx.beginPath();
          ctx.arc(0, headY - 10 * scale, 27 * scale, Math.PI, Math.PI * 2);
          ctx.fill();
          ctx.fillRect(-30 * scale, headY - 12 * scale, 60 * scale, 6 * scale);
        } else if (ent.role.prop === "cap") {
          ctx.fillStyle = "#1d2a36";
          ctx.fillRect(-26 * scale, headY - 28 * scale, 52 * scale, 14 * scale);
          ctx.fillRect(-28 * scale, headY - 16 * scale, 56 * scale, 5 * scale);
        }
      }

      // Face details
      if (!isThermal) {
        const ey = headY - 4 * scale;
        const eyeMode = ent.aggravated ? "spiral" : ent.eyeMode;

        if (eyeMode === "normal") {
          const blink = ent.blinkAmount;
          ctx.fillStyle = "#f2f5f6";
          ctx.beginPath();
          ctx.ellipse(-9 * scale, ey, 5 * scale, Math.max(0.6, 3.6 * (1 - blink)) * scale, 0, 0, Math.PI * 2);
          ctx.ellipse(9 * scale, ey, 5 * scale, Math.max(0.6, 3.6 * (1 - blink)) * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          if (blink < 0.7) {
            ctx.fillStyle = "#111";
            ctx.beginPath();
            ctx.arc(-9 * scale, ey, 2.2 * scale, 0, Math.PI * 2);
            ctx.arc(9 * scale, ey, 2.2 * scale, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (eyeMode === "hollow") {
          ctx.fillStyle = "#08080a";
          ctx.beginPath();
          ctx.ellipse(-9.5 * scale, ey, 6.5 * scale, 8 * scale, 0, 0, Math.PI * 2);
          ctx.ellipse(9.5 * scale, ey, 6.5 * scale, 8 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "rgba(255,95,95,0.85)";
          ctx.beginPath();
          ctx.arc(-9.5 * scale, ey, 1.8 * scale, 0, Math.PI * 2);
          ctx.arc(9.5 * scale, ey, 1.8 * scale, 0, Math.PI * 2);
          ctx.fill();
        } else if (eyeMode === "pinprick") {
          ctx.fillStyle = "#050608";
          ctx.beginPath();
          ctx.ellipse(-9 * scale, ey, 6 * scale, 6 * scale, 0, 0, Math.PI * 2);
          ctx.ellipse(9 * scale, ey, 6 * scale, 6 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.beginPath();
          ctx.arc(-9 * scale, ey, 1.5 * scale, 0, Math.PI * 2);
          ctx.arc(9 * scale, ey, 1.5 * scale, 0, Math.PI * 2);
          ctx.fill();
        } else if (eyeMode === "spiral") {
          [-9, 9].forEach((ox) => {
            ctx.fillStyle = "#f7f3eb";
            ctx.beginPath();
            ctx.arc(ox * scale, ey, 6.2 * scale, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = "#160a0c";
            ctx.lineWidth = 1.4 * scale;
            ctx.beginPath();
            for (let a = 0; a < Math.PI * 5; a += 0.35) {
              const r = (a / (Math.PI * 5)) * 5.2 * scale;
              const sx = ox * scale + Math.cos(a + this.time * 6) * r;
              const sy = ey + Math.sin(a + this.time * 6) * r;
              if (a === 0) ctx.moveTo(sx, sy);
              else ctx.lineTo(sx, sy);
            }
            ctx.stroke();
          });
        }

        // Nose subtle shadow
        ctx.strokeStyle = "rgba(60,35,25,0.45)";
        ctx.lineWidth = 1.5 * scale;
        ctx.beginPath();
        ctx.moveTo(0, ey + 3 * scale);
        ctx.lineTo(-2 * scale, ey + 11 * scale);
        ctx.stroke();

        // Mouth / Jaw anomaly
        const my = headY + 13 * scale;
        if (ent.jawMode === "split_on_open" && ent.jawOpenAmount > 0.08) {
          const openH = (8 + ent.jawOpenAmount * 36) * scale;
          ctx.fillStyle = "#120305";
          ctx.beginPath();
          ctx.ellipse(0, my + openH * 0.35, 16 * scale, openH * 0.65, 0, 0, Math.PI * 2);
          ctx.fill();
          // Vertical jagged teeth
          ctx.fillStyle = "#e8e1d5";
          for (let tx = -11; tx <= 11; tx += 5.5) {
            ctx.fillRect(tx * scale - 1.5 * scale, my - 2 * scale, 3 * scale, 7 * scale);
            ctx.fillRect(tx * scale - 1.5 * scale, my + openH * 0.72, 3 * scale, 6 * scale);
          }
        } else if (ent.jawMode === "wide" || ent.aggravated) {
          ctx.strokeStyle = "#220608";
          ctx.lineWidth = 3 * scale;
          ctx.beginPath();
          ctx.arc(0, my - 6 * scale, 18 * scale, 0.15, Math.PI - 0.15);
          ctx.stroke();
          ctx.fillStyle = "#dfd9ce";
          ctx.fillRect(-12 * scale, my + 6 * scale, 24 * scale, 3.2 * scale);
        } else if (ent.jawMode === "split_on_open") {
          // Subtle jaw bulge / vertical crack clue even while closed!
          ctx.strokeStyle = "rgba(80, 22, 22, 0.72)";
          ctx.lineWidth = 2 * scale;
          ctx.beginPath();
          ctx.moveTo(-8 * scale, my);
          ctx.lineTo(8 * scale, my);
          ctx.moveTo(0, my);
          ctx.lineTo(0, my + 12 * scale);
          ctx.stroke();
        } else if (ent.hasChaser) {
          // Open terrified mouth
          ctx.fillStyle = "#2b0c0c";
          ctx.beginPath();
          ctx.ellipse(0, my + 2 * scale, 6 * scale, 7 * scale, 0, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.strokeStyle = "rgba(70,38,28,0.65)";
          ctx.lineWidth = 1.8 * scale;
          ctx.beginPath();
          ctx.moveTo(-6 * scale, my);
          ctx.lineTo(6 * scale, my);
          ctx.stroke();
        }

        // Breath vapor in cold stations! (KEY Nowhere Train clue!)
        if (zone.cold && ent.hasBreath && ent.breathPhase > 0) {
          const bp = ent.breathPhase;
          ctx.save();
          ctx.globalAlpha = Math.sin(bp * Math.PI) * 0.56;
          ctx.fillStyle = "#e7f6ff";
          const puffR = (7 + bp * 20) * scale;
          ctx.beginPath();
          ctx.ellipse(10 * scale + bp * 22 * scale, my - bp * 12 * scale, puffR * 1.3, puffR * 0.8, -0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      ctx.restore();
      ctx.restore();
    }

    drawEntityShadow(ctx, ent, cx, footY, scale) {
      if (ent.shadowMode === "missing") return; // CRITICAL CLUE: no shadow!
      ctx.save();
      ctx.fillStyle = "rgba(0, 0, 0, 0.56)";
      ctx.translate(cx, footY + 2 * scale);

      if (ent.shadowMode === "inverted") {
        // Points weirdly sideways/forward opposite overhead lamp!
        ctx.transform(1.15, 0, 0.82, -0.34, 0, 0);
      } else {
        // Natural slight angled cast shadow stretching down-left
        ctx.transform(1, 0, -0.26, -0.36, 0, 0);
      }

      // Base body shadow
      ctx.beginPath();
      ctx.ellipse(0, -110 * scale, 42 * scale, 108 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, -245 * scale, 26 * scale, 32 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Anomalous horned shadow!
      if (ent.shadowMode === "horned") {
        ctx.beginPath();
        ctx.moveTo(-16 * scale, -260 * scale);
        ctx.lineTo(-42 * scale, -345 * scale);
        ctx.lineTo(-4 * scale, -276 * scale);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(16 * scale, -260 * scale);
        ctx.lineTo(44 * scale, -345 * scale);
        ctx.lineTo(4 * scale, -276 * scale);
        ctx.fill();
      }

      // Anomalous extra spindly shadow arms!
      if (ent.shadowMode === "extra_arms") {
        ctx.strokeStyle = "rgba(0, 0, 0, 0.62)";
        ctx.lineWidth = 10 * scale;
        ctx.lineCap = "round";
        [[-36, -200, -112, -265], [-36, -155, -124, -138], [36, -200, 114, -268], [36, -155, 126, -132]].forEach(([x1, y1, x2, y2]) => {
          ctx.beginPath();
          ctx.moveTo(x1 * scale, y1 * scale);
          ctx.lineTo(x2 * scale, y2 * scale);
          ctx.stroke();
        });
      }

      ctx.restore();
    }

    drawCeilingLurker(ctx, ent, x, y, w, h, px, py, isThermal, highBeam, mx, my, fullW, fullH) {
      // Positioned perched at the upper-right/top doorway header!
      const drop = ent.lurkerDrop * h * 0.42;
      const cx = x + w * 0.56 + px * 0.4;
      const cy = y + 36 + drop + py * 0.2;
      const lookDist = Math.hypot((mx * fullW) - cx, (my * fullH) - cy);
      const lit = highBeam ? lookDist < 250 : lookDist < 170;

      ctx.save();
      ctx.globalAlpha = isThermal ? 0.95 : (lit || ent.revealed ? 0.96 : 0.46);
      const bodyCol = isThermal ? "#2b78ff" : "#0a0c0e";

      // Crawling spider limbs clutching doorframe
      ctx.strokeStyle = bodyCol;
      ctx.lineWidth = 11;
      ctx.lineCap = "round";
      [[-24, -4, -92, -32], [-18, 12, -108, 4], [24, -4, 96, -30], [18, 14, 112, 18]].forEach(([x1, y1, x2, y2]) => {
        ctx.beginPath();
        ctx.moveTo(cx + x1, cy + y1);
        ctx.lineTo(cx + (x1 + x2) * 0.5, cy + (y1 + y2) * 0.5 - 16);
        ctx.lineTo(cx + x2, cy + y2);
        ctx.stroke();
      });

      // Torso & hanging upside-down head
      ctx.fillStyle = bodyCol;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 42, 24, 0.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(cx - 4, cy + 34, 21, 26, Math.sin(this.time * 4) * 0.09, 0, Math.PI * 2);
      ctx.fill();

      // Glinting eyes!
      if (!isThermal) {
        ctx.fillStyle = lit || ent.revealed ? "#ff4e42" : "rgba(255,255,255,0.58)";
        ctx.beginPath();
        ctx.arc(cx - 12, cy + 38, 3.2, 0, Math.PI * 2);
        ctx.arc(cx + 4, cy + 38, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    drawChaser(ctx, ent, x, y, w, h, px, py, isThermal) {
      const depth = Math.max(0.05, Math.min(1.12, ent.chaserDepth));
      const pFactor = Math.pow(depth, 1.45);
      const scale = (0.36 + pFactor * 1.1) * (h / 500);
      const cx = x + w * 0.5 + px * (0.9 - pFactor * 0.4) + Math.sin(this.time * 24) * 16 * scale;
      const fy = y + h * (0.54 + pFactor * 0.46) + py * 0.35;

      ctx.save();
      ctx.translate(cx, fy);
      ctx.fillStyle = isThermal ? "#2d88ff" : "#070609";

      // Wide crouched monstrous silhouette
      ctx.beginPath();
      ctx.ellipse(0, -142 * scale, 54 * scale, 68 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Long reaching claws!
      const clawReach = Math.sin(this.time * 28) * 16 * scale;
      ctx.strokeStyle = isThermal ? "#50b6ff" : "#070609";
      ctx.lineWidth = 14 * scale;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(-42 * scale, -155 * scale);
      ctx.lineTo(-96 * scale, -125 * scale + clawReach);
      ctx.moveTo(42 * scale, -155 * scale);
      ctx.lineTo(96 * scale, -125 * scale - clawReach);
      ctx.stroke();

      // Menacing red eyes & wide white jaw
      ctx.fillStyle = "#ff2e2e";
      ctx.beginPath();
      ctx.arc(-18 * scale, -162 * scale, 7 * scale, 0, Math.PI * 2);
      ctx.arc(18 * scale, -162 * scale, 7 * scale, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#e8e2dc";
      ctx.beginPath();
      ctx.ellipse(0, -124 * scale, 26 * scale, 18 * scale, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#180406";
      ctx.beginPath();
      ctx.ellipse(0, -124 * scale, 20 * scale, 12 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    getThermalColor(ent, part) {
      if (ent.thermal === "warm") {
        if (part === "head") return "#fff38a";
        if (part === "body") return "#ff7b1c";
        return "#b83516";
      }
      if (ent.thermal === "void") {
        return part === "head" ? "#1d2642" : "#0b1124";
      }
      if (ent.thermal === "flicker") {
        return Math.sin(this.time * 28) > 0 ? "#48d0ff" : "#ff4b3a";
      }
      return part === "head" ? "#5ee0ff" : part === "body" ? "#215eb0" : "#122b59";
    }

    drawSlidingDoors(ctx, x, y, w, h, openAmt, car, isThermal, isRedAlert) {
      const halfW = w * 0.5;
      const slide = openAmt * (halfW - 14);
      const leftX = x - slide;
      const rightX = x + halfW + slide;

      // Draw doors with true transparent window cutouts using evenodd clipping
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();

      [leftX, rightX].forEach((dx, side) => {
        const gw = halfW * 0.80;
        const gh = h * 0.84;
        const gx = side === 0 ? dx + halfW - gw - 10 : dx + 10;
        const gy = y + h * 0.07;

        // Outer metal with transparent cutout for glass
        ctx.save();
        ctx.beginPath();
        ctx.rect(dx, y, halfW, h);
        ctx.rect(gx, gy, gw, gh);
        ctx.fillStyle = side === 0 ? "#262d35" : "#232a32";
        ctx.fill("evenodd");

        // Brushed rivets & seam edge
        ctx.strokeStyle = "#101418";
        ctx.lineWidth = 3;
        ctx.strokeRect(dx, y, halfW, h);
        ctx.strokeStyle = "rgba(255,255,255,0.12)";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(gx, gy, gw, gh);

        // Subtle smoky glass glare tint
        const glassGrad = ctx.createLinearGradient(gx, gy, gx + gw, gy + gh);
        glassGrad.addColorStop(0, "rgba(180, 215, 225, 0.08)");
        glassGrad.addColorStop(0.5, "rgba(20, 30, 38, 0.04)");
        glassGrad.addColorStop(1, "rgba(170, 205, 220, 0.07)");
        ctx.fillStyle = glassGrad;
        ctx.fillRect(gx, gy, gw, gh);

        // Rubber safety gasket along center meeting edge
        ctx.fillStyle = "#0b0e12";
        if (side === 0) ctx.fillRect(dx + halfW - 6, y, 6, h);
        else ctx.fillRect(dx, y, 6, h);

        // Diagonal subtle reflection scratch
        ctx.strokeStyle = "rgba(255,255,255,0.06)";
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(gx + 14, gy + 24);
        ctx.lineTo(gx + 54, gy + 82);
        ctx.moveTo(gx + gw - 36, gy + gh - 90);
        ctx.lineTo(gx + gw - 12, gy + gh - 45);
        ctx.stroke();

        // Blood handprint if breached
        if (car && car.breached) {
          ctx.fillStyle = "rgba(165, 16, 16, 0.6)";
          ctx.beginPath();
          ctx.ellipse(gx + gw * 0.5, gy + gh * 0.55, 26, 36, 0.25, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      });

      // Electromagnetic Lock Crossbars (X)
      if (car && car.locked) {
        ctx.save();
        ctx.strokeStyle = "#57c7db";
        ctx.shadowColor = "#57c7db";
        ctx.shadowBlur = 12;
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(x + 14, y + h * 0.42);
        ctx.lineTo(x + w - 14, y + h * 0.42);
        ctx.moveTo(x + 14, y + h * 0.62);
        ctx.lineTo(x + w - 14, y + h * 0.62);
        ctx.stroke();
        ctx.font = "bold 14px Consolas, monospace";
        ctx.fillStyle = "#b5f3ff";
        ctx.textAlign = "center";
        ctx.fillText("KHÓA ĐIỆN TỪ ĐANG BẬT", x + w * 0.5, y + h * 0.53);
        ctx.textAlign = "left";
        ctx.restore();
      }

      // Banger force-open gauge when monster pounds closed door!
      if (car && car.entity && car.entity.anomalyType === "door_banger" && !car.entity.resolved && car.doorOpen < 0.1) {
        const ratio = Math.min(1, car.entity.bangerForceTimer / car.entity.bangerMaxForce);
        if (ratio > 0.08) {
          ctx.save();
          ctx.fillStyle = "rgba(20, 4, 4, 0.78)";
          ctx.fillRect(x + w * 0.2, y + 18, w * 0.6, 12);
          ctx.fillStyle = ratio > 0.7 ? "#ff2c2c" : "#e2a22a";
          ctx.fillRect(x + w * 0.2 + 2, y + 20, (w * 0.6 - 4) * ratio, 8);
          ctx.font = "bold 11px Consolas, monospace";
          ctx.fillStyle = "#ffd7d7";
          ctx.textAlign = "center";
          ctx.fillText("CỬA BỊ ĐẬP — NHẤN [X] KHÓA TỪ!", x + w * 0.5, y + 46);
          ctx.textAlign = "left";
          ctx.restore();
        }
      }

      ctx.restore();
    }

    drawCabinFrame(ctx, w, h, x, y, dw, dh, floor, activeCar, isRedAlert, power, blackout, car) {
      ctx.save();
      ctx.fillStyle = "#0b0f14";
      // Top / Bottom / Left / Right interior cabin walls
      ctx.fillRect(0, 0, w, y);
      ctx.fillRect(0, y + dh, w, h - (y + dh));
      ctx.fillRect(0, y, x, dh);
      ctx.fillRect(x + dw, y, w - (x + dw), dh);

      // Steel wall ribs
      ctx.fillStyle = "#121820";
      ctx.fillRect(x - 22, y - 16, 22, dh + 32);
      ctx.fillRect(x + dw, y - 16, 22, dh + 32);
      ctx.fillRect(x - 22, y - 22, dw + 44, 22);
      ctx.fillRect(x - 22, y + dh, dw + 44, 22);

      // Subtle bevel rim highlight around doorway
      ctx.strokeStyle = isRedAlert ? "rgba(255,66,66,0.45)" : "rgba(226,162,42,0.28)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x, y, dw, dh);

      // Diegetic ceiling emergency indicator lamp
      const lampColor = isRedAlert || blackout ? "#ff3b30" : power < 25 ? "#e2a22a" : "#44c995";
      ctx.fillStyle = lampColor;
      ctx.shadowColor = lampColor;
      ctx.shadowBlur = 16;
      ctx.fillRect(x + dw * 0.5 - 38, y - 12, 76, 5);
      ctx.shadowBlur = 0;

      // Overhead car placard inside elevator frame
      ctx.font = "bold 12px Consolas, monospace";
      ctx.fillStyle = "rgba(235, 240, 244, 0.72)";
      ctx.textAlign = "center";
      ctx.fillText(`KHOANG ${activeCar + 1} · TẦNG ${String(floor).padStart(2, "0")}`, x + dw * 0.5, y - 28);
      ctx.textAlign = "left";

      // Ambient dark tint when blackout
      if (blackout) {
        ctx.fillStyle = "rgba(80, 0, 0, 0.14)";
        ctx.fillRect(0, 0, w, h);
      }

      ctx.restore();
    }

    drawWeather(ctx, x, y, w, h, weather, isRedAlert) {
      ctx.save();
      for (let i = 0; i < this.particles.length; i++) {
        const p = this.particles[i];
        const t = this.time * p.speed;
        let px = x + ((p.x + t * p.drift) % 1 + 1) % 1 * w;
        let py = y + ((p.y + (weather === "embers" ? -t * 0.45 : t * (weather === "rain" ? 1.5 : 0.25))) % 1 + 1) % 1 * h;

        if (weather === "rain") {
          ctx.strokeStyle = isRedAlert ? "rgba(255,140,140,0.28)" : "rgba(175,215,240,0.28)";
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          ctx.moveTo(px, py);
          ctx.lineTo(px - 6, py + 24 * p.len * 18);
          ctx.stroke();
        } else if (weather === "snow") {
          ctx.fillStyle = "rgba(232,245,255,0.62)";
          ctx.beginPath();
          ctx.arc(px + Math.sin(this.time * 2 + p.phase) * 10, py, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (weather === "embers") {
          ctx.fillStyle = "rgba(255,145,48,0.7)";
          ctx.beginPath();
          ctx.arc(px + Math.sin(this.time * 3 + p.phase) * 8, py, p.size * 0.9, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = isRedAlert ? "rgba(255,90,90,0.38)" : "rgba(205,212,220,0.22)";
          ctx.beginPath();
          ctx.arc(px, py, p.size * 0.85, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
    }

    drawFlashlight(ctx, mx, my, highBeam, power, isThermal) {
      if (isThermal || power <= 1) return;
      ctx.save();
      const radius = highBeam ? 275 : 195;
      const alpha = highBeam ? 0.24 : 0.085;
      const g = ctx.createRadialGradient(mx, my, 10, mx, my, radius);
      g.addColorStop(0, highBeam ? `rgba(255, 250, 224, ${alpha})` : `rgba(230, 240, 248, ${alpha})`);
      g.addColorStop(0.55, highBeam ? "rgba(220, 232, 210, 0.07)" : "rgba(200, 220, 235, 0.025)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.globalCompositeOperation = "screen";
      ctx.fillStyle = g;
      ctx.fillRect(mx - radius, my - radius, radius * 2, radius * 2);

      // Subtle reticle ring for high beam
      if (highBeam) {
        ctx.strokeStyle = "rgba(255, 240, 178, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(mx, my, 24, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    drawThermalOverlay(ctx, x, y, w, h, timer, car) {
      ctx.save();
      ctx.fillStyle = "rgba(18, 8, 58, 0.36)";
      ctx.fillRect(x, y, w, h);

      // Scanning line
      const sy = y + ((this.time * 420) % h);
      ctx.fillStyle = "rgba(110, 250, 255, 0.35)";
      ctx.fillRect(x, sy, w, 4);

      ctx.strokeStyle = "rgba(96, 235, 255, 0.65)";
      ctx.lineWidth = 2;
      ctx.strokeRect(x + 8, y + 8, w - 16, h - 16);

      let label = "QUÉT NHIỆT: KHÔNG CÓ ĐỐI TƯỢNG";
      let col = "#8ef1ff";
      if (car && car.entity && !car.entity.boarded) {
        if (car.entity.thermal === "warm") {
          label = "TÍN HIỆU: THÂN ẤM (~36.5°C)";
          col = "#ffbe55";
        } else if (car.entity.thermal === "void") {
          label = "TÍN HIỆU: ÂM ĐỘ / TRỐNG RỖNG!";
          col = "#73b8ff";
        } else if (car.entity.thermal === "flicker") {
          label = "TÍN HIỆU: NHIỆT LOẠN BẤT THƯỜNG!";
          col = "#ff6868";
        } else {
          label = "TÍN HIỆU: THÂN LẠNH BẤT THƯỜNG!";
          col = "#66c2ff";
        }
      }
      ctx.font = "bold 14px Consolas, monospace";
      ctx.fillStyle = col;
      ctx.fillText(label, x + 18, y + 32);
      ctx.font = "11px Consolas, monospace";
      ctx.fillStyle = "rgba(210, 240, 255, 0.78)";
      ctx.fillText(`CÒN ${timer.toFixed(1)}s`, x + w - 92, y + 32);
      ctx.restore();
    }

    drawJumpscare(ctx, w, h, timer, type) {
      const intensity = Math.min(1, timer * 2.2);
      ctx.save();
      ctx.fillStyle = `rgba(110, 0, 0, ${0.42 * intensity})`;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5 + (Math.random() - 0.5) * 44;
      const cy = h * 0.5 + (Math.random() - 0.5) * 38;
      const s = 1.45 + (1 - timer) * 1.1;

      ctx.translate(cx, cy);
      ctx.scale(s, s);

      // Looming grotesque skull/face
      ctx.fillStyle = "#12090b";
      ctx.beginPath();
      ctx.ellipse(0, 0, 120, 165, (Math.random() - 0.5) * 0.14, 0, Math.PI * 2);
      ctx.fill();

      // Massive spiral/red eyes
      [-48, 48].forEach((ox) => {
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(ox, -36, 30, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#d90000";
        ctx.beginPath();
        ctx.arc(ox, -36, 12, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#000";
        ctx.beginPath();
        ctx.arc(ox, -36, 5, 0, Math.PI * 2);
        ctx.fill();
      });

      // Torn split jaw
      ctx.fillStyle = "#090002";
      ctx.beginPath();
      ctx.ellipse(0, 62, 68, 76, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2ebe0";
      for (let i = -52; i <= 52; i += 16) {
        ctx.beginPath();
        ctx.moveTo(i - 6, 4);
        ctx.lineTo(i + 6, 4);
        ctx.lineTo(i, 36);
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(i - 6, 120);
        ctx.lineTo(i + 6, 120);
        ctx.lineTo(i, 88);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  window.ChuyenCuoi.GameRenderer = GameRenderer;
})();
