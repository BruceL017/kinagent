/** Configuration management with Zod validation */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { z } from 'zod';
import { logger } from './logger.ts';

const CONFIG_DIR = `${process.env.HOME}/.kinagent`;
const CONFIG_PATH = `${CONFIG_DIR}/config.json`;
const PROJECT_CONFIG_PATH = `${process.cwd()}/.kinagent.json`;

// Zod schemas for validation
const McpServerConfigSchema = z.object({
  type: z.union([z.literal('stdio'), z.literal('sse')]),
  command: z.string().optional(),
  args: z.array(z.string()).optional(),
  env: z.record(z.string(), z.string()).optional(),
  url: z.string().optional(),
});

const CostRateSchema = z.object({
  input: z.number().min(0),
  output: z.number().min(0),
});

const GlobalConfigSchema = z.object({
  theme: z.union([z.literal('dark'), z.literal('light')]).optional(),
  model: z.string().min(1).optional(),
  verbose: z.boolean().optional(),
  allowedTools: z.array(z.string()).optional(),
  lastSessionId: z.string().optional(),
  onboardingCompleted: z.boolean().optional(),
  contextWindowSize: z.number().min(1000).optional(),
  contextCompactThreshold: z.number().min(1000).optional(),
  contextWarningThreshold: z.number().min(1000).optional(),
  autoContextEnabled: z.boolean().optional(),
  mcpServers: z.record(z.string(), McpServerConfigSchema).optional(),
  costRates: z.record(z.string(), CostRateSchema).optional(),
}).catchall(z.unknown());

const ProjectConfigSchema = z.object({
  allowedTools: z.array(z.string()).optional(),
  context: z.record(z.string(), z.string()).optional(),
  dontCrawlDirectory: z.boolean().optional(),
  lastCost: z.number().optional(),
  lastDuration: z.number().optional(),
  lastSessionId: z.string().optional(),
  autoContextEnabled: z.boolean().optional(),
  mcpServers: z.record(z.string(), McpServerConfigSchema).optional(),
}).catchall(z.unknown());

export type GlobalConfig = z.infer<typeof GlobalConfigSchema>;
export type ProjectConfig = z.infer<typeof ProjectConfigSchema>;

function ensureConfigDir() {
  if (!existsSync(CONFIG_DIR)) mkdirSync(CONFIG_DIR, { recursive: true });
}

function parseJSON(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf-8'));
  } catch {
    return {};
  }
}

export function getGlobalConfig(): GlobalConfig {
  ensureConfigDir();
  const raw = parseJSON(CONFIG_PATH);
  const result = GlobalConfigSchema.safeParse(raw);
  if (!result.success) {
    logger.warn('Invalid global config', { errors: result.error.issues.map(i => i.message) });
    // Return valid subset
    return GlobalConfigSchema.safeParse({}).data ?? {};
  }
  return result.data;
}

export function saveGlobalConfig(config: GlobalConfig): void {
  ensureConfigDir();
  const result = GlobalConfigSchema.safeParse(config);
  if (!result.success) {
    logger.warn('Attempted to save invalid global config', { errors: result.error.issues.map(i => i.message) });
  }
  writeFileSync(CONFIG_PATH, JSON.stringify(config, null, 2));
}

export function getProjectConfig(): ProjectConfig {
  const raw = parseJSON(PROJECT_CONFIG_PATH);
  const result = ProjectConfigSchema.safeParse(raw);
  if (!result.success) {
    logger.warn('Invalid project config', { errors: result.error.issues.map(i => i.message) });
    return ProjectConfigSchema.safeParse({}).data ?? {};
  }
  return result.data;
}

export function saveProjectConfig(config: ProjectConfig): void {
  const result = ProjectConfigSchema.safeParse(config);
  if (!result.success) {
    logger.warn('Attempted to save invalid project config', { errors: result.error.issues.map(i => i.message) });
  }
  writeFileSync(PROJECT_CONFIG_PATH, JSON.stringify(config, null, 2));
}

export function getConfigValue(key: string, defaultValue: unknown): unknown {
  const global = getGlobalConfig();
  const project = getProjectConfig();
  return project[key] ?? global[key] ?? defaultValue;
}

export function setConfigValue(key: string, value: unknown, global = false): void {
  if (global) {
    const config = getGlobalConfig();
    (config as Record<string, unknown>)[key] = value;
    saveGlobalConfig(config);
  } else {
    const config = getProjectConfig();
    (config as Record<string, unknown>)[key] = value;
    saveProjectConfig(config);
  }
}
