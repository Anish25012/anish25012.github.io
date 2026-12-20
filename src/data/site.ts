import type { SiteInfo } from './types';

/**
 * Who the site is for and how to reach Anish. Never add a phone number,
 * graduation year or any project grade anywhere on the site.
 */
export const site: SiteInfo = {
  name: 'Anish Joshi',
  role: 'Looking for data analyst and developer roles',
  // Both groups are taken from the skills sections of the two CVs. Keep it that way.
  skills: [
    {
      name: 'Data',
      skills: [
        'SQL (MSSQL, Azure SQL)',
        'Python',
        'Advanced Excel',
        'Tableau',
        'Data quality auditing',
        'Data reconciliation',
        'Data cleaning',
        'Root-cause analysis',
        'Reporting automation',
        'Query optimisation',
        'UK GDPR and PII handling',
      ],
    },
    {
      name: 'Development',
      skills: [
        'TypeScript',
        'React',
        'Vite',
        'Java',
        'Vitest',
        'Testing Library',
        'GitHub Actions',
        'OAuth 2.0',
        'REST APIs',
        'Office Add-ins',
        'Code review',
        'Git',
        'AWS',
      ],
    },
  ],
  // Copies of the CVs with the phone number taken out of the header line.
  cvs: [
    { label: 'Data analyst CV', href: '/cv/anish-joshi-cv-data-analyst.pdf' },
    { label: 'Developer CV', href: '/cv/anish-joshi-cv-developer.pdf' },
  ],
  contact: {
    github: 'https://github.com/Anish25012',
    linkedin: 'https://www.linkedin.com/in/anish--joshi',
    email: 'anish.joshi@me.com',
  },
};
