import { config } from '../config';
import { AnthropicProvider } from './anthropic';
import { MockLlmProvider } from './mock';
import type { LlmProvider } from './types';

/** Register new providers (OpenAI, self-hosted, …) here. */
export function createLlmProvider(): LlmProvider {
  switch (config.llm.provider) {
    case 'anthropic':
      return new AnthropicProvider(
        config.llm.partnerModel,
        config.llm.tutorModel,
        config.llm.partnerEffort,
        config.llm.tutorEffort,
      );
    default:
      return new MockLlmProvider();
  }
}

export type { LlmProvider } from './types';
