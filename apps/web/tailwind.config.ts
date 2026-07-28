import { colors } from '@volatility/theme';
import type { Config } from 'tailwindcss';

const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        bg: colors.bg,
        elevated: colors.bgElevated,
        panel: colors.panel,
        'panel-border': colors.panelBorder,
        'panel-border-hi': colors.panelBorderHi,
        ink: colors.text,
        'ink-dim': colors.textDim,
        muted: colors.muted,
        good: colors.green,
        warn: colors.amber,
        bad: colors.red,
        accent: colors.indigo,
        cyan: colors.cyan,
      },
      fontFamily: {
        sans: ['Inter', 'ui-sans-serif', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      borderRadius: {
        panel: '14px',
      },
      transitionTimingFunction: {
        ease: 'cubic-bezier(.22,.9,.3,1)',
      },
    },
  },
  plugins: [],
};

export default config;
