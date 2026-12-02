/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  darkMode: 'class',
  theme: {
    extend: {
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'sans-serif'],
        mono: ['JetBrains Mono', 'ui-monospace', 'SFMono-Regular', 'monospace'],
      },
      colors: {
        slateCanvas: '#0B1120',
        slatePanel: '#111827',
        slateBorder: '#1E293B',
        brandTeal: '#0EA5E9',
        brandCyan: '#14B8A6',
        statusPass: '#10B981',
        statusFail: '#F43F5E',
        statusWarn: '#F59E0B',
      },
    },
  },
  plugins: [],
};