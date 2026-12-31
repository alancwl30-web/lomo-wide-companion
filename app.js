"use strict";
const $ = (id) => document.getElementById(id);
const video = document.querySelector("video"),
  demo = landscape();
const W = 594,
  H = 372,
  buffer = () =>
    Object.assign(document.createElement("canvas"), { width: W, height: H });
const raw = buffer().getContext("2d", { willReadFrequently: true });
$("screen").width = W;
$("screen").height = H;
const screenCtx = $("screen").getContext("2d"),
  hist = $("hist").getContext("2d");
const previews = [...document.querySelectorAll("#strip canvas")].map((c) => {
  c.width = W;
  c.height = H;
  return c.getContext("2d");
});
let en = false,
  lens = 0,
  d = 1.5,
  ring = 1,
  ev = 0,
  flash = false,
  x = 0.5,
  y = 0.5,
  phone = 26;
let scene = demo,
  stream = null,
  cancelFrame = null,
  request = 0,
  notice = "",
  advice,
  dirty = true;
const tr = (s) => s.split("|")[+en] || s.split("|")[0];
const set = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value;
};
let mode = "auto", known = false, polling = -Infinity, samples = [];
let groundValue = null, aimTimer, aimToken = 0;
function focusEstimate(settings) {
  const value = settings.focusDistance;
  return settings.focusMode === "continuous" && Number.isFinite(value) &&
    value >= 0.1 && value <= 999 ? value : null;
}
function syncDistance(now) {
  if (mode === "auto" && scene === video && now - polling > 350) {
    polling = now;
    const value = focusEstimate(stream?.getVideoTracks()[0]?.getSettings?.() || {});
    if (value === null) {
      samples = [];
      if (known) dirty = true;
      known = false;
    } else {
      samples.push(value);
      if (samples.length > 3) samples.shift();
      if (samples.length === 3) {
        const sorted = [...samples].sort((a,b) => a-b);
        const next = Math.round(sorted[1] * 10) / 10;
        if (sorted[2] - sorted[0] > sorted[1] * 0.25) {
          if (known) dirty = true;
          known = false;
        } else if (!known || Math.abs(d-next) > Math.max(0.06, 0.04*d)) {
          known = true;
          d = next;
          dirty = true;
        }
      }
    }
  }
  // Unknown depth: a reference plane for the chosen ring, never a measurement.
  if (!known) d = (lens ? [0.3, 0.75, 5] : [0.6, 1.5, 5])[ring];
  set("distanceState", known
    ? (mode === "manual" ? tr("手動 |Manual ") : mode === "ground"
      ? tr("已鎖定水平距離約 |Locked horizontal distance ≈ ")
      : tr("手機對焦平面約 |Phone focus plane ≈ ")) + d + " m"
    : tr("未有距離讀數 · 只按對焦環示意，未能判斷失焦。|No distance reading · Ring preview only. Focus cannot be verified."));
}
function clearDistance() {
  mode = "auto";
  known = false;
  samples = [];
  polling = -Infinity;
  endAim();
  set("groundStatus", "");
}
function groundDistance(beta, gamma, height) {
  if (![beta, gamma, height].every(Number.isFinite) || height < 10 || height > 300) return null;
  const down = Math.cos(beta * Math.PI / 180) * Math.cos(gamma * Math.PI / 180);
  if (down < 0.16 || down > 0.998) return null;
  return Math.round(height / 10 * Math.sqrt(1 - down * down) / down) / 10;
}
function orient(e) {
  groundValue = groundDistance(e.beta, e.gamma, $("height").valueAsNumber);
  if (groundValue < 0.1) groundValue = null;
  $("lock").disabled = groundValue === null;
  set("lock", groundValue === null ? tr("請調整角度|Adjust tilt") :
    tr("鎖定約 |Lock ≈ ") + groundValue + " m");
}
function endAim() {
  aimToken++;
  clearTimeout(aimTimer);
  window.removeEventListener("deviceorientation", orient);
  $("finder").classList.remove("aiming");
  $("aim").hidden = true;
  $("shoot").hidden = false;
  groundValue = null;
}
$("autoD").onclick = () => { clearDistance(); refresh(); };
$("cancelAim").onclick = endAim;
$("ground").onclick = async () => {
  if (scene !== video || stream.getVideoTracks()[0].getSettings().facingMode === "user")
    return set("groundStatus", tr("請先開啟後鏡。|Start the rear camera first."));
  if (!$("height").checkValidity() || !$("height").value)
    return set("groundStatus", tr("高度請填 10–300 cm。|Enter 10–300 cm."));
  const id = ++aimToken;
  try {
    const sensor = window.DeviceOrientationEvent;
    if (!sensor || (sensor.requestPermission && await sensor.requestPermission() !== "granted"))
      throw Error();
    if (id !== aimToken) return;
    set("groundStatus", "");
    $("aim").hidden = false;
    $("shoot").hidden = true;
    $("finder").classList.add("aiming");
    orient({});
    window.addEventListener("deviceorientation", orient);
    $("finder").scrollIntoView({block:"start"});
    aimTimer = setTimeout(() => {
      if (groundValue === null) {
        endAim();
        set("groundStatus", tr("未收到有效角度，請向下瞄準再試。|No usable angle. Tilt down and retry."));
        $("groundStatus").scrollIntoView({block:"center"});
      }
    }, 15000);
  } catch {
    endAim();
    set("groundStatus", tr("未能取得方向感應器權限。|Orientation sensor unavailable or denied."));
  }
};
$("lock").onclick = () => {
  if (groundValue === null) return;
  d = groundValue;
  known = true;
  mode = "ground";
  endAim();
  $("distanceOptions").open = false;
  refresh();
};
let program = 0, shot, meterAt = -Infinity, metered = null, settings = {};
let exposureKey = "", factors, otherShot, otherFactors;
// Subjective low-light response for Auto, separate from the shutter calculation.
// Only attenuate ambient illumination. Fixed and Bulb already use absolute times.
let lowStops = 0;
function beamTable(s,bias) {
  const ambient = s.ambient * 2 ** -lowStops;
  // Subtle cool fill in linear light. Ambient color remains unchanged.
  const tint = [0.96,1,1.09];
  const table = Float32Array.from({length:768}, (_, i) =>
    Math.pow((ambient + s.fill * (i % 256) / 255 * tint[i >> 8]) * 2 ** bias, 1/2.2));
  table.fade = Float32Array.from({length:256}, (_, i) =>
    Math.min(1,lowStops/1.5) * ambient / (ambient + s.fill*i/255));
  return table;
}
function printInput(value, gray, table, index) {
  const fade = table.fade[index & 255];
  const shadow = Math.max(0,1-gray/160);
  return (value + (gray-value)*0.24*fade) * (1-0.24*shadow*fade) * table[index];
}
const modeName = () => ["Auto", "1/30", "Bulb"][program];
const shutterLabel = t => t >= 1 ? +t.toFixed(2) + " s" : "1/" + Math.round(1/t) + " s";
function readNumber(id, fallback) {
  const el = $(id);
  return Number.isFinite(el.valueAsNumber) ? Math.max(+el.min, Math.min(+el.max, el.valueAsNumber)) : fallback;
}
try {
  const saved = Number(localStorage.getItem("wide.previewBias"));
  if (Number.isFinite(saved) && Math.abs(saved) <= 2) $("offset").value = saved;
} catch {}
function saveBias() {
  try { localStorage.setItem("wide.previewBias", $("offset").value); } catch {}
  refresh();
}
$("zero").onclick = () => { $("offset").value = 0; saveBias(); };
$("offset").oninput = saveBias;
$("legacy").onchange = $("light").onchange = $("support").onchange = refresh;
for (const id of ["seconds","ev100"]) $(id).onchange = () => {
  $(id).value = readNumber(id, id === "seconds" ? 1 : 6);
  refresh();
};
function updateExposure(now) {
  const live = scene === video;
  if (!live || dirty || now - meterAt > 600) {
    meterAt = now;
    settings = live ? stream?.getVideoTracks()[0]?.getSettings?.() || {} : {};
    const measured = cameraEV(settings, phone);
    metered = measured === null ? null : Math.round(measured*4)/4;
  }
  const source = $("light").value;
  const automatic = source === "auto";
  const level = automatic ? metered ?? 6 : source === "custom" ? readNumber("ev100",6) : Number(source);
  const seconds = readNumber("seconds",1);
  const bias = +$("offset").value;
  lowStops = program === 0 && !$("legacy").checked ?
    Math.max(0, Math.min(2.25, (8-level)*0.5)) : 0;
  set("lowNote", $("legacy").checked ? tr("V8 對照中，已關閉低光修正。|V8 comparison. Low-light adjustment off.") :
    tr("Auto 低光模擬 · 環境光減 |Auto low-light simulation · Ambient reduction ") +
    lowStops.toFixed(2) + tr(" 級。按使用經驗估算，未經實體相紙校準。| stops. Illustrative, not calibrated to a print."));
  const key = [level,program,seconds,bias,flash,d,ev,lowStops].join("/");
  if (key !== exposureKey) {
    exposureKey = key;
    const shots = [-1,0,1].map(v => filmExposure(level,program,v,seconds,flash,d));
    shot = shots[ev+1];
    factors = shots.map(s => beamTable(s,bias));
    otherShot = filmExposure(level,program,ev,seconds,!flash,d);
    otherFactors = beamTable(otherShot,bias);
    dirty = true;
  }
  const rangeText = known ? tr("估距約 |Estimated ") + d + " m" :
    tr("按對焦檔假設 |Assuming ") + d + " m";
  set("flashHint", rangeText + " · " + (d < 0.9 ?
    tr("近距離容易過曝。|Close subject may clip.") : d > 3 ?
    tr("主體較遠，補光有限。|Distant subject. Limited fill.") :
    tr("點主畫面指定補光位置。|Tap the main view to place the subject.")) +
    tr(" 僅模擬，無深度偵測。| Simulation only. No depth map."));
  const origin = !automatic ? tr("手動估算|Preset") + " · " + ($("light").selectedOptions?.[0]?.textContent || "").split(" · ")[0] :
    metered !== null ? tr("手機參數推算 · 請核對鏡頭|Camera estimate · Verify lens") :
    tr("未能測光 · 暫用一般室內，單一燈膽請揀「單燈室內」|No meter · Indoor assumed. Choose Single lamp if applicable.");
  set("origin", ($("legacy").checked ? "V8 · " : "") + origin + (flash && !known ? tr(" · 補光按對焦檔估算| · Flash based on ring") : ""));
  set("diagnostics", (live ? phone + " mm · " : "") +
    (metered === null ? tr("未有可用 ISO、曝光時間或鏡頭資料。|Missing supported ISO, shutter or optics.") :
      "ISO " + settings.iso + " · " + shutterLabel(settings.exposureTime/10000)) +
    tr(" 光圈切換、補光量及手震屬模擬。| Aperture choice, flash and shake are approximate."));
  set("bias", " " + bias + " EV");
  set("risk", shot.stops > 1.05 ? tr("容易過曝，請減少入光或移到陰影處。|Overexposure risk. Reduce light or move into shade.") :
    shot.stops < -1.05 ? (flash ? tr("閃燈只照亮近處，背景可能偏暗。|Flash lights nearby subjects. Background may be dark.") :
      tr("光線不足，試開閃燈或延長曝光。|Low light. Try flash or a longer exposure.")) :
    shot.time > 1/30 && !$("support").checked ? tr("慢快門，手持容易矇。建議固定相機。|Slow shutter. Keep the camera steady.") :
      program === 0 ? tr("Auto 會補償光暗，預覽亮度可能相近。|Auto compensates for changing light.") :
      tr("請留意主體及背景光暗。|Check subject and background brightness."));
  set("delta", tr("環境光曝光差 |Ambient exposure ") + (shot.stops > 0 ? "+" : "") + shot.stops.toFixed(1) +
    tr(" EV，未計補光。| EV before flash."));
  set("exposureText", tr("推算 · |Estimated · ") + "EV100 " + level + " · f/" + shot.aperture + " · " +
    shutterLabel(shot.time) + " · ISO 800");
}
const groups = {
  modes: i => { program = i; ev = 0; },
  lenses: (i) => {
    lens = i;
  
    center();
  },
  strip: (i) => (ev = i - 1),
  ring: (i) => (ring = i),
  pair: (i) => (flash = !!i),
  flash: (i) => (flash = !!i),
};
function center() {
  x = y = 0.5;
}
for (const [id, fn] of Object.entries(groups)) {
  Array.from($(id).children).forEach(
    (b, i) =>
      (b.onclick = () => {
        fn(i);
        refresh();
      }),
  );
}
function refresh() {
  for (const [id, index] of Object.entries({
    modes: program,
    lenses: lens,
    ring,
    strip: ev + 1,
    pair: +flash,
    flash: +flash,
  }))
    Array.from($(id).children).forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === index)),
    );
  $("bulbLine").hidden = program !== 2;
  $("manualLight").hidden = $("light").value !== "custom";
  $("compare").hidden = program !== 0;
  $("guides").hidden = !$("safe").checked;
  $("guides").style.inset = "19% 20%";
  $("target").style.left = x * 100 + "%";
  $("target").style.top = y * 100 + "%";
  $("camera").lastChild.textContent = stream
    ? tr("停止取景|Stop camera")
    : tr("開啟相機|Start camera");
  set("message", tr(notice));
  set(
    "source",
    scene === demo
      ? tr("示範|DEMO")
      : scene === video
        ? tr("即時 · v9|LIVE · v9")
        : tr("相片|PHOTO"),
  );
  set(
    "reading",
    (program ? modeName() : ["−1", "0", "+1"][ev + 1] + " EV") + "  " + (flash ? "⚡ ON" : "⚡ OFF"),
  );
  dirty = true;
  draw();
}
function language() {
  document.documentElement.lang = en ? "en" : "zh-HK";
  set("language", en ? "繁中" : "EN");
  document
    .querySelectorAll("[data-t]")
    .forEach((el) => (el.textContent = tr(el.dataset.t)));
  $("import").ariaLabel = tr("選擇相片|Choose photo");
  $("setup").ariaLabel = tr("取景設定|Viewfinder settings");
  $("device").options[0].text = tr("自動選擇後鏡|Prefer rear camera");
  const notes = [
    "閃燈比較用同一畫格模擬。Auto 開閃燈時會按假設距離縮短部分慢快門，實機程式可能不同。無法重現真實陰影及反光，亦不會啟動手機閃燈。|Flash comparison uses one frame. Auto may shorten a slow shutter based on assumed distance. Actual camera behavior, shadows and reflections may differ. The phone flash stays off.",
    "選鏡頭及拍攝模式，核對環境光。只有 Auto 可以比較三檔曝光。套用曝光不會改對焦環。手機對焦平面未必係主體距離。地面估距只計平地水平距離，移動後要重新估距。套用只改預覽，請自行調校機身。開機預設閃燈開啟。|Choose a lens and mode, then check lighting. Only Auto compares exposure compensation. Exposure suggestions leave the ring unchanged. Phone focus may miss the subject. Ground estimates are horizontal only. Measure again after moving. Set the camera by hand. Flash defaults to ON at power-up.",
    "取景已套用菲林效果。按「輔助線」顯示白框、主體標記及直方圖。即時預覽會穩定光暗，直方圖及警示採用穩定及菲林調色前嘅模擬畫面。建議根據原畫面光暗及主體反差，手機自動曝光及 HDR 會影響判斷。|Film is applied live. Tap Guides for framing, subject and histogram. Live preview brightness is stabilized. The histogram and warnings use the simulation before smoothing and film color. Advice uses source brightness and subject contrast, affected by phone auto-exposure and HDR.",
    "白框係人像建議區。模糊假設主體在圓圈附近、背景在遠處，並無深度偵測。暗角、變形、補光及範圍皆為示意。|Keep faces inside the guides. Blur assumes a subject near the circle and distant surroundings. No depth sensing. Vignette, distortion and flash coverage are illustrative.",
    "超廣角請換專用取景器。約 0.3 m 用最近刻度（英文手冊 0.6 m，繁中版 0.5 m），一般用 ∞。中間距離未校準。|Use the accessory finder for Ultra Wide. At 0.3 m use the closest mark (English manual 0.6 m, Traditional Chinese 0.5 m). Normally use infinity. Intermediate distances are uncalibrated.",
    "Safari 分享 → 加入主畫面 → 以網頁 App 開啟。相片留在本機，停止取景會回到示範。|Safari → Share → Add to Home Screen → Open as Web App. Photos stay local. Stopping the camera restores the demo.",
  ];
  $("notes").replaceChildren(
    ...notes.map((s) =>
      Object.assign(document.createElement("p"), { textContent: tr(s) }),
    ),
  );
  refresh();
}
$("language").onclick = () => {
  en = !en;
  language();
};
for (const b of ["info", "setup"])
  $(b).onclick = () => {
    $("prefs").hidden = b === "info";
    $("help").hidden = b !== "info";
    $("panel").showModal();
  };
