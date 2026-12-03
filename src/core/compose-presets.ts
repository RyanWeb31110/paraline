import type { ComposeDirection, ComposePresetId } from './types';

export interface ComposePreset {
  id: ComposePresetId;
  label: string;
  enLabel: string;
  roleInstruction: string;
  craftRules: string[];
  showCharLimit: boolean;
  directions: ComposeDirection[];
}

export const X_DIRECTIONS: ComposeDirection[] = [
  {
    id: 'casual',
    name: '地道口语',
    enName: 'Native Casual',
    desc: '像目标语种母语者日常随口发的推，自然松弛、用词地道、不端着',
    prompt:
      'Write like a native {LANG} speaker posting casually on X. Relaxed, natural, idiomatic everyday phrasing, zero translationese.',
  },
  {
    id: 'punchy',
    name: '短平快·金句',
    enName: 'Punchy & Sharp',
    desc: '极简凝练、去掉废话、节奏感强，适合刷屏传播和表达观点',
    prompt:
      'Ultra-concise, sharp, and punchy in {LANG}. Cut every unnecessary word. High-impact phrasing with strong rhythm and memorable takeaway.',
  },
  {
    id: 'insightful',
    name: '专业洞察',
    enName: 'Insightful & Crisp',
    desc: '逻辑清晰、克制有质感，适合技术、产品或行业思考分享',
    prompt:
      'Thoughtful, articulate, and crisp in {LANG} like a respected builder, founder, or researcher on tech/AI X. Clear framing, sharp vocabulary, confident without sounding stiff or corporate.',
  },
  {
    id: 'witty',
    name: '幽默·玩梗',
    enName: 'Witty & Playful',
    desc: '带点机智、轻微自嘲或本地社交网感，轻松有趣、拉近距离',
    prompt:
      'Playful, witty, slightly self-aware or dry-humored in native {LANG} social-media style. Clever and fun without trying too hard or forcing cringe jokes.',
  },
  {
    id: 'engaging',
    name: '强互动·钩子',
    enName: 'Engaging & Hook',
    desc: '更有对话感和开头吸引力，自然引发评论和讨论',
    prompt:
      'Conversational and discussion-friendly in {LANG} with a strong opening hook or natural closing question/invitation that makes people want to reply and share their take.',
  },
];

