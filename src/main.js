import "./style.css";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import { guideImage, guidePortrait } from "./portrait.js";
import { matchIntent } from "./intent.js";
const app = document.querySelector("#app");
app.innerHTML = `<header><div class="brand"><img src="/mark.png" alt=""><span>Clone<em>OS</em></span></div><div class="tools"><button id="sound"></button><button id="mic">Voice control</button></div></header>
<main><section class="stage-col" aria-label="Avatar stage"><img class="stage-image" src="/guide/front.webp" alt="Blue-haired Phoenix guide"><div class="stage-live" hidden></div><img class="stage-review" alt="Captured portrait" hidden><div class="compare" hidden></div><span class="stage-reticle"></span><span class="stage-label"></span><span class="stage-foot"></span></section>
<aside><div class="panel"></div><div class="status" role="status" aria-live="polite"></div></aside></main>
<footer><span id="identity"></span><button id="account" hidden>Leave session</button></footer><button class="clean-exit" aria-label="Exit broadcast">Exit broadcast · Esc</button>`;
const $ = (s) => document.querySelector(s),
  panel = $(".panel"),
  status = $(".status");
const html = (s) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const btn = (id, label, primary = false) =>
  `<button class="action ${primary ? "primary" : ""}" aria-label="${html(label)}" data-do="${id}">${html(label)}</button>`;
const card = (id, title, copy) =>
  `<button class="module" data-do="${id}">${html(title)}<small>${html(copy)}</small></button>`;
const headers = (k, h, p = "") =>
  `<div class="kicker">${html(k)}</div><h1>${html(h)}</h1>${p ? "<p>" + html(p) + "</p>" : ""}`;
let view = "welcome",
  pose = "front",
  active = null,
  selection = 0,
  profile = null,
  stage = null,
  live = false,
  busy = false;
let shot = null,
  original = null,
  items = [],
  sound = localStorage.getItem("cloneos-sound") !== "off",
  listening = false;
let wardrobeSlot = "",
  rearm = false,
  characterProfile = "",
  profileLoaded = false;
const name = () =>
  active?.name || (active ? "Token #" + active.token : "CloneX #1651");
function speak(text) {
  if (!sound || !window.speechSynthesis) return;
  speechSynthesis.cancel();
  const line = new SpeechSynthesisUtterance(text);
  line.lang = "en-US";
  line.rate = 0.96;
  line.onend = () => {
    if (rearm) queueVoice();
  };
  speechSynthesis.speak(line);
}
function setStatus(text = "") {
  status.textContent = text;
}
function announce(viewName, msg) {
  view = viewName;
  setStatus();
  render();
  if (msg) speak(msg);
}
let micStream = null,
  micContext = null,
  micFrame = 0;
