const mostSentences = 4;
const fewestSentences = 2;
// Room for four ordinary sentences, or for two long ones.
const comfortable = 420;
const longestSentence = 320;

const sentenceSplitter = new Intl.Segmenter('en', { granularity: 'sentence' });

/** Tables, quotes, code, headings and app directives say nothing in short. */
const withoutExtras = (markdown) =>
  markdown
    .replace(/```[\s\S]*?(```|$)/g, '')
    .replace(/<(\w+)[^>]*>[\s\S]*?<\/\1>/g, '')
    .replace(/^\s*(\||>|#|::|---|!\[).*$/gm, '');

const plain = (line) =>
  line
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/\*\*|__|`/g, '')
    .replace(/\s+/g, ' ')
    .trim();

function sentencesOf(line) {
  const sentences = [];
  for (const { segment } of sentenceSplitter.segment(line)) {
    const last = sentences.at(-1);
    // The splitter takes "St. " and "e.g. " for an end.
    if (last && /\b([A-Z]?[a-z]{1,2}|vs|approx|e\.g|i\.e)\. ?$/.test(last))
      sentences[sentences.length - 1] = `${last}${segment}`;
    else sentences.push(segment);
  }
  return sentences.map((sentence) => sentence.trim()).filter(Boolean);
}

const clip = (sentence) =>
  sentence.length <= longestSentence
    ? sentence
    : `${sentence.slice(0, longestSentence).replace(/\s+\S*$/, '')}…`;

/**
 * The first 2 to 4 sentences of an agent's message, which by habit say what it
 * did and how that went. List items only fill up a message that says too little.
 */
export function summarize(markdown) {
  const prose = [];
  const items = [];
  for (const line of withoutExtras(markdown).split('\n')) {
    const item = line.match(/^\s*(?:[-*•◦]|\d+[.)])\s+(.*)$/);
    const text = plain(item ? item[1] : line);
    // A line without an end is a heading, or leads into a list.
    const isLeadIn = !item && !/[.!?…)”"]$/.test(text);
    if (text === '' || isLeadIn) continue;
    (item ? items : prose).push(...sentencesOf(text));
  }
  const chosen = [];
  for (const sentence of [
    ...prose,
    ...(prose.length < fewestSentences ? items.slice(0, 2) : []),
  ]) {
    const length = [...chosen, sentence].join(' ').length;
    const isFull =
      chosen.length === mostSentences ||
      (chosen.length >= fewestSentences && length > comfortable);
    if (isFull) break;
    chosen.push(clip(sentence));
  }
  const summary = chosen.join(' ') || clip(plain(withoutExtras(markdown)));
  return summary.replace(/:$/, '.');
}
