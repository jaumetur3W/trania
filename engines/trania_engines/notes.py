"""Interpreta el texto libre de «notas sobre limitaciones» (español) y lo convierte en articulaciones a proteger.

Es deliberadamente conservador: ante la duda se protege la zona (se excluyen ejercicios que la cargan), nunca al revés.
Solo se ignora una mención cuando se niega de forma explícita («sin molestias en la rodilla»). No es un diagnóstico:
lo que no se entiende se devuelve para que el entrenador lo revise.
"""
import re
import unicodedata
from dataclasses import dataclass, field

# articulación (catalog.JOINTS) -> raíces/palabras que la nombran
_JOINT_WORDS: dict[str, tuple[str, ...]] = {
    "knee": ("rodilla", "rotula", "menisco", "cruzado", "lca", "condromalacia", "gonalgia"),
    "shoulder": ("hombro", "manguito", "rotador", "clavicula", "acromio", "escapula", "luxacion"),
    "lower_back": ("lumbar", "lumbalg", "lumbago", "dorsalg", "espalda", "ciatic", "hernia", "disco", "columna", "sacro", "dorsal baja"),
    "elbow": ("codo", "epicondil", "epitroclea"),
    "wrist": ("muneca", "carpiano", "escafoides"),
    "hip": ("cadera", "pubalgia", "ingle", "femoroacetabular", "trocanter"),
    "neck": ("cuello", "cervical", "cervicalg", "trapecio"),
}
# Aviso médico, no ejercicio: estas situaciones requieren la valoración de un profesional antes de entrenar.
_RED_FLAGS: dict[str, tuple[str, ...]] = {
    "embarazo": ("embaraz", "gestacion", "postparto"),
    "cardiovascular": ("cardiac", "corazon", "arritmia", "hipertens", "tension alta", "infarto", "marcapasos", "taquicardia"),
    "cirugía reciente": ("operad", "operacion", "cirugia", "postoperat", "intervenci"),
    "mareos o desmayos": ("mareo", "desmayo", "vertigo", "sincope"),
    "diabetes": ("diabet", "insulina"),
    "osteoporosis": ("osteopor", "fractura"),
    "respiratorio": ("asma", "epoc"),
}
_NEGATION = re.compile(
    r"\b(?:sin|ninguna?|ningun)\b[^.;,\n]{0,30}\b(?:molestia|dolor|lesion|problema|limitacion|patologia)s?\b"
    r"|\bno\s+(?:tengo|tiene|hay|siento|padezco|me\s+duele|me\s+molesta)\b[^.;,\n]{0,30}\b(?:molestia|dolor|lesion|problema|limitacion|patologia)s?\b"
    r"|\b(?:ya\s+)?(?:recuperad[oa]|curad[oa]|superad[oa])\b"
    r"|\bsin\s+(?:molestias|dolor|lesiones|problemas)\b",
)


def _norm(text: str) -> str:
    t = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().lower()
    return re.sub(r"\s+", " ", t)


@dataclass(frozen=True)
class NoteReading:
    joints: dict[str, tuple[str, ...]] = field(default_factory=dict)  # articulación -> palabras que la delatan
    red_flags: tuple[str, ...] = ()
    unrecognized: bool = False  # hay texto pero no se ha podido relacionar con nada

    @property
    def limitations(self) -> frozenset[str]:
        return frozenset(self.joints)


def interpret_note(note: str | None) -> NoteReading:
    if not note or not note.strip():
        return NoteReading()
    joints: dict[str, set[str]] = {}
    flags: set[str] = set()
    for clause in re.split(r"[.;,\n]+|\b(?:pero|aunque|sin embargo)\b", _norm(note)):
        if not clause.strip():
            continue
        denied = bool(_NEGATION.search(clause))
        for joint, words in _JOINT_WORDS.items():
            hits = {w for w in words if re.search(rf"\b{re.escape(w)}", clause)}
            if hits and not denied:
                joints.setdefault(joint, set()).update(hits)
        for label, words in _RED_FLAGS.items():
            if not denied and any(re.search(rf"\b{re.escape(w)}", clause) for w in words):
                flags.add(label)
    all_denied = bool(_NEGATION.search(_norm(note))) and not joints and not flags
    return NoteReading(
        joints={j: tuple(sorted(w)) for j, w in sorted(joints.items())},
        red_flags=tuple(sorted(flags)),
        unrecognized=not joints and not flags and not all_denied,
    )


def effective_limitations(declared: "frozenset[str] | set[str] | list[str] | tuple[str, ...]", note: str | None) -> frozenset[str]:
    """Articulaciones a proteger: las marcadas por el usuario más las que se deducen de sus notas."""
    return frozenset(declared) | interpret_note(note).limitations
