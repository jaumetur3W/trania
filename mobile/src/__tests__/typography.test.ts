import { readFileSync } from "fs";
import { resolve } from "path";
import { fontFamily } from "../theme/typography";

describe("tipografía", () => {
  it("los titulares y la marca usan una fuente gruesa sin serifa (Archivo) y el texto Inter", () => {
    expect(fontFamily.display).toBe("Archivo_900Black");
    expect(fontFamily.heading).toBe("Archivo_800ExtraBold");
    expect(fontFamily.headingMedium).toBe("Archivo_700Bold");
    expect(fontFamily.body).toMatch(/^Inter_/);
  });

  it("toda familia que usa la app está cargada en App.tsx (si no, RN cae a la fuente del sistema sin avisar)", () => {
    const app = readFileSync(resolve(__dirname, "../../App.tsx"), "utf-8");
    const loaded = app.slice(app.indexOf("useFonts({"), app.indexOf("});", app.indexOf("useFonts({")));
    for (const family of Object.values(fontFamily)) expect(loaded).toContain(family);
    expect(app).not.toContain("SpaceGrotesk");
  });
});
