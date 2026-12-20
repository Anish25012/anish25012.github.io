import type { Project } from './types';

/**
 * The featured projects, in the order they appear. Every claim here comes from
 * the project's own repo (README, code and tests). Don't add a feature that
 * isn't there.
 */
export const projects: Project[] = [
  {
    id: 'stealth',
    name: 'Stealth',
    summary:
      'A free, open-source desktop app that asks data brokers to delete your personal data under UK GDPR, and keeps on at them until they do.',
    stack: ['Python', 'Encrypted database', 'Windows installer'],
    status: 'In use · v0.1.0 released',
    links: [
      { label: 'Project page', href: 'https://anish25012.github.io/stealth/' },
      { label: 'Code on GitHub', href: 'https://github.com/Anish25012/stealth' },
    ],
    steps: [
      {
        key: 'local',
        title: 'It runs on your own computer',
        body: 'No account, no server and no telemetry. Your details stay in an encrypted database on your machine.',
        points: ['No account', 'No server', 'No telemetry', 'Encrypted database'],
      },
      {
        key: 'request',
        title: 'It writes to the data brokers',
        body: 'It sends erasure requests citing UK GDPR, each with the exact date a reply is due. It writes to 75 companies by default, with 517 more you can add.',
        points: ['UK GDPR erasure request', 'Exact reply-by date', '75 by default', '517 optional'],
      },
      {
        key: 'replies',
        title: 'It reads the replies',
        body: 'It reads your mailbox without changing anything in it. Fixed rules, not AI, sort the replies, and clear answers are recorded automatically.',
        points: ['Read-only mailbox', 'Fixed rules, not AI', 'Clear answers recorded'],
      },
      {
        key: 'escalate',
        title: 'It chases missed deadlines',
        body: 'When a company misses its deadline, it sends a formal complaint under section 164A, and later drafts a complaint to the ICO.',
        points: ['Deadline missed', 'Section 164A complaint', 'ICO complaint drafted'],
      },
      {
        key: 'repeat',
        title: 'It keeps checking',
        body: 'Brokers re-list people, so it repeats requests after 60 or 90 days. Every step goes in a tamper-evident log, chained with hashes.',
        points: ['Repeats after 60 or 90 days', 'Tamper-evident log', 'Hash chain'],
      },
    ],
  },
  {
    id: 'aurora',
    name: 'Aurora',
    summary:
      'A desktop music player with an Apple-inspired design that plays full songs from Spotify as its own Spotify Connect device.',
    stack: ['React', 'TypeScript', 'Spotify Web Playback SDK'],
    links: [
      { label: 'Code on GitHub', href: 'https://github.com/Anish25012/Aurora' },
      { label: 'Live demo', href: 'https://anish25012.github.io/Aurora/' },
    ],
    steps: [
      {
        key: 'signin',
        title: 'Sign in with Spotify, no backend',
        body: 'Sign-in uses OAuth with PKCE, tested against RFC 7636. A shared token refresh stops parallel requests from breaking the login.',
        points: ['OAuth PKCE', 'Tested against RFC 7636', 'Shared token refresh'],
      },
      {
        key: 'playback',
        title: 'It plays full songs',
        body: 'It becomes its own Spotify Connect device through the Web Playback SDK, and opens in Chrome app-mode windows to get Widevine DRM. It needs Spotify Premium.',
        points: ['Spotify Connect device', 'Web Playback SDK', 'Widevine via Chrome app mode', 'Needs Premium'],
      },
      {
        key: 'lyrics',
        title: 'Synced lyrics and discovery',
        body: 'Lyrics come from LRCLIB and stay in time with the song. Discovery comes from Last.fm.',
        points: ['LRCLIB lyrics', 'Last.fm discovery'],
      },
      {
        key: 'efficient',
        title: 'Light on the CPU',
        body: 'A playback clock cut CPU use while playing from 3.5% to about 0.1%. A launcher watches the player and restarts it after a crash.',
        points: ['3.5% → ~0.1% CPU', 'Crash watcher restarts it'],
      },
      {
        key: 'tested',
        title: 'Tested',
        body: 'It has 197 unit and component tests and 13 end-to-end checks.',
        points: ['197 unit and component tests', '13 end-to-end checks'],
      },
    ],
  },
  {
    id: 'java-marking-system',
    name: 'Java marking system',
    summary:
      'My final year project at the University of Kent that marks student Java coursework automatically: a ZIP goes in, a mark out of 100, a feedback PDF and a spreadsheet row come out.',
    stack: ['Java', 'JUnit', 'PDF and Excel output'],
    links: [{ label: 'Code on GitHub', href: 'https://github.com/Anish25012/Java-marking-system' }],
    steps: [
      {
        key: 'extract',
        title: 'Check and extract',
        body: 'It takes a student’s submission as a ZIP, checks it and extracts it.',
        points: ['ZIP in', 'Checked', 'Extracted'],
      },
      {
        key: 'test',
        title: 'Run the tests',
        body: 'It runs JUnit tests against the code. Each failure deducts marks and records why. The tests are written for one assignment, a text adventure game.',
        points: ['JUnit', 'Each failure deducts marks', 'Reason recorded'],
      },
      {
        key: 'report',
        title: 'Report',
        body: 'It produces a mark out of 100, a PDF of feedback and a row in an Excel sheet, in under a minute per submission.',
        points: ['Mark out of 100', 'Feedback PDF', 'Excel row', 'Under a minute each'],
      },
    ],
  },
];
