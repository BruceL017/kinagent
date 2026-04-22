import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';
import YAML from 'yaml';
import type { Skill, SkillManifest } from './types.ts';

const SKILL_DIRS = [
  `${process.env.HOME}/.claude/skills`,
  `${process.env.HOME}/.kinagent/skills`,
  './skills',
];

export function loadSkills(): Skill[] {
  const skills: Skill[] = [];
  
  for (const dir of SKILL_DIRS) {
    if (!dir) continue;
    const resolved = resolve(dir);
    try {
      const stat = statSync(resolved);
      if (!stat.isDirectory()) continue;
    } catch {
      continue;
    }
    
    for (const entry of readdirSync(resolved, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      
      const skillPath = join(resolved, entry.name, 'SKILL.md');
      try {
        const content = readFileSync(skillPath, 'utf-8');
        const skill = parseSkill(content, skillPath);
        if (skill) skills.push(skill);
      } catch {
        // Skip invalid skills
      }
    }
  }
  
  return skills;
}

function parseSkill(content: string, path: string): Skill | null {
  // Parse YAML frontmatter between --- markers
  const match = content.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/);
  if (!match) return null;
  
  try {
    const frontmatter = YAML.parse(match[1]!) as Record<string, unknown>;
    const body = match[2]!.trim();
    
    const manifest: SkillManifest = {
      name: String(frontmatter.name || ''),
      description: String(frontmatter.description || '').replace(/\n/g, ' ').trim(),
      version: String(frontmatter.version || '1.0.0'),
      userInvocable: frontmatter['user-invocable'] === true,
      author: frontmatter.author ? String(frontmatter.author) : undefined,
      source: frontmatter.source ? String(frontmatter.source) : undefined,
    };
    
    if (!manifest.name) return null;
    
    return {
      manifest,
      content: body,
      path,
    };
  } catch {
    return null;
  }
}
