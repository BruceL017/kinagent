import type { Skill } from './types.ts';

export class SkillRegistry {
  private skills: Map<string, Skill> = new Map();
  
  register(skills: Skill[]): void {
    for (const skill of skills) {
      this.skills.set(skill.manifest.name.toLowerCase(), skill);
    }
  }
  
  get(name: string): Skill | undefined {
    return this.skills.get(name.toLowerCase());
  }
  
  list(): Skill[] {
    return Array.from(this.skills.values());
  }
  
  findRelevant(query: string): Skill[] {
    const q = query.toLowerCase();
    return this.list().filter(s => {
      const text = `${s.manifest.name} ${s.manifest.description}`.toLowerCase();
      return text.includes(q);
    });
  }
  
  getInvocableSkills(): Skill[] {
    return this.list().filter(s => s.manifest.userInvocable);
  }
  
  formatSystemPrompt(): string {
    const invocable = this.getInvocableSkills();
    if (invocable.length === 0) return '';
    
    let prompt = '\n\n## Available Skills\nYou can invoke these skills by name when relevant:\n';
    for (const skill of invocable) {
      prompt += `- **${skill.manifest.name}**: ${skill.manifest.description}\n`;
    }
    prompt += '\nTo use a skill, mention it by name or ask the user if they want to activate it.\n';
    return prompt;
  }
  
  formatSkillContent(name: string): string | null {
    const skill = this.get(name);
    if (!skill) return null;
    return `## Skill: ${skill.manifest.name}\n${skill.content}`;
  }
}
