/** Familias cargadas con @expo-google-fonts (ver App.tsx). Titulares/números: Space Grotesk; texto: Inter. */
export const fontFamily = {
  heading: "SpaceGrotesk_700Bold",
  headingMedium: "SpaceGrotesk_500Medium",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodyBold: "Inter_600SemiBold",
} as const;

/** Tinte translúcido de un color de token (#RRGGBB + alfa 0..1). No introduce colores nuevos. */
export function alpha(hex: string, a: number): string {
  const h = Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
  return `${hex}${h}`;
}
