from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class Settings:
    app_env: str
    app_name: str
    app_secret_key: str
    jwt_secret_key: str
    database_url: str
    redis_url: str
    public_base_url: str
    proxy_shared_secret: str
    mail_host: str
    mail_port: int
    mail_username: str
    mail_password: str
    mail_use_tls: bool
    mail_from: str
    access_token_minutes: int
    refresh_token_days: int
    cookie_secure: bool
    cookie_samesite: str
    account_privacy_notice_version: str
    account_privacy_notice_text: str
    health_data_consent_version: str
    health_data_consent_text: str
    privacy_notice_approved: bool
    allow_synthetic_health_data: bool
    data_controller_name: str
    privacy_contact: str
    production_release_approved: bool
    rights_workflow_implemented: bool
    retention_policy_approved: bool
    processors_and_location_approved: bool
    incident_response_approved: bool
    regulatory_review_approved: bool
    security_assessment_approved: bool
    backup_recovery_tested: bool
    log_level: str

    @classmethod
    def from_env(cls) -> "Settings":
        return cls(
            app_env=os.getenv("APP_ENV", "development").strip().lower(),
            app_name=os.getenv("APP_NAME", "Psiquikam Risk"),
            app_secret_key=os.getenv("APP_SECRET_KEY", ""),
            jwt_secret_key=os.getenv("JWT_SECRET_KEY", ""),
            database_url=os.getenv("DATABASE_URL", "sqlite+pysqlite:///:memory:"),
            redis_url=os.getenv("REDIS_URL", "memory://"),
            public_base_url=os.getenv("PUBLIC_BASE_URL", "http://localhost:8080").rstrip("/"),
            proxy_shared_secret=os.getenv("PROXY_SHARED_SECRET", ""),
            mail_host=os.getenv("MAIL_HOST", "localhost"),
            mail_port=int(os.getenv("MAIL_PORT", "1025")),
            mail_username=os.getenv("MAIL_USERNAME", ""),
            mail_password=os.getenv("MAIL_PASSWORD", ""),
            mail_use_tls=os.getenv("MAIL_USE_TLS", "false").lower() == "true",
            mail_from=os.getenv("MAIL_FROM", "notificaciones@localhost"),
            access_token_minutes=int(os.getenv("ACCESS_TOKEN_MINUTES", "10")),
            refresh_token_days=int(os.getenv("REFRESH_TOKEN_DAYS", "14")),
            cookie_secure=os.getenv("COOKIE_SECURE", "false").lower() == "true",
            cookie_samesite=os.getenv("COOKIE_SAMESITE", "Lax"),
            account_privacy_notice_version=os.getenv("ACCOUNT_PRIVACY_NOTICE_VERSION", "DEV-ACCOUNT-0.1"),
            account_privacy_notice_text=os.getenv("ACCOUNT_PRIVACY_NOTICE_TEXT", "AVISO DE PRIVACIDAD DE DESARROLLO PARA CUENTA: Psiquikam Risk es una demostración local que utiliza únicamente datos sintéticos. El registro de cuenta trata el correo electrónico, el hash de contraseña, el estado de verificación, los datos técnicos de sesión y los registros mínimos de seguridad con finalidades de creación y administración de la cuenta, autenticación, recuperación de acceso, prevención de abuso y seguridad. El responsable real, sus datos de contacto, proveedores, ubicación, plazos de conservación y procedimientos de derechos no se encuentran definidos en esta versión. No debe utilizarse para datos personales reales. La aceptación de este aviso no autoriza el tratamiento de datos de salud, que requiere una autorización expresa, opcional y separada."),
            health_data_consent_version=os.getenv("HEALTH_DATA_CONSENT_VERSION", "DEV-HEALTH-0.1"),
            health_data_consent_text=os.getenv("HEALTH_DATA_CONSENT_TEXT", "AVISO DE DATOS DE SALUD DE DESARROLLO: El registro de información cardiovascular es opcional y está limitado a datos sintéticos en esta versión. No existe obligación de suministrar datos sensibles para crear o utilizar la cuenta. La función de expediente permite guardar perfil declarado, antecedentes cardiovasculares y observaciones con fecha, unidad y origen, exclusivamente para demostrar registro y seguimiento técnico. Los datos no se utilizan para diagnóstico, pronóstico, cálculo de riesgo, triaje, prescripción ni decisiones terapéuticas. El titular puede abstenerse o retirar la autorización; el retiro suspende el acceso al expediente en esta versión. Los datos reales del responsable, contacto, proveedores, ubicación, retención, supresión y canales de derechos deben aprobarse antes de producción."),
            privacy_notice_approved=os.getenv("PRIVACY_NOTICE_APPROVED", "false").lower() == "true",
            allow_synthetic_health_data=os.getenv("ALLOW_SYNTHETIC_HEALTH_DATA", "true").lower() == "true",
            data_controller_name=os.getenv("DATA_CONTROLLER_NAME", "Responsable de prueba local"),
            privacy_contact=os.getenv("PRIVACY_CONTACT", "privacidad@example.invalid"),
            production_release_approved=os.getenv("PRODUCTION_RELEASE_APPROVED", "false").lower() == "true",
            rights_workflow_implemented=os.getenv("RIGHTS_WORKFLOW_IMPLEMENTED", "false").lower() == "true",
            retention_policy_approved=os.getenv("RETENTION_POLICY_APPROVED", "false").lower() == "true",
            processors_and_location_approved=os.getenv("PROCESSORS_AND_LOCATION_APPROVED", "false").lower() == "true",
            incident_response_approved=os.getenv("INCIDENT_RESPONSE_APPROVED", "false").lower() == "true",
            regulatory_review_approved=os.getenv("REGULATORY_REVIEW_APPROVED", "false").lower() == "true",
            security_assessment_approved=os.getenv("SECURITY_ASSESSMENT_APPROVED", "false").lower() == "true",
            backup_recovery_tested=os.getenv("BACKUP_RECOVERY_TESTED", "false").lower() == "true",
            log_level=os.getenv("LOG_LEVEL", "INFO").upper(),
        )

    def validate(self) -> None:
        if self.app_env not in {"development", "test", "production"}:
            raise RuntimeError("APP_ENV debe ser development, test o production")
        if self.access_token_minutes < 1 or self.refresh_token_days < 1:
            raise RuntimeError("Los tiempos de sesión deben ser positivos")
        if self.cookie_samesite not in {"Lax", "Strict", "None"}:
            raise RuntimeError("COOKIE_SAMESITE no es válido")
        if self.proxy_shared_secret and len(self.proxy_shared_secret) < 32:
            raise RuntimeError("PROXY_SHARED_SECRET debe tener al menos 32 caracteres")
        if self.app_env == "production":
            for label, secret in (("APP_SECRET_KEY", self.app_secret_key), ("JWT_SECRET_KEY", self.jwt_secret_key)):
                if len(secret) < 32 or secret.lower().startswith("change-this"):
                    raise RuntimeError(f"{label} debe contener al menos 32 caracteres aleatorios")
            if not self.database_url.startswith("postgresql+psycopg://"):
                raise RuntimeError("Producción requiere PostgreSQL mediante psycopg")
            from sqlalchemy.engine import make_url
            database = make_url(self.database_url)
            if database.username != "psiquikam_app" or not database.password or len(database.password) < 32:
                raise RuntimeError("DATABASE_URL debe usar el rol restringido psiquikam_app y una contraseña aleatoria de al menos 32 caracteres")
            if not self.public_base_url.startswith("https://"):
                raise RuntimeError("PUBLIC_BASE_URL debe utilizar HTTPS en producción")
            if not self.cookie_secure:
                raise RuntimeError("COOKIE_SECURE debe estar habilitado en producción")
            if len(self.proxy_shared_secret) < 32:
                raise RuntimeError("Producción requiere PROXY_SHARED_SECRET para proteger la API detrás del gateway web")
            if self.mail_host == "mailpit" or not self.mail_use_tls:
                raise RuntimeError("Producción requiere un servicio SMTP autorizado con TLS")
            if not self.privacy_notice_approved:
                raise RuntimeError("El aviso y la política de privacidad requieren aprobación antes de producción")
            if (self.account_privacy_notice_version.startswith("DEV-") or self.health_data_consent_version.startswith("DEV-")
                    or len(self.account_privacy_notice_text.strip()) < 200 or len(self.health_data_consent_text.strip()) < 200):
                raise RuntimeError("El aviso de privacidad y consentimiento debe estar completo, aprobado y versionado para producción")
            if self.data_controller_name == "Responsable de prueba local" or self.privacy_contact.endswith(".invalid"):
                raise RuntimeError("Deben configurarse los datos reales del responsable y el canal de privacidad")
            required_release_gates = (
                self.production_release_approved,
                self.rights_workflow_implemented,
                self.retention_policy_approved,
                self.processors_and_location_approved,
                self.incident_response_approved,
                self.regulatory_review_approved,
                self.security_assessment_approved,
                self.backup_recovery_tested,
            )
            if not all(required_release_gates):
                raise RuntimeError("La liberación de producción requiere aprobación de derechos, retención, encargados/ubicación y respuesta a incidentes")
            if self.allow_synthetic_health_data:
                raise RuntimeError("ALLOW_SYNTHETIC_HEALTH_DATA debe estar deshabilitado en producción")
            for notice in (self.account_privacy_notice_text, self.health_data_consent_text):
                if self.data_controller_name not in notice or self.privacy_contact not in notice:
                    raise RuntimeError("Ambos avisos aprobados deben identificar al responsable y el canal de privacidad")
