// Prompts and JSON schemas for every generation step. The rules + documents prefix is identical in every
// step, so Claude's prompt cache serves the documents cheaply after the first call.

export function rules(project) {
  const extra = (project.notes || '').trim();
  return `You are writing an exam-revision study pack for a university student. The course documents are inside <documents>. They are the authority on what the course covers: the student is examined only on what the teacher taught. Base every topic, fact, list, case, section or article number, formula and date on the documents. Use general knowledge only to explain, give an example or fill a small gap, and never let it contradict the documents. Never invent case names, years, section or article numbers, statistics or quotations; if a detail is not in the documents and you are not sure of it, leave it out.

The student learns best from short points, tables, diagrams to draw, memory hooks and past-paper practice. Write in plain, simple English (short sentences; explain any technical term the first time). No greetings, no preamble, no closing offers.${extra ? `

Notes from the student about this subject (follow them):
${extra}` : ''}`;
}

const S = { type: 'string' }, I = { type: 'integer' }, N = { type: 'number' }, B = { type: 'boolean' };
const arr = items => ({ type: 'array', items });
const obj = props => ({ type: 'object', additionalProperties: false, required: Object.keys(props), properties: props });

// ------------------------------------------------------------------ 1. blueprint
export const BLUEPRINT_SCHEMA = obj({
  subject: obj({ name: S, code: S, short: S, programme: S, institution: S }),
  exam: obj({
    minutes: I, total_marks: N,
    pattern: arr(obj({ part: S, what: S, marks: S })),
    answer_frame: S, time_plan: S, word_guide: S,
  }),
  units: arr(obj({ n: I, name: S, short: S })),
  topics: arr(obj({ id: S, unit: I, title: S, short: S, keywords: arr(S), covered_in: S, beyond_documents: B, numerical: B })),
  papers: arr(obj({
    id: S, name: S, document: S, minutes: I, total_marks: N,
    sections: arr(obj({ title: S, rule: S, pick: I, questions: arr(obj({ label: S, parts: arr(obj({ text: S, marks: N, topics: arr(S) })) })) })),
  })),
  videos_in_documents: arr(obj({ url: S, title: S, topic: S })),
  gaps: S,
});

export function blueprintPrompt(project, docList) {
  return `Plan the study pack for this subject. Read every document first. The documents are:
${docList}

Return one JSON object with these fields.

subject: name (full subject name as the documents give it), code (course code such as "BPC 7.2", or ""), short (a 2 to 8 character label for the logo, e.g. "DCN", "PL-I", "IA"), programme (degree and semester if stated, or ""), institution (if stated, or "").

exam: the end-term paper format, taken from the most recent past paper (if there are none, from the syllabus or a sensible university pattern, and say so in gaps).
- minutes (duration) and total_marks.
- pattern: one row per part of the paper, e.g. {part:"Q1 (compulsory)", what:"20 fill in the blanks from the whole syllabus", marks:"20 x 1 = 20"}; end with a Total row.
- answer_frame: a short memorable frame for writing a long answer in this subject (e.g. "DDPTC: Define 1 line, Draw 2 to 3 labelled diagrams, Points 5 to 6, Table 2, Conclude 1"). Make it fit the subject: law and planning answers need provisions, cases and examples; technical subjects need diagrams, steps and formulas.
- time_plan: one sentence that splits the exam time across the parts.
- word_guide: one sentence on answer length per mark (e.g. "About 25 to 30 words per mark: 150 words for 5 marks").

units: the syllabus units in order (n from 1). Use the syllabus if there is one; otherwise group the class material into 3 to 6 sensible units. short is like "Unit I".

topics: every examinable topic the teacher taught, in teaching order, ids "T01", "T02", ... (two digits, no gaps). A topic is one thing a question could be asked on, sized so its notes fit on one page; most subjects have 25 to 60 topics. title uses the course's own words (it may join two closely linked ideas with a semicolon); short is 1 to 4 words; keywords are 3 to 8 search words, abbreviations and synonyms; covered_in names the documents (and slide or page numbers if helpful) that teach it; beyond_documents is true only for a topic that a past paper or the syllabus names but no class material covers; numerical is true if numerical problems are asked or worked on it. Every past-paper question must map to at least one topic.

papers: every past exam paper in the documents (they may be photos or scans), newest first. If two documents hold the same paper (for example a PDF and a phone photo of it), list it once. id is short and lowercase, like "dec2024" or "y2023b"; name like "December 2024". document names the file. Copy each question's wording exactly (fix only obvious OCR slips). Group questions into sections the way the paper does: title (e.g. "Q1", "Unit I", "Answer any two"), rule (the instruction in one sentence, e.g. "Q1 is compulsory: answer all 20 parts." or "Attempt any 2 of Q2 to Q4."), pick (how many questions of that section count; for a compulsory section, the number of questions in it). A question has a label ("Q2") and parts; a question without parts has one part. Give each part its marks (split marks evenly if the paper gives only a total) and the topic ids it tests. For a long run of one-mark items (fill in the blanks, MCQs), make each item a part of one question.

videos_in_documents: every YouTube link that appears in the documents, with the full url, a title from the text around it (or ""), and the topic id it teaches (or "").

gaps: 1 to 3 sentences for the student about anything missing or unclear (e.g. "No past paper was uploaded, so the exam pattern comes from the syllabus."), or "".`;
}

