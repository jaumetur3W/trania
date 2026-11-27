"""Envío de correo transaccional mediante SMTP (STARTTLS / SSL).

Se usa para recuperación y avisos de cambio de contraseña sin dependencias externas.
"""
import html
import logging
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr

from app.core.config import Settings, get_settings

logger = logging.getLogger(__name__)


def is_smtp_configured(settings: Settings | None = None) -> bool:
    """Devuelve True cuando hay servidor SMTP y remitente utilizables."""
    s = settings or get_settings()
    sender = (s.smtp_from or s.smtp_user).strip()
    return bool(s.smtp_host.strip() and sender)


def send_email(to_email: str, subject: str, text_body: str, html_body: str | None = None) -> bool:
    """Envía un correo usando la configuración TRANIA_SMTP_*. Devuelve True si se envió."""
    s = get_settings()
    host = s.smtp_host.strip()
    sender = (s.smtp_from or s.smtp_user).strip()
    if not host or not sender:
        return False

    msg = EmailMessage()
    msg["From"] = formataddr((s.smtp_from_name, sender)) if s.smtp_from_name else sender
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content(text_body, subtype="plain", charset="utf-8")
    if html_body:
        msg.add_alternative(html_body, subtype="html", charset="utf-8")

    try:
        ctx = ssl.create_default_context()
        if s.smtp_ssl:
            with smtplib.SMTP_SSL(host, s.smtp_port, timeout=s.smtp_timeout_seconds, context=ctx) as server:
                if s.smtp_user and s.smtp_password:
                    server.login(s.smtp_user, s.smtp_password)
                server.send_message(msg)
        else:
            with smtplib.SMTP(host, s.smtp_port, timeout=s.smtp_timeout_seconds) as server:
                if s.smtp_tls:
                    server.ehlo()
                    server.starttls(context=ctx)
                    server.ehlo()
                if s.smtp_user and s.smtp_password:
                    server.login(s.smtp_user, s.smtp_password)
                server.send_message(msg)
        return True
    except Exception as exc:
        logger.warning("smtp_send_failed to=%s error=%s", to_email, exc.__class__.__name__)
        return False


def send_password_reset_email(to_email: str, first_name: str, reset_url: str, ttl_minutes: int) -> bool:
    """Envía el enlace temporal de un solo uso para restablecer la contraseña."""
    name = (first_name or "").strip() or "hola"
    safe_name = html.escape(name)
    safe_url = html.escape(reset_url, quote=True)
    subject = "Restablece tu contraseña de TranIA"
    text_body = (
        f"Hola {name},\n\n"
        "Hemos recibido una solicitud para restablecer tu contraseña en TranIA.\n"
        f"Abre este enlace de un solo uso (caduca en {ttl_minutes} minutos):\n\n"
        f"{reset_url}\n\n"
        "Si no has solicitado este cambio, ignora este mensaje: tu contraseña actual no cambiará.\n"
    )
    html_body = (
        "<div style=\"font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;max-width:520px\">"
        "<h2 style=\"margin:0 0 12px\">Restablecer contraseña</h2>"
        f"<p>Hola {safe_name},</p>"
        "<p>Hemos recibido una solicitud para cambiar la contraseña de tu cuenta en <strong>TranIA</strong>.</p>"
        f"<p><a href=\"{safe_url}\" style=\"display:inline-block;padding:10px 18px;border-radius:8px;"
        "background:#B7F529;color:#101418;text-decoration:none;font-weight:700\">Cambiar contraseña</a></p>"
        f"<p style=\"font-size:14px;color:#4b5563\">Este enlace es de un solo uso y caduca en {ttl_minutes} minutos. "
        f"Si el botón no funciona, copia esta dirección:<br><span style=\"word-break:break-all\">{safe_url}</span></p>"
        "<p style=\"font-size:13px;color:#6b7280\">Si no solicitaste este cambio, puedes ignorar este correo.</p>"
        "</div>"
    )
    return send_email(to_email, subject, text_body, html_body)


def send_password_changed_email(to_email: str, first_name: str) -> bool:
    """Notifica por correo que la contraseña de la cuenta ha sido actualizada."""
    name = (first_name or "").strip() or "hola"
    safe_name = html.escape(name)
    subject = "Tu contraseña de TranIA se ha actualizado"
    text_body = (
        f"Hola {name},\n\n"
        "Te confirmamos que la contraseña de tu cuenta en TranIA se acaba de cambiar.\n"
        "Todas tus sesiones anteriores se han cerrado por seguridad.\n\n"
        "Si no reconoces este cambio, contacta de inmediato con el administrador de tu gimnasio o soporte.\n"
    )
    html_body = (
        "<div style=\"font-family:system-ui,-apple-system,sans-serif;line-height:1.6;color:#111827;max-width:520px\">"
        "<h2 style=\"margin:0 0 12px\">Contraseña actualizada</h2>"
        f"<p>Hola {safe_name},</p>"
        "<p>Te confirmamos que la contraseña de tu cuenta en <strong>TranIA</strong> se acaba de actualizar "
        "y se han cerrado tus sesiones anteriores por seguridad.</p>"
        "<p style=\"font-size:13px;color:#6b7280\">Si no realizaste este cambio, contacta de inmediato con el soporte de tu centro.</p>"
        "</div>"
    )
    return send_email(to_email, subject, text_body, html_body)
