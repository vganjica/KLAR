import { TextStyle } from 'react-native';

export const Fonts = {
  serifRegular: 'DMSerifDisplay-Regular',
  serifItalic: 'DMSerifDisplay-Italic',
  sansRegular: 'DMSans-Regular',
  sansMedium: 'DMSans-Medium',
  sansSemiBold: 'DMSans-SemiBold',
  sansBold: 'DMSans-Bold',
  monoRegular: 'JetBrainsMono-Regular',
  monoMedium: 'JetBrainsMono-Medium',
} as const;

export const Typography = {
  heroXL: { fontFamily: Fonts.serifItalic, fontSize: 72, lineHeight: 80 } satisfies TextStyle,
  heroLG: { fontFamily: Fonts.serifItalic, fontSize: 52, lineHeight: 60 } satisfies TextStyle,
  heroMD: { fontFamily: Fonts.serifItalic, fontSize: 36, lineHeight: 44 } satisfies TextStyle,
  heroSM: { fontFamily: Fonts.serifItalic, fontSize: 26, lineHeight: 32 } satisfies TextStyle,
  title1: { fontFamily: Fonts.sansBold, fontSize: 22, lineHeight: 28, fontWeight: '700' } satisfies TextStyle,
  title2: { fontFamily: Fonts.sansBold, fontSize: 18, lineHeight: 24, fontWeight: '700' } satisfies TextStyle,
  title3: { fontFamily: Fonts.sansSemiBold, fontSize: 16, lineHeight: 22, fontWeight: '600' } satisfies TextStyle,
  body: { fontFamily: Fonts.sansRegular, fontSize: 14, lineHeight: 20, fontWeight: '400' } satisfies TextStyle,
  bodyMedium: { fontFamily: Fonts.sansMedium, fontSize: 14, lineHeight: 20, fontWeight: '500' } satisfies TextStyle,
  bodySemiBold: { fontFamily: Fonts.sansSemiBold, fontSize: 14, lineHeight: 20, fontWeight: '600' } satisfies TextStyle,
  caption: { fontFamily: Fonts.sansRegular, fontSize: 12, lineHeight: 16, fontWeight: '400' } satisfies TextStyle,
  captionMedium: { fontFamily: Fonts.sansMedium, fontSize: 12, lineHeight: 16, fontWeight: '500' } satisfies TextStyle,
  captionBold: { fontFamily: Fonts.sansBold, fontSize: 12, lineHeight: 16, fontWeight: '700' } satisfies TextStyle,
  label: { fontFamily: Fonts.sansBold, fontSize: 9, lineHeight: 12, letterSpacing: 1.2, fontWeight: '700' } satisfies TextStyle,
  monoLG: { fontFamily: Fonts.monoMedium, fontSize: 16, lineHeight: 24, fontWeight: '500' } satisfies TextStyle,
  monoMD: { fontFamily: Fonts.monoMedium, fontSize: 15, lineHeight: 22, fontWeight: '500' } satisfies TextStyle,
  monoSM: { fontFamily: Fonts.monoRegular, fontSize: 13, lineHeight: 18, fontWeight: '400' } satisfies TextStyle,
  neoButton: { fontFamily: Fonts.sansBold, fontSize: 15, lineHeight: 20, fontWeight: '700' } satisfies TextStyle,
} as const;
