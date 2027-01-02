# Extended Nova voice visualizer gallery

Pinned and licensed actual sources:
- [react-ai-voice-visualizer](https://github.com/chevgan/react-ai-voice-visualizer/tree/117859e46f1eab98faf193887ac3f113582c96f0), MIT copyright 2025 chevgan. Preview uses VoiceParticles, modified only to read a stable levelRef, cap frame delta, use a white-surface compositing mode and bound outward travel. No provider, no audio hook used.
- [aura-fx](https://github.com/stas4000/aura-fx/tree/464b3de894b27be4e0a1af2fcd0399c8847302a5), MIT copyright 2026 Bles Software. Preview wraps actual neural-orb and dot-wave shader effects, without modifying shader internals. Smooth state intensity and actual levelRef, constant clock speed to prevent jumps. No mic/network calls.
- [VoiceOrbs](https://github.com/amunozdev/voiceorbs/tree/8b2799917734f52c9293a489e08982ca5b0187e9), MIT copyright 2026 Alexis Munoz. Actual Particles and Aura Field previous candidates as controls.

Controlled synthetic speech amplitude, not real microphone or GPU voice generation. Same Chromium (software WebGL), same mobile viewport, unrecorded ~5s sequence for each, JS raf interval metrics are browser scheduling evidence, not actual GPU throughput or hardware-phone benchmarks. Separate silent browser recordings of new source options. No live deployment changes.

Visual audit correction: the source swarm's fixed radial force and rotational acceleration caused particles to drift outside the finite canvas. Scale target radii/forces to canvas dimensions, preserve swirl and radial outward pulse, cap radius at 40% of canvas and damp outward velocity at the boundary. All new candidates must pass actual screenshot color/central-content checks during every phase; swarm additionally passes sustained high-amplitude and return transitions. This is a presentation-stage adaptation, not upstream release.
