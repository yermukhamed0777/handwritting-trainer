export const sample = {
  id: 'sample',
  title: 'Mathematics Essentials',
  text: 'Quadratic equations\nPythagorean theorem\nSlope-intercept form\nPower rule\nArea of a circle\nSum of an arithmetic sequence',
  prompts: [
    { topic: 'Algebra', title: 'Write the quadratic formula.', detail: 'Recall the formula for the roots of a quadratic equation in standard form.', hint: 'Start with negative b, then add or subtract a square root.', answer: 'x = (−b ± √(b² − 4ac)) / (2a)', art: 'f(x)' },
    { topic: 'Geometry', title: 'Write the Pythagorean theorem.', detail: 'Relate the two legs of a right triangle to its hypotenuse.', hint: 'Square all three side lengths.', answer: 'a² + b² = c²', art: '△' },
    { topic: 'Algebra', title: 'Write slope-intercept form.', detail: 'Use m for the slope and b for the y-intercept.', hint: 'The slope multiplies x.', answer: 'y = mx + b', art: 'y' },
    { topic: 'Calculus', title: 'Write the power rule.', detail: 'Find the derivative of x raised to the power n.', hint: 'Bring the exponent down and reduce the original exponent by one.', answer: 'd(xⁿ)/dx = nxⁿ⁻¹', art: 'd/dx' },
    { topic: 'Geometry', title: 'Write the area of a circle.', detail: 'Express the area in terms of the radius r.', hint: 'Multiply π by the square of the radius.', answer: 'A = πr²', art: 'π' },
    { topic: 'Sequences', title: 'Write the sum of an arithmetic sequence.', detail: 'Use the first term, last term, and number of terms.', hint: 'Multiply the mean of the first and last terms by the number of terms.', answer: 'Sₙ = n(a₁ + aₙ) / 2', art: 'Σ' },
  ],
};

const equation = /(?:\S\s*(?:=|≈|≠|≤|≥)\s*\S|[∑∫√±∂])/u;
const heading = /^(?:#{1,6}\s+|(?:unit|module|chapter|week|topic|lesson)\s+\d+\b)/i;

export function buildPrompts(text) {
  const prompts = [];
  const seen = new Set();
  let topic = '';
  for (const source of text.split(/\r?\n|\f/)) {
    const line = source.trim().replace(/^(?:[-•*]|\d+[.)])\s+/, '').replace(/\*\*/g, '');
    if (!line || /^\d+$/.test(line) || /^(?:page\s+\d+|course syllabus)$/i.test(line)) continue;
    if (heading.test(line) && !equation.test(line)) {
      topic = line.replace(/^#+\s*/, '').slice(0, 80);
      continue;
    }
    if (seen.has(line.toLowerCase())) continue;
    seen.add(line.toLowerCase());
    const pair = line.match(/^(.{2,85}?)(?::\s*|\s+[—–]\s+|\s+is defined as\s+)(.+)$/);
    const named = pair && !equation.test(pair[1]);
    if (equation.test(line)) {
      const subject = named ? pair[1].trim() : (topic || 'this syllabus section');
      prompts.push({
        topic: topic || 'Formula recall',
        title: named ? `Write the formula for “${subject}”.` : `Recall a formula from ${subject}.`,
        detail: named ? 'Write the formula from memory and label any variables you know.' : 'Write a relationship you recall, then compare with the source equation.',
        hint: named ? `Think about the quantities involved in ${subject}.` : 'Think of the quantities and how they relate.',
        answer: (named ? pair[2] : line).trim().slice(0, 1600), art: 'ƒ',
      });
    } else if (named && pair[2].trim().length > 3) {
      prompts.push({
        topic: topic || 'Definition',
        title: `Explain “${pair[1].trim()}”.`,
        detail: 'Write the definition or main idea in your own words.',
        hint: 'Recall the key terms from this part of your syllabus.',
        answer: pair[2].trim().slice(0, 1600), art: '✎',
      });
    } else if (line.length >= 4) {
      prompts.push({
        topic: topic || 'Topic recall',
        title: 'Write what you remember about this topic.',
        detail: line.slice(0, 240),
        hint: 'Start with one key idea, then add an example or formula if you remember one.',
        answer: '', art: '✎',
      });
    }
    if (prompts.length === 120) break;
  }
  if (!prompts.length && topic) {
    prompts.push({ topic: 'Topic recall', title: `Summarize “${topic}”.`, detail: 'Write three key ideas from this syllabus topic.', hint: 'Start with a definition or example.', answer: '', art: '✎' });
  }
  return prompts;
}
