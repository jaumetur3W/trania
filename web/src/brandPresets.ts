export interface BrandPreset {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  tag: string;
  tokens: {
    primary_color: string;
    secondary_color: string;
    accent_color: string;
    background_color: string;
    surface_color: string;
    surface_raised_color: string;
    border_color: string;
    text_primary_color: string;
    text_secondary_color: string;
    button_primary_color: string;
    button_primary_text_color: string;
  };
  styles: {
    border_radius: "sharp" | "rounded" | "pill";
    logo_size: "sm" | "md" | "lg";
    font_family: "space_grotesk" | "inter" | "system";
    button_style: "solid" | "rounded" | "pill";
  };
}

export const BRAND_PRESETS: BrandPreset[] = [
  {
    id: "trania-tech",
    name: "TranIA Tech (Original)",
    subtitle: "Volt Neón & Deep Slate",
    description: "Identidad visual predeterminada de TranIA: atlética, tecnológica y de alto contraste.",
    tag: "Predeterminada",
    tokens: {
      primary_color: "#B7F529",
      secondary_color: "#27B5E8",
      accent_color: "#B7F529",
      background_color: "#101418",
      surface_color: "#17232D",
      surface_raised_color: "#1E2D39",
      border_color: "#2A3A47",
      text_primary_color: "#F4F7F8",
      text_secondary_color: "#87939C",
      button_primary_color: "#B7F529",
      button_primary_text_color: "#101418",
    },
    styles: {
      border_radius: "rounded",
      logo_size: "md",
      font_family: "space_grotesk",
      button_style: "rounded",
    },
  },
  {
    id: "olimpo-gold",
    name: "Gimnasio Olimpo",
    subtitle: "Oro Imperial & Negro Obsidiana",
    description: "Estética dorada premium diseñada para clubes exclusivos, alto standing y culturismo de élite.",
    tag: "Premium",
    tokens: {
      primary_color: "#D4AF37",
      secondary_color: "#F3E5AB",
      accent_color: "#FFD700",
      background_color: "#0B0C10",
      surface_color: "#16181E",
      surface_raised_color: "#22252E",
      border_color: "#363A45",
      text_primary_color: "#FFFFFF",
      text_secondary_color: "#A0A5B5",
      button_primary_color: "#D4AF37",
      button_primary_text_color: "#0B0C10",
    },
    styles: {
      border_radius: "rounded",
      logo_size: "md",
      font_family: "space_grotesk",
      button_style: "rounded",
    },
  },
  {
    id: "titan-crimson",
    name: "Gimnasio Titán",
    subtitle: "Rojo Combate & Carbón Oscuro",
    description: "Carácter agresivo y de máxima fuerza, ideal para boxes de cross-training, artes marciales y powerlifting.",
    tag: "Fuerza",
    tokens: {
      primary_color: "#E63946",
      secondary_color: "#FF6B6B",
      accent_color: "#E63946",
      background_color: "#0D0E11",
      surface_color: "#1A1B22",
      surface_raised_color: "#262833",
      border_color: "#3D3F4D",
      text_primary_color: "#F8F9FA",
      text_secondary_color: "#9E9EA7",
      button_primary_color: "#E63946",
      button_primary_text_color: "#FFFFFF",
    },
    styles: {
      border_radius: "sharp",
      logo_size: "md",
      font_family: "space_grotesk",
      button_style: "solid",
    },
  },
  {
    id: "fitness-ocean",
    name: "Fitness Center",
    subtitle: "Azul Océano & Marino Puro",
    description: "Visual limpia, médica y corporativa para centros familiares, wellness y cadenas de fitness polivalentes.",
    tag: "Salud & Wellness",
    tokens: {
      primary_color: "#0077B6",
      secondary_color: "#00B4D8",
      accent_color: "#48CAE4",
      background_color: "#0F172A",
      surface_color: "#1E293B",
      surface_raised_color: "#2D3B52",
      border_color: "#334155",
      text_primary_color: "#F8FAFC",
      text_secondary_color: "#94A3B8",
      button_primary_color: "#00B4D8",
      button_primary_text_color: "#0F172A",
    },
    styles: {
      border_radius: "rounded",
      logo_size: "md",
      font_family: "inter",
      button_style: "rounded",
    },
  },
  {
    id: "cyberpunk-neon",
    name: "Cyberpunk Volt",
    subtitle: "Verde Ácido & Violeta Láser",
    description: "Contraste vibrante y moderno para estudios urbanos 24 horas, calistenia y gimnasios de nueva generación.",
    tag: "Vanguardia",
    tokens: {
      primary_color: "#00FF87",
      secondary_color: "#60EFFF",
      accent_color: "#BD00FF",
      background_color: "#0A0A12",
      surface_color: "#141424",
      surface_raised_color: "#1F1F38",
      border_color: "#313156",
      text_primary_color: "#FFFFFF",
      text_secondary_color: "#A5A5C8",
      button_primary_color: "#00FF87",
      button_primary_text_color: "#0A0A12",
    },
    styles: {
      border_radius: "sharp",
      logo_size: "lg",
      font_family: "space_grotesk",
      button_style: "solid",
    },
  },
  {
    id: "solar-energy",
    name: "Solar Energy",
    subtitle: "Naranja Magma & Basalto",
    description: "Tonos cálidos y motivacionales para centros de spinning, entrenamiento funcional y clases dirigidas de alta intensidad.",
    tag: "HIIT & Cardio",
    tokens: {
      primary_color: "#FF6B35",
      secondary_color: "#F7C59F",
      accent_color: "#FF9F1C",
      background_color: "#111215",
      surface_color: "#1B1D22",
      surface_raised_color: "#282A31",
      border_color: "#3A3D47",
      text_primary_color: "#FDFEFE",
      text_secondary_color: "#9BA0AB",
      button_primary_color: "#FF6B35",
      button_primary_text_color: "#111215",
    },
    styles: {
      border_radius: "rounded",
      logo_size: "md",
      font_family: "space_grotesk",
      button_style: "rounded",
    },
  },
  {
    id: "monochrome-minimal",
    name: "Monochrome Studio",
    subtitle: "Plata Mate & Negro Puro",
    description: "Elegancia minimalista, discreta y sobria para estudios boutique de entrenamiento personal y pilates.",
    tag: "Minimalista",
    tokens: {
      primary_color: "#E2E8F0",
      secondary_color: "#94A3B8",
      accent_color: "#FFFFFF",
      background_color: "#09090B",
      surface_color: "#18181B",
      surface_raised_color: "#27272A",
      border_color: "#3F3F46",
      text_primary_color: "#FAFAFA",
      text_secondary_color: "#A1A1AA",
      button_primary_color: "#FFFFFF",
      button_primary_text_color: "#09090B",
    },
    styles: {
      border_radius: "pill",
      logo_size: "sm",
      font_family: "inter",
      button_style: "pill",
    },
  },
  {
    id: "forest-nature",
    name: "Forest Wellness",
    subtitle: "Esmeralda Vital & Musgo",
    description: "Paleta orgánica y regenerativa pensada para centros de yoga, fisioterapia deportiva y recuperación activa.",
    tag: "Orgánico",
    tokens: {
      primary_color: "#10B981",
      secondary_color: "#34D399",
      accent_color: "#A7F3D0",
      background_color: "#0C1410",
      surface_color: "#14221B",
      surface_raised_color: "#1C2E25",
      border_color: "#2C4638",
      text_primary_color: "#F0FDF4",
      text_secondary_color: "#86EFAC",
      button_primary_color: "#10B981",
      button_primary_text_color: "#062E1A",
    },
    styles: {
      border_radius: "pill",
      logo_size: "md",
      font_family: "inter",
      button_style: "pill",
    },
  },
];
