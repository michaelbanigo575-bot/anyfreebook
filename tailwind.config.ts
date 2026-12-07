import type { Config } from 'tailwindcss';

const config: Config = {
  content: [
    './src/pages/**/*.{js,ts,jsx,tsx,mdx}',
    './src/components/**/*.{js,ts,jsx,tsx,mdx}',
    './src/app/**/*.{js,ts,jsx,tsx,mdx}',
    './src/lib/**/*.{js,ts,jsx,tsx,mdx}',
  ],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['var(--font-inter)', 'Inter', 'system-ui', '-apple-system', 'sans-serif'],
        display: ['Georgia', 'Cambria', 'Times New Roman', 'serif'],
        mono: ['var(--font-mono)', 'JetBrains Mono', 'Fira Code', 'monospace'],
      },
      colors: {
        // Deep ocean palette: older decorative colour names resolve to it
        sky: { 50: '#EEF8FD', 100: '#D9EFFA', 200: '#B7E0F5', 300: '#8AD0F2', 400: '#5BB8E8', 500: '#1E93C4', 600: '#00749F', 700: '#005F86', 800: '#00486B', 900: '#0A1F4A', 950: '#050F26' },
        cyan: { 50: '#EEF8FD', 100: '#D9EFFA', 200: '#B7E0F5', 300: '#8AD0F2', 400: '#5BB8E8', 500: '#1E93C4', 600: '#00749F', 700: '#005F86', 800: '#00486B', 900: '#0A1F4A', 950: '#050F26' },
        teal: { 50: '#EEF8FD', 100: '#D9EFFA', 200: '#B7E0F5', 300: '#8AD0F2', 400: '#5BB8E8', 500: '#1E93C4', 600: '#00749F', 700: '#005F86', 800: '#00486B', 900: '#0A1F4A', 950: '#050F26' },
        blue: { 50: '#EEF3FC', 100: '#DCE6F8', 200: '#BACDF0', 300: '#93B2E8', 400: '#6590D6', 500: '#3C6DBA', 600: '#2A549B', 700: '#1D3F7C', 800: '#122D60', 900: '#0A1F4A', 950: '#050F26' },
        indigo: { 50: '#EEF3FC', 100: '#DCE6F8', 200: '#BACDF0', 300: '#93B2E8', 400: '#6590D6', 500: '#3C6DBA', 600: '#2A549B', 700: '#1D3F7C', 800: '#122D60', 900: '#0A1F4A', 950: '#050F26' },
        violet: { 50: '#EEF3FC', 100: '#DCE6F8', 200: '#BACDF0', 300: '#93B2E8', 400: '#6590D6', 500: '#3C6DBA', 600: '#2A549B', 700: '#1D3F7C', 800: '#122D60', 900: '#0A1F4A', 950: '#050F26' },
        purple: { 50: '#EEF3FC', 100: '#DCE6F8', 200: '#BACDF0', 300: '#93B2E8', 400: '#6590D6', 500: '#3C6DBA', 600: '#2A549B', 700: '#1D3F7C', 800: '#122D60', 900: '#0A1F4A', 950: '#050F26' },
        brand: {
          50: '#eef7ff',
          100: '#d9ecff',
          200: '#bcdfff',
          300: '#8eccff',
          400: '#59b0ff',
          500: '#338dff',
          600: '#1a6df5',
          700: '#1458e1',
          800: '#1747b6',
          900: '#193f8f',
        },
        emerald: {
          50: '#ecfdf5',
          100: '#d1fae5',
          200: '#a7f3d0',
          300: '#6ee7b7',
          400: '#34d399',
          500: '#10b981',
          600: '#059669',
        },
      },
      borderRadius: {
        '2xl': '16px',
        '3xl': '24px',
      },
      boxShadow: {
        'book': '4px 4px 15px rgba(0, 0, 0, 0.15), 0 0 3px rgba(0, 0, 0, 0.05)',
        'book-hover': '8px 8px 25px rgba(0, 0, 0, 0.2), 0 0 5px rgba(0, 0, 0, 0.08)',
        'glow': '0 0 40px rgba(51, 141, 255, 0.15)',
        'glow-emerald': '0 0 40px rgba(16, 185, 129, 0.15)',
      },
      animation: {
        'float': 'float 6s ease-in-out infinite',
        'float-delayed': 'float 6s ease-in-out infinite 3s',
        'gradient': 'gradient 8s ease infinite',
        'shimmer': 'shimmer 2s linear infinite',
        'pulse-slow': 'pulse 4s cubic-bezier(0.4, 0, 0.6, 1) infinite',
        'slide-up': 'slideUp 0.5s ease-out',
        'slide-down': 'slideDown 0.3s ease-out',
        'fade-in': 'fadeIn 0.5s ease-out',
        'scale-in': 'scaleIn 0.3s ease-out',
        'count-up': 'countUp 2s ease-out forwards',
      },
      keyframes: {
        float: {
          '0%, 100%': { transform: 'translateY(0px)' },
          '50%': { transform: 'translateY(-20px)' },
        },
        gradient: {
          '0%, 100%': { backgroundPosition: '0% 50%' },
          '50%': { backgroundPosition: '100% 50%' },
        },
        shimmer: {
          '0%': { transform: 'translateX(-100%)' },
          '100%': { transform: 'translateX(100%)' },
        },
        slideUp: {
          '0%': { opacity: '0', transform: 'translateY(20px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        slideDown: {
          '0%': { opacity: '0', transform: 'translateY(-10px)' },
          '100%': { opacity: '1', transform: 'translateY(0)' },
        },
        fadeIn: {
          '0%': { opacity: '0' },
          '100%': { opacity: '1' },
        },
        scaleIn: {
          '0%': { opacity: '0', transform: 'scale(0.95)' },
          '100%': { opacity: '1', transform: 'scale(1)' },
        },
      },
      backgroundSize: {
        '200%': '200% 200%',
      },
    },
  },
  plugins: [],
};

export default config;
