// Material 3 theme in FarmFlows green (tonal palette from the brand colour #047857),
// with Inter for English and Noto Sans Bengali for Bangla.
import { configureFonts, MD3DarkTheme, MD3LightTheme, type MD3Theme } from "react-native-paper";
import type { Locale } from "./i18n/core";

export const FONTS = {
  en: { 400: "Inter_400Regular", 500: "Inter_500Medium", 600: "Inter_600SemiBold", 700: "Inter_700Bold" },
  bn: { 400: "NotoSansBengali_400Regular", 500: "NotoSansBengali_500Medium", 600: "NotoSansBengali_600SemiBold", 700: "NotoSansBengali_700Bold" },
} as const;

const light = {
  primary: "#006C4C",
  onPrimary: "#FFFFFF",
  primaryContainer: "#89F8C7",
  onPrimaryContainer: "#002114",
  secondary: "#4C6358",
  onSecondary: "#FFFFFF",
  secondaryContainer: "#CEE9DA",
  onSecondaryContainer: "#092016",
  tertiary: "#3E6374",
  onTertiary: "#FFFFFF",
  tertiaryContainer: "#C2E8FC",
  onTertiaryContainer: "#001F2A",
  error: "#BA1A1A",
  onError: "#FFFFFF",
  errorContainer: "#FFDAD6",
  onErrorContainer: "#410002",
  background: "#F6FBF6",
  onBackground: "#171D1A",
  surface: "#F6FBF6",
  onSurface: "#171D1A",
  surfaceVariant: "#DBE5DD",
  onSurfaceVariant: "#404943",
  outline: "#707973",
  outlineVariant: "#BFC9C1",
  inverseSurface: "#2C322E",
  inverseOnSurface: "#EDF2ED",
  inversePrimary: "#6CDBAC",
  elevation: { level0: "transparent", level1: "#ECF5EF", level2: "#E5F1EA", level3: "#DEECE5", level4: "#DCEBE3", level5: "#D7E8E0" },
};

const dark = {
  primary: "#6CDBAC",
  onPrimary: "#003826",
  primaryContainer: "#005138",
  onPrimaryContainer: "#89F8C7",
  secondary: "#B3CCBF",
  onSecondary: "#1F352B",
  secondaryContainer: "#354B40",
  onSecondaryContainer: "#CEE9DA",
  tertiary: "#A6CCDF",
  onTertiary: "#083544",
  tertiaryContainer: "#254B5B",
  onTertiaryContainer: "#C2E8FC",
  error: "#FFB4AB",
  onError: "#690005",
  errorContainer: "#93000A",
  onErrorContainer: "#FFDAD6",
  background: "#0F1512",
  onBackground: "#DEE4DF",
  surface: "#0F1512",
  onSurface: "#DEE4DF",
  surfaceVariant: "#404943",
  onSurfaceVariant: "#BFC9C1",
  outline: "#8A938C",
  outlineVariant: "#404943",
  inverseSurface: "#DEE4DF",
  inverseOnSurface: "#2C322E",
  inversePrimary: "#006C4C",
  elevation: { level0: "transparent", level1: "#17201C", level2: "#1A2520", level3: "#1D2A24", level4: "#1E2C25", level5: "#203027" },
};

const BUMP = {
  bodySmall: { en: { fontSize: 13, lineHeight: 18 }, bn: { fontSize: 13.5, lineHeight: 20 } },
  labelSmall: { en: { fontSize: 12, lineHeight: 16 }, bn: { fontSize: 12.5, lineHeight: 18 } },
  bodyMedium: { en: undefined, bn: { fontSize: 14.5, lineHeight: 22 } },
} as const;

/** Every Material 3 text style in the right font file for its weight (Android can't fake weights well). */
function fontsFor(locale: Locale) {
  const base = MD3LightTheme.fonts;
  const fam = FONTS[locale];
  const config = Object.fromEntries(
    Object.entries(base).map(([variant, style]) => {
      const w = Number((style as { fontWeight?: string }).fontWeight ?? 400) as 400 | 500 | 600 | 700;
      // Small text is a step bigger than Material's default: Bangla letters need the room.
      const bump = BUMP[variant as keyof typeof BUMP]?.[locale];
      return [variant, { ...style, ...bump, fontFamily: fam[w] ?? fam[400], fontWeight: undefined }];
    }),
  );
  return configureFonts({ config });
}

export function makeTheme(dark_: boolean, locale: Locale): MD3Theme {
  const base = dark_ ? MD3DarkTheme : MD3LightTheme;
  return { ...base, roundness: 4, colors: { ...base.colors, ...(dark_ ? dark : light) }, fonts: fontsFor(locale) };
}

/** Corner sizes used across the app, so cards and rows look like one family. */
export const RADIUS = { sm: 12, md: 16, lg: 20 } as const;

/** Meaning colours (good / warning / info) that read well on both backgrounds. */
export const semantic = (theme: Pick<MD3Theme, "dark">) =>
  theme.dark
    ? { good: "#6CDBAC", goodBg: "#0F3B2B", warn: "#FBBF24", warnBg: "#3D2E0A", info: "#7DD3FC", infoBg: "#0C2D3F" }
    : { good: "#047857", goodBg: "#D1FAE5", warn: "#B45309", warnBg: "#FEF3C7", info: "#0369A1", infoBg: "#E0F2FE" };

/** Amber for "soon" warnings, readable on both the light and the dark background. */
export const warnColor = (theme: Pick<MD3Theme, "dark">) => semantic(theme).warn;

/** Outlined text boxes get the same soft corner as the rest of the app. */
export const inputRadius = { borderRadius: RADIUS.sm } as const;
