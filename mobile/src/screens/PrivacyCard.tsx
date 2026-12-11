import { useState } from "react";
import { Share, View } from "react-native";
import { Alert, Button, Card, Input, Muted } from "../ui";
import { useSession } from "../session";
import { useAction } from "../lib/useLoad";
import { CREDITS_LINK, DELETE_WORD, LEGAL_LINKS, REPDB_ATTRIBUTION } from "../lib/legal";
import { openLegal } from "../lib/openLegal";
import { space } from "../theme/tokens";

/** Perfil → Privacidad y cuenta: documentos legales, descarga de datos (art. 20 RGPD) y eliminación de la cuenta (art. 17). */
export function PrivacyCard() {
  const { api, logout } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [word, setWord] = useState("");
  const exportAct = useAction();
  const deleteAct = useAction();

  const download = () =>
    void exportAct.run(async () => {
      const data = await api.exportMyData();
      await Share.share({ title: "Mis datos de TranIA", message: JSON.stringify(data, null, 2) });
    });

  const remove = async () => {
    if (await deleteAct.run(() => api.deleteMyAccount())) await logout();
  };

  return (
    <Card title="Privacidad y cuenta">
      <Muted>Tus datos son tuyos: puedes descargarlos o eliminar tu cuenta cuando quieras.</Muted>
      {LEGAL_LINKS.map((l) => (
        <Button key={l.key} variant="ghost" size="md" icon="external-link" onPress={() => void openLegal(l.path)}>
          {l.label}
        </Button>
      ))}
      <Button variant="ghost" size="md" icon="external-link" onPress={() => void openLegal(CREDITS_LINK.path)}>
        {CREDITS_LINK.label}: {REPDB_ATTRIBUTION}
      </Button>

      <Button variant="secondary" size="md" icon="download" busy={exportAct.busy} onPress={download}>
        Descargar mis datos
      </Button>
      {exportAct.error ? <Alert tone="danger">{exportAct.error}</Alert> : null}

      {confirming ? (
        <View style={{ gap: space[3] }} accessibilityLabel="Eliminar mi cuenta">
          <Alert tone="danger">
            Se anonimizarán tus datos personales, se eliminarán tus medidas corporales, registros de bienestar y limitaciones, y se cerrará tu cuenta. No se puede deshacer. Las facturas se conservan, sin tus datos de contacto, por obligación legal. Si eres socio de un gimnasio, perderás el acceso a él.
          </Alert>
          <Input label={`Escribe ${DELETE_WORD} para confirmar`} accessibilityLabel="Confirmación para eliminar la cuenta" value={word} onChangeText={setWord} autoCapitalize="characters" autoCorrect={false} />
          {deleteAct.error ? <Alert tone="danger">{deleteAct.error}</Alert> : null}
          <Button variant="danger" size="md" busy={deleteAct.busy} disabled={word.trim().toUpperCase() !== DELETE_WORD} onPress={() => void remove()}>
            Eliminar definitivamente
          </Button>
          <Button variant="ghost" size="md" onPress={() => { setConfirming(false); setWord(""); deleteAct.clear(); }}>
            Cancelar
          </Button>
        </View>
      ) : (
        <Button variant="danger" size="md" icon="trash-2" onPress={() => setConfirming(true)}>
          Eliminar mi cuenta
        </Button>
      )}
    </Card>
  );
}
