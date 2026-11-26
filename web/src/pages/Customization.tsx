import { useEffect, useState, type ChangeEvent } from "react";
import { api, type Branding } from "../api";
import { useAuth } from "../auth";
import { useBrand, DEFAULT_BRAND } from "../brand";
import { BRAND_PRESETS, type BrandPreset } from "../brandPresets";
import { Alert, Button, Card, Field, Icon, Modal } from "../ui";
import { PageHead } from "./common";

interface ColorItem {
  key: keyof Branding;
  label: string;
  description: string;
}

const COLOR_FIELDS: ColorItem[] = [
  { key: "primary_color", label: "Color principal", description: "Color de marca y acentos destacados" },
  { key: "secondary_color", label: "Color secundario", description: "Enlaces, estados informativos y bordes" },
  { key: "accent_color", label: "Color de acento", description: "Destacados y marcas de rendimiento" },
  { key: "background_color", label: "Color de fondo", description: "Fondo general de la aplicación" },
  { key: "surface_color", label: "Color de superficie", description: "Fondo de tarjetas, paneles y listas" },
  { key: "text_primary_color", label: "Texto principal", description: "Títulos y contenido principal" },
  { key: "text_secondary_color", label: "Texto secundario", description: "Subtítulos, etiquetas y descripciones" },
  { key: "button_primary_color", label: "Botones principales", description: "Fondo del botón de acción principal" },
  { key: "button_primary_text_color", label: "Texto del botón", description: "Color del texto dentro del botón" },
];

