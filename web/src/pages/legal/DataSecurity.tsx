import { Link } from "react-router-dom";
import { EXTRA_SECURITY_MEASURES, SUBPROCESSORS } from "../../legal/entity";
import { Ent, LegalLayout, Todo } from "./LegalLayout";

/** Medidas de seguridad (art. 32 RGPD), quién trata qué y qué hacer ante un incidente. Solo se afirma lo que está implementado. */
export default function DataSecurity() {
  return (
    <LegalLayout title="Seguridad y tratamiento de datos">
      <p>Aquí resumimos cómo protegemos tus datos y quién interviene en su tratamiento. Complementa la <Link to="/privacidad">Política de privacidad</Link>.</p>

      <section aria-labelledby="s1">
        <h2 id="s1">1. Medidas técnicas y organizativas</h2>
        <ul>
          <li><strong>Contraseñas</strong> almacenadas con un cifrado irreversible (Argon2id); nunca en claro. Se exige una longitud mínima de 12 caracteres.</li>
          <li><strong>Conexiones cifradas</strong>: el acceso a TranIA se sirve por HTTPS.</li>
          <li><strong>Recuperar la contraseña</strong> por correo: enlace de un solo uso que caduca a los 30 minutos y se guarda cifrado; la respuesta es la misma exista o no la cuenta (no se revela qué correos están registrados), al usarlo se cierran todas tus sesiones y te avisamos por correo del cambio.</li>
          <li><strong>Sesiones</strong> con caducidad, posibilidad de cerrarlas y revocación del acceso al cerrar sesión o cambiar la contraseña.</li>
          <li><strong>Protección frente a ataques de fuerza bruta</strong>: límite de intentos de acceso por cuenta y por dirección, con bloqueo temporal, y el mismo mensaje de error si el usuario no existe o la contraseña es incorrecta.</li>
          <li><strong>Control de acceso por rol y aislamiento por gimnasio</strong>: cada persona solo accede a lo que su rol permite y los datos de un gimnasio no son visibles para otro. Quien entrena por su cuenta tiene un espacio personal privado.</li>
          <li><strong>Validación de datos de entrada</strong>, límite de tamaño de las peticiones y cabeceras de seguridad (CSP, X-Content-Type-Options, política de referencia y de permisos, protección frente a incrustación).</li>
          <li><strong>Fotos de perfil</strong>: se validan por contenido, se limitan en tamaño, se les elimina la información oculta (EXIF/ubicación) y solo se sirven a personas con sesión y permiso.</li>
          <li><strong>Registro de auditoría</strong> de inicios de sesión, altas, cambios, bajas, exportaciones y supresiones, sin guardar contraseñas ni valores de salud.</li>
          <li><strong>Datos de salud importados</strong> (Apple Salud / Health Connect): solo lectura, agregados por día, con consentimiento por categoría; el backend rechaza datos de una categoría sin consentimiento y los borra al retirarlo.</li>
          <li><strong>Datos de pago</strong>: no almacenamos números de tarjeta; los gestiona un proveedor de pagos certificado.</li>
          <li><strong>Minimización</strong>: los datos de salud son opcionales y solo se tratan con tu consentimiento explícito, que puedes retirar.</li>
          <li><strong>Supresión y portabilidad</strong>: puedes descargar tus datos y eliminar tu cuenta desde la aplicación.</li>
          <li><strong>Secretos</strong> (claves y credenciales) fuera del código, gestionados por configuración del entorno; el servicio no arranca en producción con credenciales por defecto.</li>
          {EXTRA_SECURITY_MEASURES.map((m) => <li key={m}>{m}</li>)}
        </ul>
        <p className="muted">Ningún sistema es infalible: por eso limitamos al mínimo los datos que pedimos y los accesos que damos.</p>
      </section>

      <section aria-labelledby="s2">
        <h2 id="s2">2. Quién trata tus datos (roles)</h2>
        <table className="table"><thead><tr><th>Situación</th><th>Responsable</th><th>Encargado</th></tr></thead><tbody>
          <tr><td>Eres socio de un gimnasio (membresía, clases, acceso, entrenamientos del centro)</td><td>El gimnasio</td><td><Ent k="name" /></td></tr>
          <tr><td>Entrenas por tu cuenta (espacio personal)</td><td><Ent k="name" /></td><td>—</td></tr>
          <tr><td>Datos de tu cuenta de acceso y seguridad</td><td><Ent k="name" /></td><td>—</td></tr>
        </tbody></table>
        <p>Los gimnasios que usan TranIA firman con nosotros el <Link to="/encargo-tratamiento">contrato de encargo del tratamiento</Link> (art. 28 RGPD).</p>
      </section>

      <section aria-labelledby="s3">
        <h2 id="s3">3. Proveedores que intervienen (subencargados)</h2>
        <table className="table"><thead><tr><th>Proveedor</th><th>Para qué</th><th>Ubicación</th></tr></thead><tbody>
          {SUBPROCESSORS.map((s) => (
            <tr key={s.purpose}><td><Todo>{s.name}</Todo></td><td>{s.purpose}</td><td><Todo>{s.location}</Todo></td></tr>
          ))}
        </tbody></table>
        <p>Todos tratan los datos solo bajo nuestras instrucciones y con las garantías del artículo 28 del RGPD. Avisaremos a los gimnasios y actualizaremos esta lista antes de incorporar un proveedor nuevo.</p>
      </section>

      <section aria-labelledby="s4">
        <h2 id="s4">4. Dónde se guardan los datos</h2>
        <p>Los datos se alojan en: <Ent k="hosting" />. Las fotos de perfil se guardan fuera del acceso público del servidor web.</p>
      </section>

      <section aria-labelledby="s5">
        <h2 id="s5">5. Si ocurre un incidente de seguridad</h2>
        <ul>
          <li>Lo investigamos y contenemos sin demora.</li>
          <li>Si supone un riesgo para los derechos de las personas, lo notificamos a la <strong>Agencia Española de Protección de Datos en un máximo de 72 horas</strong> desde que lo conocemos.</li>
          <li>Si el riesgo es alto, avisamos también a las personas afectadas, indicando qué ha pasado, qué datos están implicados y qué pueden hacer.</li>
          <li>Si afecta a datos de un gimnasio, se lo comunicamos sin dilación indebida para que pueda cumplir con sus obligaciones.</li>
        </ul>
      </section>

      <section aria-labelledby="s6">
        <h2 id="s6">6. ¿Has encontrado una vulnerabilidad?</h2>
        <p>Escríbenos a <Ent k="securityEmail" /> con los detalles para reproducirla. Te agradeceremos la divulgación responsable: no accedas a datos de otras personas, no los modifiques ni los conserves, y danos un plazo razonable para corregirla. No emprenderemos acciones contra quien actúe de buena fe conforme a esto.</p>
      </section>

      <section aria-labelledby="s7">
        <h2 id="s7">7. Cómo puedes ayudarnos a proteger tu cuenta</h2>
        <ul>
          <li>Usa una contraseña larga y única, y no la compartas.</li>
          <li>Cierra sesión en dispositivos compartidos.</li>
          <li>Tu código QR de acceso es personal: no lo compartas.</li>
          <li>Avísanos de cualquier acceso que no reconozcas.</li>
        </ul>
      </section>
    </LegalLayout>
  );
}
