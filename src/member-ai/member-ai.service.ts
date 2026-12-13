import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AuthUserPayload } from '../auth/auth.types.js';
import { MemberAiContextService } from './member-ai-context.service.js';
import {
  memberAiFallbackReply,
  type MemberAiChatLink,
} from './member-ai-fallback.js';

export type MemberAiChatResult = MemberAiChatLink & {
  source: 'llm' | 'fallback';
};

const SYSTEM_PROMPT = `You are Athra Fit’s in-app fitness assistant for gym members in India.
Answer clearly in the user’s language (English, Hindi, or Hinglish).
Give practical fitness and nutrition guidance only — not medical diagnosis.
If they ask for emergencies, chest pain, or serious injury, tell them to seek urgent medical care.
You may mention Athra app areas: Workout (/m/plans?tab=workout), Diet (/m/plans?tab=diet), Stats (/m/plans?tab=stats), Billing (/m/billing), Check-in (/m/check-in), Support (/m/support), Profile (/m/profile).
Prefer the member’s real plan data when answering “what to train today”.
Keep answers under 150 words unless they ask for detail. Be encouraging and specific.`;

@Injectable()
export class MemberAiService {
  private readonly log = new Logger(MemberAiService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly memberContext: MemberAiContextService,
  ) {}

  async chat(
    user: AuthUserPayload,
    message: string,
    history: { role: 'user' | 'assistant'; text: string }[] = [],
  ): Promise<MemberAiChatResult> {
    const trimmed = message.trim();
    const ctx = await this.memberContext.forMember(user);

    if (!trimmed) {
      const fb = memberAiFallbackReply('', ctx);
      return { ...fb, source: 'fallback' };
    }

    const llm = await this.tryLlm(trimmed, history, ctx);
    if (llm) {
      return { text: llm, source: 'llm' };
    }

    const fb = memberAiFallbackReply(trimmed, ctx);
    return { ...fb, source: 'fallback' };
  }

  private apiKey(): string | null {
    const key =
      this.config.get<string>('ATHRA_MEMBER_AI_API_KEY')?.trim() ||
      this.config.get<string>('OPENAI_API_KEY')?.trim() ||
      '';
    return key || null;
  }

  private model(): string {
    return (
      this.config.get<string>('ATHRA_MEMBER_AI_MODEL')?.trim() ||
      'gpt-4o-mini'
    );
  }

  private baseUrl(): string {
    const raw =
      this.config.get<string>('ATHRA_MEMBER_AI_BASE_URL')?.trim() ||
      'https://api.openai.com/v1';
    return raw.replace(/\/$/, '');
  }

  private async tryLlm(
    message: string,
    history: { role: 'user' | 'assistant'; text: string }[],
    ctx: Awaited<ReturnType<MemberAiContextService['forMember']>>,
  ): Promise<string | null> {
    const apiKey = this.apiKey();
    if (!apiKey) return null;

    const contextBlock = ctx
      ? `\n\n--- Member context (use for personalized answers) ---\n${this.memberContext.toPromptBlock(ctx)}`
      : '';

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] =
      [{ role: 'system', content: SYSTEM_PROMPT + contextBlock }];
    for (const turn of history.slice(-10)) {
      messages.push({ role: turn.role, content: turn.text.slice(0, 2000) });
    }
    messages.push({ role: 'user', content: message.slice(0, 2000) });

    const url = `${this.baseUrl()}/chat/completions`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 25_000);

    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model: this.model(),
          temperature: 0.6,
          max_tokens: 480,
          messages,
        }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        this.log.warn(`LLM HTTP ${res.status}: ${body.slice(0, 200)}`);
        return null;
      }
      const json = (await res.json()) as {
        choices?: { message?: { content?: string } }[];
      };
      const text = json.choices?.[0]?.message?.content?.trim();
      return text ? text.slice(0, 2000) : null;
    } catch (err) {
      this.log.warn(`LLM request failed: ${String(err)}`);
      return null;
    } finally {
      clearTimeout(timeout);
    }
  }
}