function stopMic() {
  cancelAnimationFrame(micFrame);
  micStream?.getTracks().forEach((t) => t.stop());
  micStream = null;
  micContext?.close().catch(() => {});
  micContext = null;
  stage?.mouth(0);
}
async function toggleMic() {
  if (micStream) {
    stopMic();
    return;
  }
  if (!stage) throw Error("Bring your clone into the live stage first.");
  if (!stage.hasMouth())
    throw Error("This avatar has no supported mouth control.");
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
    micContext = new AudioContext();
    await micContext.resume();
    const analyser = micContext.createAnalyser();
    analyser.fftSize = 512;
    micContext.createMediaStreamSource(micStream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const tick = () => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const v of samples) sum += ((v - 128) / 128) ** 2;
      stage?.mouth(
        Math.min(1, Math.max(0, Math.sqrt(sum / samples.length) - 0.016) * 7),
      );
      micFrame = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) {
    stopMic();
    throw e;
  }
}
const safeImage = (v) => {
  try {
    const u = new URL(v);
    return u.protocol === "https:" ? u.href : "";
  } catch {
    return "";
  }
};
function render() {
  const review = view === "review",
    comparison = view === "compare";
  $(".stage-image").hidden = live || review || comparison;
  $(".stage-image").src = "/guide/" + pose + ".webp";
  $(".stage-live").hidden = !live || review || comparison;
  $(".stage-review").hidden = !review;
  if (review && shot) $(".stage-review").src = shot.png;
  $(".compare").hidden = !comparison;
  if (comparison)
    $(".compare").innerHTML =
      `<figure><img src="${original.png}" alt="First portrait"><figcaption>First look</figcaption></figure><figure><img src="${shot.png}" alt="Latest portrait"><figcaption>Current look</figcaption></figure>`;
  $(".stage-label").textContent = review
    ? "Portrait proof"
    : comparison
      ? "Contact sheet"
      : live
        ? "Live stage"
        : "Phoenix guide";
  $(".stage-foot").textContent = name();
  $("#identity").textContent = profile
    ? "Connected · " +
      profile.wallet.slice(0, 6) +
      "…" +
      profile.wallet.slice(-4)
    : "Guest session";
  $("#account").hidden = !profile && view === "welcome";
  $("#sound").textContent = sound ? "Sound on" : "Sound off";
  $("#sound").setAttribute("aria-pressed", String(sound));
  $("#mic").setAttribute("aria-pressed", String(rearm));
  $("#mic").textContent = listening
    ? "Listening…"
    : rearm
      ? "Voice on"
      : "Voice control";
  let content = "";
  if (view === "welcome")
    content =
      headers(
        "Phoenix guide",
        "Welcome to Clone OS.",
        "I can sit for your first portrait. If you have a CloneX, bring yours into the studio.",
      ) +
      '<div class="actions">' +
      btn("guest", "Try the guide", true) +
      btn("login", "Connect wallet") +
      "</div>";
  if (view === "login")
    content =
      headers(
        "GM universal login",
        "Meet me back here.",
        "Sign in with your wallet in the browser. Your owned and delegated clones will appear here.",
      ) +
      '<div class="actions">' +
      btn("login", "Reopen sign-in", true) +
      btn("back", "Back") +
      "</div>";
  if (view === "collection") {
    const clones = profile.clones;
    content =
      headers(
        "Your collection",
        clones.length ? "Who’s joining you?" : "Your studio is open.",
        clones.length
          ? "Choose a clone to assemble."
          : "GM returned no owned or delegated CloneX avatars. You can still take a portrait with the guide.",
      ) +
      '<div class="rows">' +
      clones
        .map(
          (c, i) =>
            `<button class="record" data-index="${i}" aria-pressed="${selection === i}">${safeImage(c.image) ? '<img alt="" loading="lazy" src="' + html(safeImage(c.image)) + '">' : ""}<span>${html(c.name || "CloneX")}<small>Token #${html(c.token)} · ${html(c.ownership || "owned")}</small></span></button>`,
        )
        .join("") +
      '</div><div class="actions">' +
      (clones.length ? btn("choose", "Bring into studio", true) : "") +
      btn("guest", "Try the guide") +
      "</div>";
  }
  if (view === "studio")
    content =
      headers(
        "Portrait studio",
        "Take a portrait.",
        "Pick the moment you’d like to keep.",
      ) +
      `<div class="row"><button data-do="front" aria-pressed="${pose === "front"}">Straight on</button><button data-do="wave" aria-pressed="${pose === "wave"}">Give me a wave</button></div><div class="actions">` +
      btn("capture", "Take the shot", true) +
      (!active ? btn("login", "Bring my clone into the live stage") : "") +
      btn("modules", "Explore modules") +
      "</div>";
  if (review)
    content =
      headers(
        "Portrait studio",
        "Your portrait.",
        "Save this frame, try another pose, or choose what to do next.",
      ) +
      '<div class="actions">' +
      btn("save", "Save portrait", true) +
      btn("retake", "Retake") +
      (original && original !== shot
        ? btn("compare", "Compare portraits")
        : "") +
      btn("modules", "Explore modules") +
      "</div>";
  if (comparison)
    content =
      headers(
        "Portrait studio",
        "Two looks.",
        "Your first and current portrait, side by side.",
      ) +
      '<div class="actions">' +
      btn("save", "Save current portrait", true) +
      btn("back", "Back") +
      "</div>";
  if (view === "modules")
    content =
      headers("Modules", "What shall we do?") +
      '<div class="actions">' +
      card(
        "wardrobe",
        "Wardrobe & Studio",
        "Dress your clone and photograph the look.",
      ) +
      card(
        "creator",
        "Creator Studio",
        "Render an image or video with ComfyUI.",
      ) +
      card(
        "companion",
        "Companion",
        "Talk to your clone through a local model.",
      ) +
      card(
        "broadcast",
        "Broadcast",
        "Put your avatar on a clean stage for capture.",
      ) +
      btn("portrait", "Return to portrait studio") +
      "</div>";
  if (view === "wardrobe") {
    const slots = [...new Set(items.map((i) => i.slot))];
    if (!slots.includes(wardrobeSlot)) wardrobeSlot = slots[0] || "";
    content =
      headers(
        "Wardrobe & Studio",
        "Dress the look.",
        active
          ? "Choose a piece from your verified closet."
          : "The Phoenix guide keeps her signature look. Connect your wallet to dress a clone from your collection.",
      ) +
      (active && slots.length
        ? `<label for="slot">Category</label><select id="slot">${slots.map((s) => "<option " + (s === wardrobeSlot ? "selected" : "") + ">" + html(s) + "</option>").join("")}</select><label for="garment">Piece</label><select id="garment">${items
            .filter((i) => i.slot === wardrobeSlot)
            .map(
              (i) =>
                '<option value="' +
                html(i.id) +
                '">' +
                html(i.label) +
                "</option>",
            )
            .join("")}</select>`
        : "") +
      '<div class="actions">' +
      (active && slots.length
        ? btn("wear", "Apply piece", true)
        : !active
          ? btn("login", "Connect wallet", true)
          : "") +
      (original?.snap ? btn("same", "Same shot again") : "") +
      btn("portrait", "Portrait studio") +
      btn("modules", "Modules") +
      "</div>";
  }
  if (view === "creator" || view === "companion" || view === "broadcast")
    content = moduleContent(view);
  panel.innerHTML = content;
  panel.querySelectorAll("button,select").forEach((c) => {
    c.disabled = busy;
  });
  $("#account").disabled = busy;
}
function resetStage() {
  stopMic();
  profileLoaded = false;
  characterProfile = "";
  messages = [];
  stage?.dispose();
  stage = null;
  live = false;
  active = null;
  pose = "front";
  shot = null;
  original = null;
  items = [];
}
async function loadLive(record) {
  const { Stage } = await import("./stage.js");
  if (!stage) stage = new Stage($(".stage-live"));
  try {
    await stage.load(record?.token || "8307");
  } catch (err) {
    if (!live) {
      stage.dispose();
      stage = null;
    }
    throw err;
  }
  active = record;
  live = true;
  pose = "front";
  original = null;
  shot = null;
}
async function save() {
  if (!shot) return;

  if (isTauri()) {
    const saved = await invoke("save_portrait", { png: imageBytes(shot.png) });
    setStatus(saved ? "Portrait saved." : "Save cancelled.");
  } else {
    const link = document.createElement("a");
    link.href = shot.png;
    link.download =
      "CloneOS-" + (active?.token || "8307") + "-" + pose + ".png";
    link.click();
    setStatus("Portrait downloaded.");
  }
}
async function execute(id) {
  if (busy) return;
  const chosenGarment = $("#garment")?.value;
  busy = true;
  setStatus();
  render();
  try {
    if (id === "guest") {
      if (profile) await leave();
      resetStage();
      await guideImage("front");
      announce("studio", "Pick a pose, then say take the shot.");
    }
    if (id === "login") {
      if (!isTauri())
        throw Error("Open the desktop app to connect your wallet.");
      await invoke("begin_login");
      announce("login", "Finish signing in with your wallet in the browser.");
    }
    if (id === "back") {
      if (view === "login") {
        await invoke("end_session");
        profile = null;
        announce("welcome");
      } else announce(view === "compare" ? "review" : "modules");
    }
    if (id === "choose" || id === "live") {
      setStatus("Assembling the selected V2 avatar…");
      await loadLive(id === "choose" ? profile.clones[selection] : null);
      announce("studio", "Your live stage is ready.");
    }
    if (id === "next" || id === "previous") {
      const n = profile.clones.length;
      selection = (selection + (id === "next" ? 1 : -1) + n) % n;
    }
    if (id === "front" || id === "wave") {
      if (live) await stage.pose(id);
      else await guideImage(id);
      pose = id;
    }
    if (id === "capture") {
      const snap = live ? stage.snapshot() : null;
      const png = live ? stage.capture() : await guidePortrait(pose);
      shot = { png, snap, pose };
      if (!original) original = shot;
      announce("review", "Your portrait is ready.");
    }
    if (id === "retake" || id === "portrait") {
      if (live) stage.frame("portrait");
      announce("studio");
    }
    if (id === "modules") {
      stopMic();
      announce("modules", "What would you like to do with your clone?");
    }
    if (id === "compare") announce("compare");
    if (id === "save") await save();
    if (id === "wardrobe") {
      if (active) {
        setStatus("Reading your wearable inventory…");
        items = await stage.wardrobe(profile.clones.map((c) => c.token));
        stage.frame("wardrobe");
      }
      announce("wardrobe");
    }
    if (id === "wear") {
      const selected = chosenGarment;
      setStatus("Fitting the selected piece…");
      await stage.wear(wardrobeSlot, selected);
      if (original?.snap) await stage.restore(original.snap);
      else await stage.pose("front");
      stage.frame("wardrobe");
      setStatus("Look applied.");
    }
    if (id === "same" && original?.snap) {
      await stage.restore(original.snap);
      pose = original.pose;
      shot = { pose, snap: original.snap, png: stage.capture() };
      announce("compare");
    }
    if (["creator", "companion", "broadcast"].includes(id)) {
      if (id === "companion" && isTauri() && !profileLoaded) {
        try {
          characterProfile = await invoke("persona", {
            token: active?.token || "8307",
          });
          profileLoaded = true;
        } catch {
          characterProfile = "";
        }
      }
      announce(id);
    }
    if (id === "mouth") await toggleMic();
    if (id === "clean") {
      document.body.classList.add("clean");
      if (live) {
        stage.frame("portrait");
        await stage.pose("front", true);
      }
      document.activeElement?.blur();
    }
    if (id === "leave") {
      await leave();
      announce("welcome");
    }
    await moduleAction(id);
  } catch (e) {
    setStatus(
      String(e?.message || e)
        .replace(/https?:\/\/\S+/g, "the asset service")
        .slice(0, 220),
    );
  } finally {
    busy = false;
    render();
    if (rearm) queueVoice();
  }
}
async function leave() {
  if (isTauri()) await invoke("end_session");
  resetStage();
  profile = null;
  selection = 0;
  messages = [];
  draft = "";
  job = null;
  outputs = [];
  clearTimeout(timer);
  setStatus();
}
panel.addEventListener("click", (e) => {
  const index = e.target.closest("[data-index]")?.dataset.index;
  if (index !== undefined && !busy) {
    selection = Number(index);
    render();
    return;
  }
  const target = e.target.closest("[data-do]");
  if (target) execute(target.dataset.do);
});
panel.addEventListener("change", (e) => {
  if (e.target.id === "slot") {
    wardrobeSlot = e.target.value;
    render();
  } else if (e.target.id === "workflow") readWorkflow(e.target.files[0]);
});
$("#account").onclick = () => execute("leave");
$("#sound").onclick = () => {
  sound = !sound;
  localStorage.setItem("cloneos-sound", sound ? "on" : "off");
  if (!sound) window.speechSynthesis?.cancel();
  else speak("Sound on.");
  render();
};
$(".clean-exit").onclick = () => {
  document.body.classList.remove("clean");
  if (live) stage.draw();
  render();
};
document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && document.body.classList.contains("clean"))
    $(".clean-exit").click();
});
if (isTauri()) {
  await listen("session-changed", async () => {
    const me = await invoke("session");
    if (me) {
      resetStage();
      profile = me;
      selection = 0;
      announce("collection", "Choose your clone.");
    }
  });
  await listen("login-failed", () =>
    setStatus("GM could not verify this session. Reopen sign-in to try again."),
  );
  profile = await invoke("session");
  if (profile) view = "collection";
}

