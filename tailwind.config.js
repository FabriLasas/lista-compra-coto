/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./src/**/*.{html,ts}'],
  theme: {
    extend: {
      colors: {
        bg:       'rgb(var(--c-bg) / <alpha-value>)',
        surface:  'rgb(var(--c-surface) / <alpha-value>)',
        surface2: 'rgb(var(--c-surface2) / <alpha-value>)',
        line:     'rgb(var(--c-line) / <alpha-value>)',
        ink:      'rgb(var(--c-ink) / <alpha-value>)',
        muted:    'rgb(var(--c-muted) / <alpha-value>)',
        accent:   'rgb(var(--c-accent) / <alpha-value>)',
        onAccent: 'rgb(var(--c-on-accent) / <alpha-value>)',
        ok:       'rgb(var(--c-ok) / <alpha-value>)',
        warn:     'rgb(var(--c-warn) / <alpha-value>)',
        promo:    'rgb(var(--c-promo) / <alpha-value>)',
      },
      borderRadius: { xl2: '1.15rem' },
      boxShadow: {
        card: '0 1px 2px rgb(0 0 0 / 0.04), 0 8px 24px -12px rgb(0 0 0 / 0.14)',
        pop:  '0 10px 40px -12px rgb(0 0 0 / 0.30)',
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', '-apple-system', 'Segoe UI', 'Roboto', 'sans-serif'],
      },
      keyframes: {
        'fade-up':  { '0%': { opacity: '0', transform: 'translateY(6px)' }, '100%': { opacity: '1', transform: 'none' } },
        'pop-in':   { '0%': { transform: 'scale(.94)', opacity: '0' }, '100%': { transform: 'scale(1)', opacity: '1' } },
        'slide-up': { '0%': { transform: 'translateY(100%)' }, '100%': { transform: 'none' } },
        shimmer:    { '100%': { transform: 'translateX(100%)' } },
      },
      animation: {
        'fade-up': 'fade-up .28s cubic-bezier(.22,1,.36,1) both',
        'pop-in':  'pop-in .2s cubic-bezier(.22,1,.36,1) both',
        'slide-up':'slide-up .3s cubic-bezier(.22,1,.36,1) both',
      },
    },
  },
  plugins: [],
};