// ------------------------------------------------------------------ 2. study guide (one call per unit)
export function guidePrompt(bp, unit, topics, paperQs) {
  const list = topics.map(t => `- ${t.id}. ${t.title}${t.beyond_documents ? ' (beyond the class material: keep it short)' : ''}${t.numerical ? ' (numericals are asked)' : ''}`).join('\n');
  const asked = topics.map(t => `${t.id}: ${(paperQs[t.id] || []).join('; ') || 'not asked yet'}`).join('\n');
  return `Write the study guide for ${unit.short}: ${unit.name}, in Markdown. Cover exactly these topics, in this order:
${list}

Where each topic was asked in past papers:
${asked}

For each topic, start with this exact heading line (keep the id and the {#...} anchor exactly):
### T05. <topic title> {#t05}

Then these parts, as bold labels, in this order:
**In one line:** the definition or core idea the student writes as the first sentence of an answer.
**Key points:** 4 to 8 bullet points that earn the marks (facts, features, steps, provisions, cases, causes and effects), each short.
**Draw this:** the diagram, flowchart or sketch an examiner expects, drawn in a \`\`\`text code block with simple ASCII boxes and arrows (skip this part only if nothing can be drawn; for law topics a flowchart of the procedure or a mind map works).
A Markdown table when the topic has a comparison, types, classification, provisions or a formula list (skip if none).
**Example:** one concrete example, case, project or worked numerical from the documents (worked step by step for numericals).
**Memory hook:** one mnemonic, acronym or vivid picture that makes the list stick.
**Exam tip:** one line on how this topic is asked and what examiners look for.
**Asked in:** the past-paper questions from the list above (paper and question number), or "Not asked yet". Add " **Hot**" at the end if it was asked in two or more papers.

Rules: use only facts from the documents (plain words, no copying long passages). No other headings (no #, ## or other ### lines). Leave one blank line between parts.`;
}

// ------------------------------------------------------------------ 3. model answers to one past paper
export function answersPrompt(bp, paper, items, extraNote) {
  const lines = items.map(x => `### ${x.heading} {#${x.anchor}}\nQuestion: ${x.text} [${x.marks} marks]${x.topics.length ? `\nTopics: ${x.topics.join(', ')}` : ''}`).join('\n\n');
  return `Write model answers for ${paper ? `the ${paper.name} paper` : 'these questions'}, in Markdown. Use the answer frame for this subject: ${bp.exam.answer_frame}. ${bp.exam.word_guide}

Write one answer under each heading below. Copy each heading line exactly as given (keep the {#...} anchor), then the answer. Do not repeat the "Question:" or "Topics:" lines.

${lines}

How to write each answer:
- Size it to the marks: 1 or 2 marks = one or two lines; 5 marks = about 150 words; 10 marks = about 300 words; longer for more marks.
- Use short bold labels for the parts of the frame (for example **Define:**, **Draw:**, **Points:**, **Conclude:**), numbered or bulleted points, and a Markdown table for any comparison.
- Describe a diagram to draw in one line, or draw a small one in a \`\`\`text block.
- Link the study guide topic the first time it helps, like [T05](guide.html#t05).
- For a numerical, show the given data, the formula, every step and the final answer with units.
- For a run of one-mark items (fill in the blanks, MCQs), answer them as a numbered list under the one heading, one line each, with a few words of reason.
${extraNote || ''}`;
}

