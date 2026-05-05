export const Colors = {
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
  goldGlow: 'rgba(201,171,114,0.12)',
  goldBorder: 'rgba(201,171,114,0.22)',
  green: '#22C55E',
  greenGlow: 'rgba(34,197,94,0.12)',
  amber: '#F59E0B',
  amberGlow: 'rgba(245,158,11,0.12)',
  red: '#F43F5E',
  redGlow: 'rgba(244,63,94,0.12)',
  blue: '#4D90FE',
  blueGlow: 'rgba(77,144,254,0.12)',
  purple: '#A78BFA',
  teal: '#2DD4BF',
  text: {
    primary: '#F1F5FF',
    secondary: '#7A8DB5',
    tertiary: '#3A4A6B',
  },
  urgency: {
    red: {
      bg: 'rgba(244,63,94,0.07)',
      border: 'rgba(244,63,94,0.28)',
      accent: '#F43F5E',
    },
    amber: {
      bg: 'rgba(245,158,11,0.07)',
      border: 'rgba(245,158,11,0.25)',
      accent: '#F59E0B',
    },
    green: {
      bg: 'rgba(34,197,94,0.06)',
      border: 'rgba(34,197,94,0.20)',
      accent: '#22C55E',
    },
  },
  banks: {
    td: '#1E6AB0',
    rbc: '#003168',
    cibc: '#A31F34',
    bmo: '#C0392B',
    scotiabank: '#EC111A',
    capital_one: '#7C3AED',
    national: '#002C5F',
    desjardins: '#00874E',
    hsbc: '#DB0011',
    tangerine: '#FF6600',
    simplii: '#C1272D',
  },
} as const;

export type UrgencyLevel = 'red' | 'amber' | 'green';