export default function Customization() {
  const { me, gymId } = useAuth();
  const { previewBrand, refreshBrand } = useBrand();

  const activeGymId = gymId || me?.gym_id;

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Estado del formulario editable
  const [form, setForm] = useState<Branding>(DEFAULT_BRAND);
  const [savedForm, setSavedForm] = useState<Branding>(DEFAULT_BRAND);

  // Modales de confirmación
  const [showResetModal, setShowResetModal] = useState(false);
  const [showToggleModal, setShowToggleModal] = useState(false);
  const [uploadingAsset, setUploadingAsset] = useState<string | null>(null);

  // Carga inicial
  useEffect(() => {
    if (!activeGymId) return;
    setLoading(true);
    setError(null);
    api.branding
      .getAdmin(activeGymId)
      .then((data) => {
        setForm(data);
        setSavedForm(data);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : "Error al cargar la personalización");
      })
      .finally(() => setLoading(false));
  }, [activeGymId]);

  // Actualiza la previsualización en vivo sin guardar
  useEffect(() => {
    previewBrand(form);
    return () => {
      previewBrand(null);
    };
  }, [form, previewBrand]);

  const handleChange = (key: keyof Branding, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    setSuccess(null);
  };

  const handleApplyPreset = (preset: BrandPreset) => {
    setForm((prev) => ({
      ...prev,
      ...preset.tokens,
      extra_settings: {
        ...(prev.extra_settings || {}),
        ...preset.styles,
      },
    }));
    setSuccess(`Paleta «${preset.name}» aplicada. Puedes ajustarla o guardarla.`);
  };

  const handleExtraSettingChange = (key: string, value: string) => {
    setForm((prev) => ({
      ...prev,
      extra_settings: {
        ...(prev.extra_settings || {}),
        [key]: value,
      },
    }));
    setSuccess(null);
  };

  const handleSave = async () => {
    if (!activeGymId) return;
    setSaving(true);
    setError(null);
    setSuccess(null);
    try {
      const updated = await api.branding.update(activeGymId, form);
      setForm(updated);
      setSavedForm(updated);
      setSuccess("Personalización guardada correctamente.");
      await refreshBrand();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al guardar los cambios");
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = () => {
    setForm(savedForm);
    setError(null);
    setSuccess("Cambios no guardados descartados.");
  };

  const handleReset = async () => {
    if (!activeGymId) return;
    setSaving(true);
    setShowResetModal(false);
    setError(null);
    try {
      const def = await api.branding.reset(activeGymId);
      setForm(def);
      setSavedForm(def);
      setSuccess("Se ha restaurado la apariencia predeterminada de TranIA.");
      await refreshBrand();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al restaurar los valores");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async () => {
    if (!activeGymId) return;
    setSaving(true);
    setShowToggleModal(false);
    setError(null);
    try {
      const newStatus = !form.is_active;
      const updated = await api.branding.toggleStatus(activeGymId, newStatus);
      setForm(updated);
      setSavedForm(updated);
      setSuccess(
        newStatus
          ? "Personalización activada. Los clientes verán la identidad del gimnasio."
          : "Personalización desactivada. Los clientes verán la apariencia TranIA."
      );
      await refreshBrand();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al cambiar el estado");
    } finally {
      setSaving(false);
    }
  };

  const handleAssetUpload = async (assetType: string, e: ChangeEvent<HTMLInputElement>) => {
    if (!activeGymId || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    setUploadingAsset(assetType);
    setError(null);
    try {
      const updated = await api.branding.uploadAsset(activeGymId, assetType, file);
      setForm(updated);
      setSavedForm(updated);
      setSuccess(`Recurso '${assetType}' actualizado con éxito.`);
      await refreshBrand();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error al subir la imagen");
    } finally {
      setUploadingAsset(null);
    }
  };

  if (!activeGymId) {
    return (
      <div className="stack" style={{ padding: 24 }}>
        <Alert tone="warning">
          Selecciona un gimnasio en la barra superior para gestionar su personalización de marca.
        </Alert>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="stack" style={{ padding: 24 }}>
        <p className="muted" role="status">Cargando personalización del gimnasio…</p>
      </div>
    );
  }

  const contrast = form.contrast_report;

  return (
    <div className="stack" style={{ gap: 32, paddingBottom: 64 }}>
      <PageHead
        title="Personalizar app cliente"
        subtitle="Configura la identidad corporativa White Label para que todos los socios vean la marca de tu gimnasio."
        action={
          <div className="row" style={{ gap: 8 }}>
            <Button
              variant={form.is_active ? "secondary" : "primary"}
              onClick={() => setShowToggleModal(true)}
              disabled={saving}
            >
              {form.is_active ? "Desactivar marca" : "Activar marca"}
            </Button>
            <Button variant="danger" onClick={() => setShowResetModal(true)} disabled={saving}>
              Restaurar predeterminado
            </Button>
          </div>
        }
      />

      {error && <Alert tone="danger">{error}</Alert>}
      {success && <Alert tone="success">{success}</Alert>}

      {!form.is_active && (
        <Alert tone="warning">
          La personalización está <strong>desactivada</strong>. Los socios y clientes verán actualmente la identidad visual predeterminada de TranIA.
        </Alert>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(360px, 1fr))", gap: 24 }}>
        {/* COLUMNA IZQUIERDA: CONFIGURACIÓN */}
        <div className="stack" style={{ gap: 24 }}>
          {/* SECCIÓN A: IDENTIDAD CORPORATIVA */}
          <Card>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="tag" /> Identidad corporativa
            </h2>
            <div className="stack" style={{ gap: 16 }}>
              <Field label="Nombre comercial del gimnasio">
                <input
                  className="input"
                  value={form.name || ""}
                  onChange={(e) => handleChange("name", e.target.value)}
                  placeholder="Ej: Olimpo Fitness Club"
                />
              </Field>
              <Field label="Nombre corto (para cabeceras compactas y móvil)">
                <input
                  className="input"
                  value={form.short_name || ""}
                  onChange={(e) => handleChange("short_name", e.target.value)}
                  placeholder="Ej: Olimpo"
                  maxLength={25}
                />
              </Field>

              {/* Subida de Logotipos */}
              <div className="stack" style={{ gap: 12, marginTop: 8 }}>
                <span style={{ fontSize: "0.88rem", fontWeight: 600 }}>Logotipos e iconos</span>
                <p className="muted" style={{ fontSize: "0.82rem" }}>
                  Admite PNG con transparencia, WebP o SVG. Máximo 5 MB.
                </p>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                  <div className="card" style={{ padding: 12, textAlign: "center" }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 8 }}>Logotipo principal</div>
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt="Logotipo"
                        style={{ maxHeight: 48, maxWidth: "100%", objectFit: "contain", margin: "8px 0" }}
                      />
                    ) : (
                      <p className="muted" style={{ fontSize: "0.78rem" }}>Sin logotipo propio</p>
                    )}
                    <label className="btn secondary sm" style={{ cursor: "pointer", display: "inline-block", marginTop: 8 }}>
                      {uploadingAsset === "logo" ? "Subiendo…" : "Subir logo"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        style={{ display: "none" }}
                        onChange={(e) => handleAssetUpload("logo", e)}
                      />
                    </label>
                  </div>

                  <div className="card" style={{ padding: 12, textAlign: "center" }}>
                    <div style={{ fontSize: "0.8rem", fontWeight: 600, marginBottom: 8 }}>Icono identificativo</div>
                    {form.icon_url ? (
                      <img
                        src={form.icon_url}
                        alt="Icono"
                        style={{ height: 40, width: 40, objectFit: "contain", margin: "8px auto" }}
                      />
                    ) : (
                      <p className="muted" style={{ fontSize: "0.78rem" }}>Sin icono</p>
                    )}
                    <label className="btn secondary sm" style={{ cursor: "pointer", display: "inline-block", marginTop: 8 }}>
                      {uploadingAsset === "icon" ? "Subiendo…" : "Subir icono"}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        style={{ display: "none" }}
                        onChange={(e) => handleAssetUpload("icon", e)}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          </Card>

          {/* SECCIÓN B: COLORES CORPORATIVOS */}
          <Card>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="activity" /> Colores corporativos (Design Tokens)
            </h2>
            <p className="muted" style={{ fontSize: "0.85rem", marginBottom: 16 }}>
              Ajusta los códigos de color en formato HEX (#RRGGBB). Se evalúa automáticamente el contraste según el estándar WCAG 2.1.
            </p>

            {/* Paletas predeterminadas corporativas */}
            <div style={{ marginBottom: 20, paddingBottom: 16, borderBottom: "1px solid var(--color-border)" }}>
              <span style={{ fontSize: "0.88rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                Paletas corporativas predeterminadas (1-Click Presets)
              </span>
              <p className="muted" style={{ fontSize: "0.8rem", marginBottom: 12 }}>
                Selecciona una identidad cromática lista para producción, optimizada para legibilidad y contraste deportivo:
              </p>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", gap: 8 }}>
                {BRAND_PRESETS.map((p) => {
                  const isActive =
                    form.primary_color.toUpperCase() === p.tokens.primary_color.toUpperCase() &&
                    form.background_color.toUpperCase() === p.tokens.background_color.toUpperCase();
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => handleApplyPreset(p)}
                      style={{
                        padding: "10px 12px",
                        textAlign: "left",
                        background: isActive ? "color-mix(in srgb, var(--color-primary) 12%, var(--color-surface))" : "var(--color-surface)",
                        border: `1px solid ${isActive ? "var(--color-primary)" : "var(--color-border)"}`,
                        borderRadius: "var(--radius-md)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                        transition: "all var(--motion-fast)",
                      }}
                    >
                      <div className="row between" style={{ width: "100%", gap: 4 }}>
                        <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--color-text-primary)" }}>
                          {p.name}
                        </span>
                        <span style={{ fontSize: "0.68rem", padding: "1px 6px", borderRadius: 4, background: "var(--color-surface-raised)", color: "var(--color-text-secondary)" }}>
                          {p.tag}
                        </span>
                      </div>
                      <span className="muted" style={{ fontSize: "0.74rem", lineHeight: 1.25 }}>
                        {p.subtitle}
                      </span>
                      <div style={{ display: "flex", gap: 5, alignItems: "center", marginTop: 4 }}>
                        {[p.tokens.primary_color, p.tokens.secondary_color, p.tokens.background_color, p.tokens.surface_color].map((col, idx) => (
                          <span
                            key={idx}
                            title={col}
                            style={{
                              width: 14,
                              height: 14,
                              borderRadius: "50%",
                              background: col,
                              border: "1px solid rgba(255,255,255,0.25)",
                              display: "inline-block",
                            }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
              {COLOR_FIELDS.map((item) => {
                const val = (form[item.key] as string) || "#000000";
                return (
                  <div key={item.key} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                    <label style={{ fontSize: "0.82rem", fontWeight: 600 }}>{item.label}</label>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="color"
                        value={val.slice(0, 7)}
                        onChange={(e) => handleChange(item.key, e.target.value.toUpperCase())}
                        style={{ width: 36, height: 36, border: "none", borderRadius: "var(--radius-sm)", cursor: "pointer", background: "none" }}
                      />
                      <input
                        className="input"
                        value={val}
                        onChange={(e) => handleChange(item.key, e.target.value.toUpperCase())}
                        style={{ fontFamily: "monospace", textTransform: "uppercase" }}
                        maxLength={7}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Comprobación de Contraste y Accesibilidad */}
            {contrast && (
              <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--color-border)" }}>
                <h3 style={{ fontSize: "0.95rem", marginBottom: 8 }}>Accesibilidad y Contraste WCAG</h3>
                <div style={{ display: "grid", gap: 8, fontSize: "0.84rem" }}>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span>Texto sobre fondo:</span>
                    <span style={{ fontWeight: 600, color: contrast.text_on_background.wcag_aa ? "var(--color-success)" : "var(--color-warning)" }}>
                      {contrast.text_on_background.ratio}:1 ({contrast.text_on_background.level})
                    </span>
                  </div>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span>Texto sobre tarjetas:</span>
                    <span style={{ fontWeight: 600, color: contrast.text_on_surface.wcag_aa ? "var(--color-success)" : "var(--color-warning)" }}>
                      {contrast.text_on_surface.ratio}:1 ({contrast.text_on_surface.level})
                    </span>
                  </div>
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <span>Texto sobre botón primario:</span>
                    <span style={{ fontWeight: 600, color: contrast.button_text_on_button.wcag_aa ? "var(--color-success)" : "var(--color-warning)" }}>
                      {contrast.button_text_on_button.ratio}:1 ({contrast.button_text_on_button.level})
                    </span>
                  </div>
                </div>
                {!contrast.overall_accessible && (
                  <p className="muted" style={{ fontSize: "0.78rem", color: "var(--color-warning)", marginTop: 8 }}>
                    ⚠️ Algunas combinaciones tienen poco contraste. Se recomienda un ratio mínimo de 4.5:1 para garantizar la legibilidad.
                  </p>
                )}
              </div>
            )}
          </Card>

          {/* SECCIÓN ESTILOS Y GEOMETRÍA */}
          <Card>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="sparkles" /> Tamaños y estilos de interfaz (White Label)
            </h2>
            <p className="muted" style={{ fontSize: "0.85rem", marginBottom: 16 }}>
              Personaliza la curvatura geométrica, escala del logotipo, tipografías y el estilo de los botones para adaptarlos al carácter corporativo de tu gimnasio.
            </p>

            <div className="stack" style={{ gap: 16 }}>
              {/* Radio de curvatura */}
              <div>
                <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                  Radio de esquinas (Curvatura)
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { id: "sharp", label: "Recto / Sharp", desc: "Industrial / 2–4px" },
                    { id: "rounded", label: "Redondeado", desc: "Estándar / 8–14px" },
                    { id: "pill", label: "Cápsula / Pill", desc: "Suave / 16–999px" },
                  ].map((opt) => {
                    const sel = (form.extra_settings?.border_radius || "rounded") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleExtraSettingChange("border_radius", opt.id)}
                        className={`btn ${sel ? "primary" : "secondary"}`}
                        style={{ flexDirection: "column", height: "auto", padding: "8px 10px", alignItems: "flex-start", textAlign: "left" }}
                      >
                        <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{opt.label}</span>
                        <span style={{ fontSize: "0.72rem", opacity: 0.8 }}>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tamaño del logotipo */}
              <div>
                <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                  Tamaño del logotipo en cabecera
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { id: "sm", label: "Compacto", desc: "28px altura" },
                    { id: "md", label: "Estándar", desc: "38px altura" },
                    { id: "lg", label: "Prominente", desc: "52px altura" },
                  ].map((opt) => {
                    const sel = (form.extra_settings?.logo_size || "md") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleExtraSettingChange("logo_size", opt.id)}
                        className={`btn ${sel ? "primary" : "secondary"}`}
                        style={{ flexDirection: "column", height: "auto", padding: "8px 10px", alignItems: "flex-start", textAlign: "left" }}
                      >
                        <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{opt.label}</span>
                        <span style={{ fontSize: "0.72rem", opacity: 0.8 }}>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Tipografía de cabeceras */}
              <div>
                <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                  Tipografía de cabecera
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { id: "archivo", label: "Archivo", desc: "Potente y deportiva" },
                    { id: "inter", label: "Inter", desc: "Corporativa limpia" },
                    { id: "system", label: "Sistema Nativo", desc: "Directo del SO" },
                  ].map((opt) => {
                    const sel = (form.extra_settings?.font_family === "space_grotesk" ? "archivo" : form.extra_settings?.font_family || "archivo") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleExtraSettingChange("font_family", opt.id)}
                        className={`btn ${sel ? "primary" : "secondary"}`}
                        style={{ flexDirection: "column", height: "auto", padding: "8px 10px", alignItems: "flex-start", textAlign: "left" }}
                      >
                        <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{opt.label}</span>
                        <span style={{ fontSize: "0.72rem", opacity: 0.8 }}>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Estilo de botones de acción */}
              <div>
                <label style={{ fontSize: "0.82rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                  Estilo de botones de acción
                </label>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  {[
                    { id: "solid", label: "Sólido Recto", desc: "Esquinas 4px" },
                    { id: "rounded", label: "Redondeado", desc: "Esquinas 8-10px" },
                    { id: "pill", label: "Píldora Completa", desc: "Cápsula ovalada" },
                  ].map((opt) => {
                    const sel = (form.extra_settings?.button_style || "rounded") === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleExtraSettingChange("button_style", opt.id)}
                        className={`btn ${sel ? "primary" : "secondary"}`}
                        style={{ flexDirection: "column", height: "auto", padding: "8px 10px", alignItems: "flex-start", textAlign: "left" }}
                      >
                        <span style={{ fontSize: "0.82rem", fontWeight: 600 }}>{opt.label}</span>
                        <span style={{ fontSize: "0.72rem", opacity: 0.8 }}>{opt.desc}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </Card>

          {/* SECCIÓN C: PANTALLA DE BIENVENIDA */}
          <Card>
            <h2 style={{ fontSize: "1.1rem", marginBottom: 16, display: "flex", alignItems: "center", gap: 8 }}>
              <Icon name="home" /> Pantalla de bienvenida
            </h2>
            <div className="stack" style={{ gap: 16 }}>
              <Field label="Título principal de bienvenida">
                <input
                  className="input"
                  value={form.welcome_title || ""}
                  onChange={(e) => handleChange("welcome_title", e.target.value)}
                  placeholder="Ej: Bienvenido a Olimpo"
                />
              </Field>
              <Field label="Mensaje secundario / Lema">
                <input
                  className="input"
                  value={form.welcome_subtitle || ""}
                  onChange={(e) => handleChange("welcome_subtitle", e.target.value)}
                  placeholder="Ej: Tu centro de alto rendimiento y superación"
                />
              </Field>
              <div>
                <label style={{ fontSize: "0.85rem", fontWeight: 600, display: "block", marginBottom: 6 }}>
                  Imagen de fondo o bienvenida
                </label>
                {form.welcome_image_url && (
                  <div style={{ marginBottom: 8, maxHeight: 120, overflow: "hidden", borderRadius: "var(--radius-md)" }}>
                    <img src={form.welcome_image_url} alt="Bienvenida" style={{ width: "100%", objectFit: "cover" }} />
                  </div>
                )}
                <label className="btn secondary sm" style={{ cursor: "pointer", display: "inline-block" }}>
                  {uploadingAsset === "welcome_image" ? "Subiendo…" : "Seleccionar imagen"}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    style={{ display: "none" }}
                    onChange={(e) => handleAssetUpload("welcome_image", e)}
                  />
                </label>
              </div>
            </div>
          </Card>
        </div>

        {/* COLUMNA DERECHA: PREVISUALIZACIÓN EN VIVO (LIVE PREVIEW) */}
        <div className="stack" style={{ gap: 20 }}>
          <Card style={{ position: "sticky", top: 80 }}>
            <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <h2 style={{ fontSize: "1.1rem", display: "flex", alignItems: "center", gap: 8 }}>
                <Icon name="scan" /> Previsualización en vivo
              </h2>
              <span className="badge primary" style={{ fontSize: "0.75rem" }}>Simulador en tiempo real</span>
            </div>

            {/* MOCKUP DE DISPOSITIVO CLIENTE */}
            {(() => {
              const previewRadius =
                form.extra_settings?.border_radius === "sharp"
                  ? "4px"
                  : form.extra_settings?.border_radius === "pill"
                  ? "20px"
                  : "12px";
              const previewBtnRadius =
                form.extra_settings?.button_style === "pill"
                  ? "999px"
                  : form.extra_settings?.button_style === "solid"
                  ? "4px"
                  : "8px";
              const previewLogoH =
                form.extra_settings?.logo_size === "sm"
                  ? 22
                  : form.extra_settings?.logo_size === "lg"
                  ? 44
                  : 30;
              const previewHeadingFont =
                form.extra_settings?.font_family === "inter"
                  ? "'Inter Variable', 'Inter', sans-serif"
                  : form.extra_settings?.font_family === "system"
                  ? "system-ui, -apple-system, BlinkMacSystemFont, sans-serif"
                  : "'Archivo Variable', 'Archivo', sans-serif";

              return (
                <div
                  style={{
                    borderRadius: previewRadius,
                    border: `2px solid ${form.border_color}`,
                    background: form.background_color,
                    color: form.text_primary_color,
                    padding: 16,
                    overflow: "hidden",
                    boxShadow: "0 20px 40px rgba(0,0,0,0.4)",
                  }}
                >
                  {/* CABECERA SIMULADA */}
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      paddingBottom: 12,
                      borderBottom: `1px solid ${form.border_color}`,
                      marginBottom: 16,
                    }}
                  >
                    {form.logo_url ? (
                      <img
                        src={form.logo_url}
                        alt="Logo"
                        style={{ maxHeight: previewLogoH, maxWidth: 120, objectFit: "contain" }}
                      />
                    ) : (
                      <div
                        style={{
                          fontFamily: previewHeadingFont,
                          fontWeight: 700,
                          fontSize: "1.1rem",
                        }}
                      >
                        {form.short_name || form.name || "TranIA"}
                      </div>
                    )}
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <div
                        style={{
                          width: 28,
                          height: 28,
                          borderRadius: "50%",
                          background: form.surface_raised_color,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          fontSize: "0.75rem",
                        }}
                      >
                        👤
                      </div>
                    </div>
                  </div>

                  {/* BIENVENIDA */}
                  <div style={{ marginBottom: 16 }}>
                    <h3
                      style={{
                        fontFamily: previewHeadingFont,
                        fontSize: "1.1rem",
                        fontWeight: 700,
                        color: form.text_primary_color,
                        margin: 0,
                      }}
                    >
                      {form.welcome_title || `Bienvenido a ${form.name}`}
                    </h3>
                    <p style={{ fontSize: "0.8rem", color: form.text_secondary_color, margin: "4px 0 0" }}>
                      {form.welcome_subtitle || "Entrenamiento inteligente y superación personal"}
                    </p>
                  </div>

                  {/* TARJETA DE ENTRENAMIENTO */}
                  <div
                    style={{
                      background: form.surface_color,
                      border: `1px solid ${form.border_color}`,
                      borderRadius: previewRadius,
                      padding: 14,
                      marginBottom: 14,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
                      <span style={{ fontSize: "0.82rem", color: form.text_secondary_color }}>Sesión de hoy</span>
                      <span style={{ fontSize: "0.75rem", color: form.secondary_color, fontWeight: 600 }}>Fase Hipertrofia</span>
                    </div>
                    <div
                      style={{
                        fontFamily: previewHeadingFont,
                        fontSize: "1.05rem",
                        fontWeight: 700,
                        marginBottom: 8,
                        color: form.text_primary_color,
                      }}
                    >
                      Torso: Empuje y Tracción A
                    </div>
                    <div
                      style={{
                        height: 6,
                        background: form.surface_raised_color,
                        borderRadius: 3,
                        overflow: "hidden",
                        marginBottom: 12,
                      }}
                    >
                      <div style={{ width: "65%", height: "100%", background: form.primary_color }} />
                    </div>
                    <button
                      type="button"
                      style={{
                        width: "100%",
                        padding: "10px 0",
                        background: form.button_primary_color,
                        color: form.button_primary_text_color,
                        fontWeight: 700,
                        fontSize: "0.88rem",
                        borderRadius: previewBtnRadius,
                        border: "none",
                        cursor: "pointer",
                      }}
                    >
                      Comenzar entrenamiento
                    </button>
                  </div>

                  {/* BOTÓN SECUNDARIO */}
                  <button
                    type="button"
                    style={{
                      width: "100%",
                      padding: "8px 0",
                      background: "transparent",
                      color: form.secondary_color,
                      border: `1px solid ${form.border_color}`,
                      fontWeight: 600,
                      fontSize: "0.84rem",
                      borderRadius: previewBtnRadius,
                      cursor: "pointer",
                      marginBottom: 16,
                    }}
                  >
                    Ver horario de clases
                  </button>

              {/* BARRA DE NAVEGACIÓN INFERIOR */}
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-around",
                  paddingTop: 8,
                  borderTop: `1px solid ${form.border_color}`,
                  fontSize: "0.75rem",
                  color: form.text_secondary_color,
                }}
              >
                <div style={{ color: form.primary_color, fontWeight: 600, textAlign: "center" }}>
                  <div>🏠</div>
                  <div>Inicio</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div>🏋️</div>
                  <div>Entrenar</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div>📈</div>
                  <div>Progreso</div>
                </div>
                <div style={{ textAlign: "center" }}>
                  <div>📅</div>
                  <div>Clases</div>
                </div>
              </div>
            </div>
          );
        })()}

            {/* BOTONES DE ACCIÓN PRINCIPALES */}
            <div style={{ display: "flex", gap: 12, marginTop: 24 }}>
              <Button
                variant="primary"
                onClick={handleSave}
                disabled={saving}
                style={{ flex: 1 }}
              >
                {saving ? "Guardando…" : "Guardar cambios"}
              </Button>
              <Button
                variant="secondary"
                onClick={handleCancel}
                disabled={saving}
              >
                Cancelar
              </Button>
            </div>
          </Card>
        </div>
      </div>

      {/* MODAL DE CONFIRMACIÓN: RESTAURAR */}
      {showResetModal && (
        <Modal title="¿Restaurar apariencia predeterminada?" onClose={() => setShowResetModal(false)}>
          <div className="stack" style={{ gap: 16 }}>
            <p>
              Esta acción restablecerá todos los colores, títulos y recursos visuales a los valores originales de
              <strong> TranIA Performance Tech</strong>. Se eliminarán los logotipos e imágenes subidas de este gimnasio.
            </p>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" onClick={() => setShowResetModal(false)}>Cancelar</Button>
              <Button variant="danger" onClick={handleReset} disabled={saving}>Restaurar ahora</Button>
            </div>
          </div>
        </Modal>
      )}

      {/* MODAL DE CONFIRMACIÓN: ACTIVAR/DESACTIVAR */}
      {showToggleModal && (
        <Modal
          title={form.is_active ? "¿Desactivar personalización?" : "¿Activar personalización?"}
          onClose={() => setShowToggleModal(false)}
        >
          <div className="stack" style={{ gap: 16 }}>
            <p>
              {form.is_active
                ? "Al desactivar la personalización, todos los socios y usuarios de este gimnasio volverán a ver la marca predeterminada de TranIA en su web y móvil."
                : "Al activar la personalización, todos los socios y usuarios de este gimnasio verán automáticamente los colores y logotipos corporativos configurados."}
            </p>
            <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" onClick={() => setShowToggleModal(false)}>Cancelar</Button>
              <Button variant="primary" onClick={handleToggleStatus} disabled={saving}>
                {form.is_active ? "Desactivar" : "Activar"}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
