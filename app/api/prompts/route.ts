import { NextResponse } from 'next/server';
import { readPrompts, writePrompts } from '@/lib/server-storage';
import type { PromptEntry, PromptsMap } from '@/lib/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const KEYS = ['general', 'de', 'fr', 'it'] as const;

const isPromptEntry = (v: unknown): v is PromptEntry => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  const isStrings = (x: unknown) =>
    Array.isArray(x) && x.every((y) => typeof y === 'string');
  return (
    isStrings(r.specialRules) &&
    (r.campaignRules === undefined || isStrings(r.campaignRules))
  );
};

const isPromptsMap = (v: unknown): v is PromptsMap => {
  if (!v || typeof v !== 'object') return false;
  const r = v as Record<string, unknown>;
  return KEYS.every((k) => r[k] === undefined || isPromptEntry(r[k]));
};

export async function GET() {
  const prompts = await readPrompts();
  return NextResponse.json(prompts);
}

export async function PUT(req: Request) {
  const body = (await req.json()) as unknown;
  if (!isPromptsMap(body)) {
    return NextResponse.json(
      { error: 'Invalid payload: expected PromptsMap' },
      { status: 400 }
    );
  }
  await writePrompts(body);
  return NextResponse.json({ ok: true });
}