function imageBytes(data) {
  return Array.from(
    Uint8Array.from(atob(data.split(",")[1]), (c) => c.charCodeAt(0)),
  );
}
const choices = (arr, val) =>
  arr
    .map(
      (n) =>
        `<option value="${html(n)}" ${val === n ? "selected" : ""}>${html(n)}</option>`,
    )
    .join("");
let messages = [],
  models = [],
  model = "",
  checkpoints = [],
  checkpoint = "",
  workflow = null,
  workflowName = "",
  prompt = "",
  draft = "",
  job = null,
  outputs = [],
  timer = null;
const chats = () =>
  messages
    .map(
      (m) =>
        `<p><strong>${m.role === "user" ? "You" : html(name())}</strong><br>${html(m.content)}</p>`,
    )
    .join("");
function moduleContent(page) {
  if (page === "broadcast")
    return (
      headers(
        "Broadcast",
        "On air.",
        "Open a clean avatar stage and select the CloneOS window in your broadcasting software. Press Escape to return.",
      ) +
      '<div class="actions">' +
      btn("clean", "Open clean stage", true) +
      (live
        ? btn(
            "mouth",
            micStream ? "Turn microphone off" : "Animate mouth with microphone",
          )
        : "") +
      btn("modules", "Modules") +
      "</div>"
    );
  if (page === "companion")
    return (
      headers(
        "Companion",
        "In conversation.",
        "Connect to Ollama on this computer. Choose an installed model to talk with your clone.",
      ) +
      (models.length
        ? `<label for="model">Local model</label><select id="model">${choices(models, model)}</select><div class="chatlog" role="log">${chats()}</div><label for="message">Your message</label><textarea id="message" rows="2" maxlength="4000">${html(draft)}</textarea>`
        : "") +
      '<div class="actions">' +
      (models.length
        ? btn("send", "Send message", true)
        : btn("models", "Connect to Ollama", true)) +
      btn("modules", "Modules") +
      "</div>"
    );
  return (
    headers(
      "Creator studio",
      "Make a scene.",
      "Use your portrait as the reference for a local ComfyUI render.",
    ) +
    (checkpoints.length
      ? `<label for="checkpoint">Image checkpoint</label><select id="checkpoint">${choices(checkpoints, checkpoint)}</select>`
      : "") +
    `<label for="prompt">Direction</label><textarea id="prompt" rows="2" maxlength="4000" placeholder="Soft side light in a midnight showroom">${html(prompt)}</textarea><details ${workflowName ? "open" : ""}><summary>Custom image or video workflow</summary><p class="hint">Choose a trusted ComfyUI API JSON. Set a LoadImage input to CLONEOS_PORTRAIT and an optional text input to CLONEOS_PROMPT.</p><input id="workflow" type="file" accept=".json,application/json">${workflowName ? "<small>" + html(workflowName) + "</small>" : ""}</details>` +
    '<div class="actions">' +
    (!checkpoints.length ? btn("checkpoints", "Find local checkpoints") : "") +
    (checkpoints.length || workflow
      ? btn("generate", "Render from portrait", true)
      : "") +
    (job ? '<p class="hint">Render queued in ComfyUI.</p>' : "") +
    outputs.map((f, i) => btn("output-" + i, "Save " + f.filename)).join("") +
    btn("modules", "Modules") +
    "</div>"
  );
}
async function readWorkflow(file) {
  if (!file) return;
  try {
    if (file.size > 2000000)
      throw Error("Choose a workflow smaller than 2 MB.");
    const { customWorkflow } = await import("./workflow.js");
    const graph = JSON.parse(await file.text());
    customWorkflow(graph, "");
    workflow = graph;
    workflowName = file.name;
    setStatus("Workflow ready.");
    render();
  } catch (e) {
    setStatus(e.message);
  }
}
panel.addEventListener("input", (e) => {
  if (e.target.id === "prompt") prompt = e.target.value;
  if (e.target.id === "message") draft = e.target.value;
  if (e.target.id === "model") model = e.target.value;
  if (e.target.id === "checkpoint") checkpoint = e.target.value;
});
async function pollJob(id) {
  try {
    const result = await invoke("render_status", { job: id });
    if (job !== id) return;
    if (result.status === "queued") {
      timer = setTimeout(() => pollJob(id), 2000);
      return;
    }
    job = null;
    outputs = result.files || [];
    if (view === "creator") {
      setStatus(
        outputs.length
          ? "Render complete."
          : "Workflow finished without a saved output.",
      );
      render();
    }
  } catch (e) {
    if (job !== id) return;
    job = null;
    if (view === "creator") {
      setStatus(String(e));
      render();
    }
  }
}
async function moduleAction(id) {
  if (
    !["checkpoints", "models", "generate", "send"].includes(id) &&
    !id.startsWith("output-")
  )
    return;
  if (!isTauri())
    throw Error("Open CloneOS Desktop to connect to local services.");
  if (id === "models") {
    models = await invoke("models");
    model = models.find((n) => n.startsWith("llama3.2:")) || models[0] || "";
    if (!model)
      setStatus(
        "Ollama is running. Install a chat model in Ollama, then reconnect.",
      );
  }
  if (id === "checkpoints") {
    checkpoints = await invoke("checkpoints");
    checkpoint = checkpoints[0] || "";
    if (!checkpoint)
      setStatus(
        "ComfyUI is running. Add a checkpoint or choose a custom workflow.",
      );
  }
  if (id === "send" && draft.trim()) {
    const next = [...messages, { role: "user", content: draft.trim() }];
    setStatus("Waiting for " + model + "…");
    const reply = await invoke("chat", {
      model,
      avatar: name(),
      persona: characterProfile,
      messages: next.slice(-24),
    });
    messages = [...next, { role: "assistant", content: reply }];
    draft = "";
    setStatus();
    speak(reply);
  }
  if (id === "generate") {
    if (job) throw Error("A render is already queued.");
    const { imageWorkflow, customWorkflow, mossWorkflow, mossPreset } =
      await import("./workflow.js");
    const text =
      prompt.trim() ||
      "An editorial portrait with soft side light, preserving the face and outfit.";
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const graph = workflow
      ? customWorkflow(workflow, text)
      : checkpoint === mossPreset
        ? mossWorkflow(text, seed)
        : imageWorkflow(checkpoint, text, seed);
    const ref =
      shot?.png || (live ? stage.capture() : await guidePortrait(pose));
    job = await invoke("queue_render", {
      workflow: graph,
      png: imageBytes(ref),
    });
    outputs = [];
    setStatus("Rendering in ComfyUI…");
    pollJob(job);
  }
  if (id.startsWith("output-")) {
    const file = outputs[Number(id.slice(7))];
    if (file)
      setStatus(
        (await invoke("save_render", {
          filename: file.filename,
          subfolder: file.subfolder || "",
        }))
          ? "Render saved."
          : "Save cancelled.",
      );
  }
}
let voiceTimer;
function queueVoice() {
  clearTimeout(voiceTimer);
  if (rearm && !listening)
    voiceTimer = setTimeout(() => {
      if (!busy && !window.speechSynthesis?.speaking) startListening();
      else queueVoice();
    }, 350);
}
function voiceResult(text) {
  const allowed = [...panel.querySelectorAll("[data-do]")].map(
    (b) => b.dataset.do,
  );
  if (view === "collection" && profile?.clones.length)
    allowed.push("next", "previous");
  const intent = matchIntent(text, allowed);
  if (intent) {
    execute(intent);
    return;
  }
  const clean = text
    .trim()
    .toLowerCase()
    .replace(/[.!?]$/, "");
  const button = [...panel.querySelectorAll("[data-do]")].find(
    (b) => b.textContent.trim().toLowerCase() === clean,
  );
  if (button) {
    execute(button.dataset.do);
    return;
  }
  setStatus("Heard “" + text + "”. Try one of the visible actions.");
}
let recognition;
async function startListening() {
  if (!rearm || listening) return;
  listening = true;
  render();
  const done = () => {
    listening = false;
    recognition = null;
    render();
    queueVoice();
  };
  try {
    const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (isTauri() && /Windows/i.test(navigator.userAgent)) {
      const result = await invoke("listen_once");
      if (result && rearm) voiceResult(result);
      done();
      return;
    }
    if (!Speech)
      throw Error(
        "Speech recognition is unavailable. You can use the visible controls or system voice control.",
      );
    recognition = new Speech();
    recognition.lang = "en-US";
    recognition.interimResults = false;
    recognition.onresult = (e) => {
      if (rearm) voiceResult(e.results[0][0].transcript);
    };
    recognition.onerror = (e) => {
      if (!["no-speech", "aborted"].includes(e.error)) {
        rearm = false;
        setStatus(
          "Voice input stopped (" + e.error + "). Use Voice control to retry.",
        );
      }
    };
    recognition.onend = done;
    recognition.start();
  } catch (e) {
    rearm = false;
    setStatus(String(e?.message || e));
    done();
  }
}
$("#mic").onclick = () => {
  rearm = !rearm;
  if (rearm) {
    window.speechSynthesis?.cancel();
    queueVoice();
  } else {
    recognition?.abort();
    clearTimeout(voiceTimer);
  }
  render();
};
render();
guideImage("front").catch((e) => setStatus(e.message));
if (view === "welcome")
  speak("Welcome to Clone OS. Try the guide, or connect your wallet.");
