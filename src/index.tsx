#!/usr/bin/env bun
import { render } from 'ink';
import App from './components/App.tsx';
import { getModelConfig } from './llm/model-config.ts';

const args = process.argv.slice(2);
const initialPrompt = args.join(' ') || undefined;

let config;
try {
  config = getModelConfig();
} catch (e: any) {
  console.error(e.message);
  process.exit(1);
}

if (!config.apiKey) {
  console.error('Error: No API key found. Set LLM_API_KEY or OPENAI_API_KEY environment variable.');
  process.exit(1);
}

render(
  <App
    initialPrompt={initialPrompt}
    model={config.model}
    apiKey={config.apiKey}
    baseURL={config.baseURL}
    maxTokens={config.maxTokens}
    provider={config.provider}
  />
);
