import { COMPOSE_PRESETS, X_DIRECTIONS } from './compose-presets';
import type { BatchTranslateItem, ComposeDirection, ComposePresetId, TargetLang, TranslationDomain } from './types';

export const LANG_LABELS: Record<TargetLang, { native: string; promptName: string }> = {
  'zh-CN': { native: '简体中文', promptName: 'Simplified Chinese' },
  en: { native: 'English', promptName: 'English' },
  ja: { native: '日本語', promptName: 'Japanese' },
  ko: { native: '한국어', promptName: 'Korean' },
  es: { native: 'Español', promptName: 'Spanish' },
  fr: { native: 'Français', promptName: 'French' },
  de: { native: 'Deutsch', promptName: 'German' },
};

export const DEFAULT_DIRECTIONS: ComposeDirection[] = X_DIRECTIONS;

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

export function buildComposeSystem(
  directions: ComposeDirection[],
  { showNotes = true, presetId = 'x' as ComposePresetId } = {},
): string {
  const preset = COMPOSE_PRESETS[presetId] || COMPOSE_PRESETS.x;
  const dirs = presetId === 'x' ? normalizeDirections(directions) : directions.length === 5 ? directions : preset.directions;
  const dirList = dirs.map((d, i) => `${i + 1}. ${d.name} (${d.enName}): ${d.prompt}`).join('\n');
  const formatBlock = showNotes
    ? `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
NOTE: <one short Simplified Chinese phrase (<=18 chars) explaining this version's tone/angle>
TEXT:
<the English text>`
    : `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
TEXT:
<the English text>`;

  const presetRules = preset.craftRules.map((r) => `- ${r}`).join('\n');

  return `${preset.roleInstruction}

Given the user's Chinese draft (and optional context of the post/thread/email being replied to, plus optional refinement instructions), produce FIVE genuinely distinct English versions corresponding to these 5 directions:
${dirList}

Strict craft rules:
- Stay faithful to the user's core meaning and facts — do NOT invent fake facts, metrics, or stories.
- Make the 5 versions clearly different in voice, rhythm, and phrasing (not trivial synonym swaps).
${presetRules}
- Preserve @mentions, URLs, #hashtags, $cashtags, code, numbers, and product/model/company names exactly as written. Do not add unrequested hashtags or spammy emoji.
- Keep paragraph breaks when natural.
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
