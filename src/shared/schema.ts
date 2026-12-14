import { z } from 'zod';

export const SCHEMA_VERSION = 1;

export const experienceSchema = z.object({
  company: z.string().default(''),
  title: z.string().default(''),
  location: z.string().default(''),
  start: z.string().default(''), // YYYY-MM
  end: z.string().default(''), // YYYY-MM or '' = present
  current: z.boolean().default(false),
  bullets: z.array(z.string()).default([]),
});

export const educationSchema = z.object({
  school: z.string().default(''),
  location: z.string().default(''),
  degree: z.string().default(''),
  field: z.string().default(''),
  start: z.string().default(''),
  end: z.string().default(''),
  gpa: z.string().default(''),
});

export const projectSchema = z.object({
  name: z.string().default(''),
  tech: z.string().default(''), // e.g. "Python, FastAPI, Docker"
  link: z.string().default(''),
  start: z.string().default(''),
  end: z.string().default(''),
  bullets: z.array(z.string()).default([]),
});

export const certificationSchema = z.object({
  name: z.string().default(''),
  issuer: z.string().default(''),
  date: z.string().default(''), // YYYY-MM or YYYY
  link: z.string().default(''),
});

export const profileSchema = z.object({
  schemaVersion: z.number().default(SCHEMA_VERSION),
  firstName: z.string().default(''),
  lastName: z.string().default(''),
  email: z.string().default(''),
  phone: z.string().default(''),
  address: z.string().default(''),
  city: z.string().default(''),
  state: z.string().default(''),
  country: z.string().default(''),
  postalCode: z.string().default(''),
  linkedin: z.string().default(''),
  github: z.string().default(''),
  website: z.string().default(''),
  summary: z.string().default(''),
  skills: z.array(z.string()).default([]),
  experience: z.array(experienceSchema).default([]),
  education: z.array(educationSchema).default([]),
  projects: z.array(projectSchema).default([]),
  certifications: z.array(certificationSchema).default([]),
  workAuthorization: z.string().default(''),
  needsSponsorship: z.string().default(''), // 'Yes' | 'No'
  noticePeriod: z.string().default(''),
  currentCtc: z.string().default(''),
  expectedCtc: z.string().default(''),
  yearsExperience: z.string().default(''),
  willingToRelocate: z.string().default(''),
});

export type Profile = z.infer<typeof profileSchema>;
export type Experience = z.infer<typeof experienceSchema>;
export type Education = z.infer<typeof educationSchema>;
export type Project = z.infer<typeof projectSchema>;
export type Certification = z.infer<typeof certificationSchema>;

export const emptyProfile = (): Profile => profileSchema.parse({});

export const qaItemSchema = z.object({
  id: z.string(),
  question: z.string(),
  answer: z.string(),
  updatedAt: z.number(),
});
export type QAItem = z.infer<typeof qaItemSchema>;

export const PROVIDER_IDS = ['groq', 'cerebras', 'gemini', 'nvidia', 'claude'] as const;
export type ProviderId = (typeof PROVIDER_IDS)[number];

export const settingsSchema = z.object({
  providerOrder: z.array(z.enum(PROVIDER_IDS)).default(['groq', 'gemini']),
  models: z.record(z.string(), z.string()).default({}),
  maskPII: z.boolean().default(true),
  previewPayload: z.boolean().default(true),
  reducedMotion: z.boolean().default(false),
  autoAttachResume: z.boolean().default(true),
  answerLength: z.enum(['short', 'medium', 'long']).default('short'),
  tone: z.enum(['formal', 'casual']).default('formal'),
});
export type Settings = z.infer<typeof settingsSchema>;

export const applicationSchema = z.object({
  id: z.string(),
  url: z.string(),
  host: z.string(),
  title: z.string(),
  company: z.string().default(''),
  status: z.enum(['filled', 'applied', 'interview', 'offer', 'rejected']).default('filled'),
  date: z.number(),
  /** When the stage last changed. Falls back to date. */
  movedAt: z.number().optional(),
  interviewAt: z.number().optional(),
  /** Ids of prep checklist items already done. */
  prep: z.array(z.string()).optional(),
  nudgedAt: z.number().optional(),
  contact: z.string().optional(),
  salary: z.string().optional(),
  next: z.string().optional(),
  notes: z.string().optional(),
});
export type Application = z.infer<typeof applicationSchema>;
