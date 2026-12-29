(function () {
  window.ChuyenCuoi = window.ChuyenCuoi || {};

  const ROLES = [
    { id: "office", label: "Nhân viên", coat: "#3b4754", accent: "#c5cfd6", hair: "#1a1816", prop: "briefcase", height: 1.0 },
    { id: "worker", label: "Kỹ sư", coat: "#6e552d", accent: "#e2a22a", hair: "#211c17", prop: "helmet", height: 1.03 },
    { id: "student", label: "Học sinh", coat: "#28364a", accent: "#cfd8e2", hair: "#141418", prop: "backpack", height: 0.91 },
    { id: "nurse", label: "Y tá", coat: "#a6b3b8", accent: "#b84444", hair: "#251a18", prop: "clipboard", height: 0.95 },
    { id: "guard", label: "Bảo vệ", coat: "#263340", accent: "#7ea1c4", hair: "#1c1c1e", prop: "cap", height: 1.06 },
    { id: "elder", label: "Người già", coat: "#4e463e", accent: "#9e907e", hair: "#9ba0a6", prop: "umbrella", height: 0.89 },
  ];

  const SKIN_TONES = ["#d8baa2", "#cfb097", "#e0c4ad", "#c5a48a"];

  const ANOMALY_TYPES = [
    "broken_neck",     // Bent/twitching head tilt
    "shadow_wrong",    // Missing, horned, or reversed cast shadow
    "spiral_eyes",     // Unblinking hollow/spiral eyes & too-wide grin
    "split_jaw",       // Trembles/bulges, splits jaw when door opens!
    "cold_doppel",     // Zero breath vapor on cold floors + wrong floor
    "lurker_ceiling",  // Crawling figure perched above door frame
    "door_banger",     // Violently bangs door, wrong knock count, tries forcing open
    "stare_mimic",     // Snaps hostile if illuminated by high-beam flashlight
    "warm_stealer",    // Fools Thermal Scan (warm!), wrong floor/glitched intercom + extra shadow finger/limb
  ];

  const HUMAN_LINES = [
    (f) => `Làm ơn mở cửa... Tôi đang chờ ở tầng ${f}.`,
    (f) => `Khoang này còn chỗ không? Tôi vừa chạy từ hành lang tầng ${f}.`,
    (f) => `Lạnh quá... Cứu tôi lên với, tôi là người trực tầng ${f}.`,
    (f) => `Xin đừng bỏ tôi lại tầng ${f}! Có thứ gì đó trong bóng tối.`,
    (f) => `Tôi gõ đúng ba tiếng rồi đó... Cho tôi vào từ tầng ${f} nhé.`,
  ];

  const CHASED_LINES = [
    (f) => `MỞ MAU!! NÓ ĐANG ĐUỔI TÔI Ở TẦNG ${f}!!`,
    (f) => `CỨU VỚI! CHO TÔI QUA VẠCH RỒI ĐÓNG CỬA NGAY!!`,
  ];

  const ANOMALY_LINES = {
    wrong_floor: (fakeF) => `Tôi ở tầng ${fakeF}. Mở cửa cho tôi... nhanh lên.`,
    glitched: (f) => `T-tôi là ng... người thật ở tầng ${f}... m-mở đi...`,
    too_calm: (f) => `Tôi không đau. Không lạnh. Đứng rất yên tại tầng ${f}. Mở đi.`,
    crying: () => `[TIẾNG KHÓC TRẺ CON RÈ RÈ...] ...mở cửa... nhìn lên trần đi...`,
    banger: () => `MỞ RA! MỞ RA! MỞ RA! MỞ RA!`,
    repeat: (f) => `Mở cửa tầng ${f} tầng ${f} tầng ${f}. Không nhìn bóng tôi.`,
    reverse: () => `...iờưgn àl iôt... aửc ởm...`,
  };

  function pick(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function randRange(min, max) {
    return min + Math.random() * (max - min);
  }

  function pickWrongFloor(realFloor) {
    const offsets = [-7, -4, -3, -2, 2, 3, 5, 8];
    let f = realFloor + pick(offsets);
    if (f < 1) f = realFloor + 3;
    if (f > 40) f = realFloor - 3;
    if (f === realFloor) f = realFloor + 2;
    return f;
  }

  function generateEntity(options) {
    const {
      floor,
      zone,
      isRedAlert,
      diff,
      progress, // 0..1
      forceKind, // optional: "human" | "chased_human" | "anomaly"
    } = options;

    const anomalyChance = diff.anomalyRatioBase + (diff.anomalyRatioMax - diff.anomalyRatioBase) * progress;
    let kind = forceKind;
    if (!kind) {
      const r = Math.random();
      if (r < anomalyChance) {
        kind = "anomaly";
      } else if (Math.random() < diff.chaseChance * (0.65 + progress * 0.55)) {
        kind = "chased_human";
      } else {
        kind = "human";
      }
    }

    const role = pick(ROLES);
    const skin = pick(SKIN_TONES);

    const entity = {
      id: Math.random().toString(36).slice(2, 9),
      kind, // "human" | "chased_human" | "anomaly"
      isHuman: kind === "human" || kind === "chased_human",
      anomalyType: null,
      role,
      skin,
      scale: role.height * randRange(0.96, 1.04),
      depth: kind === "chased_human" ? 0.08 : randRange(0.18, 0.34), // 0 = far, 1 = doorway threshold
      targetDepth: 0.78,
      walkSpeed: randRange(0.24, 0.34),
      swayPhase: Math.random() * Math.PI * 2,
      blinkTimer: randRange(1.2, 3.8),
      blinkAmount: 0,
      hasBreath: true,
      breathTimer: randRange(0.2, 1.2),
      breathPhase: 0,
      shadowMode: "normal", // "normal" | "missing" | "horned" | "inverted" | "extra_arms"
      neckTilt: 0, // radians
      neckTwitch: false,
      eyeMode: "normal", // "normal" | "spiral" | "hollow" | "pinprick"
      jawMode: "normal", // "normal" | "wide" | "split_on_open"
      jawOpenAmount: 0,
      thermal: "warm", // "warm" | "cold" | "flicker" | "void"
      knocks: 3,
      knockStyle: "steady", // "steady" | "double" | "four" | "erratic" | "violent"
      knockLabel: "CỐC · CỐC · CỐC (3 nhịp đều)",
      knockCounted: false,
      intercomLine: "",
      intercomGlitched: false,
      hasCryingAudio: false,
      revealed: false,
      aggravated: false,
      beamExposure: 0,
      lurkerDrop: 0, // for ceiling lurker
      bangerForceTimer: 0,
      bangerMaxForce: diff.bangerForceTime,
      // Chase state
      hasChaser: kind === "chased_human",
      chaserDepth: -0.28,
      chaserDelay: randRange(0.24, 0.42),
      chaserWindow: randRange(diff.chaseWindowMin, diff.chaseWindowMax),
      chaserSpeed: randRange(0.62, 0.78) * (diff.id === "nightmare" ? 1.18 : diff.id === "hard" ? 1.04 : 0.88),
      chaserLungeTimer: 0,
      // Outcome tracking
      boarded: false,
      leftBehind: false,
      repelled: false,
      breachTriggered: false,
      resolved: false,
      approachTimer: 0,
      doorOpenReactionDone: false,
      nameTag: role.label,
      tellSummary: "",
    };

    if (kind === "human") {
      entity.hasBreath = zone.cold;
      entity.intercomLine = pick(HUMAN_LINES)(floor);
      entity.tellSummary = "Người thật";
      // Subtle safe variation (not an anomaly!)
      entity.neckTilt = randRange(-0.04, 0.04);
      return entity;
    }

    if (kind === "chased_human") {
      entity.hasBreath = zone.cold;
      entity.walkSpeed = randRange(0.46, 0.56);
      entity.targetDepth = 0.86;
      entity.intercomLine = pick(CHASED_LINES)(floor);
      entity.knocks = 3;
      entity.knockLabel = "ĐẬP GẤP: 2 tiếng chân chạy trốn!";
      entity.knockStyle = "steady";
      entity.tellSummary = "Người chạy trốn + Kẻ đuổi phía sau";
      return entity;
    }

    // Build anomaly pool scaled by floor progress & zone
    const pool = ["broken_neck", "shadow_wrong", "spiral_eyes", "split_jaw", "door_banger"];
    if (zone.cold) pool.push("cold_doppel", "cold_doppel");
    if (progress > 0.14) pool.push("lurker_ceiling", "stare_mimic");
    if (progress >= diff.warmMimicStartRatio) pool.push("warm_stealer", "warm_stealer");

    const type = pick(pool);
    entity.anomalyType = type;
    entity.thermal = Math.random() < 0.82 ? "cold" : "flicker";

    switch (type) {
      case "broken_neck":
        entity.neckTilt = (Math.random() < 0.5 ? -1 : 1) * randRange(0.42, 0.68);
        entity.neckTwitch = true;
        entity.blinkTimer = 999; // unblinking
        entity.shadowMode = Math.random() < 0.35 ? "inverted" : "normal";
        entity.knocks = Math.random() < 0.5 ? 2 : 4;
        entity.knockStyle = entity.knocks === 2 ? "double" : "four";
        entity.knockLabel = entity.knocks === 2 ? "CỐC · CỐC (2 nhịp!)" : "CỐC · CỐC · CỐC · CỐC (4 nhịp!)";
        entity.intercomLine = Math.random() < 0.6
          ? ANOMALY_LINES.wrong_floor(pickWrongFloor(floor))
          : ANOMALY_LINES.glitched(floor);
        entity.intercomGlitched = true;
        entity.tellSummary = "Cổ gãy nghiêng, sai tiếng gõ";
        break;

      case "shadow_wrong":
        entity.shadowMode = pick(["missing", "horned", "inverted", "extra_arms"]);
        entity.hasBreath = zone.cold ? Math.random() < 0.5 : true;
        entity.knocks = Math.random() < 0.55 ? 3 : 4;
        entity.knockStyle = entity.knocks === 4 ? "four" : "erratic";
        entity.knockLabel = entity.knocks === 4
          ? "CỐC · CỐC · CỐC · CỐC (4 nhịp!)"
          : "CỐC... CỐC — CỐC (lệch nhịp lạ!)";
        entity.intercomLine = Math.random() < 0.5
          ? ANOMALY_LINES.repeat(floor)
          : HUMAN_LINES[0](floor); // sneaky! relies on shadow + rhythm
        entity.intercomGlitched = entity.intercomLine !== HUMAN_LINES[0](floor);
        entity.tellSummary = entity.shadowMode === "missing"
          ? "Không có bóng dưới sàn"
          : entity.shadowMode === "horned"
          ? "Bóng đổ mọc sừng"
          : entity.shadowMode === "extra_arms"
          ? "Bóng đổ mọc nhiều tay"
          : "Bóng đổ ngược hướng đèn";
        break;

      case "spiral_eyes":
        entity.eyeMode = pick(["spiral", "hollow", "pinprick"]);
        entity.jawMode = "wide";
        entity.blinkTimer = 999;
        entity.intercomLine = isRedAlert
          ? ANOMALY_LINES.too_calm(floor)
          : Math.random() < 0.5
          ? ANOMALY_LINES.glitched(floor)
          : ANOMALY_LINES.too_calm(floor);
        entity.intercomGlitched = true;
        entity.knocks = 2;
        entity.knockStyle = "double";
        entity.knockLabel = "CỐC · CỐC (2 nhịp ngắn)";
        entity.tellSummary = "Mắt xoáy/rỗng không chớp, miệng kéo rộng";
        break;

      case "split_jaw":
        entity.jawMode = "split_on_open";
        entity.shadowMode = Math.random() < 0.5 ? "extra_arms" : "normal";
        entity.neckTwitch = true;
        entity.knocks = pick([2, 4]);
        entity.knockStyle = entity.knocks === 2 ? "double" : "four";
        entity.knockLabel = entity.knocks === 2
          ? "CỐC · CỐC ... [lạch cạch hàm]"
          : "CỐC · CỐC · CỐC · CỐC (4 nhịp!)";
        entity.intercomLine = Math.random() < 0.65
          ? ANOMALY_LINES.glitched(floor)
          : ANOMALY_LINES.wrong_floor(pickWrongFloor(floor));
        entity.intercomGlitched = true;
        entity.tellSummary = "Hàm nứt đổi dạng khi mở cửa";
        break;

      case "cold_doppel":
        entity.hasBreath = false; // KEY visual clue on cold floors!
        entity.thermal = "void";
        entity.blinkTimer = 999;
        entity.intercomLine = Math.random() < 0.7
          ? ANOMALY_LINES.wrong_floor(pickWrongFloor(floor))
          : ANOMALY_LINES.too_calm(floor);
        entity.intercomGlitched = entity.intercomLine.includes("không đau");
        entity.knocks = 3; // sneaky knock count!
        entity.knockStyle = "erratic";
        entity.knockLabel = "CỐC ... CỐC · CỐC (im lặng bất thường)";
        entity.tellSummary = "Không có hơi thở trắng trong trạm lạnh";
        break;

      case "lurker_ceiling":
        entity.depth = 0.72;
        entity.targetDepth = 0.78;
        entity.lurkerDrop = 0.08;
        entity.thermal = "cold";
        entity.shadowMode = "missing";
        entity.eyeMode = "pinprick";
        entity.knocks = 4;
        entity.knockStyle = "erratic";
        entity.knockLabel = "[TIẾNG CÀO TRÊN KHUNG CỬA TRÊN]";
        entity.intercomLine = ANOMALY_LINES.crying();
        entity.hasCryingAudio = true;
        entity.intercomGlitched = true;
        entity.tellSummary = "Kẻ bám trần cửa";
        break;

      case "door_banger":
        entity.depth = 0.86;
        entity.targetDepth = 0.86;
        entity.eyeMode = "hollow";
        entity.knocks = 4;
        entity.knockStyle = "violent";
        entity.knockLabel = "RẦM! RẦM! RẦM! RẦM! (Phải Khóa Từ [X]!)";
        entity.intercomLine = ANOMALY_LINES.banger();
        entity.intercomGlitched = true;
        entity.tellSummary = "Kẻ đập cửa cưỡng bức";
        break;

      case "stare_mimic":
        entity.eyeMode = "normal"; // looks human until illuminated by high beam!
        entity.shadowMode = Math.random() < 0.65 ? "horned" : "inverted";
        entity.hasBreath = zone.cold ? false : true;
        entity.knocks = 3;
        entity.knockStyle = "erratic";
        entity.knockLabel = "CỐC · CỐC... [thở khò khè] ...CỐC";
        entity.intercomLine = Math.random() < 0.6
          ? ANOMALY_LINES.wrong_floor(pickWrongFloor(floor))
          : ANOMALY_LINES.reverse();
        entity.intercomGlitched = entity.intercomLine.includes("...");
        entity.tellSummary = "Kẻ nhạy sáng (bóng sai + không thích đèn mạnh)";
        break;

      case "warm_stealer":
        // Traps players who lazily rely only on Thermal Scan!
        entity.thermal = "warm";
        entity.hasBreath = zone.cold;
        entity.shadowMode = Math.random() < 0.7 ? "extra_arms" : "horned";
        entity.blinkTimer = 999;
        entity.knocks = pick([2, 4]);
        entity.knockStyle = entity.knocks === 2 ? "double" : "four";
        entity.knockLabel = entity.knocks === 2
          ? "CỐC · CỐC (2 nhịp — thân ấm giả!)"
          : "CỐC · CỐC · CỐC · CỐC (4 nhịp — thân ấm giả!)";
        entity.intercomLine = Math.random() < 0.75
          ? ANOMALY_LINES.wrong_floor(pickWrongFloor(floor))
          : ANOMALY_LINES.repeat(floor);
        entity.intercomGlitched = entity.intercomLine.includes("tầng " + floor);
        entity.tellSummary = "Kẻ giả nhiệt (lừa quét nhiệt, sai tầng & bóng)";
        break;
    }

    // Extra Red-Alert Station trick: subtle crying radio override
    if (isRedAlert && !entity.hasCryingAudio && Math.random() < 0.35) {
      entity.hasCryingAudio = true;
      entity.intercomLine = ANOMALY_LINES.crying();
      entity.intercomGlitched = true;
    }

    return entity;
  }

  window.ChuyenCuoi.entities = {
    ROLES,
    generateEntity,
    pick,
    randRange,
  };
})();
