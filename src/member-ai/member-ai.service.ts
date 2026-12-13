import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role, type AuthUserPayload } from '../auth/auth.types.js';
import type { AthraAiContext } from './athra-ai-context.types.js';
import { MemberAiContextService } from './member-ai-context.service.js';
import type { MemberAiChatLink } from './member-ai-fallback.js';
import { athraAiFallbackReply } from './staff-ai-fallback.js';

export type MemberAiChatResult = MemberAiChatLink & {
  source: 'llm' | 'fallback';
};

const MEMBER_PROMPT = `You are Athra Fit’s in-app assistant for gym members in India.
Answer in the user’s language (English, Hindi, or Hinglish). Not medical diagnosis.
Prefer exact plan and trainer data from context. Under 150 words unless they want detail.`;

const TRAINER_PROMPT = `You are Athra’s assistant for gym trainers in India.
Use the assigned member list from context — quote exact names and counts.
Help with clients, schedule, plans, and messaging. English or Hindi. Under 150 words.`;

const OWNER_PROMPT = `You are Athra’s assistant for gym owners (India).
Answer ONLY from the live context block — quote exact member names, plans, statuses, payment amounts, check-in names.
If they ask for names, list them; never reply with only totals when names are in context.
English or Hindi. Under 200 words unless listing a roster.`;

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
    const ctx = await this.memberContext.forUser(user);

    if (!trimmed) {
      const fb = athraAiFallbackReply('', ctx, history);
      return { ...fb, source: 'fallback' };
    }

    const llm = await this.tryLlm(trimmed, history, ctx);
    if (llm) {
      return { text: llm, source: 'llm' };
    }

    const fb = athraAiFallbackReply(trimmed, ctx, history);
    return { ...fb, source: 'fallback' };
  }

  private systemPrompt(ctx: AthraAiContext | null): string {
    if (!ctx) return MEMBER_PROMPT;
    if (ctx.role === Role.TRAINER) return TRAINER_PROMPT;
    if (ctx.role === Role.GYM_ADMIN) return OWNER_PROMPT;
    return MEMBER_PROMPT;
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
    ctx: AthraAiContext | null,
  ): Promise<string | null> {
    const apiKey = this.apiKey();
    if (!apiKey) return null;

    const contextBlock = ctx
      ? `\n\n--- Live app context (quote exact figures) ---\n${this.memberContext.toFullPromptBlock(ctx)}`
      : '';

    const messages: { role: 'system' | 'user' | 'assistant'; content: string }[] =
      [{ role: 'system', content: this.systemPrompt(ctx) + contextBlock }];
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
          temperature: ctx?.role === Role.GYM_ADMIN ? 0.25 : 0.6,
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