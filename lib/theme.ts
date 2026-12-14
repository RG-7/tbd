// Design tokens. Every colour, radius and shadow in the app comes from here.
export const color = {
  bg: '#F1F3EE',
  surface: '#FFFFFF',
  surfaceSoft: '#F7F8F4',
  line: '#E2E7DF',
  ink: '#1A251E',
  inkSoft: '#46534A',
  muted: '#5F6B63',
  placeholder: '#7C877F',
  sage: '#4E6F5A',
  sageDeep: '#243A2D',
  sageMist: '#E3ECE5',
  sand: '#F5EDDF',
  sandInk: '#7A5A2A',
  danger: '#9E4F38',
  white: '#FFFFFF',
} as const;

export const radius = { sm: 10, md: 16, lg: 22, pill: 999 } as const;

export const shadow = {
  card: {
    shadowColor: '#1B2A20',
    shadowOpacity: 0.06,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 6 },
    elevation: 2,
  },
  float: {
    shadowColor: '#1B2A20',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
} as const;
