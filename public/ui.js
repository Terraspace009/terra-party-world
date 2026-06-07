export function initUI({
  onJoin,
  onChat,
  onReaction,
  onDJControls,
  onStartAudio,
  onRefreshAudioDevices,
  onStreamAudioFile,
  onOpenSoundCloud,
  onShareTabAudio,
  onShareScreen,
  onStreamVideoFile,
  onDJEvent,
  onEmote,
  onSit,
}) {
  const landing = document.querySelector("#landing");
  const app = document.querySelector("#app");
  const joinForm = document.querySelector("#joinForm");
  const chatForm = document.querySelector("#chatForm");
  const chatInput = document.querySelector("#chatInput");
  const chatLog = document.querySelector("#chatLog");
  const djPanel = document.querySelector("#djPanel");
  const visualPanel = document.querySelector("#visualPanel");
  const crowdMeter = document.querySelector("#crowdMeter");
  const roomBadge = document.querySelector("#roomBadge");
  const userBadge = document.querySelector("#userBadge");
  const scoreBadge = document.querySelector("#scoreBadge");
  const connectionState = document.querySelector("#connectionState");
  const toastLayer = document.querySelector("#toastLayer");
  const bpmSlider = document.querySelector("#bpmSlider");
  const energySlider = document.querySelector("#energySlider");
  const sceneColor = document.querySelector("#sceneColor");
  const strobeToggle = document.querySelector("#strobeToggle");
  const fogToggle = document.querySelector("#fogToggle");
  const bpmValue = document.querySelector("#bpmValue");
  const energyValue = document.querySelector("#energyValue");
  const audioDeviceSelect = document.querySelector("#audioDeviceSelect");
  const djAudioFile = document.querySelector("#djAudioFile");
  const soundCloudUrl = document.querySelector("#soundCloudUrl");
  const visualVideoFile = document.querySelector("#visualVideoFile");

  joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const form = new FormData(joinForm);
    onJoin({
      name: form.get("displayName"),
      roomCode: form.get("roomCode"),
      role: form.get("role"),
    });
  });

  chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    onChat(chatInput.value);
    chatInput.value = "";
  });

  document.querySelectorAll("[data-reaction]").forEach((button) => {
    button.addEventListener("click", () => onReaction(button.dataset.reaction));
  });

  document.querySelector("#startAudio").addEventListener("click", () => onStartAudio(audioDeviceSelect.value));
  document.querySelector("#refreshAudioDevices").addEventListener("click", onRefreshAudioDevices);
  document.querySelector("#streamAudioFile").addEventListener("click", () => onStreamAudioFile(djAudioFile.files[0]));
  document.querySelector("#openSoundCloud").addEventListener("click", () => onOpenSoundCloud(soundCloudUrl.value));
  document.querySelector("#shareTabAudio").addEventListener("click", onShareTabAudio);
  document.querySelector("#shareScreen").addEventListener("click", onShareScreen);
  document.querySelector("#streamVideoFile").addEventListener("click", () => onStreamVideoFile(visualVideoFile.files[0]));
  document.querySelectorAll("[data-dj-event]").forEach((button) => {
    button.addEventListener("click", () => onDJEvent(button.dataset.djEvent));
  });
  document.querySelectorAll("[data-emote]").forEach((button) => {
    button.addEventListener("click", () => onEmote(button.dataset.emote));
  });
  document.querySelector("#sitButton").addEventListener("click", onSit);

  [bpmSlider, energySlider, sceneColor, strobeToggle, fogToggle].forEach((control) => {
    control.addEventListener("input", () => {
      bpmValue.value = bpmSlider.value;
      energyValue.value = energySlider.value;
      onDJControls(getDJControls());
    });
  });

  function getDJControls() {
    return {
      bpm: Number(bpmSlider.value),
      energy: Number(energySlider.value),
      color: sceneColor.value,
      strobe: strobeToggle.checked,
      fog: fogToggle.checked,
    };
  }

  return {
    showRoom({ roomCode, role, name }) {
      landing.classList.add("hidden");
      app.classList.remove("hidden");
      djPanel.classList.toggle("hidden", role !== "dj");
      visualPanel.classList.toggle("hidden", role !== "visual");
      roomBadge.textContent = `ROOM ${roomCode}`;
      userBadge.textContent = `${name} - ${role.toUpperCase()}`;
    },
    setConnection(state) {
      connectionState.textContent = state;
    },
    addChat(entry) {
      const item = document.createElement("div");
      item.className = "chat-message";
      item.innerHTML = `<strong>${escapeHtml(entry.name)}</strong><br>${escapeHtml(entry.message)}`;
      chatLog.appendChild(item);
      chatLog.scrollTop = chatLog.scrollHeight;
    },
    setControls(controls) {
      bpmSlider.value = controls.bpm;
      energySlider.value = controls.energy;
      sceneColor.value = controls.color;
      strobeToggle.checked = controls.strobe;
      fogToggle.checked = controls.fog;
      bpmValue.value = controls.bpm;
      energyValue.value = controls.energy;
    },
    setCrowdEnergy(value) {
      crowdMeter.value = Math.round(value);
    },
    setScore(score) {
      scoreBadge.textContent = `Score ${score || 0}`;
    },
    setAudioDevices(devices) {
      audioDeviceSelect.innerHTML = '<option value="">Default line-in / virtual cable</option>';
      devices.forEach((device, index) => {
        const option = document.createElement("option");
        option.value = device.deviceId;
        option.textContent = device.label || `Audio input ${index + 1}`;
        audioDeviceSelect.appendChild(option);
      });
    },
    showReaction(entry) {
      const label = {
        energyBurst: "ENERGY BURST",
        ufoBeam: "UFO BEAM",
        cosmicBloom: "COSMIC BLOOM",
        heartPulse: "HEART PULSE",
      }[entry.reaction] || entry.reaction.toUpperCase();
      const toast = document.createElement("div");
      toast.className = "reaction-toast";
      toast.textContent = `${entry.name}: ${label}`;
      toast.style.left = `${16 + Math.random() * 68}%`;
      toast.style.top = `${56 + Math.random() * 26}%`;
      toastLayer.appendChild(toast);
      window.setTimeout(() => toast.remove(), 1500);
    },
    notice(text) {
      this.showReaction({ name: "System", reaction: text });
    },
  };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#039;",
  })[char]);
}
