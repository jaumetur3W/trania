import { Link } from "react-router-dom";
import { Ent, LegalLayout } from "./LegalLayout";

/** Términos y condiciones de uso + aviso legal (LSSI-CE art. 10) + aviso de salud. */
export default function Terms() {
  return (
    <LegalLayout title="Términos y condiciones de uso">
      <section aria-labelledby="t1">
        <h2 id="t1">1. Quiénes somos (aviso legal)</h2>
        <p>De acuerdo con el artículo 10 de la Ley 34/2002 (LSSI-CE), te informamos de que TranIA es un servicio titularidad de:</p>
        <table className="table"><tbody>
          <tr><th scope="row">Titular</th><td><Ent k="name" /></td></tr>
          <tr><th scope="row">NIF / CIF</th><td><Ent k="taxId" /></td></tr>
          <tr><th scope="row">Domicilio</th><td><Ent k="address" /></td></tr>
          <tr><th scope="row">Registro</th><td><Ent k="registry" /></td></tr>
          <tr><th scope="row">Contacto</th><td><Ent k="email" /></td></tr>
        </tbody></table>
        <p>En adelante, «TranIA», «nosotros». «Tú» eres la persona que usa la aplicación web o móvil.</p>
      </section>

      <section aria-labelledby="t2">
        <h2 id="t2">2. Objeto y aceptación</h2>
        <p>Estos términos regulan el acceso y el uso de TranIA: una plataforma para gimnasios (gestión de socios, clases, pagos y acceso) y para personas que quieren entrenar con rutinas y seguimiento. Al crear una cuenta, o al activar una invitación, confirmas que has leído y aceptas estos términos y la <Link to="/privacidad">Política de privacidad</Link>. Guardamos la fecha y la versión que aceptaste. Si no estás de acuerdo, no uses el servicio.</p>
      </section>

      <section aria-labelledby="t3">
        <h2 id="t3">3. Quién puede usar TranIA</h2>
        <ul>
          <li>Personas mayores de 18 años.</li>
          <li>Personas de 14 a 17 años solo con la autorización de sus padres o tutores legales, que se hacen responsables del uso que hagan del servicio.</li>
          <li>No pueden registrarse menores de 14 años.</li>
        </ul>
        <p>Antes de empezar un programa de ejercicio, comprueba con un profesional sanitario que tu estado de salud lo permite (ver apartado 6).</p>
      </section>

      <section aria-labelledby="t4">
        <h2 id="t4">4. Tu cuenta</h2>
        <p>Debes dar datos veraces y mantenerlos actualizados. Eres responsable de guardar tu contraseña y de lo que ocurra con tu cuenta. La cuenta es personal e intransferible. Avísanos sin demora si crees que alguien ha accedido a ella sin tu permiso. Puedes cerrar tu cuenta y eliminar tus datos cuando quieras desde la aplicación (web: pulsa tu foto → «Mi cuenta»; móvil: <strong>Perfil → Privacidad y cuenta</strong>).</p>
      </section>

      <section aria-labelledby="t5">
        <h2 id="t5">5. Modalidades de uso</h2>
        <ul>
          <li><strong>Cuenta de un gimnasio.</strong> El gimnasio es quien presta los servicios deportivos y quien fija sus tarifas, horarios y normas. TranIA es la plataforma tecnológica que le permite gestionarlos y que tú puedas contratarlos, reservar clases o acceder al centro. El contrato de servicios deportivos se celebra con el gimnasio.</li>
          <li><strong>Cuenta personal.</strong> Si entrenas por tu cuenta, tus datos de entrenamiento se guardan en un espacio personal privado, sin que ningún gimnasio los vea. Si más adelante te unes a un gimnasio, conservas tu historial.</li>
          <li><strong>Gimnasios (clientes de TranIA).</strong> Las condiciones aplicables a quien contrata TranIA para su centro se completan con el acuerdo comercial correspondiente y con el <Link to="/encargo-tratamiento">contrato de encargo del tratamiento</Link>.</li>
        </ul>
      </section>

      <section aria-labelledby="t6">
        <h2 id="t6">6. Aviso de salud y uso responsable</h2>
        <p><strong>TranIA no presta asistencia sanitaria ni realiza diagnósticos.</strong> Las rutinas, cargas, descansos y recomendaciones son orientativos y no sustituyen el consejo de un médico, fisioterapeuta o entrenador cualificado.</p>
        <ul>
          <li>Consulta a un profesional antes de empezar si tienes una lesión, una enfermedad cardiovascular, respiratoria o metabólica, estás embarazada, tomas medicación o hace tiempo que no haces ejercicio.</li>
          <li>Detén el ejercicio y busca atención médica si notas dolor, mareo, falta de aire u otros síntomas.</li>
          <li>La técnica correcta es tu responsabilidad: empieza con cargas conservadoras y, si tienes dudas, pide supervisión presencial.</li>
          <li>El entrenamiento físico tiene riesgos inherentes. No garantizamos resultados concretos.</li>
        </ul>
      </section>

      <section aria-labelledby="t7">
        <h2 id="t7">7. Rutinas y recomendaciones algorítmicas</h2>
        <p>Las rutinas y recomendaciones de TranIA se generan con reglas deterministas a partir de los datos que tú proporcionas (objetivo, nivel, material, limitaciones, registros de entrenamiento y bienestar). No usan inteligencia artificial generativa ni toman decisiones con efectos jurídicos sobre ti. Puedes ver el motivo de cada decisión en «Por qué esta rutina», aceptar o ignorar cada sugerencia y editar tu rutina. Los resultados dependen de que los datos que introduces sean correctos.</p>
      </section>

      <section aria-labelledby="t8">
        <h2 id="t8">8. Precios y pagos</h2>
        <p>Los precios se muestran con los impuestos incluidos antes de confirmar la compra. Los pagos con tarjeta los procesa un proveedor externo certificado; TranIA no guarda los datos de tu tarjeta. Las tarifas con renovación periódica se renuevan hasta que las canceles; puedes cancelarlas desde tu perfil y se mantienen hasta el final del periodo ya pagado. Te avisaremos con antelación razonable de cualquier cambio de precio, que no afectará al periodo ya abonado.</p>
      </section>

      <section aria-labelledby="t9">
        <h2 id="t9">9. Derecho de desistimiento</h2>
        <p>Si eres consumidor y contratas a distancia, tienes derecho a desistir en 14 días naturales desde la contratación sin dar explicaciones (arts. 102 y siguientes del Real Decreto Legislativo 1/2007). Si pides expresamente que el servicio empiece durante ese plazo, deberás pagar la parte proporcional a lo disfrutado hasta que nos comuniques el desistimiento, y el derecho se pierde cuando el servicio se haya ejecutado por completo con tu consentimiento previo. Para ejercerlo, escribe a <Ent k="email" /> indicando tu cuenta y la contratación. Las condiciones específicas de cada gimnasio pueden ser más favorables.</p>
      </section>

      <section aria-labelledby="t10">
        <h2 id="t10">10. Uso aceptable</h2>
        <p>No puedes: usar TranIA para fines ilícitos; acceder a cuentas o datos de otras personas; intentar eludir la seguridad, hacer pruebas de intrusión sin autorización escrita, o sobrecargar el servicio; extraer datos de forma masiva o automatizada; suplantar a otra persona; subir contenido ilegal, ofensivo o que vulnere derechos de terceros; ni revender o sublicenciar el servicio.</p>
      </section>

      <section aria-labelledby="t11">
        <h2 id="t11">11. Contenido que aportas</h2>
        <p>Tus fotos, notas y datos siguen siendo tuyos. Nos concedes únicamente el permiso necesario, limitado y revocable para almacenarlos y mostrarlos en el marco del servicio (por ejemplo, tu foto de perfil a tu gimnasio). Garantizas que tienes derecho a subirlos.</p>
      </section>

      <section aria-labelledby="t12">
        <h2 id="t12">12. Propiedad intelectual</h2>
        <p>La aplicación, su diseño, marca «TranIA», código, biblioteca de ejercicios y textos son de TranIA o de sus licenciantes y están protegidos por la normativa de propiedad intelectual e industrial. Te concedemos una licencia personal, no exclusiva, intransferible y revocable para usarlos conforme a estos términos.</p>
      </section>

      <section aria-labelledby="t13">
        <h2 id="t13">13. Disponibilidad y cambios del servicio</h2>
        <p>Trabajamos para que el servicio esté disponible, pero puede haber interrupciones por mantenimiento, fallos o causas ajenas. Podemos mejorar, modificar o retirar funciones avisando cuando el cambio te afecte de forma relevante.</p>
      </section>

      <section aria-labelledby="t14">
        <h2 id="t14">14. Responsabilidad</h2>
        <p>Respondemos de los daños que causemos por dolo o negligencia grave y de aquello que la ley no permite limitar, incluidos los derechos irrenunciables de los consumidores. En lo demás, y en la medida en que la ley lo permita, no respondemos de daños indirectos, de la pérdida de datos causada por terceros o por un uso indebido de tu cuenta, ni de las lesiones o perjuicios derivados de ejecutar ejercicios sin la debida precaución o en contra de las indicaciones del apartado 6. El gimnasio responde de los servicios deportivos que presta y de las instalaciones.</p>
      </section>

      <section aria-labelledby="t15">
        <h2 id="t15">15. Suspensión y baja</h2>
        <p>Puedes darte de baja cuando quieras. Podemos suspender o cerrar una cuenta que incumpla estos términos o ponga en riesgo la seguridad del servicio o de otras personas, avisándote cuando sea posible. Al cerrar la cuenta, tus datos se tratan según la <Link to="/privacidad">Política de privacidad</Link>.</p>
      </section>

      <section aria-labelledby="t16">
        <h2 id="t16">16. Protección de datos</h2>
        <p>Tratamos tus datos conforme al Reglamento (UE) 2016/679 (RGPD) y la Ley Orgánica 3/2018. Lee la <Link to="/privacidad">Política de privacidad</Link> y la página de <Link to="/seguridad-datos">Seguridad y tratamiento de datos</Link>.</p>
      </section>

      <section aria-labelledby="t17">
        <h2 id="t17">17. Cambios en estos términos</h2>
        <p>Podemos actualizarlos por cambios legales, técnicos o del servicio. Si el cambio es relevante, te avisaremos con al menos 30 días de antelación y, cuando la ley lo exija, te pediremos que lo aceptes de nuevo. Si no estás de acuerdo, puedes cerrar tu cuenta antes de que entren en vigor.</p>
      </section>

      <section aria-labelledby="t18">
        <h2 id="t18">18. Ley aplicable y reclamaciones</h2>
        <p>Estos términos se rigen por la ley española. Si eres consumidor, podrás acudir a los juzgados y tribunales de tu domicilio. Antes de ir a juicio, escríbenos a <Ent k="email" /> y trataremos de resolverlo. También puedes acudir a los organismos de consumo de tu comunidad autónoma y, en materia de protección de datos, a la Agencia Española de Protección de Datos (<a href="https://www.aepd.es" target="_blank" rel="noopener noreferrer">aepd.es</a>).</p>
      </section>
    </LegalLayout>
  );
}
