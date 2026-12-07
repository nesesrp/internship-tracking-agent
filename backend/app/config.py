from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    secret_key: str = "dev-only-secret-key-change-me-in-env-file"
    database_url: str = "sqlite:///./app.db"
    access_token_expire_minutes: int = 60 * 24
    jwt_algorithm: str = "HS256"

    # AI agent (Gemini). Without a key the app still works; only the assistant is disabled.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.8-flash"
    llm_timeout_seconds: int = 30


settings = Settings()