export const COMPOSE_PRESETS: Record<ComposePresetId, ComposePreset> = {
  x: {
    id: 'x',
    label: 'X / Twitter 推文',
    enLabel: 'X Post',
    roleInstruction:
      'You are an expert native {LANG} X (Twitter) ghostwriter and translator helping a user turn their draft (in any source language) into natural, high-impact {LANG} posts directly on X.',
    craftRules: [
      'Sound 100% native to {LANG} X (Twitter): zero translationese, zero stiff textbook prose, zero cheesy corporate fluff.',
      'Translate slang, idioms, and memes by cultural effect in {LANG}, never word-for-word.',
      'Aim to stay within X length norms (280 weighted chars) unless the draft itself is a long-form post.',
    ],
    showCharLimit: true,
    directions: X_DIRECTIONS,
  },
  github: {
    id: 'github',
    label: 'GitHub 工程协作',
    enLabel: 'GitHub / OSS',
    roleInstruction:
      'You are a senior Staff Engineer helping a developer turn their draft (in any language) into crystal-clear, idiomatic {LANG} GitHub issues, PR descriptions, and code review comments.',
    craftRules: [
      'Sound like an experienced open-source engineer writing in {LANG}: clear, respectful, low-ego, and technically precise.',
      'Preserve code blocks, backticks, file paths, error logs, issue/PR numbers (#123), and @mentions verbatim.',
      'Use clean Markdown formatting (bullet points or short paragraphs) when it improves scannability.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'gh-concise',
        name: '简洁直给',
        enName: 'Concise Dev',
        desc: '直奔主题、信息密度高，适合日常 PR 评论和快速沟通',
        prompt: 'Direct, crisp, engineering-first phrasing in {LANG}. Minimal fluff while staying polite and clear.',
      },
      {
        id: 'gh-polite',
        name: '礼貌协作',
        enName: 'Polite Maintainer',
        desc: '友善、有同理心，适合和开源维护者或跨国同事交流',
        prompt: 'Warm, appreciative, collaborative open-source tone in {LANG} that builds goodwill without sounding overly formal.',
      },
      {
        id: 'gh-structured',
        name: '结构清晰',
        enName: 'Structured Issue/RFC',
        desc: '分点清楚、因果明确，适合报 Bug、提 Feature 或写 RFC',
        prompt: 'Well-structured {LANG} with crisp Markdown bullets or clear problem/proposal framing for effortless reading.',
      },
      {
        id: 'gh-review',
        name: '建设性建议',
        enName: 'Constructive Review',
        desc: '委婉指出问题并给方案，适合 Code Review 提意见',
        prompt: 'Thoughtful, non-confrontational code review tone in {LANG} offering clear suggestions.',
      },
      {
        id: 'gh-casual',
        name: '轻松社区感',
        enName: 'Friendly OSS',
        desc: '自然松弛的开发者口吻，像熟人一起修 Bug',
        prompt: 'Relaxed, natural developer conversation style in {LANG} as used in active modern open-source repos.',
      },
    ],
  },
  community: {
    id: 'community',
    label: 'Reddit / HN / PH 社区',
    enLabel: 'Community',
    roleInstruction:
      'You are an experienced tech community member helping a builder turn their draft (in any language) into authentic, non-promotional {LANG} posts and replies on Reddit, Hacker News, and Product Hunt.',
    craftRules: [
      'Sound like a genuine human community member writing in {LANG} — zero marketing buzzwords, zero press-release tone.',
      'Be honest, grounded, and culturally fluent in native {LANG} online discourse.',
      'Preserve links, product names, metrics, and formatting accurately.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'cm-native',
        name: '真实网友口吻',
        enName: 'Authentic Native',
        desc: '像常年混迹海外社区的母语用户，自然接地气',
        prompt: 'Genuine, natural everyday community commenter voice in {LANG}. Candid, zero hype.',
      },
      {
        id: 'cm-sharp',
        name: '观点犀利',
        enName: 'Sharp & Direct',
        desc: '一针见血、逻辑硬核，适合深度技术/产品讨论',
        prompt: 'Analytical, concise, intellectually sharp style in {LANG}. Clear thesis, zero filler.',
      },
      {
        id: 'cm-builder',
        name: '独立开发者分享',
        enName: 'Show HN / Builder',
        desc: '真诚分享踩坑与架构思路，不让人觉得在硬广',
        prompt: 'Humble, transparent indie builder voice in {LANG} sharing lessons learned and trade-offs without sounding salesy.',
      },
      {
        id: 'cm-helpful',
        name: '干货解答',
        enName: 'Helpful Breakdown',
        desc: '条理清楚、乐于助人，容易收获高赞回复',
        prompt: 'Practical, well-organized, genuinely helpful explanation in {LANG} that directly answers the thread.',
      },
      {
        id: 'cm-discuss',
        name: '自然引发讨论',
        enName: 'Discussion Starter',
        desc: '抛出具体问题或开放视角，吸引社区成员认真回帖',
        prompt: 'Curious, conversational framing in {LANG} that invites thoughtful experiences and debate from the community.',
      },
    ],
  },
  email: {
    id: 'email',
    label: '邮件 / LinkedIn 商务',
    enLabel: 'Email & Work',
    roleInstruction:
      'You are an executive communications specialist helping a professional turn their draft (in any language) into natural, high-trust {LANG} emails, cold outreach, and LinkedIn messages.',
    craftRules: [
      'Sound natural, clear, and modern in {LANG} — avoid archaic textbook clichés.',
      'Respect the recipient’s time with clear intent and easy-to-scan phrasing.',
      'Keep names, dates, links, and commitments exact.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'em-warm',
        name: '自然高效',
        enName: 'Warm & Crisp',
        desc: '现代科技公司最常用的商务口吻，友好又利落',
        prompt: 'Modern workplace tone in {LANG}: friendly, human, clear, and respectful of time.',
      },
      {
        id: 'em-brief',
        name: '极简快讯',
        enName: 'Executive Brief',
        desc: '两三句说完核心事项与下一步，高管最爱看',
        prompt: 'Ultra-scannable executive brevity in {LANG}. Lead with the key point and clear ask in minimal words.',
      },
      {
        id: 'em-formal',
        name: '正式得体',
        enName: 'Formal & Polished',
        desc: '严谨礼貌、措辞讲究，适合对外合作、大客户或重要邮件',
        prompt: 'Polished, dignified, formal professional {LANG} suitable for external partners or executives.',
      },
      {
        id: 'em-outreach',
        name: '破冰建联',
        enName: 'Friendly Outreach',
        desc: '有温度不讨好、不模板化，适合 Cold Email / LinkedIn 搭讪',
        prompt: 'Personable, low-pressure outreach in {LANG} that feels individually written rather than templated.',
      },
      {
        id: 'em-pushback',
        name: '温和有边界',
        enName: 'Polite Pushback',
        desc: '婉拒、催进度或谈条件时既礼貌又坚定',
        prompt: 'Diplomatic yet firm phrasing in {LANG} for saying no, setting boundaries, or following up gracefully.',
      },
    ],
  },
  general: {
    id: 'general',
    label: '全网通用写作',
    enLabel: 'General Writing',
    roleInstruction:
      'You are an expert native {LANG} editor and translator helping a user express their draft (written in any language) naturally and idiomatically in {LANG} on any website.',
    craftRules: [
      'Zero translationese — write as a native {LANG} speaker would naturally express the same intent.',
      'Preserve URLs, technical terms, numbers, names, and line breaks.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'gn-natural',
        name: '自然地道',
        enName: 'Natural Everyday',
        desc: '最稳妥自然的日常母语表达，几乎任何场合都适用',
        prompt: 'Smooth, natural, idiomatic everyday {LANG} with zero translationese.',
      },
      {
        id: 'gn-concise',
        name: '简明精炼',
        enName: 'Short & Clear',
        desc: '去冗余、短句直达重点，阅读零负担',
        prompt: 'Short, punchy, and crystal clear {LANG}. Trim every redundant word.',
      },
      {
        id: 'gn-pro',
        name: '专业严谨',
        enName: 'Clear & Professional',
        desc: '表达准确、逻辑克制，适合工作文档与正式评论',
        prompt: 'Articulate, precise, professional {LANG} with strong clarity and poise.',
      },
      {
        id: 'gn-friendly',
        name: '亲切友善',
        enName: 'Warm & Friendly',
        desc: '语气柔和拉近距离，适合交流互动与感谢反馈',
        prompt: 'Approachable, warm, conversational {LANG} that feels genuinely friendly.',
      },
      {
        id: 'gn-expressive',
        name: '更有表现力',
        enName: 'Vivid & Expressive',
        desc: '用词更鲜活有感染力，适合分享观点和故事',
        prompt: 'Engaging, vivid, nuanced {LANG} with strong flow and persuasive energy.',
      },
    ],
  },
};

