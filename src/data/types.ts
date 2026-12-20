/**
 * The shapes behind the site's content. To add a project, add an entry to
 * projects.ts; no layout code needs to change.
 */

export interface ProjectLink {
  label: string;
  href: string;
}

/** One stage of a project's scroll walkthrough. */
export interface WalkthroughStep {
  /**
   * Stable name for this step, unique within the project (e.g. 'request').
   * A project's custom visual picks what to draw from this, so steps can be
   * reordered without breaking the pictures.
   */
  key: string;
  title: string;
  /** One or two plain sentences. Every claim must be true of the repo. */
  body: string;
  /**
   * Short facts shown by the generic visual when the project has no custom one,
   * and available to custom visuals as labels.
   */
  points?: string[];
}

export interface Project {
  /**
   * URL-safe id, used for the section anchor (#stealth) and to find an optional
   * custom visual at src/components/visuals/<id>.astro.
   */
  id: string;
  name: string;
  /** One line under the title. */
  summary: string;
  /** Languages and tools, shown as small tags. */
  stack: string[];
  links: ProjectLink[];
  /** Optional honest note on where the project stands, e.g. 'In progress'. */
  status?: string;
  steps: WalkthroughStep[];
}

/** One row of the skills strip. Only list skills that are on the CVs. */
export interface SkillGroup {
  name: string;
  skills: string[];
}

/** A CV to download. The file lives under public/, with no phone number in it. */
export interface CvLink {
  label: string;
  /** Path under public/, e.g. '/cv/anish-joshi-cv-developer.pdf'. */
  href: string;
}

export interface SiteInfo {
  name: string;
  /** Short role line for the contact section. */
  role: string;
  skills: SkillGroup[];
  /** One button per CV. An empty list hides them. */
  cvs: CvLink[];
  contact: {
    github: string;
    /** Null hides the link. */
    linkedin: string | null;
    /** Null hides the link. */
    email: string | null;
  };
}
