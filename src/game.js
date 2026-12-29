(function () {
  window.ChuyenCuoi = window.ChuyenCuoi || {};

  const { CONFIG, audio, entities, GameRenderer } = window.ChuyenCuoi;

  // DOM refs
  const $ = (id) => document.getElementById(id);
  const el = {
    canvas: $("game-canvas"),
    ecgCanvas: $("ecg-canvas"),
    hudTop: $("hud-top"),
    hudBottom: $("hud-bottom"),
    phonePanel: $("phone-panel"),
    intercomPanel: $("intercom-panel"),
    intercomCar: $("intercom-car"),
    intercomBody: $("intercom-body"),
    intercomKnock: $("intercom-knock"),
    intercomSignal: $("intercom-signal"),
    hudFloor: $("hud-floor"),
    hudStationName: $("hud-station-name"),
    tagWeather: $("tag-weather"),
    tagAlert: $("tag-alert"),
    hudPhaseLabel: $("hud-phase-label"),
    hudTimerValue: $("hud-timer-value"),
    hudTimerFill: $("hud-timer-fill"),
    hudStopIndex: $("hud-stop-index"),
    hudStopTotal: $("hud-stop-total"),
    hudActiveSummary: $("hud-active-summary"),
    hudSaved: $("hud-saved"),
    hudQuota: $("hud-quota"),
    hudIntegrity: $("hud-integrity"),
    hudPower: $("hud-power"),
    hudPowerFill: $("hud-power-fill"),
    hudBpm: $("hud-bpm"),
    carList: $("car-list"),
    phoneCarActive: $("phone-car-active"),
    btnDepart: $("btn-depart"),
    doorPill: $("door-status-pill"),
    leftBehindStrip: $("left-behind-strip"),
    thermalCharges: $("thermal-charges"),
    muteLabel: $("mute-label"),
    toastLayer: $("toast-layer"),
    overlayDamage: $("overlay-damage"),
    overlayStatic: $("overlay-static"),
    // Buttons
    btnOpen: $("btn-open"),
    btnClose: $("btn-close"),
    btnLock: $("btn-lock"),
    btnListen: $("btn-listen"),
    btnBeam: $("btn-beam"),
    btnThermal: $("btn-thermal"),
    btnRules: $("btn-rules"),
    btnMute: $("btn-mute"),
    btnPause: $("btn-pause"),
    // Screens
    screenTitle: $("screen-title"),
    screenRules: $("screen-rules"),
    screenPause: $("screen-pause"),
    screenEnd: $("screen-end"),
    // End stats
    endBadge: $("end-badge"),
    endTitle: $("end-title"),
    endDesc: $("end-desc"),
    statSaved: $("stat-saved"),
    statMissed: $("stat-missed"),
    statBlocked: $("stat-blocked"),
    statChases: $("stat-chases"),
    statFloor: $("stat-floor"),
    statRank: $("stat-rank"),
    endCause: $("end-cause"),
  };

  const renderer = new GameRenderer(el.canvas, el.ecgCanvas);

  let state = createInitialState("hard");
  let lastTs = 0;
  let rafId = null;
  let rulesReturnMode = "title";
  let carButtons = [];
  let warnTickSecond = 99;
  let heartbeatTimer = 0;
  let stepAudioTimer = 0;

  function createInitialState(diffId) {
    const diff = CONFIG.DIFFICULTIES[diffId] || CONFIG.DIFFICULTIES.hard;
    const cars = [];
    for (let i = 0; i < 4; i++) {
      cars.push({
        index: i,
        doorOpen: 0,
        doorTarget: 0,
        locked: false,
        breached: false,
        entity: null,
        knockTimer: 1.5 + Math.random() * 1.4,
        knockSeqRemaining: 0,
        knockSeqGap: 0,
        openDangerTimer: 0,
        elapsedLocked: 0,
        lastNotify: "",
      });
    }

    return {
      mode: "title", // "title" | "playing" | "paused" | "rules" | "ended"
      phase: "stopped", // "travel" | "stopped"
      diffId: diff.id,
      diff,
      route: [],
      stopIndex: 0, // 0-based
      floor: diff.startFloor,
      zone: CONFIG.ZONES[0],
      stationName: CONFIG.ZONES[0].name,
      isRedAlert: false,
      blackout: false,
      blackoutTimer: 0,
      phaseTimer: 0,
      phaseMax: diff.baseStopTime,
      elapsedAtStop: 0,
      cars,
      activeCar: 0,
      saved: 0,
      missed: 0,
      blocked: 0,
      chasesSurvived: 0,
      breaches: 0,
      power: diff.powerStart,
      thermalCharges: diff.thermalCharges,
      thermalActive: 0,
      highBeam: false,
      keyBeam: false,
      mouseBeam: false,
      intercomOpen: false,
      bpm: 72,
      targetBpm: 72,
      shake: 0,
      damageFlash: 0,
      staticFlash: 0,
      jumpscareTimer: 0,
      jumpscareType: "",
      mouseX: 0.5,
      mouseY: 0.5,
      score: 0,
      fatalCause: "",
      halfwayBonusGiven: false,
    };
  }

  function buildCarButtons() {
    el.carList.innerHTML = "";
    carButtons = [];
    for (let i = 0; i < 4; i++) {
      const btn = document.createElement("button");
      btn.className = "car-btn";
      btn.dataset.car = String(i);
      btn.innerHTML = `
        <span class="car-key">${i + 1}</span>
        <span class="car-info">
          <div class="car-name">${CONFIG.CAR_NAMES[i]}</div>
          <div class="car-sub" id="car-sub-${i}">Trống</div>
        </span>
        <span class="car-badge" id="car-badge-${i}">·</span>
      `;
      btn.addEventListener("click", () => {
        audio.init();
        switchCar(i);
      });
      el.carList.appendChild(btn);
      carButtons.push(btn);
    }
  }

  function buildRoute(diff) {
    const route = [];
    const total = diff.stops;
    for (let i = 0; i < total; i++) {
      const progress = total <= 1 ? 1 : i / (total - 1);
      const floor = Math.max(1, Math.round(diff.startFloor - (diff.startFloor - 1) * progress));
      // Pick zone cycling atmospherically
      const zoneIdx = i === total - 1
        ? 0
        : (Math.floor(i / 2) + (i % 5 === 0 ? 2 : 0)) % CONFIG.ZONES.length;
      const zone = CONFIG.ZONES[zoneIdx];
      const suffix = i === total - 1 ? "LỐI THOÁT" : CONFIG.STATION_SUFFIXES[(i * 3 + zoneIdx) % CONFIG.STATION_SUFFIXES.length];
      const isRedAlert = i >= Math.floor(total * diff.redStationStartRatio) && Math.random() < (0.28 + progress * 0.34);

      let activeCount = 1;
      if (progress >= 0.78) activeCount = Math.random() < 0.6 ? 4 : 3;
      else if (progress >= 0.5) activeCount = Math.random() < 0.68 ? 3 : 2;
      else if (progress >= 0.2) activeCount = Math.random() < 0.74 ? 2 : 1;
      else if (diff.id === "nightmare" && i >= 1) activeCount = 2;

      route.push({
        floor,
        zone,
        stationName: i === total - 1 ? "Ga 01 — Lối Thoát" : `${zone.name} · ${suffix}`,
        isRedAlert,
        activeCount,
        stopTime: Math.max(diff.minStopTime, diff.baseStopTime - progress * (diff.baseStopTime - diff.minStopTime)),
      });
    }
    return route;
  }

  function showToast(text, kind = "warn", duration = 2200) {
    const node = document.createElement("div");
    node.className = `toast ${kind}`;
    node.textContent = text;
    el.toastLayer.appendChild(node);
    while (el.toastLayer.children.length > 3) {
      el.toastLayer.removeChild(el.toastLayer.firstChild);
    }
    setTimeout(() => {
      if (node.parentNode) node.parentNode.removeChild(node);
    }, duration);
  }

  function startGame(diffId) {
    audio.init();
    state = createInitialState(diffId || state.diffId);
    state.route = buildRoute(state.diff);
    state.mode = "playing";
    state.phase = "stopped";
    state.stopIndex = 0;

    buildCarButtons();
    el.screenTitle.classList.add("hidden");
    el.screenRules.classList.add("hidden");
    el.screenPause.classList.add("hidden");
    el.screenEnd.classList.add("hidden");
    el.hudTop.classList.remove("hidden");
    el.hudBottom.classList.remove("hidden");
    el.phonePanel.classList.remove("hidden");
    el.doorPill.classList.remove("hidden");
    el.intercomPanel.classList.add("hidden");

    setupStop(0);
    updateHud();
    showToast(`CA ĐÊM BẮT ĐẦU — ${state.diff.label}`, "warn", 2600);
  }

  function setupStop(idx) {
    const stop = state.route[idx];
    state.stopIndex = idx;
    state.floor = stop.floor;
    state.zone = stop.zone;
    state.stationName = stop.stationName;
    state.isRedAlert = stop.isRedAlert;
    state.phase = "stopped";
    state.phaseTimer = stop.stopTime;
    state.phaseMax = stop.stopTime;
    state.elapsedAtStop = 0;
    state.thermalActive = 0;
    state.intercomOpen = false;
    el.intercomPanel.classList.add("hidden");
    warnTickSecond = 99;

    // Grant +1 thermal scan halfway through the shift!
    if (!state.halfwayBonusGiven && idx === Math.floor(state.route.length * 0.5)) {
      state.halfwayBonusGiven = true;
      state.thermalCharges += 1;
      showToast("+1 LƯỢT QUÉT NHIỆT TIẾP TẾ!", "good", 2400);
    }

    // Random brief blackout tension on deep floors
    const progress = idx / Math.max(1, state.route.length - 1);
    if (progress > 0.35 && Math.random() < (stop.isRedAlert ? 0.42 : 0.16)) {
      state.blackout = true;
      state.blackoutTimer = 3.2 + Math.random() * 2.5;
    } else {
      state.blackout = false;
      state.blackoutTimer = 0;
    }

    // Reset doors for non-breached cars
    const intactCars = state.cars.filter((c) => !c.breached);
    state.cars.forEach((c) => {
      c.entity = null;
      c.doorTarget = 0;
      c.doorOpen = Math.min(c.doorOpen, 0.05);
      c.locked = false;
      c.openDangerTimer = 0;
      c.elapsedLocked = 0;
      c.knockTimer = 0.8 + Math.random() * 1.1;
      c.knockSeqRemaining = 0;
      c.knockSeqGap = 0;
    });

    // Pick which intact cars have waiting events
    const desired = Math.min(intactCars.length, stop.activeCount);
    const shuffled = [...intactCars].sort(() => Math.random() - 0.5);
    const chosen = shuffled.slice(0, desired);

    // Guarantee quota fairness: ensure remaining stops still supply enough real humans!
    const remainingStops = state.route.length - idx;
    const stillNeeded = Math.max(0, state.diff.quota - state.saved);
    let mustHuman = 0;
    if (stillNeeded >= remainingStops) {
      mustHuman = Math.min(chosen.length, stillNeeded - remainingStops + 1);
    } else if (idx === 0) {
      mustHuman = 1; // Stop 1 always gives a real human or classic opening tension so player feels boarding chime right away!
    }

    chosen.forEach((car, k) => {
      let forceKind = null;
      if (k < mustHuman) {
        forceKind = (idx >= 2 && Math.random() < 0.32) ? "chased_human" : "human";
      } else if (idx === 0 && chosen.length === 1) {
        forceKind = "human";
      }
      const ent = entities.generateEntity({
        floor: stop.floor,
        zone: stop.zone,
        isRedAlert: stop.isRedAlert,
        diff: state.diff,
        progress,
        forceKind,
      });
      car.entity = ent;
      car.knockTimer = ent.anomalyType === "door_banger" ? 0.35 : (0.9 + Math.random() * 1.2);
    });

    // Focus first chosen car automatically
    if (chosen.length > 0 && !chosen.some((c) => c.index === state.activeCar)) {
      state.activeCar = chosen[0].index;
    }

    audio.setAmbience("stopped", state.isRedAlert);
    audio.playBrakeArrival();

    if (stop.isRedAlert) {
      showToast(`⚠ TRẠM ĐỎ T${stop.floor} — ĐỌC KỸ BỘ ĐÀM!`, "bad", 2600);
    }
    updateHud();
  }

  function switchCar(index) {
    if (state.mode !== "playing") return;
    if (index < 0 || index > 3 || index === state.activeCar) return;
    state.activeCar = index;
    audio.playCarSwitch();
    if (state.intercomOpen) {
      refreshIntercomUI(true);
    }
    updateHud();
  }

  function openDoor() {
    if (state.mode !== "playing" || state.phase !== "stopped") return;
    const car = state.cars[state.activeCar];
    if (car.breached) {
      showToast("KHOANG NÀY ĐÃ THẤT THỦ!", "bad", 1500);
      return;
    }
    if (car.locked) {
      showToast("HÃY TẮT KHÓA TỪ [X] TRƯỚC KHI MỞ!", "warn", 1600);
      return;
    }
    if (car.doorTarget === 1) return;
    car.doorTarget = 1;
    audio.playDoorOpen();

    if (car.entity && !car.entity.boarded && car.entity.anomalyType === "split_jaw" && !car.entity.doorOpenReactionDone) {
      car.entity.doorOpenReactionDone = true;
      audio.playBoneCrack();
      state.shake = Math.max(state.shake, 0.5);
    }
    if (car.entity && car.entity.anomalyType === "lurker_ceiling") {
      car.entity.revealed = true;
      state.shake = Math.max(state.shake, 0.45);
    }
  }

  function closeDoor() {
    if (state.mode !== "playing") return;
    const car = state.cars[state.activeCar];
    if (car.breached) return;
    if (car.doorTarget === 0 && car.doorOpen < 0.05) return;

    car.doorTarget = 0;
    state.shake = Math.max(state.shake, 0.58);
    audio.playDoorSlam();

    // Check hero slam against active chaser!
    if (car.entity && car.entity.hasChaser && car.entity.boarded && !car.entity.repelled) {
      car.entity.repelled = true;
      car.entity.resolved = true;
      state.chasesSurvived += 1;
      state.blocked += 1;
      state.score += Math.round(280 * state.diff.scoreMult);
      state.targetBpm = Math.min(165, state.targetBpm + 8);
      showToast("ĐÓNG CỬA KỊP LÚC! THOÁT KẺ ĐUỔI!", "good", 2200);
    } else if (car.entity && !car.entity.isHuman && !car.entity.resolved && car.openDangerTimer > 0.04) {
      // Narrow reflex save on a split-jaw or revealed anomaly!
      car.entity.repelled = true;
      car.entity.resolved = true;
      car.openDangerTimer = 0;
      state.blocked += 1;
      state.score += Math.round(160 * state.diff.scoreMult);
      showToast("THOÁT CHẾT! ĐÃ CHẶN QUÁI VẬT!", "good", 1900);
    }
  }

  function toggleLock() {
    if (state.mode !== "playing" || state.phase !== "stopped") return;
    const car = state.cars[state.activeCar];
    if (car.breached) return;
    if (!car.locked && state.power < 4) {
      showToast("HẾT ĐIỆN — KHÔNG THỂ KHÓA TỪ!", "bad", 1500);
      return;
    }
    if (!car.locked && car.doorOpen > 0.2) {
      car.doorTarget = 0;
      audio.playDoorSlam();
    }
    car.locked = !car.locked;
    audio.playLockEngage(car.locked);
    updateHud();
  }

  function toggleIntercom() {
    if (state.mode !== "playing" || state.phase !== "stopped") return;
    if (!state.intercomOpen && state.power < 2) {
      showToast("PIN YẾU — LOA MẤT TÍN HIỆU!", "bad", 1500);
      return;
    }
    state.intercomOpen = !state.intercomOpen;
    if (state.intercomOpen) {
      refreshIntercomUI(true);
    } else {
      el.intercomPanel.classList.add("hidden");
    }
    updateHud();
  }

  function refreshIntercomUI(playSound = false) {
    const car = state.cars[state.activeCar];
    el.intercomPanel.classList.remove("hidden");
    el.intercomCar.textContent = String(car.index + 1);

    if (car.breached) {
      el.intercomPanel.classList.add("glitched");
      el.intercomBody.textContent = "██████ MẤT SÓNG ██████";
      el.intercomKnock.textContent = "TÍN HIỆU NHIỄU ĐỎ";
      el.intercomSignal.textContent = "▁";
      return;
    }

    if (!car.entity || car.entity.boarded) {
      el.intercomPanel.classList.remove("glitched");
      el.intercomBody.textContent = "Hành lang yên tĩnh. Không có giọng nói nào.";
      el.intercomKnock.textContent = "";
      el.intercomSignal.textContent = "▂▄";
      if (playSound) audio.playIntercomStatic(false);
      return;
    }

    const ent = car.entity;
    el.intercomPanel.classList.toggle("glitched", ent.intercomGlitched || ent.hasCryingAudio);
    el.intercomBody.textContent = `“${ent.intercomLine}”`;
    el.intercomKnock.textContent = ent.knockLabel ? `Âm thanh cửa: ${ent.knockLabel}` : "";
    el.intercomSignal.textContent = ent.intercomGlitched ? "▂▅" : "▂▄▆";

    if (playSound) {
      audio.playIntercomStatic(ent.intercomGlitched || ent.hasCryingAudio);
      if (ent.jawMode === "split_on_open") {
        setTimeout(() => audio.playBoneCrack(), 280);
      }
    }
  }

  function triggerThermal() {
    if (state.mode !== "playing" || state.phase !== "stopped") return;
    if (state.thermalActive > 0) return;
    if (state.thermalCharges <= 0) {
      showToast("ĐÃ HẾT LƯỢT QUÉT NHIỆT!", "warn", 1500);
      return;
    }
    if (state.power < 6) {
      showToast("KHÔNG ĐỦ ĐIỆN ĐỂ QUÉT NHIỆT!", "bad", 1500);
      return;
    }
    state.thermalCharges -= 1;
    state.power = Math.max(0, state.power - 5);
    state.thermalActive = 2.8;
    audio.playThermalScan();
    updateHud();
  }

  function allActiveCarsCleared() {
    for (const c of state.cars) {
      if (c.breached || !c.entity) continue;
      const e = c.entity;
      if (e.isHuman && !e.boarded) return false;
      if (e.hasChaser && e.boarded && !e.repelled) return false;
      if (!e.isHuman && c.doorOpen > 0.25) return false;
      if (e.anomalyType === "door_banger" && !e.resolved) return false;
    }
    return true;
  }

  function departStation(manual = false) {
    if (state.mode !== "playing" || state.phase !== "stopped") return;
    if (manual && state.elapsedAtStop < 0.85) return;

    const cleanClear = allActiveCarsCleared();
    let lostThisStop = false;

    // Resolve all cars upon departure
    for (const car of state.cars) {
      if (car.breached) continue;
      const ent = car.entity;
      if (!ent) {
        car.doorTarget = 0;
        car.locked = false;
        continue;
      }

      // Open door with live threat outside => BREACH!
      if ((car.doorOpen > 0.26 || car.doorTarget === 1) && ((!ent.isHuman && !ent.repelled) || (ent.hasChaser && ent.boarded && !ent.repelled))) {
        triggerBreach(car, `Cửa Khoang ${car.index + 1} chưa đóng khi rời Tầng ${state.floor} — ${ent.tellSummary}!`);
        lostThisStop = true;
        if (state.mode !== "playing") return;
      } else if (ent.isHuman && !ent.boarded) {
        state.missed += 1;
        state.targetBpm = Math.min(165, state.targetBpm + 9);
        audio.playMissedPenalty();
        showToast(`BỎ RƠI NGƯỜI SỐNG SÓT (K${car.index + 1})!`, "bad", 2200);
      } else if (!ent.isHuman && !ent.repelled && !ent.resolved) {
        state.blocked += 1;
        state.score += Math.round(90 * state.diff.scoreMult);
      }

      car.doorTarget = 0;
      car.locked = false;
    }

    if (!lostThisStop && manual && cleanClear) {
      const gain = state.diff.departPowerGain;
      state.power = Math.min(100, state.power + gain);
      state.targetBpm = Math.max(70, state.targetBpm - 9);
      state.score += Math.round(100 * state.diff.scoreMult);
      showToast(`RỜI TRẠM SẠCH! +${gain.toFixed(0)}% ĐIỆN`, "good", 1800);
    }

    // Check if that was the final stop (Floor 01!)
    if (state.stopIndex >= state.route.length - 1) {
      finishVictory();
      return;
    }

    // Begin elevator descent travel phase
    state.phase = "travel";
    state.phaseTimer = state.diff.travelDuration;
    state.phaseMax = state.diff.travelDuration;
    state.intercomOpen = false;
    state.thermalActive = 0;
    state.blackout = false;
    el.intercomPanel.classList.add("hidden");
    audio.setAmbience("travel", state.isRedAlert);
    updateHud();
  }

  function triggerBreach(car, reason) {
    if (car.breached) return;
    car.breached = true;
    car.locked = false;
    car.doorTarget = 0;
    car.doorOpen = 0;
    state.breaches += 1;
    state.fatalCause = reason;
    state.jumpscareTimer = 0.95;
    state.damageFlash = 1.0;
    state.staticFlash = 0.9;
    state.shake = 1.3;
    state.targetBpm = 165;
    state.bpm = 160;
    audio.playJumpscare();

    if (state.breaches >= state.diff.loseAtBreaches) {
      state.mode = "ended";
      state.phase = "ended";
      setTimeout(() => showEndScreen(false), 780);
    } else {
      showToast(`⚠ KHOANG ${car.index + 1} ĐÃ BỊ XÂM NHẬP! (${state.breaches}/${state.diff.loseAtBreaches})`, "bad", 3600);
      // Auto jump to a surviving car after brief scare
      const nextOk = state.cars.find((c) => !c.breached);
      if (nextOk) {
        setTimeout(() => {
          if (state.mode === "playing" && state.cars[state.activeCar].breached) {
            state.activeCar = nextOk.index;
            updateHud();
          }
        }, 620);
      }
    }
    updateHud();
  }

  function finishVictory() {
    state.mode = "ended";
    audio.playVictory();
    showEndScreen(true);
  }

  function showEndScreen(reachedGoal) {
    el.hudTop.classList.add("hidden");
    el.hudBottom.classList.add("hidden");
    el.phonePanel.classList.add("hidden");
    el.intercomPanel.classList.add("hidden");
    el.doorPill.classList.add("hidden");
    el.leftBehindStrip.classList.add("hidden");
    el.screenEnd.classList.remove("hidden");

    const quotaMet = state.saved >= state.diff.quota;
    let rank = "D";
    if (!reachedGoal) {
      el.endBadge.className = "end-badge";
      el.endBadge.textContent = "THẤT BẠI";
      el.endTitle.textContent = "CHUYẾN TÀU BỊ CHIẾM ĐOẠT";
      el.endDesc.textContent = "Những thứ bên ngoài đã tràn vào cabin. Không một ai trên tuyến số 0 còn nghe thấy tiếng chuông báo tầng.";
      el.endCause.classList.remove("hidden");
      el.endCause.textContent = state.fatalCause;
      rank = "F";
    } else if (quotaMet && state.missed === 0 && state.breaches === 0) {
      el.endBadge.className = "end-badge win";
      el.endBadge.textContent = "KẾT THÚC HOÀN HẢO";
      el.endTitle.textContent = "CHUYẾN TÀU TRỌN VẸN";
      el.endDesc.textContent = "Cửa Ga 01 mở ra đón ánh sáng ban mai. Không một người bị bỏ lại. Không một quái vật nào lọt qua khe cửa.";
      el.endCause.classList.add("hidden");
      rank = "S";
    } else if (quotaMet) {
      el.endBadge.className = "end-badge win";
      el.endBadge.textContent = "SỐNG SÓT";
      el.endTitle.textContent = "ĐÃ TỚI LỐI THOÁT 01";
      el.endDesc.textContent = "Bạn đã đưa đủ người sống sót về mặt đất trong ca trực đẫm mồ hôi này.";
      el.endCause.classList.add("hidden");
      rank = state.breaches === 0 ? "A" : "B";
    } else {
      el.endBadge.className = "end-badge partial";
      el.endBadge.textContent = "KẾT THÚC ĐEN";
      el.endTitle.textContent = "CHUYẾN TÀU TRỐNG VẮNG";
      el.endDesc.textContent = "Bạn đã sống sót xuống tới Ga 01, nhưng quá nhiều người thật đã bị bỏ rơi trong bóng tối hành lang.";
      el.endCause.classList.remove("hidden");
      el.endCause.textContent = `Chỉ cứu được ${state.saved}/${state.diff.quota} người yêu cầu.`;
      rank = "C";
    }

    el.statSaved.textContent = `${state.saved}/${state.diff.quota}`;
    el.statMissed.textContent = String(state.missed);
    el.statBlocked.textContent = String(state.blocked);
    el.statChases.textContent = String(state.chasesSurvived);
    el.statFloor.textContent = `T${String(state.floor).padStart(2, "0")}`;
    el.statRank.textContent = `${rank} (${state.score})`;
  }

  function updateSimulation(dt) {
    // Decay visual effects always
    state.shake = Math.max(0, state.shake - dt * 2.2);
    state.damageFlash = Math.max(0, state.damageFlash - dt * 1.6);
    state.staticFlash = Math.max(0, state.staticFlash - dt * 1.9);
    state.jumpscareTimer = Math.max(0, state.jumpscareTimer - dt);

    el.overlayDamage.style.opacity = String(state.damageFlash * 0.85);
    el.overlayStatic.style.opacity = String(Math.min(0.8, state.staticFlash + (state.cars[state.activeCar]?.breached ? 0.25 : 0)));

    if (state.mode !== "playing") {
      renderer.updateEcg(dt, 72);
      return;
    }

    // Power & Flashlight High Beam
    state.highBeam = (state.keyBeam || state.mouseBeam) && state.power > 1;
    let powerDrain = 0.08 * state.diff.powerDrainScale;
    if (state.phase === "stopped") {
      if (state.highBeam) powerDrain += 3.4 * state.diff.powerDrainScale;
      if (state.intercomOpen) powerDrain += 1.3 * state.diff.powerDrainScale;
      state.cars.forEach((c) => {
        if (c.locked) powerDrain += 2.8 * state.diff.powerDrainScale;
      });
    }
    state.power = Math.max(0, Math.min(100, state.power - powerDrain * dt));
    if (state.power <= 0.5) {
      state.highBeam = false;
      state.cars.forEach((c) => { c.locked = false; });
    }

    // Thermal countdown
    if (state.thermalActive > 0) {
      state.thermalActive = Math.max(0, state.thermalActive - dt);
    }

    // Blackout flicker
    if (state.blackoutTimer > 0) {
      state.blackoutTimer -= dt;
      if (state.blackoutTimer <= 0) state.blackout = false;
    }

    // Dynamic target BPM
    const pendingChasers = state.cars.some((c) => c.entity && c.entity.hasChaser && !c.entity.repelled && !c.breached);
    const pendingBangers = state.cars.some((c) => c.entity && c.entity.anomalyType === "door_banger" && !c.entity.resolved && !c.breached);
    const baseBpm = 68 + state.breaches * 24 + (state.isRedAlert ? 18 : 0) + (pendingChasers ? 22 : 0) + (pendingBangers ? 12 : 0) + (state.phase === "stopped" && state.phaseTimer < 5 ? 18 : 0);
    state.targetBpm = Math.max(state.targetBpm - dt * 2.5, Math.min(165, baseBpm));
    state.bpm += (state.targetBpm - state.bpm) * Math.min(1, dt * 2.2);
    renderer.updateEcg(dt, state.bpm);

    // Heartbeat audio synced to tension
    if (state.bpm > 104) {
      heartbeatTimer -= dt;
      if (heartbeatTimer <= 0) {
        heartbeatTimer = 60 / state.bpm;
        audio.playHeartbeat((state.bpm - 95) / 70);
      }
    }

    // Phase timers
    state.phaseTimer -= dt;
    if (state.phase === "travel") {
      // Smoothly close doors while descending
      state.cars.forEach((c) => {
        c.doorOpen = Math.max(0, c.doorOpen - dt * 4.5);
      });
      if (state.phaseTimer <= 0) {
        setupStop(state.stopIndex + 1);
      }
      updateHud();
      return;
    }

    // Stopped at station
    state.elapsedAtStop += dt;
    if (state.phaseTimer <= 3.5 && state.phaseTimer > 0) {
      const sec = Math.ceil(state.phaseTimer);
      if (sec < warnTickSecond) {
        warnTickSecond = sec;
        audio.playWarnBeep();
      }
    }
    if (state.phaseTimer <= 0) {
      departStation(false);
      return;
    }

    // Update each car & entity
    const openSpeed = state.power > 1 ? 3.8 : 2.3;
    const closeSpeed = state.power > 1 ? 7.6 : 4.2;

    for (const car of state.cars) {
      if (car.breached) continue;

      if (car.doorOpen < car.doorTarget) {
        car.doorOpen = Math.min(car.doorTarget, car.doorOpen + openSpeed * dt);
      } else if (car.doorOpen > car.doorTarget) {
        car.doorOpen = Math.max(car.doorTarget, car.doorOpen - closeSpeed * dt);
      }

      const ent = car.entity;
      if (!ent || ent.repelled) continue;

      // Idle blink & breath vapor animation
      if (ent.blinkTimer < 100) {
        ent.blinkTimer -= dt;
        if (ent.blinkTimer <= 0) {
          ent.blinkAmount = 1;
          ent.blinkTimer = 2.0 + Math.random() * 2.8;
        } else {
          ent.blinkAmount = Math.max(0, ent.blinkAmount - dt * 8);
        }
      }

      if (state.zone.cold && ent.hasBreath) {
        ent.breathTimer -= dt;
        if (ent.breathTimer <= 0) {
          ent.breathPhase = 0.01;
          ent.breathTimer = 2.4 + Math.random() * 1.1;
        }
        if (ent.breathPhase > 0) {
          ent.breathPhase += dt * 0.72;
          if (ent.breathPhase >= 1) ent.breathPhase = 0;
        }
      }

      // Approach walking
      if (!ent.boarded && ent.depth < ent.targetDepth) {
        ent.depth = Math.min(ent.targetDepth, ent.depth + ent.walkSpeed * dt);
      }

      // Footsteps for active car
      if (car.index === state.activeCar && !ent.boarded && (ent.depth < ent.targetDepth || ent.hasChaser)) {
        stepAudioTimer -= dt;
        if (stepAudioTimer <= 0) {
          stepAudioTimer = ent.hasChaser ? 0.16 : 0.42;
          audio.playFootstep(false, ent.hasChaser ? 0.14 : 0.06);
          if (ent.hasChaser && ent.chaserDepth > 0.05) {
            setTimeout(() => audio.playFootstep(true, 0.16), 85);
          }
        }
      }

      // Knocking audio & Banger pressure while closed
      if (!ent.boarded && car.doorOpen < 0.12 && ent.depth >= ent.targetDepth - 0.14) {
        if (ent.anomalyType === "door_banger" && !ent.resolved) {
          if (car.locked) {
            ent.bangerForceTimer = Math.max(0, ent.bangerForceTimer - dt * 2.8);
            car.elapsedLocked = (car.elapsedLocked || 0) + dt;
            if (car.elapsedLocked >= 2.2) {
              ent.resolved = true;
              ent.repelled = true;
              car.locked = false;
              state.blocked += 1;
              state.score += Math.round(180 * state.diff.scoreMult);
              showToast(`KHÓA TỪ ĐẨY LÙI KẺ ĐẬP CỬA (K${car.index + 1})!`, "good", 2000);
            }
          } else {
            ent.bangerForceTimer += dt;
            if (ent.bangerForceTimer >= ent.bangerMaxForce) {
              triggerBreach(car, `Kẻ đập cửa phá toang Khoang ${car.index + 1} tại Tầng ${state.floor} vì chưa bật Khóa Từ [X]!`);
              return;
            }
          }
        }

        // Scheduled knock pattern bursts
        if (car.knockSeqRemaining > 0) {
          car.knockSeqGap -= dt;
          if (car.knockSeqGap <= 0) {
            const isVol = car.index === state.activeCar ? 1.0 : 0.38;
            audio.playKnock(ent.knockStyle === "violent", isVol);
            if (car.index === state.activeCar && ent.knockStyle === "violent") {
              state.shake = Math.max(state.shake, 0.28);
            }
            car.knockSeqRemaining -= 1;
            car.knockSeqGap = ent.knockStyle === "violent" ? 0.21 : ent.knockStyle === "erratic" ? (0.24 + Math.random() * 0.34) : 0.31;
          }
        } else {
          car.knockTimer -= dt;
          if (car.knockTimer <= 0) {
            car.knockSeqRemaining = ent.knockStyle === "violent" ? 4 : ent.knocks;
            car.knockSeqGap = 0;
            car.knockTimer = ent.knockStyle === "violent" ? 1.9 : 3.6 + Math.random() * 1.4;
          }
        }
      }

      // Stare mimic reacts violently if held under High Beam!
      if (ent.anomalyType === "stare_mimic" && car.index === state.activeCar && state.highBeam && !ent.aggravated) {
        ent.beamExposure += dt;
        if (ent.beamExposure > 0.72) {
          ent.aggravated = true;
          ent.revealed = true;
          state.shake = Math.max(state.shake, 0.52);
          audio.playBoneCrack();
          showToast("KẺ NHẠY SÁNG BỊ KÍCH ĐỘNG — ĐỪNG MỞ CỬA!", "bad", 2000);
        }
      }

      // Chased human & predator progression
      if (ent.hasChaser && !ent.repelled) {
        if (ent.depth > 0.32) {
          ent.chaserDepth = Math.min(1.06, ent.chaserDepth + ent.chaserSpeed * dt * 0.45);
        }
        if (ent.boarded) {
          ent.chaserLungeTimer += dt;
          ent.chaserDepth = Math.min(1.12, ent.chaserDepth + dt * 0.95);
          if (car.doorOpen > 0.28 && ent.chaserLungeTimer >= ent.chaserWindow) {
            triggerBreach(car, `Kẻ Đuổi Đêm lao vào Khoang ${car.index + 1} tại Tầng ${state.floor} — đóng [SPACE] chậm mất tích tắc!`);
            return;
          } else if (car.doorOpen <= 0.08) {
            ent.repelled = true;
            ent.resolved = true;
          }
        }
      }

      // Door open interactions!
      if (car.doorOpen > 0.42) {
        if (ent.isHuman && !ent.boarded) {
          // Real survivor walks across threshold!
          ent.depth = Math.min(1.06, ent.depth + (ent.hasChaser ? 0.65 : 0.46) * dt);
          if (ent.depth >= 0.94) {
            ent.boarded = true;
            if (!ent.hasChaser) ent.resolved = true;
            state.saved += 1;
            state.score += Math.round((ent.hasChaser ? 220 : 140) * state.diff.scoreMult);
            state.power = Math.min(100, state.power + 2.5);
            audio.playBoardingChime();
            if (state.intercomOpen && car.index === state.activeCar) {
              refreshIntercomUI(false);
            }
            if (ent.hasChaser) {
              showToast(`DING! +1! ĐÓNG [SPACE] NGAY!!`, "warn", 1200);
            } else {
              showToast(`DING! +1 NGƯỜI SỐNG SÓT (K${car.index + 1})`, "good", 1600);
            }
          }
        } else if (!ent.isHuman && !ent.repelled) {
          // Anomaly visual reveal!
          car.openDangerTimer += dt;
          if (ent.jawMode === "split_on_open") {
            ent.jawOpenAmount = Math.min(1, ent.jawOpenAmount + dt * 4.2);
          }
          if (ent.anomalyType === "lurker_ceiling") {
            ent.lurkerDrop = Math.min(0.85, ent.lurkerDrop + dt * 2.2);
          }
          ent.depth = Math.min(1.08, ent.depth + dt * 0.62);

          const grace = ent.anomalyType === "door_banger"
            ? 0.20
            : ent.anomalyType === "split_jaw"
            ? (state.diff.id === "nightmare" ? 0.36 : state.diff.id === "hard" ? 0.52 : 0.72)
            : (state.diff.id === "nightmare" ? 0.34 : state.diff.id === "hard" ? 0.46 : 0.64);

          if (car.openDangerTimer >= grace) {
            triggerBreach(car, `Mở cửa cho quái vật tại Khoang ${car.index + 1} (Tầng ${state.floor}): ${ent.tellSummary}.`);
            return;
          }
        }
      } else {
        car.openDangerTimer = Math.max(0, car.openDangerTimer - dt * 2.5);
        if (ent.jawOpenAmount > 0) ent.jawOpenAmount = Math.max(0, ent.jawOpenAmount - dt * 2);
      }
    }

    updateHud();
  }

  function updateHud() {
    if (state.mode !== "playing") return;

    el.hudFloor.textContent = `T${String(state.floor).padStart(2, "0")}`;
    el.hudStationName.textContent = state.stationName;
    el.tagWeather.textContent = state.zone.tag;
    el.tagWeather.className = `tag ${state.zone.cold ? "tag-cold" : "tag-warm"}`;
    el.tagAlert.classList.toggle("hidden", !state.isRedAlert);

    el.hudPhaseLabel.textContent = state.phase === "travel" ? "ĐANG HẠ TẦNG..." : "ĐANG DỪNG TRẠM";
    const tVal = Math.max(0, state.phaseTimer);
    el.hudTimerValue.textContent = `${tVal.toFixed(1)}s`;
    const isUrgent = state.phase === "stopped" && tVal <= 5.0;
    el.hudTimerValue.classList.toggle("urgent", isUrgent);
    el.hudTimerFill.style.width = `${Math.max(0, Math.min(100, (tVal / Math.max(0.1, state.phaseMax)) * 100))}%`;
    el.hudTimerFill.classList.toggle("urgent", isUrgent);

    el.hudStopIndex.textContent = String(state.stopIndex + 1);
    el.hudStopTotal.textContent = String(state.route.length);

    let pendingCount = 0;
    state.cars.forEach((c) => {
      if (!c.breached && c.entity && !c.entity.resolved && !c.entity.boarded) pendingCount += 1;
    });
    el.hudActiveSummary.textContent = state.phase === "travel"
      ? "Di chuyển xuống sâu"
      : (pendingCount > 0 ? `${pendingCount} khoang cần xử lý` : "Đã sạch — Rời trạm [G]");

    el.hudSaved.textContent = String(state.saved);
    el.hudQuota.textContent = String(state.diff.quota);

    const alive = 4 - state.breaches;
    const livesLeft = state.diff.loseAtBreaches - state.breaches;
    el.hudIntegrity.textContent = `${alive}/4 (${livesLeft} mạng)`;
    el.hudIntegrity.className = `vital-val ${livesLeft <= 1 ? "vital-danger" : livesLeft === 2 ? "vital-warn" : "vital-ok"}`;

    const pPct = Math.round(state.power);
    el.hudPower.textContent = String(pPct);
    el.hudPowerFill.style.width = `${pPct}%`;
    el.hudPowerFill.classList.toggle("low", pPct < 24);

    el.hudBpm.textContent = String(Math.round(state.bpm));
    el.thermalCharges.textContent = String(state.thermalCharges);

    el.phoneCarActive.textContent = CONFIG.CAR_SHORT[state.activeCar];
    el.btnDepart.disabled = state.phase !== "stopped" || state.elapsedAtStop < 0.85;

    // Update 4-car phone buttons
    for (let i = 0; i < 4; i++) {
      const car = state.cars[i];
      const btn = carButtons[i];
      if (!btn) continue;
      const sub = $(`car-sub-${i}`);
      const badge = $(`car-badge-${i}`);

      btn.className = "car-btn";
      if (i === state.activeCar) btn.classList.add("active");

      if (car.breached) {
        btn.classList.add("breached");
        sub.textContent = "MẤT KẾT NỐI";
        badge.textContent = "✕";
      } else if (state.phase === "travel" || !car.entity) {
        sub.textContent = car.locked ? "Đã khóa từ" : "Trống";
        badge.textContent = car.locked ? "🔒" : "·";
      } else {
        const e = car.entity;
        if (e.hasChaser && e.boarded && !e.repelled) {
          btn.classList.add("urgent");
          sub.textContent = "ĐÓNG CỬA NGAY!!";
          badge.textContent = "!";
        } else if (e.anomalyType === "door_banger" && !e.resolved) {
          btn.classList.add("urgent");
          sub.textContent = car.locked ? "Đang khóa giữ" : "ĐẬP CỬA!";
          badge.textContent = car.locked ? "🔒" : "‼";
        } else if (e.boarded || e.repelled || e.resolved) {
          btn.classList.add("cleared");
          sub.textContent = e.boarded ? "Đã lên tàu" : "Đã chặn";
          badge.textContent = "✓";
        } else {
          btn.classList.add("pending");
          sub.textContent = car.doorOpen > 0.25 ? "Đang mở..." : (car.locked ? "Đã khóa" : "Có người chờ");
          badge.textContent = car.knockSeqRemaining > 0 ? "●" : "○";
        }
      }
    }

    // Door pill status
    const ac = state.cars[state.activeCar];
    el.doorPill.className = "door-status-pill";
    if (ac.breached) {
      el.doorPill.classList.add("breached");
      el.doorPill.textContent = "KHOANG THẤT THỦ — MẤT TÍN HIỆU";
    } else if (ac.locked) {
      el.doorPill.classList.add("locked");
      el.doorPill.textContent = "KHÓA ĐIỆN TỪ ĐANG KÍCH HOẠT";
    } else if (ac.doorOpen > 0.25) {
      el.doorPill.classList.add("open");
      el.doorPill.textContent = "CỬA ĐANG MỞ — [SPACE] ĐÓNG KHẨN";
    } else {
      el.doorPill.textContent = "CỬA ĐÓNG — [E] MỞ · [V] NGHE LOA";
    }

    if (state.missed > 0) {
      el.leftBehindStrip.classList.remove("hidden");
      el.leftBehindStrip.textContent = `Bỏ rơi: ${state.missed} người`;
    } else {
      el.leftBehindStrip.classList.add("hidden");
    }

    // Tool active states
    el.btnListen.classList.toggle("active", state.intercomOpen);
    el.btnBeam.classList.toggle("active", state.highBeam);
    el.btnLock.classList.toggle("active", ac.locked);
    el.btnThermal.disabled = state.thermalCharges <= 0 || state.thermalActive > 0;
  }

  function togglePause() {
    if (state.mode === "playing") {
      state.mode = "paused";
      el.screenPause.classList.remove("hidden");
    } else if (state.mode === "paused") {
      state.mode = "playing";
      el.screenPause.classList.add("hidden");
    }
  }

  function openRules(fromMode) {
    rulesReturnMode = fromMode || state.mode;
    if (state.mode === "playing") state.mode = "rules";
    el.screenRules.classList.remove("hidden");
    el.screenPause.classList.add("hidden");
  }

  function closeRules() {
    el.screenRules.classList.add("hidden");
    if (rulesReturnMode === "playing") {
      state.mode = "playing";
    } else if (rulesReturnMode === "paused") {
      state.mode = "paused";
      el.screenPause.classList.remove("hidden");
    }
  }

  function goHome() {
    state = createInitialState(state.diffId);
    el.screenTitle.classList.remove("hidden");
    el.screenPause.classList.add("hidden");
    el.screenEnd.classList.add("hidden");
    el.screenRules.classList.add("hidden");
    el.hudTop.classList.add("hidden");
    el.hudBottom.classList.add("hidden");
    el.phonePanel.classList.add("hidden");
    el.intercomPanel.classList.add("hidden");
    el.doorPill.classList.add("hidden");
    el.leftBehindStrip.classList.add("hidden");
    audio.setAmbience("title", false);
  }

  function toggleMute() {
    audio.init();
    audio.setMuted(!audio.muted);
    el.muteLabel.textContent = audio.muted ? "ÂM: TẮT" : "ÂM: BẬT";
  }

  function bindEvents() {
    window.addEventListener("resize", () => renderer.resize());

    // Mouse look / flashlight aim
    window.addEventListener("mousemove", (e) => {
      state.mouseX = Math.max(0, Math.min(1, e.clientX / Math.max(1, window.innerWidth)));
      state.mouseY = Math.max(0, Math.min(1, e.clientY / Math.max(1, window.innerHeight)));
    });

    el.canvas.addEventListener("mousedown", (e) => {
      audio.init();
      if (e.button === 2) {
        state.mouseBeam = true;
      }
    });
    window.addEventListener("mouseup", (e) => {
      if (e.button === 2) state.mouseBeam = false;
    });
    el.canvas.addEventListener("contextmenu", (e) => e.preventDefault());

    // Scroll wheel switches cars smoothly
    window.addEventListener("wheel", (e) => {
      if (state.mode !== "playing") return;
      const dir = e.deltaY > 0 ? 1 : -1;
      switchCar((state.activeCar + dir + 4) % 4);
    }, { passive: true });

    // Keyboard controls
    window.addEventListener("keydown", (e) => {
      if (e.repeat && e.code !== "ShiftLeft" && e.code !== "ShiftRight") return;
      audio.init();

      if (e.code === "Tab") {
        e.preventDefault();
        if (!el.screenRules.classList.contains("hidden")) closeRules();
        else if (state.mode === "playing" || state.mode === "title" || state.mode === "paused") openRules(state.mode);
        return;
      }
      if (e.code === "Escape") {
        if (!el.screenRules.classList.contains("hidden")) closeRules();
        else if (state.mode === "playing" || state.mode === "paused") togglePause();
        return;
      }
      if (e.code === "KeyM") {
        toggleMute();
        return;
      }
      if (e.code === "KeyP" && (state.mode === "playing" || state.mode === "paused")) {
        togglePause();
        return;
      }

      if (e.code === "Space" || e.code === "Enter") {
        if (state.mode === "title") {
          e.preventDefault();
          startGame(state.diffId);
          return;
        }
      }

      if (state.mode !== "playing") return;

      if (e.code === "Digit1") switchCar(0);
      else if (e.code === "Digit2") switchCar(1);
      else if (e.code === "Digit3") switchCar(2);
      else if (e.code === "Digit4") switchCar(3);
      else if (e.code === "KeyA" || e.code === "ArrowLeft") switchCar((state.activeCar + 3) % 4);
      else if (e.code === "KeyD" || e.code === "ArrowRight") switchCar((state.activeCar + 1) % 4);
      else if (e.code === "KeyE") openDoor();
      else if (e.code === "Space" || e.code === "KeyR") {
        e.preventDefault();
        closeDoor();
      } else if (e.code === "KeyX") toggleLock();
      else if (e.code === "KeyV") toggleIntercom();
      else if (e.code === "KeyQ") triggerThermal();
      else if (e.code === "KeyG") departStation(true);
      else if (e.code === "ShiftLeft" || e.code === "ShiftRight") state.keyBeam = true;
    });

    window.addEventListener("keyup", (e) => {
      if (e.code === "ShiftLeft" || e.code === "ShiftRight") state.keyBeam = false;
    });

    // Difficulty buttons
    document.querySelectorAll(".diff-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        document.querySelectorAll(".diff-btn").forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        state.diffId = btn.dataset.diff;
      });
    });

    // UI button bindings
    $("btn-start").addEventListener("click", () => startGame(state.diffId));
    $("btn-title-rules").addEventListener("click", () => openRules("title"));
    $("btn-close-rules").addEventListener("click", closeRules);
    $("btn-rules-ok").addEventListener("click", closeRules);
    $("btn-resume").addEventListener("click", togglePause);
    $("btn-pause-rules").addEventListener("click", () => openRules("paused"));
    $("btn-restart-pause").addEventListener("click", () => startGame(state.diffId));
    $("btn-home-pause").addEventListener("click", goHome);
    $("btn-retry").addEventListener("click", () => startGame(state.diffId));
    $("btn-end-home").addEventListener("click", goHome);

    el.btnOpen.addEventListener("click", () => { audio.init(); openDoor(); });
    el.btnClose.addEventListener("click", () => { audio.init(); closeDoor(); });
    el.btnLock.addEventListener("click", () => { audio.init(); toggleLock(); });
    el.btnListen.addEventListener("click", () => { audio.init(); toggleIntercom(); });
    el.btnThermal.addEventListener("click", () => { audio.init(); triggerThermal(); });
    el.btnDepart.addEventListener("click", () => { audio.init(); departStation(true); });
    el.btnRules.addEventListener("click", () => openRules(state.mode));
    el.btnMute.addEventListener("click", toggleMute);
    el.btnPause.addEventListener("click", togglePause);

    // Hold button for High Beam on touch/mouse
    el.btnBeam.addEventListener("mousedown", () => { audio.init(); state.mouseBeam = true; });
    el.btnBeam.addEventListener("touchstart", (e) => { e.preventDefault(); audio.init(); state.mouseBeam = true; });
    el.btnBeam.addEventListener("touchend", () => { state.mouseBeam = false; });
  }

  function loop(ts) {
    if (!lastTs) lastTs = ts;
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    updateSimulation(dt);
    renderer.render(state, dt);

    rafId = requestAnimationFrame(loop);
  }

  buildCarButtons();
  bindEvents();
  audio.setAmbience("title", false);
  rafId = requestAnimationFrame(loop);

  // Expose minimal debug hook on window for automated QA checks (safe read-only state getter + helper)
  window.ChuyenCuoi.getState = () => state;
})();