export function detectPresetForHost(hostname: string): ComposePresetId {
  const h = hostname.toLowerCase();
  if (h === 'x.com' || h.endsWith('.x.com') || h === 'twitter.com' || h.endsWith('.twitter.com')) return 'x';
  if (h === 'github.com' || h.endsWith('.github.com') || h === 'gitlab.com') return 'github';
  if (
    h === 'reddit.com' ||
    h.endsWith('.reddit.com') ||
    h === 'news.ycombinator.com' ||
    h === 'producthunt.com' ||
    h.endsWith('.producthunt.com') ||
    h === 'v2ex.com' ||
    h.endsWith('.v2ex.com')
  ) {
    return 'community';
  }
  if (
    h === 'mail.google.com' ||
    h === 'outlook.live.com' ||
    h === 'outlook.office.com' ||
    h === 'linkedin.com' ||
    h.endsWith('.linkedin.com')
  ) {
    return 'email';
  }
  return 'general';
}

export function extractPageContextForPreset(presetId: ComposePresetId, doc: Document): string {
  try {
    if (presetId === 'github') {
      const title =
        doc.querySelector<HTMLElement>('.js-issue-title, [data-testid="issue-title"], h1 bdi')?.innerText?.trim() || '';
      const firstBody =
        doc.querySelector<HTMLElement>('.comment-body, [data-testid="issue-body"]')?.innerText?.trim() || '';
      return [title ? `Title: ${title}` : '', firstBody ? firstBody.slice(0, 1200) : ''].filter(Boolean).join('\n\n');
    }
    if (presetId === 'community') {
      const title =
        doc.querySelector<HTMLElement>('h1, .titleline a, [slot="title"]')?.innerText?.trim() || doc.title || '';
      return title ? `Thread title: ${title}` : '';
    }
    if (presetId === 'email') {
      const subject =
        doc.querySelector<HTMLInputElement>('input[name="subjectbox"]')?.value?.trim() ||
        doc.querySelector<HTMLElement>('h2.hP')?.innerText?.trim() ||
        '';
      return subject ? `Subject: ${subject}` : '';
    }
    return doc.title ? `Page: ${doc.title}` : '';
  } catch {
    return '';
  }
}
