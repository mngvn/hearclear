import { config } from '../config';
import { AnthropicProvider } from './anthropic';
import { MockLlmProvider } from './mock';
import { OpenAiCompatProvider } from './openai-compat';
import type { LlmProvider } from './types';

/** Register new providers here. Reads the current config, so it is called again after a reload. */
export function createLlmProvider(): LlmProvider {
  const c = config.llm;
  switch (c.provider) {
    case 'anthropic':
      return new AnthropicProvider(c.partnerModel, c.tutorModel, c.partnerEffort, c.tutorEffort);
    case 'openai':
      if (!c.baseUrl || !c.partnerModel) return new MockLlmProvider();
      return new OpenAiCompatProvider({
        baseUrl: c.baseUrl,
        apiKey: c.apiKey,
        partnerModel: c.partnerModel,
        tutorModel: c.tutorModel,
        label: c.preset,
        reasoningEffort: c.reasoningEffort || undefined,
        priceInput: c.priceInput,
        priceOutput: c.priceOutput,
      });
    default:
      return new MockLlmProvider();
  }
}

export type { LlmProvider } from './types';