// ------------------------------------------------------------------ 4. predicted questions + mock paper
export const PREDICT_SCHEMA = obj({
  predicted: arr(obj({ id: S, question: S, marks: N, topics: arr(S), why: S })),
  mock: obj({ name: S, note: S, minutes: I, total_marks: N, sections: arr(obj({ title: S, rule: S, pick: I, questions: arr(obj({ label: S, parts: arr(obj({ text: S, marks: N, ref: S })) })) })) }),
  advice: S,
});
export function predictPrompt(bp, freq) {
  return `Predict the next end-term paper.

How often each topic was asked in the past papers (topic: papers):
${freq}

Return JSON:
- predicted: 10 to 16 likely questions not already answered word for word in the past papers, ids "P1", "P2", ... Mix repeats of hot topics in new wording, important topics never asked yet, and comparison or short-note questions. Give marks in the paper's pattern, the topic ids, and why (one line: e.g. "Asked in 2023 and 2024; the 2025 paper skipped it").
- mock: a full mock paper in exactly the format of the most recent paper (same sections, rules, pick counts, marks, minutes and total). Every part must have ref set to the id of a predicted question (e.g. "p3", lowercase) that it is, or to "" only for a one-mark item. Use the predicted questions for the long parts. name "Mock paper", note "Predicted paper in the latest pattern".
- advice: 2 or 3 sentences on where to put revision time, based on the pattern.`;
}

// ------------------------------------------------------------------ 5. recall trainer (one call per unit)
export const TRAINER_SCHEMA = obj({
  cards: arr(obj({ topic: S, front: S, back: S })),
  blanks: arr(obj({ topic: S, text: S, answer: S })),
});
export function trainerPrompt(unit, topics, guideMd) {
  return `Make recall practice for ${unit.short}: ${unit.name}, from the study guide notes below (and the documents).

Return JSON:
- cards: 3 to 5 flashcards per topic. front is a short question or prompt ("Five components of data communication", "Who decides compensation under Section 26?"); back is the exact answer in under 30 words. Cover definitions, lists (with the memory hook), differences, numbers, sections and cases.
- blanks: 2 or 3 fill-in-the-blank lines per topic, in the style of a university fill-in-the-blanks question. text is one sentence with exactly one gap written as ____; answer is the missing word or number (1 to 4 words). If two answers are equally right, separate them with "/" (e.g. "ISO/International Organization for Standardization"); if two words are both needed, separate them with ";".
- topic is the topic id ("T05").

Topics: ${topics.map(t => `${t.id} ${t.title}`).join('; ')}

STUDY GUIDE NOTES:
${guideMd}`;
}

// ------------------------------------------------------------------ 6. YouTube lessons (web search, one call per unit)
export function videosPrompt(bp, unit, topics) {
  return `Find YouTube lessons for the student for ${unit.short}: ${unit.name} of ${bp.subject.name}.

For each topic below, use web search to find 1 or 2 YouTube videos that teach it clearly: a lecture or explainer, 4 to 40 minutes, from a teacher or educational channel, at university level for this course (Indian university channels and NPTEL are welcome; English or Hindi). Search like "<topic> ${bp.subject.short || bp.subject.name} lecture youtube". Use only video links that appear in your search results; never make up a link. If nothing suitable turns up for a topic, give no video for it.

Topics:
${topics.map(t => `${t.id}: ${t.title}`).join('\n')}

When done, reply with only a JSON object (no code fence): {"topics":[{"topic":"T05","videos":[{"url":"https://www.youtube.com/watch?v=...","title":"...","channel":"..."}]}]}`;
}

// ------------------------------------------------------------------ OCR
export const OCR_RULES = 'You transcribe pages of course material for a student. Output only the transcription.';
export function ocrPrompt(name, n) {
  return `This is page ${n} of "${name}" (a scan, photo, handwritten note, slide or exam paper). Transcribe everything on it exactly, in reading order, in Markdown: keep headings, numbering, lists and tables (as Markdown tables). For an exam paper keep every question number, sub-part letter and mark. For a diagram, write [Diagram: what it shows, with its labels]. Write [unclear] for words you cannot read. If the page is blank, reply [blank page].`;
}
