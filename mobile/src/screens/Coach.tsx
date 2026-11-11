import { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type {
  AIChatOut,
  AIConversationDetail,
  AIConversationItem,
  AIExplainRoutineOut,
  AIMessage,
  AIProposal,
  AIStatusOut,
} from "../api";
import { dateFmt } from "../lib/format";
import { useSession } from "../session";
import { color, radius, space } from "../theme/tokens";
import { fontFamily } from "../theme/typography";
import { Alert, Badge, Button, Card, Heading, Icon, Muted } from "../ui";
import { Screen } from "../ui/Screen";
import { useBrand } from "../brand";

function ProposalBadge({ proposal }: { proposal: AIProposal }) {
  const isValidated = proposal.validation_status === "validated";
  const isRejected = proposal.validation_status === "rejected";

  return (
    <View
      style={[
        s.proposalCard,
        {
          borderColor: isValidated
            ? color.success
            : isRejected
            ? color.danger
            : color.border,
          backgroundColor: isValidated
            ? "rgba(66, 217, 139, 0.08)"
            : isRejected
            ? "rgba(255, 107, 107, 0.08)"
            : color.surface,
        },
      ]}
    >
      <View style={s.rowBetween}>
        <Badge tone={isValidated ? "success" : isRejected ? "danger" : "info"}>
          {isValidated
            ? "Validada por motor"
            : isRejected
            ? "Rechazada por seguridad"
            : "En revisión"}
        </Badge>
        <Text style={s.proposalKind}>{proposal.kind}</Text>
      </View>

      <Text style={s.proposalText}>
        <Text style={{ fontWeight: "700" }}>Ajuste: </Text>
        {proposal.adjustment}
      </Text>

      {proposal.rationale ? (
        <Text style={s.proposalRationale}>
          <Text style={{ fontStyle: "italic" }}>Fundamento: </Text>
          {proposal.rationale}
        </Text>
      ) : null}

      {proposal.validation_notes ? (
        <Text
          style={[
            s.proposalNotes,
            { color: isValidated ? color.success : isRejected ? color.danger : color["text-secondary"] },
          ]}
        >
          {isValidated ? "✓ " : "✗ "}
          {proposal.validation_notes}
        </Text>
      ) : null}
    </View>
  );
}

export function CoachScreen() {
  const { api } = useSession();
  const { colors } = useBrand();
  const [status, setStatus] = useState<AIStatusOut | null>(null);
  const [conversations, setConversations] = useState<AIConversationItem[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [activeConv, setActiveConv] = useState<AIConversationDetail | null>(null);

  const [inputMessage, setInputMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [loadingConv, setLoadingConv] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [showRoutineModal, setShowRoutineModal] = useState(false);
  const [routineData, setRoutineData] = useState<AIExplainRoutineOut | null>(null);
  const [explainingRoutine, setExplainingRoutine] = useState(false);

  const scrollViewRef = useRef<ScrollView>(null);

  const loadData = async () => {
    try {
      const s = await api.getAIStatus();
      setStatus(s);
    } catch {
      // Ignorar si falla status
    }
    try {
      const list = await api.listAIConversations();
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
      const detail = await api.getAIConversation(id);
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
    try {
      await api.deleteAIConversation(id);
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConvId === id) {
        startNewConversation();
      }
    } catch (e) {
      setErrorMsg((e as Error).message);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSendMessage = async () => {
    const query = inputMessage.trim();
    if (!query || sending) return;

    setErrorMsg(null);
    setSending(true);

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
          title: query.slice(0, 30),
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
      const res: AIChatOut = await api.postAIChat(query, activeConvId || undefined);

      if (!activeConvId) {
        setActiveConvId(res.conversation_id);
      }

      const updatedList = await api.listAIConversations();
      setConversations(updatedList);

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

      api.getAIStatus().then(setStatus).catch(() => {});
    } catch (err) {
      setErrorMsg((err as Error).message);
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
      const res = await api.explainRoutine();
      setRoutineData(res);
    } catch (e) {
      setErrorMsg((e as Error).message);
    } finally {
      setExplainingRoutine(false);
    }
  };

  return (
    <Screen
      title="TranIA Coach"
      subtitle="Entrenador deportivo con IA propia y algoritmos deterministas"
    >
      <View style={{ gap: space[3] }}>
        {/* Barra superior de estado de IA */}
        <View style={s.statusRow}>
          {status ? (
            <Badge tone={status.is_healthy ? "success" : "warning"}>
              {status.is_healthy ? `Motor ${status.model}` : "Servidor desconectado"}
            </Badge>
          ) : null}
          {status ? (
            <Muted style={{ fontSize: 12 }}>
              {status.feature_allowed === false
                ? `Plan ${status.plan_name || "Free"} (Sin IA)`
                : `${status.quota_used_today} / ${status.quota_limit_daily} hoy (${status.plan_name || "Pro"})`}
            </Muted>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            icon="activity"
            onPress={handleExplainRoutine}
          >
            Explicar rutina
          </Button>
          <Button
            size="sm"
            variant="primary"
            icon="plus"
            onPress={startNewConversation}
          >
            Nuevo
          </Button>
        </View>

        {status?.feature_allowed === false ? (
          <Alert tone="warning">
            Plan {status.plan_name || "Free"}: TranIA Coach requiere un plan comercial PRO o ELITE.
          </Alert>
        ) : null}

        {errorMsg ? <Alert tone="danger">{errorMsg}</Alert> : null}

        {/* Selector horizontal de conversaciones */}
        {conversations.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.convScroll}>
            {conversations.map((c) => {
              const isActive = c.id === activeConvId;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => selectConversation(c.id)}
                  style={[s.convChip, isActive && [s.convChipActive, { borderColor: colors.primary, backgroundColor: `${colors.primary}20` }]]}
                >
                  <Text
                    numberOfLines={1}
                    style={[s.convChipText, isActive && [s.convChipTextActive, { color: colors.primary }]]}
                  >
                    {c.title}
                  </Text>
                  <Pressable
                    hitSlop={8}
                    onPress={() => deleteConversation(c.id)}
                    style={{ marginLeft: 6 }}
                  >
                    <Icon name="trash-2" size={14} tint={isActive ? colors.primary : color["text-secondary"]} />
                  </Pressable>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Contenedor de mensajes */}
        <Card>
          {loadingConv ? (
            <View style={{ padding: space[6], alignItems: "center" }}>
              <ActivityIndicator color={colors.primary} />
              <Muted style={{ marginTop: space[2] }}>Cargando conversación…</Muted>
            </View>
          ) : (
            <ScrollView
              ref={scrollViewRef}
              style={{ minHeight: 280, maxHeight: 380 }}
              contentContainerStyle={{ gap: space[3], paddingBottom: space[2] }}
              onContentSizeChange={() => scrollViewRef.current?.scrollToEnd({ animated: true })}
            >
              {!activeConv || activeConv.messages.length === 0 ? (
                <View style={s.emptyState}>
                  <Icon name="cpu" size={32} tint={colors.primary} />
                  <Heading level={3} style={{ textAlign: "center" }}>
                    Hola, soy TranIA Coach
                  </Heading>
                  <Muted style={{ textAlign: "center", fontSize: 13 }}>
                    Analizo tus cargas, sensaciones y volumen para guiar tu sobrecarga progresiva de forma segura.
                  </Muted>
                  <View style={{ gap: space[2], width: "100%", marginTop: space[2] }}>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => setInputMessage("¿Cómo voy con mi sobrecarga progresiva?")}
                    >
                      ¿Cómo voy con mi sobrecarga?
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      onPress={() => setInputMessage("¿Necesito una semana de descarga?")}
                    >
                      ¿Necesito una semana de descarga?
                    </Button>
                  </View>
                </View>
              ) : (
                activeConv.messages.map((m) => {
                  const isUser = m.role === "user";
                  return (
                    <View
                      key={m.id}
                      style={[s.msgContainer, isUser ? s.msgUserContainer : s.msgCoachContainer]}
                    >
                      <View style={[s.bubble, isUser ? [s.bubbleUser, { backgroundColor: colors.primary }] : s.bubbleCoach]}>
                        {!isUser ? (
                          <View style={s.coachHeader}>
                            <Icon name="zap" size={14} tint={colors.primary} />
                            <Text style={[s.coachLabel, { color: colors.primary }]}>TranIA Coach</Text>
                          </View>
                        ) : null}
                        <Text style={[s.msgText, isUser ? [s.msgTextUser, { color: colors.buttonText }] : s.msgTextCoach]}>
                          {m.content}
                        </Text>
                        {m.proposal ? <ProposalBadge proposal={m.proposal} /> : null}
                      </View>
                      <Text style={s.timestamp}>{dateFmt(m.created_at)}</Text>
                    </View>
                  );
                })
              )}

              {sending ? (
                <View style={s.sendingRow}>
                  <ActivityIndicator size="small" color={colors.primary} />
                  <Muted style={{ fontSize: 13 }}>TranIA Coach está analizando tus datos…</Muted>
                </View>
              ) : null}
            </ScrollView>
          )}

          {/* Barra de entrada */}
          <View style={s.inputBar}>
            <TextInput
              style={s.textInput}
              value={inputMessage}
              onChangeText={setInputMessage}
              placeholder={
                status?.feature_allowed === false
                  ? "No disponible en plan Free..."
                  : "Consulta sobre tu entrenamiento..."
              }
              placeholderTextColor={color["text-secondary"]}
              multiline
              maxLength={1000}
              editable={!sending && status?.feature_allowed !== false}
            />
            <Button
              size="md"
              variant="primary"
              disabled={sending || !inputMessage.trim() || status?.feature_allowed === false}
              busy={sending}
              onPress={handleSendMessage}
            >
              Enviar
            </Button>
          </View>
        </Card>
      </View>

      {/* Modal para explicar la rutina */}
      <Modal
        visible={showRoutineModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRoutineModal(false)}
      >
        <View style={s.modalOverlay}>
          <View style={s.modalContent}>
            <Heading level={2}>Explicación de tu rutina</Heading>
            {explainingRoutine ? (
              <View style={{ padding: space[4], alignItems: "center" }}>
                <ActivityIndicator color={colors.primary} />
                <Muted style={{ marginTop: space[2] }}>Analizando periodización deportiva…</Muted>
              </View>
            ) : routineData ? (
              <ScrollView style={{ maxHeight: 340, marginVertical: space[3] }}>
                <Badge tone="success">{`Rutina: ${routineData.routine_name}`}</Badge>
                <Text style={s.modalText}>{routineData.explanation}</Text>
                {routineData.key_points && routineData.key_points.length > 0 ? (
                  <View style={{ marginTop: space[2] }}>
                    <Text style={{ color: color["text-primary"], fontWeight: "700", marginBottom: 4 }}>
                      Puntos clave:
                    </Text>
                    {routineData.key_points.map((kp, idx) => (
                      <Text key={idx} style={s.modalBullet}>
                        • {kp}
                      </Text>
                    ))}
                  </View>
                ) : null}
              </ScrollView>
            ) : null}
            <Button variant="secondary" onPress={() => setShowRoutineModal(false)}>
              Cerrar
            </Button>
          </View>
        </View>
      </Modal>
    </Screen>
  );
}

const s = StyleSheet.create({
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: space[2],
  },
  convScroll: {
    gap: space[2],
    paddingVertical: space[1],
  },
  convChip: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: space[3],
    paddingVertical: space[2],
    borderRadius: radius.pill,
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    maxWidth: 160,
  },
  convChipActive: {
    borderColor: color.primary,
    backgroundColor: "rgba(183, 245, 41, 0.12)",
  },
  convChipText: {
    color: color["text-secondary"],
    fontFamily: fontFamily.body,
    fontSize: 12,
  },
  convChipTextActive: {
    color: color.primary,
    fontWeight: "600",
  },
  emptyState: {
    alignItems: "center",
    justifyContent: "center",
    padding: space[4],
    gap: space[2],
  },
  msgContainer: {
    maxWidth: "85%",
  },
  msgUserContainer: {
    alignSelf: "flex-end",
    alignItems: "flex-end",
  },
  msgCoachContainer: {
    alignSelf: "flex-start",
    alignItems: "flex-start",
  },
  bubble: {
    padding: space[3],
    borderRadius: radius.lg,
  },
  bubbleUser: {
    backgroundColor: color.primary,
    borderTopRightRadius: 2,
  },
  bubbleCoach: {
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    borderTopLeftRadius: 2,
  },
  coachHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 4,
  },
  coachLabel: {
    color: color.primary,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 11,
    fontWeight: "700",
  },
  msgText: {
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 20,
  },
  msgTextUser: {
    color: color["primary-contrast"],
  },
  msgTextCoach: {
    color: color["text-primary"],
  },
  timestamp: {
    color: color["text-secondary"],
    fontSize: 10,
    marginTop: 2,
    marginHorizontal: 4,
  },
  sendingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: space[2],
    padding: space[2],
  },
  inputBar: {
    flexDirection: "row",
    gap: space[2],
    alignItems: "flex-end",
    marginTop: space[3],
    paddingTop: space[3],
    borderTopColor: color.border,
    borderTopWidth: 1,
  },
  textInput: {
    flex: 1,
    minHeight: 48,
    maxHeight: 100,
    borderRadius: radius.md,
    backgroundColor: color.background,
    borderColor: color.border,
    borderWidth: 1,
    color: color["text-primary"],
    fontFamily: fontFamily.body,
    fontSize: 14,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  proposalCard: {
    marginTop: space[2],
    padding: space[3],
    borderRadius: radius.md,
    borderWidth: 1,
    gap: 4,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  proposalKind: {
    color: color["text-secondary"],
    fontSize: 11,
    fontFamily: fontFamily.bodyMedium,
  },
  proposalText: {
    color: color["text-primary"],
    fontSize: 13,
  },
  proposalRationale: {
    color: color["text-secondary"],
    fontSize: 12,
  },
  proposalNotes: {
    fontSize: 11,
    marginTop: 2,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    padding: space[4],
  },
  modalContent: {
    backgroundColor: color.surface,
    borderColor: color.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
  },
  modalText: {
    color: color["text-primary"],
    fontFamily: fontFamily.body,
    fontSize: 14,
    lineHeight: 22,
    marginTop: space[2],
  },
  modalBullet: {
    color: color["text-secondary"],
    fontFamily: fontFamily.body,
    fontSize: 13,
    lineHeight: 20,
  },
});
