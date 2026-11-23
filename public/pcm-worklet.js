class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.targetRate = 16000;
    const rawRate = typeof sampleRate !== 'undefined' ? sampleRate : 48000;
    this.sourceRate = Number.isFinite(rawRate) && rawRate > 0 ? rawRate : 48000;
    this.ratio = Math.max(0.25, this.sourceRate / this.targetRate);
    // 2048 16kHz samples = 128ms audio chunk for low-latency WebSocket streaming
    this.bufferSize = 2048;
    this.buffer = new Int16Array(this.bufferSize);
    this.bufferOffset = 0;
    this.sampleAccumulator = 0;
    this.weightAccumulator = 0;
    this.stopped = false;

    this.port.onmessage = (event) => {
      if (!event) return;
      if (event.data === 'flush') {
        this.flush();
      } else if (event.data === 'stop') {
        this.flush();
        this.stopped = true;
      }
    };
  }

  process(inputs, outputs, parameters) {
    if (this.stopped) return false;

    const input = inputs[0];
    if (!input || !input[0]) return true;

    const ch0 = input[0];
    const ch1 = input.length > 1 ? input[1] : null;
    const inputLen = ch0.length;
    if (inputLen === 0) return true;

    // Fast path: if context is already ~16kHz, convert directly to mono linear16
    if (this.ratio <= 1.05 && this.ratio >= 0.95) {
      for (let i = 0; i < inputLen; i++) {
        const s0 = Number.isFinite(ch0[i]) ? ch0[i] : 0;
        const s1 = ch1 && Number.isFinite(ch1[i]) ? ch1[i] : 0;
        const raw = ch1 ? (s0 + s1) * 0.5 : s0;
        const s = Math.max(-1, Math.min(1, raw));
        this.buffer[this.bufferOffset++] = s < 0 ? s * 0x8000 : s * 0x7FFF;
        if (this.bufferOffset >= this.bufferSize) {
          this.flush();
        }
      }
      return true;
    }

    // Boxcar downsampling (area-averaging anti-aliasing filter) strictly to 16000 Hz mono linear16:
    // Accumulate each input sample until we reach ratio weights (reduces 48kHz bandwidth by 66.7%)
    for (let i = 0; i < inputLen; i++) {
      const s0 = Number.isFinite(ch0[i]) ? ch0[i] : 0;
      const s1 = ch1 && Number.isFinite(ch1[i]) ? ch1[i] : 0;
      const sample = ch1 ? (s0 + s1) * 0.5 : s0;
      let weight = 1.0;

      while (weight > 1e-9) {
        const needed = this.ratio - this.weightAccumulator;
        if (needed <= 1e-9) {
          const averaged = this.sampleAccumulator / this.ratio;
          const safeAvg = Number.isFinite(averaged) ? averaged : 0;
          const clamped = Math.max(-1, Math.min(1, safeAvg));
          this.buffer[this.bufferOffset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF;
          if (this.bufferOffset >= this.bufferSize) {
            this.flush();
          }
          this.sampleAccumulator = 0;
          this.weightAccumulator = 0;
          continue;
        }
        if (weight >= needed) {
          this.sampleAccumulator += sample * needed;
          const averaged = this.sampleAccumulator / this.ratio;
          const safeAvg = Number.isFinite(averaged) ? averaged : 0;
          const clamped = Math.max(-1, Math.min(1, safeAvg));
          this.buffer[this.bufferOffset++] = clamped < 0 ? clamped * 0x8000 : clamped * 0x7FFF;
          if (this.bufferOffset >= this.bufferSize) {
            this.flush();
          }
          this.sampleAccumulator = 0;
          this.weightAccumulator = 0;
          weight -= needed;
        } else {
          this.sampleAccumulator += sample * weight;
          this.weightAccumulator += weight;
          weight = 0;
        }
      }
    }

    return true;
  }

  flush() {
    if (this.bufferOffset === 0) return;
    const out = new Int16Array(this.bufferOffset);
    out.set(this.buffer.subarray(0, this.bufferOffset));
    this.port.postMessage(out.buffer, [out.buffer]);
    this.bufferOffset = 0;
  }
}
registerProcessor('pcm-processor', PCMProcessor);