$("finder").onclick = (e) => {
  if ($("finder").classList.contains("clean")) $("overlay").click();
  const r = $("finder").getBoundingClientRect();
  x = (e.clientX - r.left) / r.width;
  y = (e.clientY - r.top) / r.height;
  refresh();
};
$("meters").oninput = () => {
  const v = $("meters").valueAsNumber;
  if (v >= 0.1 && v <= 999) {
    known = true;
    mode = "manual";
    d = v;
    $("range").value = d * 10;
    refresh();
  }
};
$("meters").onchange = () => ($("meters").value = d);
$("range").oninput = () => {
  known = true;
  mode = "manual";
  $("meters").value = d = $("range").value / 10;
  refresh();
};
$("apply").onclick = () => {

  flash = advice.flash;
  ev = program ? 0 : advice.ev;
  refresh();
};
$("device").add(new Option("", ""));
for (const v of [12, 13, 14, 18, 21, 23, 24, 26, 28, 35, 48, 52, 77, 120])
  $("mm").add(new Option(v + " mm" + (v === 26 ? " · iPhone 16 1×" : v === 13 ? " · iPhone 16 0.5×" : ""), v));
$("mm").value = phone;
$("mm").onchange = () => {
  phone = +$("mm").value;
  center();
  refresh();
};
$("device").onchange = () => {
  const id = $("device").value;
  $("panel").close();
  start(id);
};
$("safe").onchange = $("blur").onchange = refresh;
function stop() {
  clearDistance();
  request++;
  cancelFrame?.();
  cancelFrame = null;
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  scene = demo;
  notice = "";
  center();
}
$("reset").onclick = () => {
  stop();
  $("panel").close();
  refresh();
};
$("camera").onclick = () => {
  if (stream) {
    stop();
    refresh();
  } else start("");
};
async function start(id) {
  stop();
  const token = request;
  notice = "正在開啟相機…|Opening camera…";
  refresh();
  try {
    $("shoot").disabled = true;
    const camera = await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: {
        ...(id
          ? { deviceId: { exact: id } }
          : { facingMode: { ideal: "environment" } }),
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
    });
    if (token !== request) {
      camera.getTracks().forEach((t) => t.stop());
      return;
    }
    stream = camera;
    video.srcObject = camera;
    await video.play();
    if (token !== request) return;
    scene = video;
    notice =
      "請在取景設定核對手機焦距。|Verify phone focal length in settings.";
    const track = camera.getVideoTracks()[0];
    if (track.getSettings().facingMode === "user")
      notice =
        "目前使用前鏡，請手動選後鏡。|Front camera active. Select a rear camera.";
    track.onended = () => {
      if (token === request) {
        stop();
        refresh();
      }
    };
    refresh();
    scheduleFrame(token);
    const list = await navigator.mediaDevices
      .enumerateDevices()
      .catch(() => []);
    if (token !== request) return;
    $("device").length = 1;
    for (const item of list.filter(
      (i) => i.kind === "videoinput" && i.deviceId,
    )) {
      $("device").add(
        new Option(item.label || "Camera " + $("device").length, item.deviceId),
      );
    }
    $("device").value = track.getSettings().deviceId || "";
    if ($("device").selectedIndex < 0) $("device").selectedIndex = 0;
  } catch (err) {
    if (token !== request) return;
    if (id && err.name !== "NotAllowedError") return start("");
    stop();
    notice =
      "未能開啟相機。請用 HTTPS、允許相機權限，或選用相片。|Camera unavailable. Use HTTPS, allow camera access or choose a photo.";
    refresh();
  }
}
window.addEventListener("pagehide", () => {
  stop();
  refresh();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && stream) {
    stop();
    refresh();
  }
});
$("import").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  stop();
  const token = request;
  const img = new Image(),
    url = URL.createObjectURL(file);
  try {
    img.src = url;
    await img.decode();
    if (token !== request) return;
    const scale = Math.min(1, 2000 / Math.max(img.width, img.height));
    scene = buffer();
    scene.width = Math.max(1, img.width * scale);
    scene.height = Math.max(1, img.height * scale);
    scene.getContext("2d").drawImage(img, 0, 0, scene.width, scene.height);
    notice =
      "相片模式 · 請手動核對來源焦距。|Photo mode · Check source focal length.";
  } catch {
    if (token === request) notice = "相片無法讀取|Could not read photo";
  } finally {
    URL.revokeObjectURL(url);
    refresh();
  }
};
// Precompute radial mapping, subject mask and inverse square fill on control changes.
let mapping;
function buildMap(p, o) {
  const map = new Int32Array(W * H),
    gain = new Float32Array(W * H),
    beam = new Uint8Array(W * H),
    radius = new Uint8Array(W * H);
  for (let j = 0, k = 0; j < H; j++)
    for (let i = 0; i < W; i++, k++) {
      const u = i / W,
        v = j / H,
        a = u - 0.5,
        b = v - 0.5,
        r = 2 * (a * a + b * b);
      const warp = 1 + p.edge * (r - 1);
      map[k] =
        4 *
        (Math.round(a * warp * W + W / 2) +
          W * Math.round(b * warp * H + H / 2));
      const dist = ((u - x) * 1.6) ** 2 + (v - y) ** 2;
      const mix = Math.min(1, Math.max(0, (dist - 0.025) * 5));
      radius[k] = $("blur").checked
        ? Math.round(o.blur * (1 - mix) + o.peripheral * mix)
        : 0;
      gain[k] = (1 - r * r * p.falloff) ** (1/2.2);
      beam[k] = Math.round(255 * Math.exp(-dist * 9 - r * (lens ? 2.1 : 0.8)));
    }
  return { map, gain, radius, beam };
}
const images = previews.map(() => screenCtx.createImageData(W, H));
for (const image of images)
  for (let i = 3; i < image.data.length; i += 4) image.data[i] = 255;

