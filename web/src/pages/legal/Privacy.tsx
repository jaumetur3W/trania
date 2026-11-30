import { Link } from "react-router-dom";
import { DPO } from "../../legal/entity";
import { Ent, LegalLayout } from "./LegalLayout";

/** Política de privacidad (arts. 13 y 14 RGPD): quién trata los datos, cuáles, para qué, con qué base, cuánto tiempo y tus derechos. */
export default function Privacy() {
  return (
    <LegalLayout title="Política de privacidad">
      <p>Tu privacidad importa, y los datos de ejercicio y salud son especialmente delicados. Aquí te explicamos, en claro, qué datos tratamos, para qué, cuánto tiempo y cómo ejercer tus derechos (Reglamento (UE) 2016/679, «RGPD», y Ley Orgánica 3/2018, «LOPDGDD»).</p>

      <section aria-labelledby="p1">
        <h2 id="p1">1. Quién es el responsable de tus datos</h2>
        <p>Depende de cómo uses TranIA:</p>
        <ul>
          <li><strong>Si usas TranIA por tu cuenta</strong> (cuenta personal) o solo tienes una cuenta sin gimnasio: el responsable es <Ent k="name" />, NIF <Ent k="taxId" />, con domicilio en <Ent k="address" />. Contacto de privacidad: <Ent k="privacyEmail" />{DPO ? <>. Delegado de protección de datos: {DPO}</> : null}.</li>
          <li><strong>Si eres socio de un gimnasio</strong>: el responsable de los datos de tu relación con el gimnasio (socio, membresías, clases, accesos, entrenamientos que el gimnasio gestiona) es <strong>el propio gimnasio</strong>. <Ent k="name" /> actúa como <strong>encargado del tratamiento</strong> por cuenta del gimnasio, que es quien decide para qué se usan. Para ejercer tus derechos sobre esos datos puedes dirigirte al gimnasio, o a nosotros y se lo trasladaremos.</li>
          <li><strong>Datos de tu cuenta de acceso</strong> (email, contraseña cifrada, seguridad de la cuenta, aceptación de términos): los trata <Ent k="name" /> como responsable, para poder ofrecerte el servicio y mantenerlo seguro.</li>
        </ul>
      </section>

      <section aria-labelledby="p2">
        <h2 id="p2">2. Qué datos tratamos</h2>
        <table className="table"><thead><tr><th>Categoría</th><th>Ejemplos</th><th>Origen</th></tr></thead><tbody>
          <tr><td>Identificación y contacto</td><td>Nombre, apellidos, email, teléfono, foto de perfil, contacto de emergencia (si el gimnasio lo registra)</td><td>Tú o tu gimnasio</td></tr>
          <tr><td>Cuenta y seguridad</td><td>Contraseña (almacenada con cifrado irreversible), fecha de aceptación de los términos, inicios de sesión, dirección IP y dispositivo para detectar accesos indebidos</td><td>Generados al usar el servicio</td></tr>
          <tr><td>Perfil deportivo</td><td>Objetivo, nivel, días y tiempo disponibles, material, historial deportivo, altura y peso</td><td>Tú</td></tr>
          <tr><td><strong>Datos de salud</strong> (categoría especial)</td><td>Zonas con molestias o limitaciones, notas sobre limitaciones, medidas corporales, y datos de bienestar diario (sueño, agujetas, estrés, energía, pulso en reposo)</td><td>Tú (siempre opcionales)</td></tr>
          <tr><td><strong>Datos de salud importados</strong> (categoría especial, opcionales)</td><td>Si los conectas desde Apple Salud o Health Connect en el móvil: peso, % graso, masa magra, horas de sueño, pulso en reposo, variabilidad de la frecuencia cardiaca (HRV), pasos, calorías activas y datos de nutrición (calorías, proteína, carbohidratos, grasa, fibra, agua). Recibimos un valor por día y tipo de dato; nunca lecturas continuas ni ubicación</td><td>Tu móvil, con tu permiso</td></tr>
          <tr><td>Objetivos de nutrición</td><td>Calorías y macros objetivo que fijas tú o tu entrenador</td><td>Tú o tu entrenador</td></tr>
          <tr><td>Entrenamiento</td><td>Rutinas, series, repeticiones, cargas, marcas personales, sensaciones, valoraciones</td><td>Tú y el motor de rutinas</td></tr>
          <tr><td>Ejercicios propios</td><td>Nombre, músculo, material y descripción de los ejercicios que creas</td><td>Tú</td></tr>
          <tr><td>Gestión del gimnasio</td><td>Membresías, reservas de clases, accesos con QR, pagos y facturas</td><td>Tú y tu gimnasio</td></tr>
          <tr><td>Pagos</td><td>Importe, fecha, estado y referencia del pago. <strong>No guardamos el número de tu tarjeta</strong>: lo gestiona el proveedor de pagos</td><td>Proveedor de pagos</td></tr>
        </tbody></table>
        <p>No pedimos datos que no necesitemos y no usamos tus datos para publicidad ni los vendemos.</p>
      </section>

      <section aria-labelledby="p3">
        <h2 id="p3">3. Datos de salud: tu consentimiento explícito</h2>
        <p>Los datos sobre limitaciones físicas, medidas corporales y bienestar son datos de salud. Solo los tratamos si nos das tu <strong>consentimiento explícito</strong> (art. 9.2.a RGPD), que te pedimos al completar tu perfil deportivo y registramos con su fecha. Son opcionales: sin ellos puedes seguir usando TranIA, aunque las rutinas serán menos precisas. <strong>Puedes retirar el consentimiento en cualquier momento</strong> editando tu perfil o eliminando tu cuenta, sin que afecte a lo anterior. Con ellos adaptamos las rutinas, evitamos ejercicios que cargan zonas con molestias y ajustamos la carga según tu recuperación.</p>
        <p><strong>Apple Salud y Health Connect.</strong> Si decides conectarlos, TranIA solo <strong>lee</strong> los datos (nunca escribe en tu salud) y te pide un consentimiento <strong>por separado para cada categoría</strong> (composición corporal, sueño y recuperación, actividad, nutrición). Puedes desactivar cualquiera cuando quieras desde el perfil deportivo; <strong>al desactivarla borramos lo importado de esa categoría</strong>. Los usamos para calcular tu recuperación diaria, mostrar tu evolución y tu adherencia a la dieta, y para que tu entrenador pueda ajustar tu plan. Son indicadores orientativos, no un diagnóstico, y <strong>no los usamos para publicidad, ni para entrenar modelos de inteligencia artificial, ni los cedemos a terceros</strong>.</p>
      </section>

      <section aria-labelledby="p4">
        <h2 id="p4">4. Para qué usamos tus datos y con qué base jurídica</h2>
        <table className="table"><thead><tr><th>Finalidad</th><th>Base jurídica</th></tr></thead><tbody>
          <tr><td>Crear y gestionar tu cuenta y darte acceso al servicio</td><td>Ejecución del contrato (art. 6.1.b)</td></tr>
          <tr><td>Generar rutinas, registrar tu progreso y ofrecerte recomendaciones</td><td>Ejecución del contrato (art. 6.1.b) y, para datos de salud, tu consentimiento explícito (art. 9.2.a)</td></tr>
          <tr><td>Gestión del gimnasio: membresías, reservas, accesos y cobros (cuando eres socio)</td><td>Ejecución del contrato entre tú y el gimnasio (art. 6.1.b); TranIA actúa por cuenta del gimnasio</td></tr>
          <tr><td>Cobros, facturación y obligaciones fiscales y contables</td><td>Obligación legal (art. 6.1.c)</td></tr>
          <tr><td>Seguridad del servicio, prevención de fraude y de accesos indebidos, registro de acciones</td><td>Interés legítimo en proteger el servicio y a las personas usuarias (art. 6.1.f)</td></tr>
          <tr><td>Atender tus consultas y el ejercicio de tus derechos</td><td>Obligación legal (art. 6.1.c) e interés legítimo</td></tr>
          <tr><td>Avisos relacionados con tu cuenta: enlace para restablecer la contraseña, confirmación de cambio de contraseña, cambios de términos y seguridad</td><td>Ejecución del contrato y obligación legal</td></tr>
        </tbody></table>
        <p><strong>Ejercicios que creas.</strong> Son privados: solo los ves tú. TranIA revisa su contenido, sin ver quién lo creó, para mejorar y ampliar su catálogo general (interés legítimo, art. 6.1.f). Si publicamos uno, pasa a formar parte del catálogo sin ningún vínculo contigo y lo verán otras personas. No incluyas datos personales en el nombre ni en la descripción. Puedes oponerte escribiendo a la dirección del apartado 8.</p>
        <p>No enviamos comunicaciones comerciales sin tu consentimiento previo.</p>
      </section>

      <section aria-labelledby="p5">
        <h2 id="p5">5. Con quién compartimos tus datos</h2>
        <ul>
          <li><strong>Tu gimnasio</strong>, si eres socio: ve los datos de tu relación con él, según los permisos de cada rol (por ejemplo, un entrenador solo ve a sus clientes asignados; tu entrenador y los administradores de tu gimnasio ven también tus datos de salud importados y tus objetivos de nutrición). Si entrenas por tu cuenta, <strong>ningún gimnasio ve tus datos</strong>.</li>
          <li><strong>Proveedores que nos prestan servicios</strong> (encargados del tratamiento) y que solo pueden usar los datos bajo nuestras instrucciones y con contrato conforme al art. 28 RGPD: alojamiento, procesamiento de pagos y envío de emails. Puedes ver la lista en <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>.</li>
          <li><strong>Administraciones y autoridades</strong>, cuando una ley nos obligue.</li>
        </ul>
        <p>No vendemos ni cedemos tus datos a terceros con fines comerciales.</p>
      </section>

      <section aria-labelledby="p6">
        <h2 id="p6">6. Transferencias internacionales</h2>
        <p>Tus datos se alojan en: <Ent k="hosting" />. Si algún proveedor tratara datos fuera del Espacio Económico Europeo, lo haremos solo con garantías adecuadas (decisión de adecuación de la Comisión Europea o cláusulas contractuales tipo) y te lo indicaremos en la lista de proveedores.</p>
      </section>

      <section aria-labelledby="p7">
        <h2 id="p7">7. Cuánto tiempo conservamos tus datos</h2>
        <table className="table"><thead><tr><th>Datos</th><th>Plazo</th></tr></thead><tbody>
          <tr><td>Datos de tu cuenta, perfil, entrenamientos y bienestar</td><td>Mientras mantengas la cuenta. Al eliminarla, se anonimizan tus datos identificativos y se suprimen tus medidas corporales, tus registros de bienestar y tus limitaciones</td></tr>
          <tr><td>Pagos y facturas</td><td>Durante los plazos que exige la normativa fiscal y mercantil (en general, hasta 6 años), desvinculados de tus datos de contacto cuando eliminas la cuenta</td></tr>
          <tr><td>Datos de salud importados</td><td>Mientras mantengas la cuenta y la categoría activa. Al desactivar una categoría se borra lo importado de ella; al eliminar la cuenta se suprimen las lecturas, los consentimientos y los objetivos de nutrición</td></tr>
          <tr><td>Enlaces de restablecimiento de contraseña</td><td>Caducan a los 30 minutos y solo valen una vez; se guardan cifrados (nunca el enlace en claro)</td></tr>
          <tr><td>Registros de seguridad y auditoría</td><td>El tiempo necesario para garantizar la seguridad del servicio y atender posibles responsabilidades</td></tr>
          <tr><td>Datos bloqueados</td><td>Una vez cumplido el fin, los datos que deban conservarse por ley se mantienen bloqueados, sin uso, solo a disposición de jueces y autoridades durante los plazos de prescripción</td></tr>
        </tbody></table>
      </section>

      <section aria-labelledby="p8">
        <h2 id="p8">8. Tus derechos y cómo ejercerlos</h2>
        <p>Tienes derecho a <strong>acceder</strong> a tus datos, <strong>rectificarlos</strong>, <strong>suprimirlos</strong>, <strong>oponerte</strong> a su tratamiento, <strong>limitarlo</strong>, <strong>portarlos</strong> y <strong>retirar tu consentimiento</strong>. Ya puedes hacer lo más habitual tú mismo en la aplicación (web: pulsa tu foto → «Mi cuenta»; móvil: <strong>Perfil → Privacidad y cuenta</strong>):</p>
        <ul>
          <li><strong>Descargar mis datos</strong> (portabilidad y acceso): un archivo con tu información en formato abierto.</li>
          <li><strong>Eliminar mi cuenta</strong> (supresión): anonimiza tus datos identificativos y suprime tus datos de salud.</li>
          <li><strong>Editar tu perfil y tus consentimientos</strong> (rectificación y retirada del consentimiento).</li>
        </ul>
        <p>Para cualquier otra petición escribe a <Ent k="privacyEmail" /> (si eres socio de un gimnasio, también puedes dirigirte a él). Responderemos en un mes como máximo. Si consideras que no tratamos tus datos correctamente, puedes reclamar ante la <strong>Agencia Española de Protección de Datos</strong> (C/ Jorge Juan, 6, 28001 Madrid · <a href="https://www.aepd.es" target="_blank" rel="noopener noreferrer">aepd.es</a>).</p>
      </section>

      <section aria-labelledby="p9">
        <h2 id="p9">9. Decisiones automatizadas y perfiles</h2>
        <p>Las rutinas, la carga sugerida y las recomendaciones se calculan con reglas deterministas a partir de tus datos (no con inteligencia artificial generativa). Son sugerencias: las aceptas, las cambias o las ignoras, y no producen efectos jurídicos ni te afectan de forma significativa de modo similar. Puedes ver el motivo de cada decisión en «Por qué esta rutina» y pedir una revisión humana escribiendo a <Ent k="privacyEmail" />.</p>
      </section>

      <section aria-labelledby="p10">
        <h2 id="p10">10. Seguridad</h2>
        <p>Aplicamos medidas técnicas y organizativas para proteger tus datos, descritas en <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>. Si ocurriera una brecha que suponga un riesgo para tus derechos, lo notificaremos a la AEPD en 72 horas y, si el riesgo es alto, también a ti.</p>
      </section>

      <section aria-labelledby="p11">
        <h2 id="p11">11. Menores</h2>
        <p>TranIA no está dirigida a menores de 14 años y no los registramos. Las personas de 14 a 17 años solo pueden usarla con autorización de sus padres o tutores. Si detectamos una cuenta de un menor sin autorización, la cerraremos y eliminaremos sus datos.</p>
      </section>

      <section aria-labelledby="p12">
        <h2 id="p12">12. Cookies y almacenamiento en tu dispositivo</h2>
        <p>TranIA solo usa almacenamiento <strong>estrictamente necesario</strong> para funcionar: mantener tu sesión iniciada, recordar tus preferencias (por ejemplo, el temporizador de descanso) y no repetirte avisos. <strong>No usamos cookies ni herramientas de analítica, publicidad o seguimiento de terceros</strong>, por lo que no necesitas aceptar un banner de cookies. Sí contamos cuántas veces se carga la web con un <strong>contador diario agregado y anónimo</strong>: sumamos un número al día, <strong>sin cookies, sin guardar tu dirección IP, tu navegador ni ningún identificador</strong>, sin recordar nada en tu dispositivo y sin poder reconocerte. No se cuenta si tu navegador envía «No rastrear» (Do Not Track) o Global Privacy Control, ni las visitas de robots. Si en el futuro añadimos alguna que no sea necesaria, te pediremos tu consentimiento antes. En la aplicación móvil, las credenciales se guardan en el almacén seguro del dispositivo.</p>
      </section>

      <section aria-labelledby="p13">
        <h2 id="p13">13. Cambios en esta política</h2>
        <p>Si cambiamos algo relevante, te lo diremos en la aplicación o por email antes de que se aplique. La versión vigente y su fecha aparecen siempre al principio de esta página.</p>
      </section>
    </LegalLayout>
  );
}
