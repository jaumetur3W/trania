import { Link } from "react-router-dom";
import { Ent, LegalLayout } from "./LegalLayout";

/** Contrato de encargo del tratamiento (art. 28 RGPD) entre cada gimnasio (responsable) y TranIA (encargado). */
export default function ProcessorAgreement() {
  return (
    <LegalLayout title="Contrato de encargo del tratamiento (gimnasios)">
      <p>Este contrato forma parte de las condiciones que aceptan los gimnasios al usar TranIA. Lo suscriben el <strong>gimnasio</strong> («el Responsable») y <Ent k="name" />, NIF <Ent k="taxId" />, domicilio <Ent k="address" /> («el Encargado»), conforme al artículo 28 del Reglamento (UE) 2016/679 (RGPD).</p>

      <section aria-labelledby="e1">
        <h2 id="e1">1. Objeto</h2>
        <p>El Encargado tratará los datos personales necesarios para prestar al Responsable la plataforma TranIA: gestión de socios, membresías, clases, accesos, pagos y entrenamiento. Solo tratará los datos siguiendo las instrucciones documentadas del Responsable, que son las derivadas del uso de la plataforma y de este contrato.</p>
      </section>

      <section aria-labelledby="e2">
        <h2 id="e2">2. Naturaleza, finalidad, datos e interesados</h2>
        <ul>
          <li><strong>Naturaleza y finalidad:</strong> alojamiento, almacenamiento, consulta, organización y supresión de los datos para la gestión del centro deportivo y el seguimiento del entrenamiento de sus socios.</li>
          <li><strong>Categorías de interesados:</strong> socios y antiguos socios, personal y entrenadores, y contactos de emergencia.</li>
          <li><strong>Tipos de datos:</strong> identificación y contacto; membresías, reservas, accesos y pagos; perfil deportivo y entrenamientos; y, cuando el socio lo consiente, datos de salud (limitaciones, medidas corporales y bienestar).</li>
          <li><strong>Duración:</strong> la del servicio contratado.</li>
        </ul>
      </section>

      <section aria-labelledby="e3">
        <h2 id="e3">3. Obligaciones del Encargado</h2>
        <ul>
          <li>Tratar los datos únicamente para los fines indicados y conforme a las instrucciones del Responsable, informándole si considera que una instrucción infringe la normativa.</li>
          <li>Garantizar que las personas autorizadas a tratar los datos se comprometen a la confidencialidad.</li>
          <li>Aplicar las medidas técnicas y organizativas del artículo 32 RGPD descritas en la página de <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>, que podrá actualizar sin reducir el nivel de protección.</li>
          <li><strong>Subencargados:</strong> el Responsable autoriza con carácter general a los de la lista publicada en esa página. El Encargado le avisará de cualquier incorporación o sustitución con antelación razonable para que pueda oponerse, e impondrá a los subencargados las mismas obligaciones de este contrato.</li>
          <li>Ayudar al Responsable, con medidas técnicas adecuadas, a atender los derechos de las personas (acceso, rectificación, supresión, oposición, limitación, portabilidad). Si un interesado se dirige al Encargado, se lo trasladará sin demora.</li>
          <li>Notificar al Responsable <strong>sin dilación indebida</strong> cualquier violación de seguridad que afecte a sus datos, con la información disponible para que pueda cumplir sus obligaciones de notificación.</li>
          <li>Asistir al Responsable en evaluaciones de impacto y consultas previas cuando proceda.</li>
          <li>No transferir datos fuera del Espacio Económico Europeo sin las garantías del capítulo V del RGPD.</li>
        </ul>
      </section>

      <section aria-labelledby="e4">
        <h2 id="e4">4. Obligaciones del Responsable</h2>
        <ul>
          <li>Disponer de una base jurídica para tratar los datos de sus socios e informarles conforme a los artículos 13 y 14 RGPD (la <Link to="/privacidad">Política de privacidad</Link> de TranIA puede ayudarle, pero no sustituye su propia información).</li>
          <li>Obtener, cuando proceda, el consentimiento explícito para los datos de salud y no introducir en la plataforma datos que no necesite.</li>
          <li>Gestionar los permisos de su personal con criterio de mínimo privilegio y custodiar sus credenciales.</li>
          <li>Responder ante los interesados y la autoridad de control por los tratamientos que decide.</li>
        </ul>
      </section>

      <section aria-labelledby="e5">
        <h2 id="e5">5. Auditoría</h2>
        <p>El Encargado pondrá a disposición del Responsable la información necesaria para demostrar el cumplimiento de este contrato y permitirá auditorías razonables, con preaviso, sin comprometer la seguridad ni los datos de otros clientes.</p>
      </section>

      <section aria-labelledby="e6">
        <h2 id="e6">6. Fin del servicio</h2>
        <p>Al terminar la relación, y a elección del Responsable, el Encargado le devolverá los datos o los suprimirá, y eliminará las copias existentes, salvo que una ley exija conservarlos (por ejemplo, datos fiscales), en cuyo caso los mantendrá bloqueados. El Responsable puede exportar los datos de sus socios desde la plataforma durante la vigencia del servicio.</p>
      </section>

      <section aria-labelledby="e7">
        <h2 id="e7">7. Ley aplicable</h2>
        <p>Este contrato se rige por la ley española y el RGPD. Para cualquier controversia, las partes se someten a los juzgados y tribunales que correspondan conforme a las condiciones comerciales aplicables.</p>
      </section>
    </LegalLayout>
  );
}
