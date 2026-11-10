import { useState } from "react";
import { http, type AccessLog } from "../api";
import { useAuth } from "../auth";
import { useApi } from "../hooks";
import { Alert, Badge, Button, Card, Field, Input, Select, Table } from "../ui";
import { Loading, PageHead, dateTimeFmt, useAction } from "./common";

interface Scan { granted: boolean; reason: string | null; member_name: string | null }
const REASONS: Record<string, string> = { unknown_code: "Código no reconocido", member_inactive: "Socio de baja", no_valid_membership: "Sin membresía vigente" };

export default function Access() {
  const { me, gymId, can } = useAuth();
  const needsGym = me?.role === "SUPERADMIN" && !gymId;
  const logs = useApi<AccessLog[]>(needsGym || !can("access:read") ? null : "/access/logs?limit=50");
  const [code, setCode] = useState("");
  const [dir, setDir] = useState("in");
  const [result, setResult] = useState<Scan | null>(null);
  const act = useAction();
  if (needsGym) return <><PageHead title="Control de acceso" /><Alert tone="info">Elige un gimnasio en la barra superior.</Alert></>;
  const scan = async () => {
    const ok = await act.run(async () => { setResult(await http.post<Scan>("/access/scan", { code: code.trim(), direction: dir })); });
    if (ok) { setCode(""); logs.reload(); }
  };
  return (
    <>
      <PageHead title="Control de acceso" subtitle="Validación de QR en recepción" />
      <Card title="Validar código">
        <form className="toolbar" onSubmit={(e) => { e.preventDefault(); void scan(); }}>
          <Field label="Código del QR (o lector)"><Input autoFocus required value={code} onChange={(e) => setCode(e.target.value)} autoComplete="off" /></Field>
          <Field label="Movimiento"><Select value={dir} onChange={(e) => setDir(e.target.value)}><option value="in">Entrada</option><option value="out">Salida</option></Select></Field>
          <Button type="submit" size="lg" disabled={act.busy}>Validar</Button>
        </form>
        {act.error && <Alert tone="danger">{act.error}</Alert>}
        {result && <div style={{ marginTop: "var(--space-4)" }}><Alert tone={result.granted ? "success" : "danger"}>
          <strong>{result.granted ? "Acceso concedido" : "Acceso denegado"}</strong>{result.member_name && ` · ${result.member_name}`}{result.reason && ` · ${REASONS[result.reason] ?? result.reason}`}
        </Alert></div>}
      </Card>
      {can("access:read") && <Card title="Últimos accesos" flush>
        <Loading error={logs.error} loading={logs.loading} />
        {logs.data && <Table rows={logs.data} rowKey={(l) => l.id} empty="Sin registros" columns={[
          { header: "Fecha", cell: (l) => dateTimeFmt(l.created_at) },
          { header: "Movimiento", cell: (l) => (l.direction === "in" ? "Entrada" : "Salida") },
          { header: "Resultado", cell: (l) => <Badge tone={l.result === "granted" ? "success" : "danger"}>{l.result === "granted" ? "Concedido" : "Denegado"}</Badge> },
          { header: "Motivo", cell: (l) => (l.reason ? REASONS[l.reason] ?? l.reason : "—") },
        ]} />}
      </Card>}
    </>
  );
}
