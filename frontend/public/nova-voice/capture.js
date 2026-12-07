class VoskCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(Math.ceil(sampleRate / 4));
    this.length = 0;
    this.done = false;
    this.port.onmessage = ({ data }) => {
      if (data !== "flush") return;
      this.done = true;
      this.flush();
      this.port.postMessage({ done: true });
    };
  }

  flush() {
    if (!this.length) return;
    const samples = this.buffer.slice(0, this.length);
    this.length = 0;
    this.port.postMessage({ samples }, [samples.buffer]);
  }

  process(inputs) {
    if (this.done) return false;
    const audio = inputs[0]?.[0];
    if (!audio) return true;
    for (const sample of audio) {
      this.buffer[this.length++] = sample;
      if (this.length === this.buffer.length) this.flush();
    }
    return true;
  }
}

registerProcessor("vosk-capture", VoskCapture);
