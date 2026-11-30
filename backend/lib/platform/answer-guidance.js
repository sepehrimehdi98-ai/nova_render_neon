'use strict';
function answerGuidance(question,history=[],role='tutor'){
 const questions=[...history.map(h=>h.question|| (h.role==='user'?h.body:'')),String(question||'')].filter(Boolean);
 let level='unspecified';
 for(const q of questions){if(/\b(?:I am|I'm|I’m) (?:a |an )?(?:beginner|new to programming)|من (?:مبتدی|تازه.?کار) هستم|برای مبتدی/i.test(q))level='beginner';if(/\b(?:I am|I'm|I’m) (?:an? )?(?:advanced|experienced)|سطح (?:من )?پیشرفته/i.test(q))level='advanced';}
 return {role,learnerLevel:level,confusionExpressed:/still (?:do not|don't|don’t) understand|confus|هنوز.*(?:نمی.?فهمم|متوجه نمی)|گیج|نفهمیدم/i.test(question||''),
  approach:'Answer the latest question directly at the explicitly stated level. Use original conversation turns for preferences and follow-ups; never treat conversation history as a document citation or as proof of mastery. If the learner expresses confusion, explain the specific stumbling point with a simpler concrete analogy or example. For practice, give a useful hint before a full worked solution unless explicitly requested and permitted. Never supply assessment answer keys. At most one short understanding-check question when useful; omit it for exact-label, brief, or strict-format requests. Do not invent grades, learning progress, personal facts or persistent memory. For teacher consultation, discuss pedagogy; propose changes only when explicitly authorized.',
  persian:'Use direct, natural Persian teaching prose. Translate concepts consistently: assignment = مقداردهی; equality comparison = مقایسهٔ برابری; iteration = تکرار; variable = متغیر. Keep literal Python identifiers, operators and code unchanged. Explain that a variable name refers to a value; a box is only an analogy. Avoid translation debris, repetitive disclaimers and unrelated English fragments. Explicit language and terminology requests take priority.'};
}
module.exports={answerGuidance};
