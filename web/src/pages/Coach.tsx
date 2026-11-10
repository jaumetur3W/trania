import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import {
  api,
  type AIChatOut,
  type AIConversationDetail,
  type AIConversationItem,
  type AIMessage,
  type AIProposal,
  type AIStatusOut,
} from "../api";
import { Alert, Badge, Button, Card, Field, Icon, Modal, Textarea } from "../ui";
import { Loading, PageHead, dateFmt, dateTimeFmt } from "./common";

export function ProposalCard({ proposal }: { proposal: AIProposal }) {
  const isValidated = proposal.validation_status === "validated";
  const isRejected = proposal.validation_status === "rejected";

  const kindLabel: Record<string, string> = {
    deload: "Descarga (Deload)",
    replace_exercise: "Sustitución de ejercicio",
    adjustment: "Ajuste de programación",
    adjust_sets: "Ajuste de series",
    adjust_reps: "Ajuste de repeticiones",
  };

  return (
    <div
      style={{
        marginTop: "var(--space-3)",
        padding: "var(--space-3) var(--space-4)",
        borderRadius: "var(--radius-md)",
        border: `1px solid ${
          isValidated ? "var(--color-success)" : isRejected ? "var(--color-danger)" : "var(--color-border)"
        }`,
        backgroundColor: isValidated
          ? "rgba(66, 217, 139, 0.08)"
          : isRejected
          ? "rgba(255, 107, 107, 0.08)"
          : "var(--color-surface)",
      }}
    >
      <div className="row between" style={{ alignItems: "center", marginBottom: "var(--space-2)" }}>
        <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
          <Badge tone={isValidated ? "success" : isRejected ? "danger" : "neutral"}>
            {isValidated
              ? "Propuesta validada por motor biomecánico"
              : isRejected
              ? "Propuesta rechazada por seguridad deportiva"
              : "Propuesta en revisión"}
          </Badge>
          <strong>{kindLabel[proposal.kind] ?? proposal.kind}</strong>
        </div>
      </div>

      <p style={{ margin: "0 0 6px 0", fontSize: "0.95rem" }}>
        <strong>Ajuste:</strong> {proposal.adjustment}
      </p>

      {proposal.rationale && (
        <p className="muted" style={{ margin: "0 0 6px 0", fontSize: "0.88rem" }}>
          <em>Fundamento:</em> {proposal.rationale}
        </p>
      )}

      {proposal.validation_notes && (
        <div
          style={{
            fontSize: "0.85rem",
            color: isValidated ? "var(--color-success)" : isRejected ? "var(--color-danger)" : "inherit",
            marginTop: "var(--space-1)",
            paddingTop: "var(--space-1)",
            borderTop: "1px dashed var(--color-border)",
          }}
        >
          {isValidated ? "✓ " : "✗ "}
          {proposal.validation_notes}
        </div>
      )}
    </div>
  );
}

