const assetBase = new URL(".", document.currentScript.src);
let modelPromise;

function prepare() {
  const modelUrl = new URL("persian-0.5.tar.gz", assetBase).href;
  return new Promise((resolve, reject) => {
    let model;
    let settled = false;
    const timer = setTimeout(() => fail("بارگیری مدل بیش از حد طول کشید. اتصال را بررسی کرده و دوباره تلاش کنید."), 150000);
    function fail(message) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      model?.terminate();
      reject(new Error(message));
    }
    try {
      model = new Vosk.Model(modelUrl, -1);
      model.on("load", ({ result }) => {
        if (!result) {
          fail("بارگیری مدل فارسی ناموفق بود.");
          return;
        }
        settled = true;
        clearTimeout(timer);
        resolve(model);
      });
      model.on("error", () => fail("فایل‌های مدل فارسی باز نشدند. صفحه را مستقیم در مرورگر باز کنید."));
      model.on("modelstorage", ({ state }) => {
        window.dispatchEvent(new CustomEvent("vosk-storage", { detail: state }));
      });
      model.on("modelprogress", (progress) => {
        window.dispatchEvent(new CustomEvent("vosk-progress", { detail: progress }));
      });
    } catch {
      fail("پردازش محلی در این صفحه شروع نشد. نشانی نووا را مستقیم در مرورگر باز کنید.");
    }
  });
}

window.prepareVosk = function () {
  modelPromise ??= prepare().catch((error) => { modelPromise = undefined; throw error; });
  return modelPromise;
};

window.createVoskSession = async function (rate) {
  const model = await window.prepareVosk();
  const recognizer = new model.KaldiRecognizer(rate);
  function receive(send) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        clear();
        reject(new Error("زمان پاسخ موتور رونوشت به پایان رسید."));
      }, 30000);
      function clear() {
        clearTimeout(timer);
        recognizer.removeEventListener("result", result);
        recognizer.removeEventListener("partialresult", result);
        recognizer.removeEventListener("error", error);
      }
      function result(event) {
        clear();
        resolve(event.detail.result);
      }
      function error() {
        clear();
        reject(new Error("پردازش صوت با مدل فارسی ناموفق بود."));
      }
      recognizer.addEventListener("result", result);
      recognizer.addEventListener("partialresult", result);
      recognizer.addEventListener("error", error);
      try { send(); } catch { error(); }
    });
  }
  return {
    push: (samples) => receive(() => recognizer.acceptWaveformFloat(samples, rate)),
    finish: () => receive(() => recognizer.retrieveFinalResult()),
    close: () => recognizer.remove(),
  };
};

window.transcribeWithVosk = async function (blob, progress) {
  const audioContext = new OfflineAudioContext(1, 1, 16000);
  const decoded = await audioContext.decodeAudioData(await blob.arrayBuffer());
  const samples = new Float32Array(decoded.length);
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const input = decoded.getChannelData(channel);
    for (let i = 0; i < input.length; i++) samples[i] += input[i] / decoded.numberOfChannels;
  }
  progress("در حال آماده‌سازی مدل فارسی Vosk…");
  const recognizer = await window.createVoskSession(decoded.sampleRate);
  const parts = [];
  try {
    const block = decoded.sampleRate;
    for (let offset = 0; offset < samples.length; offset += block) {
      const update = await recognizer.push(samples.subarray(offset, offset + block));
      if (update.text) parts.push(update.text.trim());
      progress([parts.join(" "), update.partial].filter(Boolean).join(" ") || "در حال تبدیل صدا به متن…");
    }
    const final = await recognizer.finish();
    if (final.text) parts.push(final.text.trim());
    return parts.join(" ");
  } finally {
    recognizer.close();
  }
};
