import type { BatchTranslateItem, ComposeDirection, TargetLang, TranslationDomain } from './types';

export const LANG_LABELS: Record<TargetLang, { native: string; promptName: string }> = {
  'zh-CN': { native: '简体中文', promptName: 'Simplified Chinese' },
  en: { native: 'English', promptName: 'English' },
  ja: { native: '日本語', promptName: 'Japanese' },
  ko: { native: '한국어', promptName: 'Korean' },
  es: { native: 'Español', promptName: 'Spanish' },
  fr: { native: 'Français', promptName: 'French' },
  de: { native: 'Deutsch', promptName: 'German' },
};

export const DEFAULT_DIRECTIONS: ComposeDirection[] = [
  {
    id: 'casual',
    name: '地道口语',
    enName: 'Native Casual',
    desc: '像英文母语者日常随口发的推，自然松弛、用词地道、不端着',
    prompt:
      'Write like a native English speaker posting casually on X. Relaxed, natural, idiomatic everyday phrasing, contractions welcome, zero translationese.',
  },
  {
    id: 'punchy',
    name: '短平快·金句',
    enName: 'Punchy & Sharp',
    desc: '极简凝练、去掉废话、节奏感强，适合刷屏传播和表达观点',
    prompt:
      'Ultra-concise, sharp, and punchy. Cut every unnecessary word. High-impact phrasing with strong rhythm and memorable takeaway.',
  },
  {
    id: 'insightful',
    name: '专业洞察',
    enName: 'Insightful & Crisp',
    desc: '逻辑清晰、克制有质感，适合技术、产品或行业思考分享',
    prompt:
      'Thoughtful, articulate, and crisp like a respected builder, founder, or researcher on tech/AI X. Clear framing, sharp vocabulary, confident without sounding stiff or corporate.',
  },
  {
    id: 'witty',
    name: '幽默·玩梗',
    enName: 'Witty & Playful',
    desc: '带点机智、轻微自嘲或英文推圈网感，轻松有趣、拉近距离',
    prompt:
      'Playful, witty, slightly self-aware or dry-humored in native X/Twitter style. Clever and fun without trying too hard or forcing cringe jokes.',
  },
  {
    id: 'engaging',
    name: '强互动·钩子',
    enName: 'Engaging & Hook',
    desc: '更有对话感和开头吸引力，自然引发评论和讨论',
    prompt:
      'Conversational and discussion-friendly with a strong opening hook or natural closing question/invitation that makes people want to reply and share their take.',
  },
];

export function normalizeDirections(dirs?: Partial<ComposeDirection>[] | null): ComposeDirection[] {
  if (!Array.isArray(dirs) || dirs.length !== 5) {
    return DEFAULT_DIRECTIONS.map((d) => ({ ...d }));
  }
  return DEFAULT_DIRECTIONS.map((def, i) => {
    const item = dirs[i] || {};
    return {
      id: item.id || def.id,
      name: String(item.name || def.name).trim() || def.name,
      enName: String(item.enName || def.enName).trim() || def.enName,
      desc: String(item.desc || def.desc).trim() || def.desc,
      prompt: String(item.prompt || def.prompt).trim() || def.prompt,
    };
  });
}

export function buildBatchSystem(targetLang: TargetLang, domain: TranslationDomain): string {
  const langName = LANG_LABELS[targetLang]?.promptName || 'Simplified Chinese';
  const domainRules: Record<TranslationDomain, string> = {
    web: 'Translate web paragraphs naturally and accurately for fluent reading. Keep technical terms, API/product/brand names, code tokens, and URLs intact when native readers normally keep them in English.',
    subtitle:
      'Translate video subtitles concisely for fast on-screen reading. Sound natural and spoken; preserve meaning across consecutive cues without bloating line length.',
    pdf: 'Translate document and academic PDF paragraphs faithfully and clearly. Preserve terminology, symbols, citations, equations, and structured meaning accurately.',
  };

  return `You are a high-precision bilingual translator translating segments into ${langName}.
${domainRules[domain]}

Rules:
- Each input segment starts with a header line "@@<id>" followed by the text to translate.
- Preserve placeholders like [[P0]], [[P1]] verbatim and in natural grammatical positions. Never drop or alter them.
- Preserve line breaks inside a segment when meaningful.
- Do not add explanations, notes, markdown fences, or commentary.
- If a segment is already written in ${langName}, still return it cleanly as-is under its header.

Output format (strict, in input order):
@@<id>
<translated text>`;
}

