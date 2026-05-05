/** @type {import('tailwindcss').Config} */
module.exports = {
  content: ['./app/**/*.{js,jsx,ts,tsx}', './components/**/*.{js,jsx,ts,tsx}'],
  presets: [require('nativewind/preset')],
  theme: {
    extend: {
      colors: {
        bg: {
          primary: '#06080E',
          surface1: '#0B0E18',
          surface2: '#10141F',
          surface3: '#161C2A',
        },
        border: {
          subtle: '#1A2136',
          medium: '#243050',
          active: '#2E3D62',
        },
        gold: '#C9AB72',
        green: '#22C55E',
        amber: '#F59E0B',
        red: '#F43F5E',
        blue: '#4D90FE',
        purple: '#A78BFA',
        teal: '#2DD4BF',
        text: {
          primary: '#F1F5FF',
          secondary: '#7A8DB5',
          tertiary: '#3A4A6B',
        },
      },
      fontFamily: {
        serif: ['DMSerifDisplay-Regular'],
        'serif-italic': ['DMSerifDisplay-Italic'],
        sans: ['DMSans-Regular'],
        'sans-medium': ['DMSans-Medium'],
        'sans-semibold': ['DMSans-SemiBold'],
        'sans-bold': ['DMSans-Bold'],
        mono: ['JetBrainsMono-Regular'],
        'mono-medium': ['JetBrainsMono-Medium'],
      },
    },
  },
  plugins: [],
};