// Keep only one callback outstanding, including when switching cameras.
function scheduleFrame(token) {
  function next(now) {
    if (token !== request || scene !== video) return;
    scheduleFrame(token);
    if (!$("print").open && now - lastPaint >= 30) draw(now);
  }
  if (video.requestVideoFrameCallback && video.cancelVideoFrameCallback) {
    const id = video.requestVideoFrameCallback(next);
    cancelFrame = () => video.cancelVideoFrameCallback(id);
  } else {
    const id = requestAnimationFrame(next);
    cancelFrame = () => cancelAnimationFrame(id);
  }
}
// Compare the same 48 regions across frames. Correct coherent exposure
// changes only, without blending moving objects or modifying the meter.
let previousTiles = null, filteredLevel = 0, levelTime = 0;
function previewGain(src, now, reset) {
  const tiles = new Float32Array(48);
  let total = 0;
  for (let j = 0; j < 48; j++) {
    for (let i = 0; i < 64; i++) {
      const px = Math.floor(((j % 8) + ((i % 8) + 0.5) / 8) * W / 8);
      const py = Math.floor(((j >> 3) + ((i >> 3) + 0.5) / 8) * H / 6);
      const t = (py * W + px) * 4;
      tiles[j] += (src[t] * 54 + src[t + 1] * 183 + src[t + 2] * 19) / 16384;
    }
    total += tiles[j];
  }
  const level = total / 48;
  const dt = now - levelTime;
  const prior = previousTiles;
  previousTiles = tiles;
  levelTime = now;
  if (reset || !prior || dt <= 0 || dt > 400 || level < 12) {
    filteredLevel = level;
    return 1;
  }
  let priorLevel = 0;
  for (const tile of prior) priorLevel += tile / 48;
  const ratio = level / Math.max(1, priorLevel);
  let consistent = 0;
  for (let i = 0; i < tiles.length; i++)
    if (Math.abs(tiles[i] - prior[i] * ratio) < 10 + tiles[i] * 0.08)
      consistent++;
  if (consistent < 34 || ratio < 0.55 || ratio > 1.8) {
    filteredLevel = level;
    return 1;
  }
  filteredLevel += (level - filteredLevel) * (1 - Math.exp(-dt / 200));
  return Math.max(0.75, Math.min(1.33, filteredLevel / level));
}
let lastPaint = -Infinity, lastAnalysis = -Infinity;
function draw(now = performance.now()) {
  if (scene === video && (video.readyState < 2 || !video.videoWidth || !video.videoHeight)) {
    $("shoot").disabled = true;
    return;
  }
  const w = scene.videoWidth || scene.width,
    h = scene.videoHeight || scene.height;
  if (!w || !h) return;
  syncDistance(now);
  updateExposure(now);
  const p = profiles[lens],
    o = optics(lens, d, ring, scene === demo ? 21 : phone, w / h);
  set("coverage", o.limited
    ? tr("相對取景 · 手機視角不足，兩鏡按比例裁切。|Relative framing · Both views cropped to fit the phone.")
    : tr("模擬取景 · 白框只供人像構圖參考。|Estimated view · White guides are for portraits."));
  $("shoot").dataset.relative = String(o.limited);
  const scale = Math.max(W / w, H / h) * o.zoom;
  raw.drawImage(
    scene,
    (W - w * scale) / 2,
    (H - h * scale) / 2,
    w * scale,
    h * scale,
  );
  const live = scene === video;
  const resetLight = dirty;
  const compare = !live || dirty || now - pairTime >= 180;
  const analyze = compare || now - lastAnalysis >= 120;
  if (live) lastPaint = now;
  if (dirty) {
    mapping = buildMap(p, o);
    dirty = false;
  }
  const { map, gain, radius, beam } = mapping,
    src = raw.getImageData(0, 0, W, H).data;
  const correction = live ? previewGain(src, now, resetLight) : 1;
  let sum = 0,
    hi = 0,
    lo = 0,
    mid = 0,
    count = 0,
    hot = 0,
    cold = 0;
  const bins = new Uint32Array(64);
  const active = ev + 1;
  const weights = [54, 183, 19];
  const a = images[active].data;
  for (let k = 0; k < map.length; k++) {
    const pos = map[k],
      i = k * 4,
      r = radius[k],
      delta = r * 4,
      dy = delta * W;
    if (analyze) {
      const light =
        0.2126 * src[pos] + 0.7152 * src[pos + 1] + 0.0722 * src[pos + 2];
      sum += light;
      hi += light >= 245;
      lo += light <= 18;
      if (
        Math.abs((k % W) - x * W) < W * 0.12 &&
        Math.abs(Math.floor(k / W) - y * H) < H * 0.18
      ) {
        mid += light;
        count++;
      }
    }
    const smooth =
      r &&
      pos > dy + delta &&
      pos < src.length - dy - delta - 4 &&
      pos % (W * 4) >= delta &&
      pos % (W * 4) < W * 4 - delta;
    const gray = lowStops ? (src[pos]*54 + src[pos+1]*183 + src[pos+2]*19) / 256 * gain[k] : 0;
    let luminance = 0;
    for (let ch = 0; ch < 3; ch++) {
      const t = pos + ch;
      const rgb = smooth
        ? (src[t] * 2 +
            src[t - delta] +
            src[t + delta] +
            src[t + dy] +
            src[t - dy] +
            src[t + dy + delta] +
            src[t - dy - delta] +
            src[t + dy - delta] +
            src[t - dy + delta]) /
          10
        : src[t];
      const base = rgb * gain[k];
      const display = base * correction;
      const index = beam[k] + ch * 256;
      if (compare) otherInput.data[i+ch] = lowStops ? printInput(base,gray,otherFactors,index)*correction : display * otherFactors[index];
      const current = lowStops ? printInput(base,gray,factors[active],index) : base*factors[active][index];
      if (analyze) {
        luminance += Math.min(255, Math.round(current)) * weights[ch];
        for (let f = 0; f < 3; f++)
          images[f].data[i+ch] = lowStops ? printInput(base,gray,factors[f],index)*correction : display * factors[f][index];
      } else a[i+ch] = current * correction;
    }
    if (!analyze) continue;
    const L = luminance >> 8;
    bins[L >> 2]++;
    hot += L >= 245;
    cold += L <= 18;
  }
  // Never reuse a staging canvas between EVs. Each visible canvas
  // receives its own RGBA data directly, scaled by CSS for display.
  shakeFrame(a, shot.time, $("support").checked, shot.fill, x, y, W, H, liveBase.data);
  renderFilm(liveBase, look, livePhoto);
  screenCtx.putImageData(livePhoto, 0, 0);
  if (compare) {
    // Both sides come from this exact raw frame. Never reread the camera.
    pairTime = now;
    pairCtx[+flash].putImageData(livePhoto,0,0);
    shakeFrame(otherInput.data, otherShot.time, $("support").checked, otherShot.fill,
      x,y,W,H,otherBase.data);
    renderFilm(otherBase,look,otherPhoto);
    pairCtx[+!flash].putImageData(otherPhoto,0,0);
  }
  $("shoot").disabled = false;
  if (!analyze) return;
  lastAnalysis = now;
  const n = map.length;
  advice = assess(
    sum / n,
    mid / count,
    (sum - mid) / (n - count),
    hi / n,
    lo / n,
    known ? d : 1.5,
  );
  if (program) advice.ev = 0;
  if (lowStops >= 1 && (!known || (d >= 0.9 && d <= 3))) advice.flash = true;
  if ((shot.stops < -0.8 || (shot.time > 1/30 && !$("support").checked)) &&
      (!known || (d >= 0.9 && d <= 3)) && program !== 2) advice.flash = true;
  images.forEach((im, i) => {
    previews[i].putImageData(im, 0, 0);
  });
  hist.clearRect(0, 0, 256, 90);
  const max = Math.sqrt(Math.max(...bins));
  bins.forEach((b, i) => {
    hist.fillStyle = i < 5 || i > 60 ? "#ffb459" : "#ffffffda";
    hist.fillRect(i * 4, 86, 4, (-80 * Math.sqrt(b)) / max);
  });
  explain(o, hot / n, cold / n);
}
function explain(o, hot, cold) {
  const a = advice,
    w = [];
  const label = ["0.6 m", "1–2 m", "∞"][o.selected];
  set(
    "suggest",
    modeName() + (program ? "" : " · " + ["−1", "0", "+1"][a.ev + 1] + " EV") +
      " · ⚡ " +
      (a.flash ? "ON" : "OFF") +
      (known ? " · " + label : ""),
  );
  set(
    "why",
    tr(
      a.back
        ? "主體較背景暗，試補光或改變拍攝方向。|Backlit subject. Try fill flash or change angle."
        : a.bright
          ? "亮部較多，留意高光細節。|Bright scene. Watch highlight detail."
          : a.dark
            ? "暗部較多，穩定機身以免手震。|Shadow-heavy scene. Hold steady."
            : a.flash
              ? "主體偏暗，試用閃光燈補光。|Subject looks dark. Try fill flash."
              : "畫面光暗較均衡，先試 0 EV。|Balanced tones. Start at 0 EV.",
    ),
  );
  if (program) set("why", tr("曝光補償只適用於 Auto。|Exposure compensation is available in Auto only."));
  if (shot.time > 1/30 && !$("support").checked) {
    w.push(tr("慢快門 · 預覽已模擬手震，建議用腳架。|Slow shutter · Simulated shake in preview. Try a tripod."));
    if (!program) set("why", tr("自動延長曝光，手持容易矇。|Auto extends exposure. Handheld blur is likely."));
  }
  if (shot.stops < -1.05 && !flash) w.push(tr("環境光不足，可試補光或延長曝光。|Low light. Try flash or longer exposure."));
  if (shot.stops > 1.05) w.push(tr("曝光偏高，請縮短快門或減少光線。|Too bright. Reduce light or use a shorter exposure."));
  set(
    "focusNote",
    !known ? tr("自行選檔|Choose ring") : o.tooClose ? tr("超出範圍|Too close") : tr("建議 |Suggested ") + label,
  );
  if (lowStops >= 1 && !flash) set("why", tr("低光下主體可能偏暗，請比較補光效果。|Subject may look dark. Compare flash previews."));
  if (known && o.tooClose)
    w.push(
      tr("太近，請退至至少 |Step back to at least ") +
        profiles[lens].min +
        " m",
    );
  else if (known && ring !== o.selected)
    w.push(tr("有失焦風險，建議轉到 |Focus risk. Set ring to ") + label);
  if (known && d < 1)
    w.push(
      tr(
        "近拍有視差，主體四周請預留空間。|Close-range parallax. Leave room around the subject.",
      ),
    );
  if (lens)
    w.push(
      tr(
        "換上超廣角取景器，人面盡量留在中央。|Fit the wide finder. Keep faces near the center.",
      ),
    );
  if (known && lens && d > 0.4 && d < 1)
    w.push(tr("中間距離對焦未校準。|Intermediate focus is uncalibrated."));
  if (o.limited)
    w.push(
      tr(
        "要更接近實際視角，請橫置手機，選用更廣鏡頭並核對焦距。|For a closer match, rotate to landscape, select a wider phone lens and check its focal length.",
      ),
    );
  if (known && flash && d < 0.9)
    w.push(tr("近距離補光可能過曝。|Close flash may overexpose."));
  if (known && flash && d > 3)
    w.push(tr("主體較遠，閃燈可能照唔到。|Subject may be beyond flash reach."));
  if (flash && (lens || Math.abs(x - 0.5) > 0.28))
    w.push(tr("閃燈未必覆蓋畫面邊緣。|Flash may miss the edges."));
  if (hot > 0.085)
    w.push(
      tr("預覽過曝風險 · 高光 |Overexposure risk · highlights ") +
        Math.round(hot * 100) +
        "%",
    );
  if (cold > 0.18)
    w.push(
      tr("預覽曝光不足風險 · 陰影 |Underexposure risk · shadows ") +
        Math.round(cold * 100) +
        "%",
    );
  const key = w.join(" ");
  if ($("alerts").dataset.key !== key) {
    $("alerts").dataset.key = key;
    $("alerts").replaceChildren(
      ...w.map((t) =>
        Object.assign(document.createElement("div"), { textContent: t }),
      ),
    );
  }
}
// 6 pixels/mm: WIDE paper 108 x 86, exposed area 99 x 62.
// Tone curve and grain are illustrative, not a calibrated film profile.
let referenceURL;
function clearReference() {
  $("referenceImg").hidden = true;
  $("referenceImg").removeAttribute("src");
  $("referenceFile").value = "";
  if (referenceURL) URL.revokeObjectURL(referenceURL);
  referenceURL = null;
}
$("clearRef").onclick = clearReference;
$("referenceFile").onchange = () => {
  const file = $("referenceFile").files[0];
  if (!file) return;
  clearReference();
  referenceURL = URL.createObjectURL(file);
  $("referenceImg").src = referenceURL;
  $("referenceImg").hidden = false;
};
window.addEventListener("pagehide",clearReference);
let look = 0, frozen = null, prints = [];
// Keep textures fixed between frames so grain cannot sparkle or change at capture.
const liveBase = screenCtx.createImageData(W,H);
const livePhoto = screenCtx.createImageData(W,H);
let pairTime = -Infinity;
const pairCtx = ["without","withFlash"].map(id => $(id).getContext("2d"));
const otherInput = screenCtx.createImageData(W,H);
const otherBase = screenCtx.createImageData(W,H);
const otherPhoto = screenCtx.createImageData(W,H);
for (let i=3;i<otherInput.data.length;i+=4) otherInput.data[i]=255;
const grainMap = Float32Array.from({length:W*H}, () => Math.random()+Math.random()-1);
const haloBuffer = new Float32Array((W+1)*(H+1));
// Integral image of bright areas for a soft, local halo.
function filmLight(src) {
  const stride = W + 1, sum = haloBuffer;
  for (let j=0; j<H; j++) {
    let row = 0;
    for (let i=0; i<W; i++) {
      const t = (j*W+i)*4;
      row += Math.max(0, (src[t]*0.25 + src[t+1]*0.65 + src[t+2]*0.1 - 183)/72);
      sum[(j+1)*stride+i+1] = sum[j*stride+i+1] + row;
    }
  }
  return (u,v) => {
    const left=Math.max(0,u-9), right=Math.min(W,u+10);
    const top=Math.max(0,v-9), bottom=Math.min(H,v+10);
    return (sum[bottom*stride+right] - sum[top*stride+right] -
      sum[bottom*stride+left] + sum[top*stride+left]) / ((right-left)*(bottom-top));
  };
}
function instantPrint(frame, style) {
  const paper = document.createElement("canvas");
  paper.width = 648;
  paper.height = 516;
  const c = paper.getContext("2d");
  c.fillStyle = "#faf9f3";
  c.fillRect(0, 0, paper.width, paper.height);
  const photo = c.createImageData(W, H);
  renderFilm(frame, style, photo);
  c.putImageData(photo, 27, 27);
  return paper.toDataURL("image/png");
}
function renderFilm(frame, style, photo) {
  const src = frame.data, dst = photo.data;
  const light = style === 2 ? null : filmLight(src);
  const warm = style === 1;
  const shadows = warm ? [36,23,25] : [9,23,29];
  const whites = warm ? [254,234,202] : [252,246,220];
  for (let i = 0; i < src.length; i += 4) {
    const lum = (src[i] * 54 + src[i+1] * 183 + src[i+2] * 19) / 256;
    if (light) {
      const u = (i/4)%W, v = Math.floor(i/4/W);
      const r = ((u/W-0.5)**2+(v/H-0.5)**2)*2;
      const shade = 1 - (warm ? 0.16 : 0.32)*r*r;
      const glow = light(u,v)*(1-lum/255);
      const grain = grainMap[i >> 2]*(warm ? 14 : 11);
      for (let ch=0;ch<3;ch++) {
        const color = (lum+(src[i+ch]-lum)*(warm ? 0.87 : 1.24))*shade;
        const z = Math.min(1, Math.max(0, color/255));
        const curve = z + (warm ? 0.52 : 0.94)*z*(1-z)*(2*z-1);
        dst[i+ch] = shadows[ch]+(whites[ch]-shadows[ch])*curve +
          glow*(ch===0 ? 64 : ch===1 ? 40 : 24)+grain;
      }
      dst[i+3]=255;
      continue;
    }
    const grain = grainMap[i >> 2] * 6;
    for (let ch = 0; ch < 3; ch++) {
      const v = (lum + (src[i+ch] - lum) * 0.92) / 255;
      const tone = v + 0.32 * v * (1 - v) * (2 * v - 1);
      const tint = ch === 0 ? 6 * v : ch === 1 ? 2 : 5 - 9 * v;
      dst[i+ch] = 10 + 232 * tone + tint + grain;
    }
    dst[i+3] = 255;
  }
}
function indicateLook() {
  for (const id of ["liveLooks", "looks"])
    Array.from($(id).children).forEach((b,i) =>
      b.setAttribute("aria-pressed", String(i === look)));
}
$("overlay").onclick = () => {
  const clean = $("finder").classList.toggle("clean");
  $("overlay").setAttribute("aria-pressed", String(!clean));
};
Array.from($("liveLooks").children).forEach((button, i) => {
  button.onclick = () => {
    look = i;
    indicateLook();
    refresh();
  };
});
indicateLook();
function develop(index) {
  if (!frozen) return;
  look = index;
  indicateLook();
  const url = prints[look] ||= instantPrint(frozen, look);
  $("result").src = url;
  $("savePrint").href = url;
  $("savePrint").download = "Lomo-Wide-" + ["Rich","Warm","Classic"][look] + "-" + Date.now() + ".png";
}
Array.from($("looks").children).forEach((b,i) => b.onclick = () => develop(i));
$("shoot").onclick = () => {
  frozen = { data: liveBase.data.slice() };
  prints = [];
  develop(look);
  set("recipe", profiles[lens].mm + " mm · " + $("reading").textContent +
    (program === 2 ? " · " + shutterLabel(shot.time) : "") +
    tr(" · 對焦環 | · Ring ") + ["0.6 m","1–2 m","∞"][ring] +
    (known ? " · ≈ " + d + " m" : tr(" · 未測距| · Unmeasured")));
  set("printNote", ($("shoot").dataset.relative === "true"
    ? tr("相對取景。|Relative framing. ") : "") +
    tr("色調、顆粒同補光只係模擬。可長按圖片儲存。|Simulated color, grain and flash. Touch and hold to save."));
  $("print").showModal();
};
$("again").onclick = () => $("print").close();
$("print").onclose = () => {
  frozen = null;
  prints = [];
  refresh();
  $("result").removeAttribute("src");
  $("savePrint").removeAttribute("href");
};
language();
if ("serviceWorker" in navigator && location.protocol !== "file:")
  navigator.serviceWorker.register("./sw.js").catch(() => {
    notice = "離線儲存未啟用|Offline cache unavailable";
    set("message", tr(notice));
  });