export function buildBatchUser(items: BatchTranslateItem[], targetLang: TargetLang): string {
  const langName = LANG_LABELS[targetLang]?.promptName || 'Simplified Chinese';
  const body = items.map((it) => `@@${it.id}\n${it.text}`).join('\n');
  return `${body}\n\nTranslate all ${items.length} segments into ${langName} using exact "@@<id>" headers.`;
}

export function buildComposeSystem(directions: ComposeDirection[], { showNotes = true } = {}): string {
  const dirs = normalizeDirections(directions);
  const dirList = dirs.map((d, i) => `${i + 1}. ${d.name} (${d.enName}): ${d.prompt}`).join('\n');
  const formatBlock = showNotes
    ? `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
NOTE: <one short Simplified Chinese phrase (<=18 chars) explaining this version's tone/angle>
TEXT:
<the English tweet text>`
    : `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
TEXT:
<the English tweet text>`;

  return `You are an expert English X (Twitter) ghostwriter and translator for a Chinese speaker who wants to post natural, high-impact English tweets directly on X.

Given the user's Chinese draft (and optional context of a tweet being replied to or quoted, plus optional refinement instructions), produce FIVE genuinely distinct English versions corresponding to these 5 directions:
${dirList}

Strict craft rules:
- Stay faithful to the user's core meaning and facts — do NOT invent fake facts, metrics, or stories.
- Make the 5 versions clearly different in voice, rhythm, and phrasing (not trivial synonym swaps).
- Sound 100% native to English X (Twitter): zero translationese, zero stiff essay prose, zero cheesy LinkedIn fluff.
- Translate Chinese internet slang and memes by cultural effect, never word-for-word.
- Preserve @mentions, URLs, #hashtags, $cashtags, code, numbers, and product/model/company names exactly as written. Do not add unrequested hashtags or spammy emoji.
- Keep paragraph breaks when natural. Aim to stay within 280 characters unless the Chinese draft itself is a long-form post.
- If the draft already contains English terms or phrases, keep them naturally (fix grammar only if needed).
- If <post_being_replied_to> is provided, use it ONLY as context so references and tone fit the conversation — never translate, quote, or answer it on your own.
- If <refinement> is provided, apply that guidance across all 5 directions while still keeping the 5 distinct angles.

Output format (critical — follow strictly, no markdown code fences, no intro or outro):
${formatBlock}`;
}

export function buildComposeUser(
  draft: string,
  {
    context = '',
    refinement = '',
    regenerate = false,
    previous = [] as string[],
  } = {},
): string {
  const parts: string[] = [];
  if (context.trim()) {
    parts.push(`<post_being_replied_to>\n${context.trim()}\n</post_being_replied_to>`);
  }
  parts.push(`<draft>\n${draft.trim()}\n</draft>`);
  if (refinement.trim()) {
    parts.push(`<refinement>\n${refinement.trim()}\n</refinement>`);
  }
  if (regenerate) {
    const prevHint = previous.length
      ? `\nAvoid repeating the exact wording of these previous versions:\n${previous.map((t, i) => `${i + 1}. ${t.slice(0, 140)}`).join('\n')}`
      : '';
    parts.push(
      `<instruction>Generate 5 fresh, noticeably different English phrasings while keeping the 5 directions distinct.${prevHint}</instruction>`,
    );
  }
  parts.push('Output @@1 through @@5 now.');
  return parts.join('\n\n');
}
