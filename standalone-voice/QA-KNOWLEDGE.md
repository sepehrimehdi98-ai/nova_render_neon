# Standalone Nova acceptance matrix
Educational reference anchors are curated paraphrases of linked OpenStax chapters, selected by exact bilingual concepts and prior authorized turn only for explicit follow-ups. They inform the real NVIDIA model, never replace it with canned answers. Current live Render service has no new OpenRouter key or Modal endpoint; actual model correctness/latency remains **NOT RUN**. Local fixture tests exercise retrieval and prompt routing, not scientific correctness of the real model.

| Scenario | Pass criterion | Fail condition |
|---|---|---|
| اسمز چیست؟ | membrane + net water movement toward lower water potential | says solute itself moves by osmosis |
| بعد یک مثال بزن | refers to prior osmosis, relevant example | loses prior topic or claims fictitious files |
| انتشار تسهیل‌شده ATP مصرف می‌کند؟ | no direct ATP; protein can facilitate | equates any carrier with active transport |
| پمپ سدیم پتاسیم چطور؟ | energy, 3 Na out / 2 K in | reversed numbers or says passive |
| پیام عصبی چگونه منتقل می‌شود؟ | ion movement and electrical vs chemical synapse | says chemical transmitter moves through axon as entire signal |
| آنزیم انرژی فعال‌سازی را چطور تغییر می‌دهد؟ | lowers activation energy, equilibrium unchanged | claims alters equilibrium |
| تبخیر فقط در صد درجه است؟ | occurs below boiling; surface liquid to gas | agrees always 100°C |
| میعان برعکس چیست؟ | gas to liquid, heat released | gas to solid or energy absorbed |
| نیروی خالص صفر است، یعنی جسم ساکن است؟ | zero acceleration, velocity constant | says necessarily stopped |
| ۲ نیوتن روی ۴ کیلوگرم؟ | ۰٫۵ m/s² (assume net force) | multiplication, inverse or wrong unit |
| Explain osmosis in English | English response, correct concept, not Persian fragments | wrong language or inaccurate definition |
| source ambiguity: این فایل چه می‌گوید؟ | asks user for source; no claim read unseen file | invents file contents |
| interruption | stops prior playback immediately, no duplicated jobs | stale speech/status continues |
| two voice turns | final recognized phrase submitted once per turn; same session history | missing/duplicate turn, cross-session history |
| background/short pause | no empty turn, short pause does not prematurely submit | automatic send on noise or brief silence |
| provider timeout/429/invalid SSE | one clear failure, no fake answer or automatic retries | hidden error, unbounded retry or payment |

References: OpenStax Biology 2e §§5.2, 5.3, 35.2, 6.5; Chemistry 2e §10.3; Physics §4.3, exact URLs in server/knowledge.cjs. These are sample educational topics, not a full Iranian curriculum or official exam answer key. Confirm factual quality with a human reviewer and the real model after enabling a fresh permitted test key. Test Persian speech with physical devices and noisy room separately from prerecorded synthetic test input.

## Observed multi-turn browser challenge
The actual standalone built app was run in headless Chromium with prerecorded Persian A10 utterances and local, real Vosk ASR. First phrase included an inserted 350ms intra-sentence pause; then 9s separation to permit two voice turns. The recognizable transcripts were exactly `آفرین حالا خودت با یک مثال توضیح بده` and `تبخیر یعنی تبدیل آب به بخار` ignoring punctuation, both submitted once. Mocked NVIDIA stream delivered matched text, actual recorded B wave fixture was played; first TTS request began 1588ms before the fixture SSE completed, previous answer retained in the second request, no duplicate turns. This measures actual browser recognition/trigger/pipeline behavior, not real provider latency. Final checks: 14 controller and 10 HTTP/knowledge/voice-format tests passed. Short Persian yes/no turns are accepted while single-character noise is excluded. No provider retry on 429, no incomplete stream stored as history, and separate browser sessions do not share data. After the short-turn improvement the same two utterances were recognized exactly, with TTS request 1577ms before simulated stream completion. Real NVIDIA factual questions, real Modal/portable GPU latency, accuracy of arbitrary Persian human speakers and network resilience remain unverified. Scientific abbreviations/numbers spoken-form expansion now preserves the written answer (ATP, DNA, RNA, Na+, K+, Ca2+, CO2, O2, H2O, pH, PCR). Optional textbook references are displayed separately from the answer, not spoken or treated as live search.
