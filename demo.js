// Original procedural landscape, with deterministic texture for repeatable tests.
function landscape() {
  const scene = document.createElement("canvas");
  scene.width = 1584;
  scene.height = 992;
  const c = scene.getContext("2d");
  let seed = 24;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rect = (color, ...p) => {
    c.fillStyle = color;
    c.fillRect(...p);
  };
  function path(color, ...p) {
    c.fillStyle = color;
    c.beginPath();
    for (let i = 0; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
    c.fill();
  }
  const sky = c.createLinearGradient(0, 0, 0, 670);
  ["#437e9e", "#81acbb", "#f4c097", "#ff9966"].forEach((v, i) =>
    sky.addColorStop(i / 3, v),
  );
  rect(sky, 0, 0, 1584, 992);
  c.fillStyle = "#fff2c2";
  c.beginPath();
  c.arc(1040, 380, 72, 0, Math.PI * 2);
  c.fill();
  for (let j = 0; j < 65; j++)
    rect(
      "#ffe2bc35",
      rand() * 1584,
      rand() * 380 + 130,
      rand() * 310,
      rand() * 5,
    );
  path("#847e90", 0, 660, 370, 475, 545, 325, 590, 323, 775, 482, 1190, 660);
  path(
    "#576681",
    0,
    660,
    370,
    475,
    545,
    325,
    576,
    327,
    535,
    402,
    611,
    438,
    550,
    444,
    760,
    620,
  );
  path(
    "#ffe2cf",
    395,
    456,
    545,
    325,
    590,
    323,
    728,
    441,
    645,
    401,
    653,
    423,
    584,
    371,
    566,
    395,
    569,
    369,
    501,
    418,
    523,
    380,
  );
  for (let j = 0; j < 3; j++) {
    for (let x = 0; x < 1584; x++) {
      let h =
        538 +
        j * 40 +
        55 * Math.sin(x / 196 + j) +
        Math.sin(x / 29) * 8 -
        rand() * 10;
      rect(["#936e78", "#535770", "#2c4656"][j], x, h, 1, 720 - h);
    }
  }
  rect("#ffbf88", 0, 659, 1584, 340);
  for (let j = 0; j < 2300; j++)
    rect(
      rand() < 0.52 ? "#607c9255" : "#fff0c38a",
      rand() * 1584,
      660 + rand() * 332,
      rand() * 75,
      rand() * 4,
    );
  for (let x = 0; x < 1584; x += 205) rect("#223843", x, 779, 16, 145);
  rect("#233440", 0, 778, 1584, 20);
  for (let x = 355; x < 1584; x += 282) {
    rect("#3a4043", x + 22, 651, 224, 17);
    rect("#adaba2", x, 664, 277, 99);
    rect("#cc4627", x, 668, 277, 96);
    rect("#ffd498", x, 729, 277, 13);
    rect("#232d31", x, 764, 277, 13);
    for (let i = 0; i < 8; i++) {
      rect("#262d32", x + 10 + i * 33, 682, 26, 36);
      rect(i % 3 ? "#ffbd69" : "#fff0a2", x + 13 + i * 33, 685, 20, 29);
    }
  }
  for (let x = 227; x < 1584; x += 365) {
    rect("#263540", x, 567, 6, 221);
    rect("#233641", x - 30, 579, 65, 4);
  }
  rect("#293644", 0, 571, 1584, 2);
  rect("#293644", 0, 600, 1584, 2);
  for (let j = 0; j < 15000; j++) {
    const x = rand() * 1584,
      y = 825 + Math.sin(x / 155) * 45 + rand() * 245;
    rect(
      ["#152d34", "#224442", "#536149", "#be7737", "#edab50"][
        Math.floor(rand() ** 2 * 5)
      ],
      x,
      y,
      rand() * 10,
      rand() * 12,
    );
  }
  const pixels = c.getImageData(0, 0, 1584, 992);
  for (let i = 0; i < pixels.data.length; i += 4) {
    const n = (rand() - 0.5) * 15;
    for (let k = 0; k < 3; k++) pixels.data[i + k] += n;
  }
  c.putImageData(pixels, 0, 0);
  return scene;
}
