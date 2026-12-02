from __future__ import annotations

import hmac

from .config import Settings


def create_app(settings_override: Settings | None = None):
    from flask import Flask, g, jsonify, request
    from sqlalchemy import create_engine, text
    from sqlalchemy.orm import sessionmaker
    from werkzeug.middleware.proxy_fix import ProxyFix

    from .extensions import limiter

    settings = settings_override or Settings.from_env()
    settings.validate()

    app = Flask(__name__)
    app.secret_key = settings.app_secret_key or None
    app.config.update(
        MAX_CONTENT_LENGTH=16 * 1024,
        JSON_SORT_KEYS=False,
        RATELIMIT_STORAGE_URI=settings.redis_url,
        RATELIMIT_HEADERS_ENABLED=True,
        PSIQUIKAM_SETTINGS=settings,
    )
    app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1, x_host=1)
    engine = create_engine(settings.database_url, pool_pre_ping=True, future=True)
    session_factory = sessionmaker(bind=engine, expire_on_commit=False, autoflush=False)
    app.extensions["db_engine"] = engine
    app.extensions["db_session_factory"] = session_factory
    limiter.init_app(app)

    @app.before_request
    def enforce_api_gateway_secret():
        # When deployed behind the private Vercel API function, the public
        # Render origin must not accept direct API calls that bypass the
        # protected frontend deployment. Local development leaves this unset.
        if request.path.startswith("/api/") and settings.proxy_shared_secret:
            supplied = request.headers.get("X-Psiquikam-Proxy-Key", "")
            if not hmac.compare_digest(supplied, settings.proxy_shared_secret):
                return jsonify(error={"code": "not_found", "message": "El recurso solicitado no existe"}), 404

    @app.before_request
    def open_db_session():
        g.db = session_factory()

    @app.teardown_request
    def close_db_session(error=None):
        db = g.pop("db", None)
        if db is None:
            return
        try:
            if error is not None:
                db.rollback()
            elif getattr(g, "rollback_request", False) or (getattr(g, "response_status", 200) >= 400):
                db.rollback()
            else:
                db.commit()
        finally:
            db.close()

    @app.after_request
    def secure_headers(response):
        g.response_status = response.status_code
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        response.headers["Content-Security-Policy"] = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
            response.headers["Pragma"] = "no-cache"
        return response

    @app.errorhandler(413)
    def payload_too_large(_error):
        return jsonify(error={"code": "payload_too_large", "message": "La solicitud supera el tamaño permitido"}), 413

    @app.errorhandler(429)
    def too_many_requests(_error):
        return jsonify(error={"code": "rate_limited", "message": "Se superó el límite de solicitudes"}), 429

    @app.errorhandler(404)
    def not_found(_error):
        if request.path.startswith("/api/"):
            return jsonify(error={"code": "not_found", "message": "El recurso solicitado no existe"}), 404
        return "Not found", 404

    @app.get("/health/live")
    def live():
        return jsonify(status="alive"), 200

    @app.get("/health/ready")
    def ready():
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
            return jsonify(status="ready", database="ok"), 200
        except Exception:
            app.logger.exception("Readiness check failed")
            return jsonify(status="not_ready"), 503

    from .api.auth import auth_bp
    from .api.me import me_bp
    app.register_blueprint(auth_bp, url_prefix="/api/v1/auth")
    app.register_blueprint(me_bp, url_prefix="/api/v1/me")

    return app
