import { defineManifest } from '@crxjs/vite-plugin';

// Provider hosts are optional: requested only when the user enables that provider.
export default defineManifest({
  manifest_version: 3,
  name: 'ApplyZen',
  version: '1.0.0',
  description: 'Fill job applications fast. Review, then submit yourself.',
  icons: { 16: 'public/icons/16.png', 32: 'public/icons/32.png', 48: 'public/icons/48.png', 128: 'public/icons/128.png' },
  action: {
    default_popup: 'src/popup/index.html',
    default_icon: { 16: 'public/icons/16.png', 32: 'public/icons/32.png', 48: 'public/icons/48.png' },
  },
  options_page: 'src/options/index.html',
  background: { service_worker: 'src/background/index.ts', type: 'module' },
  content_scripts: [
    {
      matches: ['https://*/*'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: false,
    },
  ],
  web_accessible_resources: [{ resources: ['public/icons/48.png'], matches: ['https://*/*'] }],
  permissions: ['storage', 'activeTab', 'scripting', 'alarms', 'notifications'],
  optional_host_permissions: [
    'https://api.groq.com/*',
    'https://api.cerebras.ai/*',
    'https://generativelanguage.googleapis.com/*',
    'https://integrate.api.nvidia.com/*',
    'https://api.anthropic.com/*',
  ],
  commands: {
    'fill-page': {
      suggested_key: { default: 'Alt+Shift+F' },
      description: 'Fill this application',
    },
  },
});
