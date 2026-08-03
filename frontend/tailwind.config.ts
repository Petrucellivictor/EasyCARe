import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#1D4ED8',
          dark: '#1E3A8A',
          light: '#DBEAFE',
        },
        secondary: '#EA580C',
        success: '#16A34A',
        warning: '#D97706',
        danger: '#DC2626',
        text: {
          DEFAULT: '#1F2937',
          muted: '#6B7280',
        },
        surface: {
          DEFAULT: '#FFFFFF',
          alt: '#F9FAFB',
        },
        border: '#E5E7EB',
      },
      fontFamily: {
        sans: ['-apple-system', 'Segoe UI', 'Roboto', 'Helvetica', 'Arial', 'sans-serif'],
        mono: ['SF Mono', 'Roboto Mono', 'monospace'],
      },
      fontSize: {
        h1: ['32px', { fontWeight: '700' }],
        h2: ['24px', { fontWeight: '700' }],
        h3: ['20px', { fontWeight: '600' }],
        body: ['16px', { fontWeight: '400' }],
        caption: ['14px', { fontWeight: '400' }],
        'data-highlight': ['18px', { fontWeight: '600' }],
      },
      spacing: {
        '4.5': '1.125rem',
      },
      maxWidth: {
        container: '1200px',
      },
      minHeight: {
        touch: '44px',
      },
      minWidth: {
        touch: '44px',
      },
    },
  },
  plugins: [],
} satisfies Config;
