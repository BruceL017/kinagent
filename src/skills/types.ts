export interface SkillManifest {
  name: string;
  description: string;
  version: string;
  userInvocable: boolean;
  author?: string;
  source?: string;
}

export interface Skill {
  manifest: SkillManifest;
  content: string;
  path: string;
}
