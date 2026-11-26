/** Familias cargadas con @expo-google-fonts (ver App.tsx). Titulares, números y marca: Archivo (gruesa, sin serifa); texto: Inter. */
export const fontFamily = {
  display: "Archivo_900Black",
  heading: "Archivo_800ExtraBold",
  headingMedium: "Archivo_700Bold",
  body: "Inter_400Regular",
  bodyMedium: "Inter_500Medium",
  bodyBold: "Inter_600SemiBold",
} as const;

/** Tinte translúcido de un color de token (#RRGGBB + alfa 0..1). No introduce colores nuevos. */
export function alpha(hex: string, a: number): string {
  const h = Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, "0");
  return `${hex}${h}`;
}
