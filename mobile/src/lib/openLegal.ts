import * as WebBrowser from "expo-web-browser";
import { legalUrl } from "./legal";

/** Abre un documento legal (vive en la web) en el navegador integrado. */
export const openLegal = (path: string) => WebBrowser.openBrowserAsync(legalUrl(path));
