import type { Config } from 'tailwindcss';

export default {
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        primary: {
          DEFAULT: '#123C61',
          dark: '#0B2A46',
          light: '#E4ECF3',
        },
        accent: {
          DEFAULT: '#14A487',
          dark: '#0E7C64',
          light: '#DFF7F0',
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
      keyframes: {
        blob: {
          '0%, 100%': { transform: 'translate(0, 0) scale(1)' },
          '33%': { transform: 'translate(20px, -30px) scale(1.1)' },
          '66%': { transform: 'translate(-15px, 15px) scale(0.95)' },
        },
        float: {
          '0%, 100%': { transform: 'translateY(0)' },
          '50%': { transform: 'translateY(-10px)' },
        },
      },
      animation: {
        'blob-slow': 'blob 12s ease-in-out infinite',
        float: 'float 5s ease-in-out infinite',
      },
    },
  },
  plugins: [],
} satisfies Config;
