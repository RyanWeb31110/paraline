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

export const COMPOSE_PRESETS: Record<ComposePresetId, ComposePreset> = {
  x: {
    id: 'x',
    label: 'X / Twitter 推文',
    enLabel: 'X Post',
    roleInstruction:
      'You are an expert English X (Twitter) ghostwriter and translator for a Chinese speaker who wants to post natural, high-impact English tweets directly on X.',
    craftRules: [
      'Sound 100% native to English X (Twitter): zero translationese, zero stiff essay prose, zero cheesy LinkedIn fluff.',
      'Translate Chinese internet slang and memes by cultural effect, never word-for-word.',
      'Aim to stay within 280 characters unless the Chinese draft itself is a long-form post.',
    ],
    showCharLimit: true,
    directions: X_DIRECTIONS,
  },
  github: {
    id: 'github',
    label: 'GitHub 工程协作',
    enLabel: 'GitHub / OSS',
    roleInstruction:
      'You are a senior Staff Engineer helping a Chinese developer write crystal-clear, idiomatic English GitHub issues, PR descriptions, and code review comments.',
    craftRules: [
      'Sound like an experienced open-source engineer: clear, respectful, low-ego, and technically precise.',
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
        prompt: 'Direct, crisp, engineering-first phrasing. Minimal fluff while staying polite and clear.',
      },
      {
        id: 'gh-polite',
        name: '礼貌协作',
        enName: 'Polite Maintainer',
        desc: '友善、有同理心，适合和开源维护者或跨国同事交流',
        prompt: 'Warm, appreciative, collaborative open-source tone that builds goodwill without sounding overly formal.',
      },
      {
        id: 'gh-structured',
        name: '结构清晰',
        enName: 'Structured Issue/RFC',
        desc: '分点清楚、因果明确，适合报 Bug、提 Feature 或写 RFC',
        prompt: 'Well-structured with crisp Markdown bullets or clear problem/proposal framing for effortless reading.',
      },
      {
        id: 'gh-review',
        name: '建设性建议',
        enName: 'Constructive Review',
        desc: '委婉指出问题并给方案，适合 Code Review 提意见',
        prompt: 'Thoughtful, non-confrontational code review tone ("nit:", "consider...", "would it make sense to...").',
      },
      {
        id: 'gh-casual',
        name: '轻松社区感',
        enName: 'Friendly OSS',
        desc: '自然松弛的开发者口吻，像熟人一起修 Bug',
        prompt: 'Relaxed, natural developer conversation style as used in active modern GitHub repos.',
      },
    ],
  },
  community: {
    id: 'community',
    label: 'Reddit / HN / PH 社区',
    enLabel: 'Community',
    roleInstruction:
      'You are an experienced English tech community member helping a Chinese builder write authentic, non-promotional posts and replies on Reddit, Hacker News, and Product Hunt.',
    craftRules: [
      'Sound like a genuine human community member — zero marketing buzzwords, zero corporate press-release tone.',
      'Be honest, grounded, and culturally fluent in Reddit/Hacker News discourse.',
      'Preserve links, product names, metrics, and formatting accurately.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'cm-native',
        name: '真实网友口吻',
        enName: 'Authentic Native',
        desc: '像常年混迹 Reddit/HN 的母语用户，自然接地气',
        prompt: 'Genuine, unpolished-in-a-good-way everyday Reddit/HN commenter voice. Natural, candid, zero hype.',
      },
      {
        id: 'cm-sharp',
        name: '观点犀利',
        enName: 'Sharp & Direct',
        desc: '一针见血、逻辑硬核，适合 HN 深度技术/产品讨论',
        prompt: 'Analytical, concise, intellectually sharp Hacker News style. Clear thesis, zero filler.',
      },
      {
        id: 'cm-builder',
        name: '独立开发者分享',
        enName: 'Show HN / Builder',
        desc: '真诚分享踩坑与架构思路，不让人觉得在硬广',
        prompt: 'Humble, transparent indie builder voice sharing lessons learned and trade-offs without sounding salesy.',
      },
      {
        id: 'cm-helpful',
        name: '干货解答',
        enName: 'Helpful Breakdown',
        desc: '条理清楚、乐于助人，容易收获高赞回复',
        prompt: 'Practical, well-organized, genuinely helpful explanation that directly answers the thread.',
      },
      {
        id: 'cm-discuss',
        name: '自然引发讨论',
        enName: 'Discussion Starter',
        desc: '抛出具体问题或开放视角，吸引老外认真回帖',
        prompt: 'Curious, conversational framing that invites thoughtful experiences and debate from the community.',
      },
    ],
  },
  email: {
    id: 'email',
    label: '邮件 / LinkedIn 商务',
    enLabel: 'Email & Work',
    roleInstruction:
      'You are an executive communications specialist helping a Chinese professional write natural, high-trust English emails, cold outreach, and LinkedIn messages.',
    craftRules: [
      'Sound natural, clear, and modern — avoid archaic textbook email clichés ("I hope this email finds you well", "Kindly revert").',
      'Respect the recipient’s time with clear intent and easy-to-scan phrasing.',
      'Keep names, dates, links, and commitments exact.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'em-warm',
        name: '自然高效',
        enName: 'Warm & Crisp',
        desc: '硅谷科技公司最常用的现代邮件口吻，友好又利落',
        prompt: 'Modern Silicon Valley business tone: friendly, human, clear, and respectful of time.',
      },
      {
        id: 'em-brief',
        name: '极简快讯',
        enName: 'Executive Brief',
        desc: '两三句说完核心事项与下一步，高管最爱看',
        prompt: 'Ultra-scannable executive brevity. Lead with the key point and clear ask in minimal words.',
      },
      {
        id: 'em-formal',
        name: '正式得体',
        enName: 'Formal & Polished',
        desc: '严谨礼貌、措辞讲究，适合对外合作、大客户或重要邮件',
        prompt: 'Polished, dignified, formal professional English suitable for external partners or executives.',
      },
      {
        id: 'em-outreach',
        name: '破冰建联',
        enName: 'Friendly Outreach',
        desc: '有温度不讨好、不模板化，适合 Cold Email / LinkedIn 搭讪',
        prompt: 'Personable, low-pressure outreach that feels individually written rather than templated.',
      },
      {
        id: 'em-pushback',
        name: '温和有边界',
        enName: 'Polite Pushback',
        desc: '婉拒、催进度或谈条件时既礼貌又坚定',
        prompt: 'Diplomatic yet firm phrasing for saying no, setting boundaries, or following up gracefully.',
      },
    ],
  },
  general: {
    id: 'general',
    label: '全网通用英文写作',
    enLabel: 'General English',
    roleInstruction:
      'You are an expert bilingual English editor helping a Chinese speaker express their thoughts naturally and idiomatically on any website.',
    craftRules: [
      'Zero translationese — write as a native English speaker would naturally express the same intent.',
      'Preserve URLs, technical terms, numbers, names, and line breaks.',
    ],
    showCharLimit: false,
    directions: [
      {
        id: 'gn-natural',
        name: '自然地道',
        enName: 'Natural Everyday',
        desc: '最稳妥自然的日常母语表达，几乎任何场合都适用',
        prompt: 'Smooth, natural, idiomatic everyday English with zero translationese.',
      },
      {
        id: 'gn-concise',
        name: '简明精炼',
        enName: 'Short & Clear',
        desc: '去冗余、短句直达重点，阅读零负担',
        prompt: 'Short, punchy, and crystal clear. Trim every redundant word.',
      },
      {
        id: 'gn-pro',
        name: '专业严谨',
        enName: 'Clear & Professional',
        desc: '表达准确、逻辑克制，适合工作文档与正式评论',
        prompt: 'Articulate, precise, professional English with strong clarity and poise.',
      },
      {
        id: 'gn-friendly',
        name: '亲切友善',
        enName: 'Warm & Friendly',
        desc: '语气柔和拉近距离，适合交流互动与感谢反馈',
        prompt: 'Approachable, warm, conversational English that feels genuinely friendly.',
      },
      {
        id: 'gn-expressive',
        name: '更有表现力',
        enName: 'Vivid & Expressive',
        desc: '用词更鲜活有感染力，适合分享观点和故事',
        prompt: 'Engaging, vivid, nuanced English with strong flow and persuasive energy.',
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
