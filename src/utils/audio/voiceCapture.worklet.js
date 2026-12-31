/* global AudioWorkletProcessor, registerProcessor, sampleRate */
// Collect short mono blocks on the audio thread. No microphone data goes to the output.
class VoiceCapture extends AudioWorkletProcessor {
  constructor(options) {
    super();
    this.frames = Math.max(128, Math.round(sampleRate * options.processorOptions.frameMs / 1000));
    this.buffer = new Float32Array(this.frames);
    this.offset = 0;
    this.finished = false;
    this.port.onmessage = () => {
      this.finished = true;
      if (this.offset) this.send();
      this.port.postMessage(null);
    };
  }

  send() {
    const block = this.offset === this.frames ? this.buffer : this.buffer.slice(0, this.offset);
    this.port.postMessage(block, [block.buffer]);
    this.buffer = new Float32Array(this.frames);
    this.offset = 0;
  }

  process(inputs, outputs) {
    if (this.finished) return false;
    // A silent source may have no input channels (notably in Firefox).
    // Its time still counts toward the end of the current utterance. The
    // output buffer is initialized to silence.
    const samples = inputs[0]?.[0] ?? outputs[0][0];
    for (let i = 0; i < samples.length;) {
      const n = Math.min(samples.length - i, this.frames - this.offset);
      this.buffer.set(samples.subarray(i, i + n), this.offset);
      i += n;
      this.offset += n;
      if (this.offset === this.frames) this.send();
    }
    return true;
  }
}

registerProcessor('tabitomo-voice-capture', VoiceCapture);
