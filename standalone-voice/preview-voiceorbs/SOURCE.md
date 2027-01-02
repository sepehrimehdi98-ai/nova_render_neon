# VoiceOrbs visual previews

Upstream code vendored without changing renderer internals, pinned revision [8b2799917734f52c9293a489e08982ca5b0187e9](https://github.com/amunozdev/voiceorbs/tree/8b2799917734f52c9293a489e08982ca5b0187e9).
MIT license — Copyright (c) 2026 Alexis Munoz. See LICENSE.

Three source components: Particles Orb (Canvas), Aura Field (WebGL with documented fallback), Galaxy Orb (Canvas). Nova preview wrapper uses upstream state mapping, size and color props, actual mutable levelRef, and a controlled speech-like level signal. No mic hookup, no provider, no real audio, no live Nova deployment. The gallery UI uses actual Nova voice controls, with the original waveform hidden in this separate preview. Raw screen recordings are silent.

Other researched sources: LiveKit Agents UI [radial/grid/wave](https://github.com/livekit/components-js/tree/main/packages/shadcn/components/agents-ui), Apache-2.0; Three.js [particle waves](https://github.com/mrdoob/three.js/blob/dev/examples/webgl_points_waves.html), MIT; SiriusW823 [Audio-Reactive-Sphere](https://github.com/SiriusW823/Audio-Reactive-Sphere), MIT. These were inspected, not copied into this gallery.