export default function CoachPage() {
  const [searchParams] = useSearchParams();
  const [status, setStatus] = useState<AIStatusOut | null>(null);
  const [conversations, setConversations] = useState<AIConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<AIConversationDetail | null>(null);

  const [inputMessage, setInputMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showRoutineModal, setShowRoutineModal] = useState(false);
  const [routineExplanation, setRoutineExplanation] = useState<string | null>(null);
  const [routineKeyPoints, setRoutineKeyPoints] = useState<string[]>([]);
  const [explainingRoutine, setExplainingRoutine] = useState(false);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const loadStatusAndConversations = async () => {
    try {
      const s = await api.ai.status();
      setStatus(s);
    } catch {
      // Ignorar si falla status
    }
    try {
      const list = await api.ai.conversations();
      setConversations(list);
      if (list.length > 0 && !activeConvId) {
        selectConversation(list[0].id);
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  const selectConversation = async (id: string) => {
    setActiveConvId(id);
    setLoadingConv(true);
    setErrorMsg(null);
    try {
      const detail = await api.ai.conversation(id);
      setActiveConv(detail);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setLoadingConv(false);
    }
  };

  const startNewConversation = () => {
    setActiveConvId(null);
    setActiveConv(null);
    setInputMessage("");
    setErrorMsg(null);
  };

  const deleteConversation = async (id: string) => {
    if (!window.confirm("¿Estás seguro de que deseas eliminar esta conversación?")) return;
    try {
      await api.ai.deleteConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        startNewConversation();
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  useEffect(() => {
    loadStatusAndConversations();
  }, []);

  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [activeConv?.messages, sending]);

  // Manejo de acción contextual automática desde query params
  useEffect(() => {
    const action = searchParams.get("action");
    if (action === "explain_routine") {
      handleExplainRoutine();
    }
  }, [searchParams]);

  const handleSendMessage = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    const query = inputMessage.trim();
    if (!query || sending) return;

    setErrorMsg(null);
    setSending(true);

    // Añadir temporalmente el mensaje del usuario en pantalla
    const tempUserMsg: AIMessage = {
      id: "temp-" + Date.now(),
      role: "user",
      content: query,
      proposal: null,
      created_at: new Date().toISOString(),
    };

    setActiveConv((prev) => {
      if (!prev) {
        return {
          id: "temp",
          title: query.slice(0, 40),
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          messages: [tempUserMsg],
        };
      }
      return {
        ...prev,
        messages: [...prev.messages, tempUserMsg],
      };
    });
    setInputMessage("");

    try {
      const res: AIChatOut = await api.ai.chat(query, activeConvId || undefined);

      // Si era una conversación nueva, actualizar ID y lista
      if (!activeConvId) {
        setActiveConvId(res.conversation_id);
      }

      // Actualizar lista de conversaciones
      const updatedList = await api.ai.conversations();
      setConversations(updatedList);

      // Actualizar mensajes activos con la respuesta real
      const assistantMsg: AIMessage = {
        id: res.message_id,
        role: "assistant",
        content: res.reply,
        proposal: res.proposal,
        created_at: new Date().toISOString(),
      };

      setActiveConv((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          id: res.conversation_id,
          messages: [...prev.messages, assistantMsg],
        };
      });

      // Recargar status de cuota
      api.ai.status().then(setStatus).catch(() => {});
    } catch (err) {
      const msg = (err as Error).message;
      setErrorMsg(msg);
      // Revertir mensaje temporal ante fallo
      setActiveConv((prev) => {
        if (!prev) return null;
        return {
          ...prev,
          messages: prev.messages.filter((m) => m.id !== tempUserMsg.id),
        };
      });
      setInputMessage(query);
    } finally {
      setSending(false);
    }
  };

  const handleExplainRoutine = async () => {
    setExplainingRoutine(true);
    setShowRoutineModal(true);
    try {
      const res = await api.ai.explainRoutine();
      setRoutineExplanation(res.explanation);
      setRoutineKeyPoints(res.key_points || []);
    } catch (e) {
      setRoutineExplanation(`No se pudo obtener la explicación: ${(e as Error).message}`);
    } finally {
      setExplainingRoutine(false);
    }
  };

  const quickPrompts = [
    "¿Cómo voy con mi sobrecarga progresiva en los básicos?",
    "Explícame si mis días de descanso son suficientes para mi objetivo.",
    "¿Debería programar una semana de descarga (deload)?",
  ];

  return (
    <div className="stack" style={{ gap: "var(--space-4)" }}>
      <PageHead
        title="TranIA Coach"
        subtitle="Asistente de inteligencia deportiva y entrenamiento basado en modelos propios de pesos abiertos y motores biomecánicos deterministas."
        action={
          <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
            {status && (
              <Badge tone={status.is_healthy ? "success" : "warning"}>
                <Icon name="sparkles" size={14} />
                {status.is_healthy ? `Motor ${status.model}` : "Servidor desconectado"}
              </Badge>
            )}
            {status && (
              <span className="muted num" style={{ fontSize: "0.85rem" }}>
                {status.feature_allowed === false
                  ? `Plan ${status.plan_name || "Free"} (Sin IA)`
                  : `${status.quota_used_today} / ${status.quota_limit_daily} consultas hoy (Plan ${status.plan_name || "Pro"})`}
              </span>
            )}
            <Button variant="secondary" icon="activity" onClick={handleExplainRoutine}>
              Explicar mi rutina
            </Button>
            <Button variant="primary" icon="plus" onClick={startNewConversation}>
              Nueva consulta
            </Button>
          </div>
        }
      />

      {status && status.feature_allowed === false && (
        <Alert tone="warning">
          <strong>Plan {status.plan_name || "Free"}:</strong> TranIA Coach requiere un plan comercial con módulo de inteligencia activo (PRO o ELITE). Contacta con la administración de tu gimnasio para actualizarlo.
        </Alert>
      )}

      {errorMsg && (
        <Alert tone="danger">
          <strong>Aviso:</strong> {errorMsg}
        </Alert>
      )}

      <div className="grid two" style={{ gridTemplateColumns: "300px 1fr", gap: "var(--space-4)", alignItems: "start" }}>
        {/* Barra lateral de conversaciones */}
        <Card title="Historial de consultas">
          <div className="stack" style={{ gap: "var(--space-2)", maxHeight: "65vh", overflowY: "auto" }}>
            {conversations.length === 0 ? (
              <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
                No tienes consultas previas. Comienza escribiendo tu pregunta abajo.
              </p>
            ) : (
              conversations.map((c) => {
                const isActive = c.id === activeConvId;
                return (
                  <div
                    key={c.id}
                    onClick={() => selectConversation(c.id)}
                    style={{
                      padding: "var(--space-3)",
                      borderRadius: "var(--radius-md)",
                      backgroundColor: isActive ? "var(--color-surface-raised)" : "transparent",
                      border: `1px solid ${isActive ? "var(--color-primary)" : "var(--color-border)"}`,
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "var(--space-2)",
                    }}
                  >
                    <div style={{ overflow: "hidden" }}>
                      <strong
                        style={{
                          display: "block",
                          whiteSpace: "nowrap",
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          fontSize: "0.9rem",
                          color: isActive ? "var(--color-primary)" : "var(--color-text-primary)",
                        }}
                      >
                        {c.title}
                      </strong>
                      <span className="muted" style={{ fontSize: "0.75rem" }}>
                        {dateFmt(c.updated_at)} · {c.message_count} mensajes
                      </span>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      icon="trash"
                      aria-label="Eliminar consulta"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteConversation(c.id);
                      }}
                    />
                  </div>
                );
              })
            )}
          </div>
        </Card>

        {/* Área interactiva de chat */}
        <Card
          title={
            activeConv ? (
              <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
                <Icon name="bot" size={20} />
                <span>{activeConv.title}</span>
              </div>
            ) : (
              <div className="row" style={{ gap: "var(--space-2)", alignItems: "center" }}>
                <Icon name="sparkles" size={20} />
                <span>Nueva consulta deportiva</span>
              </div>
            )
          }
        >
          {loadingConv ? (
            <div className="center muted" style={{ padding: "var(--space-6)" }}>
              Cargando conversación…
            </div>
          ) : (
            <div className="stack" style={{ gap: "var(--space-3)" }}>
              {/* Contenedor de mensajes */}
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "var(--space-3)",
                  minHeight: "360px",
                  maxHeight: "55vh",
                  overflowY: "auto",
                  paddingRight: "var(--space-2)",
                }}
              >
                {!activeConv || activeConv.messages.length === 0 ? (
                  <div
                    className="center"
                    style={{
                      flex: 1,
                      padding: "var(--space-6)",
                      color: "var(--color-text-secondary)",
                      flexDirection: "column",
                      gap: "var(--space-3)",
                    }}
                  >
                    <div
                      style={{
                        width: 56,
                        height: 56,
                        borderRadius: "50%",
                        backgroundColor: "var(--color-surface-raised)",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        color: "var(--color-primary)",
                      }}
                    >
                      <Icon name="sparkles" size={28} />
                    </div>
                    <h3 style={{ margin: 0, color: "var(--color-text-primary)" }}>¿En qué puedo ayudarte hoy?</h3>
                    <p style={{ margin: 0, maxWidth: "480px", textAlign: "center", fontSize: "0.9rem" }}>
                      Soy TranIA Coach. Tengo acceso a tu perfil deportivo, rutina activa, marcas personales y
                      sensaciones de recuperación para darte respuestas personalizadas y fundamentadas.
                    </p>
                    <div className="row" style={{ gap: "var(--space-2)", flexWrap: "wrap", justifyContent: "center" }}>
                      {quickPrompts.map((p, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="btn secondary sm"
                          style={{ fontSize: "0.82rem" }}
                          onClick={() => {
                            setInputMessage(p);
                          }}
                        >
                          {p}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  activeConv.messages.map((m) => {
                    const isUser = m.role === "user";
                    return (
                      <div
                        key={m.id}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: isUser ? "flex-end" : "flex-start",
                        }}
                      >
                        <div
                          style={{
                            maxWidth: "85%",
                            padding: "var(--space-3) var(--space-4)",
                            borderRadius: "var(--radius-lg)",
                            backgroundColor: isUser ? "var(--color-primary)" : "var(--color-surface-raised)",
                            color: isUser ? "var(--color-primary-contrast)" : "var(--color-text-primary)",
                            fontSize: "0.95rem",
                            lineHeight: 1.5,
                            borderTopRightRadius: isUser ? "4px" : "var(--radius-lg)",
                            borderTopLeftRadius: !isUser ? "4px" : "var(--radius-lg)",
                            border: isUser ? "none" : "1px solid var(--color-border)",
                            whiteSpace: "pre-wrap",
                          }}
                        >
                          {!isUser && (
                            <div
                              className="row"
                              style={{
                                gap: "var(--space-1)",
                                alignItems: "center",
                                marginBottom: "var(--space-1)",
                                color: "var(--color-primary)",
                                fontSize: "0.78rem",
                                fontWeight: 600,
                              }}
                            >
                              <Icon name="sparkles" size={14} />
                              <span>TranIA Coach</span>
                            </div>
                          )}
                          {m.content}
                          {m.proposal && <ProposalCard proposal={m.proposal} />}
                        </div>
                        <span className="muted" style={{ fontSize: "0.72rem", marginTop: 4, padding: "0 6px" }}>
                          {dateTimeFmt(m.created_at)}
                        </span>
                      </div>
                    );
                  })
                )}

                {sending && (
                  <div style={{ display: "flex", alignItems: "center", gap: "var(--space-2)", padding: "var(--space-2)" }}>
                    <div style={{ color: "var(--color-primary)" }}>
                      <Icon name="sparkles" size={18} />
                    </div>
                    <span className="muted" style={{ fontSize: "0.9rem" }}>
                      TranIA Coach está analizando tus datos deportivos…
                    </span>
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Barra de entrada de texto */}
              <form onSubmit={handleSendMessage} className="stack" style={{ gap: "var(--space-2)" }}>
                <div className="row" style={{ gap: "var(--space-2)", alignItems: "flex-end" }}>
                  <Textarea
                    placeholder={
                      status?.feature_allowed === false
                        ? "TranIA Coach no está disponible en el plan Free del gimnasio."
                        : "Haz una consulta a TranIA Coach (ej. sensaciones, fatiga, estancamiento)..."
                    }
                    value={inputMessage}
                    onChange={(e) => setInputMessage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSendMessage();
                      }
                    }}
                    rows={2}
                    disabled={sending || status?.feature_allowed === false}
                    style={{ flex: 1, resize: "none" }}
                  />
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={sending || !inputMessage.trim() || status?.feature_allowed === false}
                  >
                    {sending ? "Analizando…" : "Enviar"}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </Card>
      </div>

      {/* Modal para 'Explicar mi rutina' */}
      {showRoutineModal && (
        <Modal title="Explicación de tu rutina activa con TranIA Coach" onClose={() => setShowRoutineModal(false)}>
          <div className="stack" style={{ gap: "var(--space-3)" }}>
            {explainingRoutine ? (
              <div className="center muted" style={{ padding: "var(--space-5)" }}>
                Consultando el motor deportivo y analizando tu periodización…
              </div>
            ) : (
              <>
                <p style={{ margin: 0, lineHeight: 1.6, fontSize: "0.95rem", whiteSpace: "pre-wrap" }}>
                  {routineExplanation}
                </p>

                {routineKeyPoints.length > 0 && (
                  <div style={{ marginTop: "var(--space-2)" }}>
                    <strong>Puntos clave:</strong>
                    <ul style={{ margin: "var(--space-2) 0 0", paddingLeft: "1.2rem" }}>
                      {routineKeyPoints.map((kp, idx) => (
                        <li key={idx} style={{ marginBottom: 4, fontSize: "0.9rem" }}>
                          {kp}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="row" style={{ justifyContent: "flex-end", marginTop: "var(--space-3)" }}>
                  <Button variant="secondary" onClick={() => setShowRoutineModal(false)}>
                    Cerrar
                  </Button>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
