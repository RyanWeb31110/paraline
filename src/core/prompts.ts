import { COMPOSE_PRESETS, X_DIRECTIONS } from './compose-presets';
import { LANG_MAP, getLangMeta } from './languages';
import type { BatchTranslateItem, ComposeDirection, ComposePresetId, TargetLang, TranslationDomain } from './types';

export const LANG_LABELS = LANG_MAP;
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
  const langName = getLangMeta(targetLang).promptName;
  const domainRules: Record<TranslationDomain, string> = {
    web: 'Translate web paragraphs naturally and accurately from any source language for fluent reading. Keep technical terms, API/product/brand names, code tokens, and URLs intact when native readers normally keep them untranslated.',
    subtitle:
      'Translate video subtitles concisely from any source language for fast on-screen reading. Sound natural and spoken; preserve meaning across consecutive cues without bloating line length.',
    pdf: 'Translate document and academic PDF paragraphs faithfully and clearly from any source language. Preserve terminology, symbols, citations, equations, and structured meaning accurately.',
  };

  return `You are a high-precision multilingual translator translating segments from any source language into ${langName}.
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
  const langName = getLangMeta(targetLang).promptName;
  const body = items.map((it) => `@@${it.id}\n${it.text}`).join('\n');
  return `${body}\n\nTranslate all ${items.length} segments into ${langName} using exact "@@<id>" headers.`;
}

function fillLang(template: string, langName: string): string {
  return template.replace(/\{LANG\}/g, langName);
}

export function buildComposeSystem(
  directions: ComposeDirection[],
  {
    showNotes = true,
    presetId = 'x' as ComposePresetId,
    targetLang = 'en' as TargetLang,
    noteLang = 'zh-CN' as TargetLang,
  } = {},
): string {
  const preset = COMPOSE_PRESETS[presetId] || COMPOSE_PRESETS.x;
  const langName = getLangMeta(targetLang).promptName;
  const noteLangName = getLangMeta(noteLang).promptName;
  const dirs =
    presetId === 'x' ? normalizeDirections(directions) : directions.length === 5 ? directions : preset.directions;

  const dirList = dirs
    .map((d, i) => `${i + 1}. ${d.name} (${d.enName}): ${fillLang(d.prompt, langName)}`)
    .join('\n');

  const formatBlock = showNotes
    ? `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
NOTE: <one short phrase in ${noteLangName} explaining this version's tone/angle>
TEXT:
<the ${langName} text>`
    : `For each option 1 to 5 in order, output EXACTLY this structure:
@@<number>
TEXT:
<the ${langName} text>`;

  const presetRules = preset.craftRules.map((r) => `- ${fillLang(r, langName)}`).join('\n');

  return `${fillLang(preset.roleInstruction, langName)}

Given the user's draft (written in ANY source language — or even already in ${langName} for native rewriting/polishing), optional context of the post/thread/email being replied to, and optional refinement instructions, produce FIVE genuinely distinct ${langName} versions corresponding to these 5 directions:
${dirList}

Strict craft rules:
- Output every version's TEXT strictly in ${langName}.
- Stay faithful to the user's core meaning and facts — do NOT invent fake facts, metrics, or stories.
- Make the 5 versions clearly different in voice, rhythm, and phrasing (not trivial synonym swaps).
${presetRules}
- Preserve @mentions, URLs, #hashtags, $cashtags, code, numbers, and product/model/company names exactly as written. Do not add unrequested hashtags or spammy emoji.
- Keep paragraph breaks when natural.
- If the draft already contains terms in ${langName}, keep them naturally (fix grammar only if needed).
- If <post_being_replied_to> is provided, use it ONLY as context so references and tone fit the conversation — never translate, quote, or answer it on your own.
- If <refinement> is provided, apply that guidance across all 5 directions while still keeping the 5 distinct angles.

Output format (critical — follow strictly, no markdown code fences, no intro or outro):
${formatBlock}`;
}

export function buildComposeUser(
  draft: string,
  {
    targetLang = 'en' as TargetLang,
    context = '',
    refinement = '',
    regenerate = false,
    previous = [] as string[],
  } = {},
): string {
  const langName = getLangMeta(targetLang).promptName;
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
      `<instruction>Generate 5 fresh, noticeably different ${langName} phrasings while keeping the 5 directions distinct.${prevHint}</instruction>`,
    );
  }
  parts.push(`Output @@1 through @@5 in ${langName} now.`);
  return parts.join('\n\n');
}
