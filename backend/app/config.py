# Settings of the backend. Secret values are read from the .env file, not written in the code.
from pydantic_settings import BaseSettings, SettingsConfigDict


# List of all settings with their default values.
class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    # Used to sign the login tokens. The real value is in .env.
    secret_key: str = "dev-only-secret-key-change-me-in-env-file"
    # SQLite is one file. For PostgreSQL, only this address changes.
    database_url: str = "sqlite:///./app.db"
    # A login is valid for 24 hours.
    access_token_expire_minutes: int = 60 * 24
    jwt_algorithm: str = "HS256"

    # AI agent (Gemini). Without a key the app still works; only the assistant is disabled.
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-3.5-flash-lite"
    # tried in order when the main model is overloaded (503) or unavailable
    gemini_fallback_models: str = "gemini-3.6-flash,gemini-3.8-flash"
    # Wait at most 30 seconds for one AI answer.
    llm_timeout_seconds: int = 30


# One settings object, used by the whole backend.
settings = Settings()
