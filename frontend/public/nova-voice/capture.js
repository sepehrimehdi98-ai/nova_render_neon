class NovaVoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(4096);
    this.length = 0;
    this.active = true;
    this.port.onmessage = ({ data }) => {
      this.active = data === 'resume';
      if (data === 'finish') {
        this.flush();
        this.port.postMessage('finished');
      }
    };
  }

  flush() {
    if (!this.length) return;
    const batch = this.samples.slice(0, this.length);
    this.length = 0;
    this.port.postMessage(batch, [batch.buffer]);
  }

  process(inputs) {
    const channel = inputs[0]?.[0];
    if (this.active && channel) {
      for (const sample of channel) {
        this.samples[this.length++] = sample;
        if (this.length === this.samples.length) this.flush();
      }
    }
    return true;
  }
}

registerProcessor('nova-voice-capture', NovaVoiceCapture);
